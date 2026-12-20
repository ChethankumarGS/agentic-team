import test from "node:test";
import assert from "node:assert/strict";
import { changedFiles, commitAll, commitMessage, ensureCrewBranch, git } from "../src/gitops.mjs";

const issue = { component: "src/a.mjs", line: 9, rule: "javascript:S1481", severity: "MAJOR", message: "Remove this unused variable" };

test("dependency commit message includes note and metadata", () => {
  const depIssue = { kind: "dependency", dependency: { name: "foo", current: "1.0.0", latest: "1.1.0" } };
  const message = commitMessage(depIssue, "Updated foo.");
  assert.equal(message, "chore(deps): foo 1.0.0 -> 1.1.0\nUpdated foo.");
});

test("git command passes stdout, stderr, status and ok", () => {
  const run = () => ({ status: 0, stdout: "  output  ", stderr: "  err  " });
  const result = git(".", ["status"], { run });
  assert.deepEqual(result, { ok: true, stdout: "output", stderr: "err", status: 0 });
});

test("a commit message says what and why", () => {
  const message = commitMessage(issue, "Removed the unused variable.");
  assert.match(message.split("\n")[0], /^fix\(quality\): Remove this unused variable/);
  assert.match(message, /SonarQube javascript:S1481 \(MAJOR\) at src\/a\.mjs:9/);
  assert.match(message, /Removed the unused variable\./);
});

test("changed files are parsed from porcelain", () => {
  const run = () => ({ status: 0, stdout: " M src/a.mjs\n?? runs/x.log\n", stderr: "" });
  assert.deepEqual(changedFiles(".", { run }), ["src/a.mjs", "runs/x.log"]);
});

test("commitAll stages only code, and only commits when something is staged", () => {
  const calls = [];
  const run = (_cmd, args) => {
    calls.push(args.join(" "));
    if (args[0] === "diff") return { status: 1, stdout: "", stderr: "" };
    return { status: 0, stdout: "", stderr: "" };
  };
  assert.equal(commitAll(".", "msg", { run }).ok, true);
  assert.equal(calls[0], "add -- src test package.json package-lock.json");
  assert.equal(calls.at(-1), "commit -m msg");
});

test("an empty change is not a commit", () => {
  const run = (_cmd, args) => {
    if (args[0] === "diff") return { status: 0, stdout: "", stderr: "" };
    return { status: 0, stdout: "", stderr: "" };
  };
  const result = commitAll(".", "msg", { run });
  assert.equal(result.ok, false);
  assert.match(result.stderr, /nothing to commit/);
});

test("the crew checks out its own branch instead of working on main", () => {
  const run = (_cmd, args) => {
    if (args.join(" ") === "rev-parse --abbrev-ref HEAD") return { status: 0, stdout: "main", stderr: "" };
    if (args[0] === "rev-parse") return { status: 1, stdout: "", stderr: "missing" };
    return { status: 0, stdout: "", stderr: "" };
  };
  const result = ensureCrewBranch(".", { base: "main", crew: "nightshift/crew" }, { run });
  assert.equal(result.branch, "nightshift/crew");
  assert.equal(result.ok, true);
});

test("an already checked-out crew branch is left alone", () => {
  const run = () => ({ status: 0, stdout: "nightshift/crew", stderr: "" });
  assert.equal(ensureCrewBranch(".", { base: "main", crew: "nightshift/crew" }, { run }).ok, true);
});

test("git failures are reported, not thrown", () => {
  const run = () => ({ status: 128, stdout: "", stderr: "fatal" });
  const result = git(".", ["status"], { run });
  assert.equal(result.ok, false);
  assert.equal(result.status, 128);
});

import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parsePorcelain, revertCode, syncLedger } from "../src/gitops.mjs";

test("porcelain parsing keeps the path a person would recognise", () => {
  assert.deepEqual(parsePorcelain(" M src/a.mjs\n?? runs/x.log\nR  old.mjs -> new.mjs\n"), ["src/a.mjs", "runs/x.log", "new.mjs"]);
  assert.deepEqual(parsePorcelain(""), []);
});

test("the ledger sync does nothing when nothing changed", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-ledger-"));
  mkdirSync(join(dir, "runs"), { recursive: true });
  mkdirSync(join(dir, "state"), { recursive: true });
  const run = () => ({ status: 0, stdout: "", stderr: "" });
  const result = syncLedger(dir, { base: "main", paths: { runsDir: join(dir, "runs"), stateDir: join(dir, "state") }, message: "ledger" }, { run });
  assert.equal(result.ok, true);
  assert.equal(result.committed, false);
});

test("a failed worktree add is reported", () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-ledger-"));
  mkdirSync(join(dir, "runs"), { recursive: true });
  mkdirSync(join(dir, "state"), { recursive: true });
  const run = () => ({ status: 128, stdout: "", stderr: "worktree exists" });
  const result = syncLedger(dir, { base: "main", paths: { runsDir: join(dir, "runs"), stateDir: join(dir, "state") }, message: "ledger" }, { run });
  assert.equal(result.ok, false);
});

test("a rejected change reverts the code and leaves the ledger alone", () => {
  const calls = [];
  const run = (_cmd, args) => {
    calls.push(args.join(" "));
    return { status: 0, stdout: "", stderr: "" };
  };
  revertCode(".", { run });
  assert.deepEqual(calls, [
    "checkout -- src test package.json package-lock.json",
    "clean -fd -- src test",
    "status --porcelain -- src test package.json package-lock.json"
  ]);
});
