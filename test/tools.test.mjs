import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCrew } from "../src/crew.mjs";
import { emptyState, issueKey, saveState, readLog } from "../src/state.mjs";
import { ensureLcov, parseLcov } from "../src/coverage.mjs";
import { depBriefing, depIssue, runOutdated } from "../src/deps.mjs";

const cfgFor = (dir) => ({
  sonar: { host: "https://sonarcloud.io", token: "t", projectKey: "p" },
  repo: { owner: "o", name: "r", base: "main", crew: "main" },
  crew: { maxIssuesPerNight: 5, maxAttemptsPerIssue: 2, testTimeoutMs: 1000, tirionTimeoutMs: 1000, scanTimeoutMs: 1000 },
  paths: { runsDir: join(dir, "runs"), stateDir: join(dir, "state") }
});

const lcovFor = (file, hit, found) => {
  const lines = ["SF:" + file];
  for (let i = 1; i <= found; i += 1) lines.push(`DA:${i},${i <= hit ? 1 : 0}`);
  lines.push(`LF:${found}`, `LH:${hit}`, "end_of_record");
  return lines.join("\n");
};

function harness({ issues = [], gate = { ok: true, status: "OK", failed: [] }, lcov = null, outdated = [], tirion = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "crew-tools-"));
  const cfg = cfgFor(dir);
  const state = emptyState();
  if (lcov) {
    mkdirSync(join(dir, "coverage"), { recursive: true });
    writeFileSync(join(dir, "coverage", "lcov.info"), lcov);
  }
  const calls = { tirion: 0, tests: 0, scan: 0 };
  const crew = createCrew({
    cfg,
    state,
    cwd: dir,
    sonar: { issues: async () => issues, gate: async () => gate },
    persist: () => saveState(cfg.paths.stateDir, state),
    ensureLcovImpl: () => (lcov ? join(dir, "coverage", "lcov.info") : null),
    runOutdatedImpl: () => outdated,
    gitRun: (_cmd, args) => {
      const line = args.join(" ");
      if (line === "status --porcelain") return { status: 0, stdout: " M src/a.mjs", stderr: "" };
      if (line === "diff --cached --quiet") return { status: 1, stdout: "", stderr: "" };
      if (line === "rev-parse --short HEAD") return { status: 0, stdout: "abc1234", stderr: "" };
      return { status: 0, stdout: "", stderr: "" };
    },
    runTirionImpl: async ({ transcriptPath }) => {
      calls.tirion += 1;
      if (tirion) return tirion({ transcriptPath });
      return { exitCode: 0, stdout: JSON.stringify({ text: "done" }), transcriptPath };
    },
    runTestsImpl: () => {
      calls.tests += 1;
      return { ok: true, passed: 5, failed: 0 };
    },
    runScanImpl: () => {
      calls.scan += 1;
      return { ok: true };
    }
  });
  const tool = (name) => crew.tools.get(name);
  return { dir, cfg, state, crew, calls, tool };
}

const issue = { key: "k1", rule: "javascript:S1", type: "CODE_SMELL", severity: "MAJOR", component: "p:src/a.mjs", line: 3, message: "m" };

test("scout falls through to a dependency when the issue queue is empty", async () => {
  const h = harness({ issues: [], outdated: [{ name: "left-pad", current: "1.0.0", latest: "1.0.1" }] });
  const result = await h.tool("scout_next_issue").execute({});
  assert.equal(result.chore, "dependency");
  assert.equal(result.issue.kind, "dependency");
  assert.match(result.briefing, /left-pad/);
  assert.equal(h.state.inflight.issue.key, "dep:left-pad@1.0.1");
});

test("scout falls through to the least-tested file when there is no dependency either", async () => {
  const lcov = lcovFor("src/a.mjs", 2, 10);
  const h = harness({ issues: [], lcov });
  const result = await h.tool("scout_next_issue").execute({});
  assert.equal(result.chore, "coverage");
  assert.equal(result.issue.component, "src/a.mjs");
  assert.match(result.briefing, /Coverage gap/);
});

test("scout says there is nothing to do instead of inventing a job", async () => {
  const h = harness({ issues: [] });
  const result = await h.tool("scout_next_issue").execute({});
  assert.equal(result.found, false);
  assert.equal(h.state.inflight, null);
});

test("the fix tool does nothing when nothing is in flight", async () => {
  const h = harness();
  const result = await h.tool("apply_fix").execute({ brief: "x" });
  assert.equal(result.changed, false);
  assert.equal(h.calls.tirion, 0);
});

test("the fix tool runs tirion, reads the change and commits it", async () => {
  const h = harness({ issues: [issue] });
  await h.tool("scout_next_issue").execute({});
  const result = await h.tool("apply_fix").execute({ brief: "fix it" });
  assert.equal(result.changed, true);
  assert.deepEqual(result.files, ["src/a.mjs"]);
  assert.equal(h.calls.tirion, 1);
});

test("verify refuses to run when nothing is in flight", async () => {
  const h = harness();
  const result = await h.tool("verify_fix").execute({});
  assert.equal(result.accepted, false);
  assert.match(result.reason, /nothing in flight/);
});

test("verify stops before the scan when the tests fail", async () => {
  const h = harness({ issues: [issue] });
  await h.tool("scout_next_issue").execute({});
  h.crew.tools.get("verify_fix");
  const crew = createCrew({
    cfg: h.cfg,
    state: h.state,
    cwd: h.dir,
    sonar: { issues: async () => [issue], gate: async () => ({ ok: true }) },
    persist: () => {},
    runTirionImpl: async () => ({ exitCode: 0, stdout: "" }),
    runTestsImpl: () => ({ ok: false, passed: 1, failed: 2 }),
    runScanImpl: () => {
      throw new Error("scan must not run");
    },
    gitRun: () => ({ status: 0, stdout: "", stderr: "" })
  });
  const result = await crew.tools.get("verify_fix").execute({});
  assert.equal(result.accepted, false);
  assert.match(result.reason, /tests failed/);
});

test("record writes an idle line when the queue is empty", async () => {
  const h = harness();
  const result = await h.tool("record_outcome").execute({ note: "" });
  assert.equal(result.recorded, false);
  assert.match(readLog(h.cfg.paths.runsDir)[0], /idle: no safe issue left/);
});

test("a coverage fix that does not move the file's number is refused", async () => {
  const lcov = lcovFor("src/a.mjs", 2, 10);
  const h = harness({ issues: [], lcov, gate: { ok: true, status: "OK", failed: [] } });
  await h.tool("scout_next_issue").execute({});
  const result = await h.tool("verify_fix").execute({});
  assert.equal(result.accepted, false);
  assert.match(result.reason, /src\/a\.mjs stayed at 20%/);
});

test("a coverage fix that does move the number is accepted and named in the log", async () => {
  const lcov = lcovFor("src/a.mjs", 2, 10);
  const h = harness({ issues: [], lcov });
  await h.tool("scout_next_issue").execute({});
  // the fix improved the file
  writeFileSync(join(h.dir, "coverage", "lcov.info"), lcovFor("src/a.mjs", 6, 10));
  const result = await h.tool("verify_fix").execute({});
  assert.equal(result.accepted, true);
  assert.match(result.reason, /20% -> 60%/);
  const recorded = await h.tool("record_outcome").execute({ note: "wrote tests" });
  assert.equal(recorded.status, "fixed");
  assert.match(readLog(h.cfg.paths.runsDir)[0], /20% -> 60%/);
});

test("ensureLcov makes a report when the checkout has none", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-lcov-"));
  const created = ensureLcov(dir, {
    run: () => {
      mkdirSync(join(dir, "coverage"), { recursive: true });
      writeFileSync(join(dir, "coverage", "lcov.info"), lcovFor("src/a.mjs", 1, 1));
      return { status: 0 };
    }
  });
  assert.equal(existsSync(created), true);
  assert.equal(parseLcov("SF:src/a.mjs\nDA:1,1\nend_of_record\n")[0].hit, 1);
});

test("outdated output with nothing in it is an empty queue", () => {
  assert.deepEqual(runOutdated(".", { run: () => ({ status: 0, stdout: "{}" }) }), []);
});

test("a dependency brief says exactly what to install and how to verify", () => {
  const dep = { name: "left-pad", current: "1.0.0", latest: "1.0.1" };
  assert.match(depBriefing(dep), /npm install left-pad@1\.0\.1/);
  assert.equal(depIssue(dep).dependency.name, "left-pad");
});
