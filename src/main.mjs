#!/usr/bin/env node
// Entry point for one tick of the night shift.
//
//   node src/main.mjs cycle    one job: scout, plan, fix, verify, record
//   node src/main.mjs status   what the crew knows, for a human
//   node src/main.mjs report   write runs/morning-report.md

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { assertReady, loadConfig } from "./config.mjs";
import { loadState, saveState, readLog } from "./state.mjs";
import { SonarClient } from "./sonar.mjs";
import { agentSpecs, createCrewModel } from "./model.mjs";
import { createCrew, createRunner, crewWorkflow } from "./crew.mjs";
import { prepareBase } from "./gitops.mjs";
import { ensureLcov } from "./coverage.mjs";

const checkpointFile = (dir) => join(dir, "checkpoint.json");

export function checkpointSaver(stateDir) {
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    mkdirSync(stateDir, { recursive: true });
    const file = checkpointFile(stateDir);
    writeFileSync(`${file}.tmp`, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    renameSync(`${file}.tmp`, file);
    appendFileSync(join(stateDir, "checkpoints.jsonl"), `${JSON.stringify({ phase: event.checkpoint.phase, superstep: event.checkpoint.superstep, next: event.checkpoint.nextNodeIds })}\n`);
  };
}

export function readCheckpoint(stateDir) {
  const file = checkpointFile(stateDir);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

export async function runCycle({ cfg = assertReady(loadConfig()), cwd = process.cwd(), model, sonar, prepare = true, clock = () => new Date() } = {}) {
  const state = loadState(cfg.paths.stateDir, clock().toISOString());
  if (prepare) prepareBase(cwd, { base: cfg.repo.base });
  const crewModel = model ?? createCrewModel();
  if (!crewModel) throw new Error("no model configured: set GEMINI_API_KEY");
  const specs = agentSpecs(crewModel);
  const client = sonar ?? new SonarClient({ host: cfg.sonar.host, token: cfg.sonar.token, projectKey: cfg.sonar.projectKey });
  const crew = createCrew({
    cfg,
    state,
    sonar: client,
    cwd,
    ensureLcovImpl: (dir) => ensureLcov(dir),
    persist: () => saveState(cfg.paths.stateDir, state),
    clock
  });
  const runner = createRunner({ model: crewModel, tools: crew.tools, specs, onEvent: checkpointSaver(cfg.paths.stateDir) });
  const workflow = crewWorkflow(specs);

  const saved = readCheckpoint(cfg.paths.stateDir);
  const resumed = saved !== null && state.inflight !== null;
  const result = resumed
    ? await runner.resume(workflow, { input: saved.checkpoint?.state?.input ?? {} }, { checkpoint: saved.checkpoint })
    : await runner.run(workflow, { input: { at: clock().toISOString() } });

  saveState(cfg.paths.stateDir, state);
  rmSync(checkpointFile(cfg.paths.stateDir), { force: true });

  return { status: result.status, resumed, cycles: state.cycles, output: result.output };
}

// Real commits that are not the ledger: what actually landed on the branch.
export function commitsSince(startedAt, run = spawnSync) {
  const result = run("git", ["log", `--since=${startedAt}`, "--format=%s", "--", "src", "test"], { encoding: "utf8" });
  if (result.status !== 0) return 0;
  return `${result.stdout ?? ""}`
    .split("\n")
    .filter((subject) => subject.trim() !== "" && !subject.startsWith("chore(night-shift)"))
    .length;
}

export function renderMorningReport(state, logLines, now = new Date(), { commits = 0 } = {}) {
  const entries = Object.entries(state.issues);
  const fixed = entries.filter(([, v]) => v.status === "fixed");
  const failed = entries.filter(([, v]) => v.status === "failed");
  const gaveUp = entries.filter(([, v]) => v.status === "exhausted");
  const started = new Date(state.startedAt);
  // The night's own clock, from the timestamps in the log, so a report written
  // in the morning does not count the hours the crew spent switched off.
  const stampOf = (line) => {
    const m = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}Z)/.exec(line ?? "");
    if (!m) return null;
    const at = new Date(m[1].replace(" ", "T"));
    return Number.isNaN(at.getTime()) ? null : at;
  };
  const night = (logLines ?? []).filter((line) => {
    const at = stampOf(line);
    return at === null || at >= started;
  });
  const stamps = night.map(stampOf).filter(Boolean).sort((a, b) => a - b);
  const start = stamps.length ? stamps[0] : started;
  const end = stamps.length ? stamps[stamps.length - 1] : now;
  const hours = Math.max(0, (end - start) / 36e5).toFixed(1);
  const count = (word) => night.filter((line) => line.includes(word)).length;
  const nightDate = start.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const lines = [
    "# Morning report",
    "",
    `Night of ${nightDate} · ${hours} hours on shift · ${state.cycles} cycles`,
    "",
    "## What the crew did",
    "",
    fixed.length === 0 ? "- No SonarQube issue was fixed and accepted." : `- ${fixed.length} SonarQube ${fixed.length === 1 ? "issue" : "issues"} fixed, tests and quality gate green before each commit.`,
    ...(fixed.length === 0 && commits > 0
      ? [`- ${commits} ${commits === 1 ? "commit" : "commits"} landed on main anyway: each passed the tests and the quality gate, but did not move the coverage number its cycle was sent to move, so the log counts those cycles as refused.`]
      : []),
    ...fixed.slice(0, 20).map(([key, v]) => `  - ${key} — ${v.note}`),
    "",
    "## What needs you",
    "",
    failed.length + gaveUp.length === 0 ? "- Nothing. The queue is clean." : `- ${failed.length + gaveUp.length} ${failed.length + gaveUp.length === 1 ? "issue" : "issues"} could not be fixed safely and were left alone:`,
    ...[...failed, ...gaveUp].slice(0, 20).map(([key, v]) => `  - ${key} — ${v.note}`),
    "",
    "## What the log says",
    "",
    `- ${count(" fixed ")} cycles accepted a change, ${count(" failed ")} were refused, ${count("note:")} notes were written by hand.`,
    "",
    "## The night, in order",
    "",
    ...night.slice(-60).map((line) => `- ${line}`),
    ""
  ];
  return lines.join("\n");
}

function status() {
  const cfg = loadConfig();
  const state = loadState(cfg.paths.stateDir);
  const log = readLog(cfg.paths.runsDir);
  const counts = Object.values(state.issues).reduce((acc, v) => ({ ...acc, [v.status]: (acc[v.status] ?? 0) + 1 }), {});
  process.stdout.write(
    [
      `night started: ${state.startedAt}`,
      `cycles: ${state.cycles}`,
      `issues: ${JSON.stringify(counts)}`,
      `in flight: ${state.inflight ? state.inflight.issue.key : "none"}`,
      `log lines: ${log.length}`,
      `last cycle: ${state.lastCycleAt ?? "never"}`
    ].join("\n") + "\n"
  );
}

function report() {
  const cfg = loadConfig();
  const state = loadState(cfg.paths.stateDir);
  const text = renderMorningReport(state, readLog(cfg.paths.runsDir), new Date(), {
    commits: commitsSince(state.startedAt)
  });
  writeFileSync(join(cfg.paths.runsDir, "morning-report.md"), text);
  process.stdout.write(text);
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
const command = isMain ? process.argv[2] : undefined;
if (command === "cycle") {
  const result = await runCycle();
  process.stdout.write(`${JSON.stringify(result)}\n`);
  // A cycle that did not finish is a failed process too, so the shift loop can
  // write one honest line about it instead of leaving a silent gap.
  if (result.status !== "succeeded") process.exitCode = 1;
} else if (command === "status") {
  status();
} else if (command === "report") {
  report();
} else if (isMain) {
  process.stderr.write("usage: node src/main.mjs <cycle|status|report>\n");
  process.exitCode = 2;
}
