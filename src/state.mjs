// The crew's memory between runs. One JSON file, written atomically, committed
// back to the repo by the workflow, so a restarted process knows exactly which
// issues are done and which one was in flight.

import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const STATE_VERSION = 1;

export function emptyState(now = new Date().toISOString()) {
  return {
    version: STATE_VERSION,
    startedAt: now,
    cycles: 0,
    issues: {},
    flaky: {},
    inflight: null,
    lastCycleAt: null
  };
}

export function statePath(dir) {
  return join(dir, "night.json");
}

export function loadState(dir, now = new Date().toISOString()) {
  const file = statePath(dir);
  if (!existsSync(file)) return emptyState(now);
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (parsed.version !== STATE_VERSION) return emptyState(now);
    return { ...emptyState(now), ...parsed };
  } catch {
    // A half-written file is not a reason to lose the night: start clean and
    // let the log say so.
    return emptyState(now);
  }
}

export function saveState(dir, state) {
  mkdirSync(dir, { recursive: true });
  const file = statePath(dir);
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(tmp, file);
}

export function issueKey(issue) {
  // A dependency update has no file and line, and a coverage gap moves as soon
  // as somebody writes a test, so both bring their own stable key. Without it
  // the crew would keep retrying the same file under a new key all night.
  if (issue.kind === "dependency" || issue.kind === "coverage") return issue.key;
  return `${issue.component}:${issue.line ?? 0}:${issue.rule}`;
}

export function markIssue(state, issue, status, note = "") {
  const key = issueKey(issue);
  const previous = state.issues[key] ?? { attempts: 0 };
  state.issues[key] = {
    ...previous,
    status,
    note,
    attempts: previous.attempts + 1,
    updatedAt: new Date().toISOString()
  };
  return state;
}

export function handledKeys(state) {
  return new Set(
    Object.entries(state.issues)
      .filter(([, value]) => value.status === "fixed" || value.status === "skipped" || value.status === "exhausted")
      .map(([key]) => key)
  );
}

export function attemptsFor(state, issue) {
  return state.issues[issueKey(issue)]?.attempts ?? 0;
}

export function logPath(runsDir) {
  return join(runsDir, "night-shift.log");
}

export function appendLog(runsDir, line, at = new Date()) {
  mkdirSync(runsDir, { recursive: true });
  const stamp = at.toISOString().replace("T", " ").slice(0, 19);
  appendFileSync(logPath(runsDir), `${stamp}Z ${line}\n`);
}

export function readLog(runsDir) {
  const file = logPath(runsDir);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split("\n").filter(Boolean);
}
