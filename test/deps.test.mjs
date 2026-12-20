import test from "node:test";
import assert from "node:assert/strict";
import { depBriefing, depIssue, majorOf, parseOutdated, pickDependency, runOutdated } from "../src/deps.mjs";

const outdated = (over = {}) => ({ name: "lodash", current: "4.17.20", wanted: "4.17.21", latest: "4.17.21", ...over });

test("outdated output is read even when npm exits non-zero", () => {
  const run = () => ({ status: 1, stdout: JSON.stringify({ lodash: { current: "4.17.20", wanted: "4.17.21", latest: "4.17.21" } }), stderr: "" });
  assert.deepEqual(runOutdated(".", { run }), [outdated()]);
});

test("broken output is an empty list, not a crash", () => {
  assert.deepEqual(parseOutdated("not json"), []);
  assert.deepEqual(parseOutdated(""), []);
});

test("only same-major updates are safe at night", () => {
  const list = [outdated(), outdated({ name: "express", current: "4.18.2", latest: "5.0.0" }), outdated({ name: "left-pad", current: "1.0.0", latest: "1.0.1" })];
  assert.deepEqual(pickDependency(list).map((d) => d.name), ["left-pad"]);
  assert.equal(majorOf("4.17.21"), 4);
  assert.equal(majorOf(null), null);
});

test("the framework and the night's own tooling are hands off", () => {
  const list = [outdated({ name: "@future-agi/omega-core" }), outdated({ name: "c8" }), outdated({ name: "@sonar/scan" })];
  assert.deepEqual(pickDependency(list), []);
});

test("a dependency already tried is not offered again", () => {
  const handled = new Set(["lodash@4.17.21"]);
  assert.deepEqual(pickDependency([outdated()], { handled }), []);
});

test("a dependency becomes an issue the rest of the crew understands", () => {
  const issue = depIssue(outdated());
  assert.equal(issue.kind, "dependency");
  assert.equal(issue.key, "dep:lodash@4.17.21");
  assert.match(issue.message, /Update lodash 4.17.20 -> 4.17.21/);
  assert.match(depBriefing(outdated()), /npm install lodash@4\.17\.21/);
  assert.match(depBriefing(outdated()), /npm test/);
});
