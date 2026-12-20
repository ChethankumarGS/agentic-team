import test from "node:test";
import assert from "node:assert/strict";
import { parseTestOutput, runScan, runTests, verdict } from "../src/verify.mjs";

test("test counts are read from the runner's own output", () => {
  assert.deepEqual(parseTestOutput("# pass 12\n# fail 1\n"), { passed: 12, failed: 1 });
  assert.deepEqual(parseTestOutput(""), { passed: 0, failed: 0 });
});

test("runTests reports a real failure", () => {
  const run = () => ({ status: 1, stdout: "# pass 3\n# fail 2\n", stderr: "" });
  const result = runTests({ cwd: ".", run });
  assert.equal(result.ok, false);
  assert.equal(result.failed, 2);
});

test("runTests passes when the runner exits zero with no failures", () => {
  const run = () => ({ status: 0, stdout: "# pass 9\n# fail 0\n", stderr: "" });
  assert.equal(runTests({ cwd: ".", run }).ok, true);
});

test("the scan gets the token from the environment it is handed", () => {
  let seen;
  const run = (_cmd, _args, opts) => {
    seen = opts.env;
    return { status: 0, stdout: "analysis ok", stderr: "" };
  };
  const result = runScan({ cwd: ".", token: "sqa_x", host: "https://sonarcloud.io", run });
  assert.equal(result.ok, true);
  assert.equal(seen.SONAR_TOKEN, "sqa_x");
});

test("the verdict is strict: both gates or nothing", () => {
  assert.equal(verdict({ tests: { ok: true }, gate: { ok: true } }).accepted, true);
  assert.match(verdict({ tests: { ok: false, failed: 2 }, gate: { ok: true } }).reason, /tests failed \(2 failing\)/);
  assert.match(verdict({ tests: { ok: true }, gate: { ok: false, status: "ERROR", failed: ["new_coverage"] } }).reason, /quality gate ERROR: new_coverage/);
  assert.equal(verdict({ tests: { ok: true }, gate: undefined }).accepted, false);
});
