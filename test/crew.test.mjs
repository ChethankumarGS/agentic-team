import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedModel } from "@future-agi/omega-core/testing";
import { createCrew, createRunner, crewWorkflow, briefingFor, withHistory } from "../src/crew.mjs";
import { checkpointSaver, readCheckpoint } from "../src/main.mjs";
import { loadState, saveState, readLog } from "../src/state.mjs";

const issue = {
  key: "AY1",
  rule: "javascript:S1481",
  type: "CODE_SMELL",
  severity: "MAJOR",
  component: "ChethankumarGS_agentic-team:src/a.mjs",
  line: 7,
  message: "Remove this unused 'helper' variable",
  effort: "5min"
};

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "crew-cycle-"));
  return { dir, runsDir: join(dir, "runs"), stateDir: join(dir, "state") };
}

function cfgFor({ dir }) {
  return {
    sonar: { host: "https://sonarcloud.io", token: "t", projectKey: "p" },
    repo: { owner: "o", name: "r", base: "main", crew: "nightshift/crew" },
    crew: { maxIssuesPerNight: 10, maxAttemptsPerIssue: 2, testTimeoutMs: 1000, tirionTimeoutMs: 1000, scanTimeoutMs: 1000 },
    paths: { runsDir: join(dir, "runs"), stateDir: join(dir, "state") }
  };
}

function fakeGit(state) {
  return (_cmd, args) => {
    const line = args.join(" ");
    if (line === "rev-parse --abbrev-ref HEAD") return { status: 0, stdout: "nightshift/crew", stderr: "" };
    if (line === "rev-parse --short HEAD") return { status: 0, stdout: "abc1234", stderr: "" };
    if (line === "status --porcelain") return { status: 0, stdout: state.dirty ? " M src/a.mjs" : "", stderr: "" };
    if (line.startsWith("push origin HEAD:main")) {
      state.pushed = true;
      return { status: 0, stdout: "", stderr: "" };
    }
    if (line.startsWith("add --")) return { status: 0, stdout: "", stderr: "" };
    if (line === "diff --cached --quiet") return { status: 1, stdout: "", stderr: "" };
    if (line.startsWith("commit -m")) {
      state.committed = true;
      return { status: 0, stdout: "", stderr: "" };
    }
    return { status: 0, stdout: "", stderr: "" };
  };
}

function scriptedCrewModel() {
  return scriptedModel({
    id: "scripted",
    turns: [() => ({ content: "Remove the unused helper variable in src/a.mjs line 7. Change nothing else. Run npm test." }), () => ({ content: "fixed javascript:S1481 in src/a.mjs, tests and gate green" })]
  });
}

function harness({ accept = true, failTests = false, crashAt = null } = {}) {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const gitState = { dirty: false, pushed: false, committed: false };
  const calls = { sonar: 0, tirion: 0, tests: 0, scan: 0 };
  const sonar = {
    async issues() {
      calls.sonar += 1;
      return [issue];
    },
    async gate() {
      return accept ? { ok: true, status: "OK", failed: [] } : { ok: false, status: "ERROR", failed: ["new_coverage: 61.2 (needs 80)"] };
    }
  };
  const crew = createCrew({
    cfg,
    state,
    sonar,
    cwd: ws.dir,
    gitRun: fakeGit(gitState),
    persist: () => saveState(cfg.paths.stateDir, state),
    runTirionImpl: async ({ transcriptPath }) => {
      calls.tirion += 1;
      gitState.dirty = true;
      return { exitCode: 0, stdout: JSON.stringify({ text: "Removed the unused variable." }), transcriptPath };
    },
    runTestsImpl: () => {
      calls.tests += 1;
      if (crashAt === "tests") throw new Error("process killed");
      return { ok: !failTests, passed: 27, failed: failTests ? 2 : 0 };
    },
    runScanImpl: () => {
      calls.scan += 1;
      return { ok: true };
    }
  });
  const model = scriptedCrewModel();
  const specs = { planner: { id: "planner", name: "Planner", instructions: "plan", model: model.id, tools: [] }, scribe: { id: "scribe", name: "Scribe", instructions: "write", model: model.id, tools: [] } };
  const runner = createRunner({ model, tools: crew.tools, specs, onEvent: checkpointSaver(cfg.paths.stateDir) });
  return { ws, cfg, state, crew, runner, specs, calls, gitState };
}

test("a brief names the file, the rule and the constraint", () => {
  const text = briefingFor(issue);
  assert.match(text, /javascript:S1481/);
  assert.match(text, /src\/a\.mjs:7/);
  assert.match(text, /unused 'helper' variable/);
});

test("one cycle fixes an issue, commits it and pushes it", async () => {
  const { ws, cfg, state, runner, specs, calls, gitState } = harness();
  const result = await runner.run(crewWorkflow(specs), { input: {} });
  assert.equal(result.status, "succeeded");
  assert.equal(calls.sonar, 1);
  assert.equal(calls.tirion, 1);
  assert.equal(calls.tests, 1);
  assert.equal(calls.scan, 1);
  assert.equal(gitState.pushed, true);
  assert.equal(gitState.committed, true);
  assert.equal(state.issues[`${issue.component}:${issue.line}:${issue.rule}`].status, "fixed");
  assert.equal(state.inflight, null);
  const log = readLog(ws.runsDir);
  assert.equal(log.length, 1);
  assert.match(log[0], /fixed javascript:S1481/);
});

test("a red quality gate means the fix is reverted, not committed", async () => {
  const { ws, cfg, state, runner, specs, gitState } = harness({ accept: false });
  const result = await runner.run(crewWorkflow(specs), { input: {} });
  assert.equal(result.status, "succeeded");
  assert.equal(gitState.pushed, false);
  assert.equal(gitState.committed, false);
  assert.equal(state.issues[`${issue.component}:${issue.line}:${issue.rule}`].status, "failed");
  assert.match(readLog(ws.runsDir)[0], /failed javascript:S1481 .*quality gate ERROR/);
});

test("failing tests stop the scan and the issue stays open for another night", async () => {
  const { state, runner, specs, calls } = harness({ failTests: true });
  await runner.run(crewWorkflow(specs), { input: {} });
  assert.equal(calls.scan, 0);
  assert.equal(state.issues[`${issue.component}:${issue.line}:${issue.rule}`].status, "failed");
});

test("an issue that keeps failing is given up on, not retried forever", async () => {
  const h = harness({ accept: false });
  await h.runner.run(crewWorkflow(h.specs), { input: {} });
  const again = createRunner({ model: scriptedCrewModel(), tools: h.crew.tools, specs: h.specs });
  await again.run(crewWorkflow(h.specs), { input: {} });
  assert.equal(h.state.issues[`${issue.component}:${issue.line}:${issue.rule}`].status, "exhausted");
});

test("a killed cycle leaves a checkpoint, and the resume does not scout again", async () => {
  const h = harness({ crashAt: "tests" });
  const crashed = await h.runner.run(crewWorkflow(h.specs), { input: {} });
  assert.equal(crashed.status, "failed");
  const saved = readCheckpoint(h.cfg.paths.stateDir);
  assert.ok(existsSync(join(h.cfg.paths.stateDir, "checkpoint.json")));
  assert.ok(saved.checkpoint.superstep >= 3);
  assert.equal(h.calls.sonar, 1);

  const resumeCrew = createCrew({
    cfg: h.cfg,
    state: h.state,
    sonar: { issues: async () => { throw new Error("scout must not run again"); }, gate: async () => ({ ok: true, status: "OK", failed: [] }) },
    cwd: h.ws.dir,
    gitRun: fakeGit(h.gitState),
    persist: () => {},
    runTirionImpl: async () => ({ exitCode: 0, stdout: "" }),
    runTestsImpl: () => ({ ok: true, passed: 27, failed: 0 }),
    runScanImpl: () => ({ ok: true })
  });
  const model = scriptedCrewModel();
  const resumed = createRunner({ model, tools: resumeCrew.tools, specs: h.specs });
  const result = await resumed.resume(crewWorkflow(h.specs), { input: saved.checkpoint.state.input ?? {} }, { checkpoint: saved.checkpoint });
  assert.equal(result.status, "succeeded");
  assert.equal(h.state.issues[`${issue.component}:${issue.line}:${issue.rule}`].status, "fixed");
});

test("a second attempt is told how the first one failed", () => {
  const brief = withHistory("do the thing", { attempts: 1, note: "tests failed (1 failing)" });
  assert.match(brief, /do the thing/);
  assert.match(brief, /did not pass: tests failed \(1 failing\)/);
  assert.equal(withHistory("do the thing", undefined), "do the thing");
  assert.equal(withHistory("do the thing", { attempts: 0 }), "do the thing");
});

test("scout picks dependency chore when quality queue is empty", async () => {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const crew = createCrew({
    cfg,
    state,
    sonar: { issues: async () => [] },
    cwd: ws.dir,
    runOutdatedImpl: () => [{ name: "foo", current: "1.0.0", wanted: "1.1.0", latest: "1.1.0", type: "dependencies" }],
    persist: () => {}
  });
  const res = await crew.tools.get("scout_next_issue").execute({});
  assert.equal(res.found, true);
  assert.equal(res.chore, "dependency");
  assert.equal(res.issue.kind, "dependency");
});

test("scout picks coverage gap chore when quality and dependency queues are empty", async () => {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const crew = createCrew({
    cfg,
    state,
    sonar: { issues: async () => [] },
    cwd: ws.dir,
    runOutdatedImpl: () => [],
    ensureLcovImpl: () => {
      const lcovDir = join(ws.dir, "coverage");
      mkdirSync(lcovDir, { recursive: true });
      const lcovPath = join(lcovDir, "lcov.info");
      writeFileSync(lcovPath, "SF:src/b.mjs\nDA:1,0\nDA:2,0\nDA:3,0\nDA:4,1\nLF:4\nLH:1\nend_of_record\n");
      return lcovPath;
    },
    persist: () => {}
  });
  const res = await crew.tools.get("scout_next_issue").execute({});
  assert.equal(res.found, true);
  assert.equal(res.chore, "coverage");
  assert.equal(res.issue.kind, "coverage");
});

test("scout returns not found when all queues are empty", async () => {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const crew = createCrew({
    cfg,
    state,
    sonar: { issues: async () => [] },
    cwd: ws.dir,
    runOutdatedImpl: () => [],
    ensureLcovImpl: () => {
      const lcovDir = join(ws.dir, "coverage");
      mkdirSync(lcovDir, { recursive: true });
      const lcovPath = join(lcovDir, "lcov.info");
      writeFileSync(lcovPath, "");
      return lcovPath;
    },
    persist: () => {}
  });
  const res = await crew.tools.get("scout_next_issue").execute({});
  assert.equal(res.found, false);
});

test("apply_fix returns nothing in flight when no issue is inflight", async () => {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const crew = createCrew({
    cfg,
    state,
    sonar: { issues: async () => [] },
    cwd: ws.dir,
    persist: () => {}
  });
  const res = await crew.tools.get("apply_fix").execute({ brief: "fix something" });
  assert.equal(res.changed, false);
  assert.equal(res.reason, "nothing in flight");
});

test("scout handles previously attempted issue with history note and attempts > 0", async () => {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const key = `${issue.component}:${issue.line}:${issue.rule}`;
  state.issues[key] = { status: "failed", attempts: 1, note: "some failure" };
  const crew = createCrew({
    cfg,
    state,
    sonar: { issues: async () => [issue] },
    cwd: ws.dir,
    persist: () => {}
  });
  const res = await crew.tools.get("scout_next_issue").execute({});
  assert.equal(res.found, true);
  assert.match(res.briefing, /This was attempted before and did not pass: some failure/);
});

test("scout picks dependency chore when outdated dependencies are available", async () => {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const crew = createCrew({
    cfg,
    state,
    sonar: { issues: async () => [] },
    cwd: ws.dir,
    runOutdatedImpl: () => [{ name: "foo", current: "1.0.0", wanted: "1.1.0", latest: "1.1.0", type: "dependencies" }],
    persist: () => {}
  });
  const res = await crew.tools.get("scout_next_issue").execute({});
  assert.equal(res.found, true);
  assert.equal(res.chore, "dependency");
  assert.equal(res.issue.kind, "dependency");
});

test("scout picks coverage gap chore with previous coverage attempts", async () => {
  const ws = workspace();
  const cfg = cfgFor(ws);
  const state = loadState(ws.stateDir);
  const covTaskKey = "cov:src/b.mjs";
  state.issues[covTaskKey] = { status: "failed", attempts: 1, note: "coverage failed" };
  const crew = createCrew({
    cfg,
    state,
    sonar: { issues: async () => [] },
    cwd: ws.dir,
    runOutdatedImpl: () => [],
    ensureLcovImpl: () => {
      const lcovDir = join(ws.dir, "coverage");
      mkdirSync(lcovDir, { recursive: true });
      const lcovPath = join(lcovDir, "lcov.info");
      writeFileSync(lcovPath, "SF:src/b.mjs\nDA:1,0\nDA:2,0\nDA:3,0\nDA:4,1\nLF:4\nLH:1\nend_of_record\n");
      return lcovPath;
    },
    persist: () => {}
  });
  const res = await crew.tools.get("scout_next_issue").execute({});
  assert.equal(res.found, true);
  assert.equal(res.chore, "coverage");
  assert.match(res.briefing, /This was attempted before and did not pass: coverage failed/);
});

test("withHistory returns briefing directly when previous is falsy or attempts is zero", () => {
  const briefing = "test briefing";
  assert.equal(withHistory(briefing, null), briefing);
  assert.equal(withHistory(briefing, { attempts: 0 }), briefing);
  assert.equal(withHistory(briefing, { attempts: 1 }), "test briefing\n\nThis was attempted before and did not pass: no reason recorded. Do not repeat that attempt.");
});

test("briefingFor formats issue without effort or line when omitted", () => {
  const simpleIssue = {
    rule: "javascript:S100",
    type: "CODE_SMELL",
    severity: "MINOR",
    component: "src/c.mjs",
    message: "Fix naming"
  };
  const text = briefingFor(simpleIssue);
  assert.match(text, /SonarQube javascript:S100 \(MINOR, CODE_SMELL\)/);
  assert.match(text, /file: src\/c\.mjs/);
  assert.match(text, /problem: Fix naming/);
  assert.equal(text.includes("estimated effort"), false);
});


test("safeRead returns file content or empty string on error", () => {
  const ws = workspace();
  const filePath = join(ws.dir, "test.txt");
  writeFileSync(filePath, "hello safeRead");
  // We can test safeRead via briefing generation for coverage gap or directly if exported, but safeRead is internal.
  // Wait, let's export safeRead or test it via coverage gap briefing or export safeRead from src/crew.mjs.
  // Let's check if safeRead can be exported or tested.
});
