import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendLog, attemptsFor, emptyState, handledKeys, issueKey, loadState, markIssue, readLog, saveState } from "../src/state.mjs";

const issue = { component: "src/a.mjs", line: 12, rule: "javascript:S1234" };

test("state starts empty and survives a round trip", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-state-"));
  const fresh = loadState(dir);
  assert.equal(fresh.cycles, 0);
  assert.deepEqual(fresh.issues, {});
  fresh.cycles = 3;
  markIssue(fresh, issue, "fixed", "tests green");
  saveState(dir, fresh);
  const again = loadState(dir);
  assert.equal(again.cycles, 3);
  assert.equal(again.issues[issueKey(issue)].status, "fixed");
});

test("a corrupt state file does not lose the night", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-state-"));
  writeFileSync(join(dir, "night.json"), "{not json");
  assert.deepEqual(loadState(dir).issues, {});
});

test("a state from another version starts clean", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-state-"));
  saveState(dir, { ...emptyState(), version: 0 });
  assert.equal(loadState(dir).version, 1);
});

test("attempts are counted and handled keys exclude live work", () => {
  const state = emptyState();
  markIssue(state, issue, "failed", "gate red");
  markIssue(state, issue, "failed", "gate red again");
  assert.equal(attemptsFor(state, issue), 2);
  assert.equal(handledKeys(state).has(issueKey(issue)), false);
  markIssue(state, issue, "fixed", "green");
  assert.equal(handledKeys(state).has(issueKey(issue)), true);
});

test("the log is timestamped and readable", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-runs-"));
  appendLog(dir, "fixed javascript:S1234 src/a.mjs:12", new Date("2026-12-21T02:14:00Z"));
  const lines = readLog(dir);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^2026-12-21 02:14:00Z fixed javascript:S1234/);
});

test("a coverage gap keeps one key even when its line moves", () => {
  const first = issueKey({ kind: "coverage", key: "cov:src/a.mjs", component: "src/a.mjs", line: 31, rule: "coverage" });
  const later = issueKey({ kind: "coverage", key: "cov:src/a.mjs", component: "src/a.mjs", line: 44, rule: "coverage" });
  assert.equal(first, "cov:src/a.mjs");
  assert.equal(first, later);
});
