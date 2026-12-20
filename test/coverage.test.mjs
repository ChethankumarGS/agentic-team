import test from "node:test";
import assert from "node:assert/strict";
import { gapBriefing, gapIssue, parseLcov, pickCoverageGap, totalCoverage, uncoveredSnippets } from "../src/coverage.mjs";

const lcov = [
  "SF:src/a.mjs",
  "DA:1,1",
  "DA:2,0",
  "DA:3,0",
  "DA:4,0",
  "LF:4",
  "LH:1",
  "end_of_record",
  "SF:src/b.mjs",
  "DA:1,1",
  "DA:2,1",
  "LF:2",
  "LH:2",
  "end_of_record",
  "SF:test/a.test.mjs",
  "DA:1,0",
  "LF:1",
  "LH:0",
  "end_of_record"
].join("\n");

test("lcov is read into per-file line counts", () => {
  const files = parseLcov(lcov);
  assert.equal(files.length, 3);
  assert.deepEqual(files[0].uncovered, [2, 3, 4]);
  assert.equal(files[0].ratio, 0.25);
});

test("total coverage is lines hit over lines found", () => {
  assert.equal(totalCoverage(parseLcov(lcov)).toFixed(2), "0.43");
  assert.equal(totalCoverage([]), 0);
});

test("the worst-tested source file is picked, and tests are ignored", () => {
  const [gap] = pickCoverageGap(parseLcov(lcov));
  assert.equal(gap.file, "src/a.mjs");
  assert.deepEqual(pickCoverageGap(parseLcov(lcov), { handled: new Set(["cov:src/a.mjs"]) }), []);
  assert.deepEqual(pickCoverageGap(parseLcov(lcov), { minUncovered: 10 }), []);
});

test("a gap becomes an issue and a brief that keeps the crew out of src", () => {
  const issue = gapIssue(pickCoverageGap(parseLcov(lcov))[0]);
  assert.equal(issue.kind, "coverage");
  assert.equal(issue.key, "cov:src/a.mjs");
  const brief = gapBriefing(pickCoverageGap(parseLcov(lcov))[0]);
  assert.match(brief, /untested lines: 2, 3, 4/);
  assert.match(brief, /change nothing under src\//);
});

test("the brief shows the lines nobody has run", () => {
  const source = ["export function a() {", "  return 1;", "}", "export function b() {", "  return 2;", "}"].join("\n");
  const gap = { file: "src/a.mjs", hit: 1, found: 6, ratio: 0.16, uncovered: [4, 5, 6] };
  const brief = gapBriefing(gap, source);
  assert.match(brief, /never executed:/);
  assert.match(brief, /4: export function b\(\) \{/);
  assert.deepEqual(uncoveredSnippets(source, gap).length, 3);
  assert.deepEqual(uncoveredSnippets("", gap), []);
});
