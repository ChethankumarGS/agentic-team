#!/usr/bin/env node
// The pull-the-plug test, offline and in under a minute.
//
// The workflow, the checkpoint file and the resume path are the real ones from
// src/crew.mjs. The model and the network calls are stubbed, because the point
// of this demo is durability, not the model: it runs with no keys, no network
// and no quota, and it always behaves the same way on camera.
//
//   node scripts/demo-crash.mjs start    runs a cycle and waits inside "verify"
//   (press Ctrl-C there: the process dies mid-job)
//   node scripts/demo-crash.mjs resume   picks up at verify, without scouting
//   node scripts/demo-crash.mjs clean    wipes the demo state

// The framework prints an advisory warning about tool journals on resume. It is
// noise on camera, so re-run this script once with node's warnings off.
if (!process.env.NODE_NO_WARNINGS) {
  const { spawnSync } = await import("node:child_process");
  const self = new URL(import.meta.url).pathname;
  const child = spawnSync(process.execPath, [self, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, NODE_NO_WARNINGS: "1" }
  });
  process.exit(child.status ?? 0);
}

import { mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { scriptedModel } from "@future-agi/omega-core/testing";
import { createCrew, createRunner, crewWorkflow } from "../src/crew.mjs";
import { checkpointSaver, readCheckpoint } from "../src/main.mjs";
import { loadState, saveState, readLog } from "../src/state.mjs";

const root = join(tmpdir(), "nightshift-demo");
const stateDir = join(root, "state");
const runsDir = join(root, "runs");
const work = join(root, "work");
const mode = process.argv[2] ?? "start";

if (mode === "clean") {
  rmSync(root, { recursive: true, force: true });
  console.log(`demo state cleared: ${root}`);
  process.exit(0);
}

mkdirSync(stateDir, { recursive: true });
mkdirSync(runsDir, { recursive: true });
mkdirSync(work, { recursive: true });

const issue = {
  key: "DEMO-1",
  rule: "javascript:S1481",
  type: "CODE_SMELL",
  severity: "MAJOR",
  component: "ChethankumarGS_agentic-team:src/demo.mjs",
  line: 4,
  message: "Remove this unused 'helper' variable",
  effort: "5min"
};

const cfg = {
  sonar: { host: "https://sonarcloud.io", token: "demo", projectKey: "demo" },
  repo: { owner: "ChethankumarGS", name: "agentic-team", base: "main", crew: "main" },
  crew: { maxIssuesPerNight: 10, maxAttemptsPerIssue: 2, testTimeoutMs: 1000, tirionTimeoutMs: 1000, scanTimeoutMs: 1000 },
  paths: { runsDir, stateDir }
};

const marker = join(work, "src-demo.mjs");
const gitState = { get dirty() { return existsSync(marker); } };
const gitRun = (_cmd, args) => {
  const line = args.join(" ");
  if (line === "rev-parse --abbrev-ref HEAD") return { status: 0, stdout: "main", stderr: "" };
  if (line === "rev-parse --short HEAD") return { status: 0, stdout: "demo123", stderr: "" };
  if (line === "status --porcelain") return { status: 0, stdout: gitState.dirty ? " M src/demo.mjs" : "", stderr: "" };
  if (line === "diff --cached --quiet") return { status: gitState.dirty ? 1 : 0, stdout: "", stderr: "" };
  return { status: 0, stdout: "", stderr: "" };
};

const state = loadState(stateDir, new Date().toISOString());
const sonar = {
  async issues() {
    return [issue];
  },
  async gate() {
    return { ok: true, status: "OK", failed: [] };
  }
};

const crew = createCrew({
  cfg,
  state,
  sonar,
  cwd: work,
  gitRun,
  persist: () => saveState(stateDir, state),
  runTirionImpl: async ({ transcriptPath }) => {
    console.log("   fix: Tirion edits src/demo.mjs (stubbed here, real on a live cycle)");
    writeFileSync(marker, "// fixed by the crew\n");
    return { exitCode: 0, stdout: JSON.stringify({ text: "Removed the unused variable." }), transcriptPath };
  },
  runTestsImpl: () => {
    console.log("   verify: npm test ...");
    if (process.env.DEMO_PAUSE === "1") {
      console.log("\n   >>> the gate is running. PRESS CTRL-C NOW. <<<\n");
      const until = Date.now() + 40000;
      while (Date.now() < until) {
        // busy wait: the process must be killable in the middle of this step
      }
    }
    return { ok: true, passed: 92, failed: 0 };
  },
  runScanImpl: () => ({ ok: true }),
  runOutdatedImpl: () => [],
  ensureLcovImpl: () => null
});

const model = scriptedModel({
  id: "scripted",
  turns: [
    () => ({ content: "Remove the unused helper variable in src/demo.mjs line 4. Change nothing else." }),
    () => ({ content: "fixed javascript:S1481 in src/demo.mjs, tests and gate green" })
  ]
});
const specs = {
  planner: { id: "planner", name: "Planner", instructions: "plan", model: model.id, tools: [] },
  scribe: { id: "scribe", name: "Scribe", instructions: "write", model: model.id, tools: [] }
};
const runner = createRunner({ model, tools: crew.tools, specs, onEvent: checkpointSaver(stateDir) });
const workflow = crewWorkflow(specs);

const saved = readCheckpoint(stateDir);
const resuming = mode === "resume";

if (resuming && !saved) {
  console.error("no checkpoint on disk: run `node scripts/demo-crash.mjs start` and kill it first.");
  process.exit(1);
}

if (resuming) {
  const phase = saved.checkpoint?.phase ?? "unknown";
  const next = saved.checkpoint?.nextNodeIds ?? [];
  console.log(`checkpoint found: the crew was standing in "${phase}", next step ${JSON.stringify(next)}.`);
  console.log("resuming from there. it does not scout again and it does not redo the fix.\n");
}

const result = resuming
  ? await runner.resume(workflow, { input: saved.checkpoint?.state?.input ?? {} }, { checkpoint: saved.checkpoint })
  : await runner.run(workflow, { input: { at: new Date().toISOString() } });

saveState(stateDir, state);
rmSync(join(stateDir, "checkpoint.json"), { force: true });

console.log(`\nstatus: ${result.status}${resuming ? " (resumed)" : ""}`);
const lines = [].concat(readLog(runsDir) ?? []);
const last = lines.length ? String(lines[lines.length - 1]) : "(none)";
console.log(`the log line it wrote: ${last}`);
console.log(`demo state: ${root}`);
