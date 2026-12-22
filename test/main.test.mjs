import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderMorningReport, runCycle } from "../src/main.mjs";
import { emptyState, markIssue } from "../src/state.mjs";
import { scriptedModel } from "@future-agi/omega-core/testing";

const issue = { component: "src/a.mjs", line: 3, rule: "javascript:S1481" };

test("the morning report is short, ordered and honest", () => {
  const state = emptyState("2026-12-21T00:30:00Z");
  state.cycles = 4;
  markIssue(state, issue, "fixed", "tests green, quality gate green");
  markIssue(state, { ...issue, line: 9 }, "exhausted", "gave up after 2 attempts: tests failed");
  const text = renderMorningReport(state, ["02:14 fixed javascript:S1481 src/a.mjs:3"], new Date("2026-12-21T06:30:00Z"));
  assert.match(text, /# Morning report/);
  assert.match(text, /6.0 hours on shift/);
  assert.match(text, /1 SonarQube issue fixed/);
  assert.match(text, /What needs you/);
  assert.match(text, /could not be fixed safely/);
  assert.match(text, /02:14 fixed javascript:S1481/);
});

test("a clean night says so", () => {
  const text = renderMorningReport(emptyState(), [], new Date());
  assert.match(text, /No SonarQube issue was fixed and accepted/);
  assert.match(text, /Nothing. The queue is clean./);
});

test("a cycle with no issues left idles instead of inventing work", async () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-idle-"));
  const cfg = {
    sonar: { host: "https://sonarcloud.io", token: "t", projectKey: "p" },
    repo: { owner: "o", name: "r", base: "main", crew: "nightshift/crew" },
    crew: { maxIssuesPerNight: 5, maxAttemptsPerIssue: 2, testTimeoutMs: 1000, tirionTimeoutMs: 1000, scanTimeoutMs: 1000 },
    paths: { runsDir: join(dir, "runs"), stateDir: join(dir, "state") }
  };
  const model = scriptedModel({ id: "scripted", turns: [() => ({ content: "brief" }), () => ({ content: "line" })] });
  const result = await runCycle({
    cfg,
    cwd: dir,
    model,
    prepare: false,
    sonar: { issues: async () => [], gate: async () => ({ ok: true, status: "OK", failed: [] }) }
  });
  assert.equal(result.status, "succeeded");
  const log = readFileSync(join(dir, "runs", "night-shift.log"), "utf8");
  assert.match(log, /idle: no safe issue left in the queue/);
  assert.equal(existsSync(join(dir, "state", "night.json")), true);
});
