// The gate. This is deliberately not an agent: a crew that can decide its own
// work is green is not a crew you would leave alone at night.

import { spawnSync } from "node:child_process";

export function parseTestOutput(stdout, stderr = "") {
  const text = `${stdout}\n${stderr}`;
  const pass = /^# pass (\d+)/m.exec(text);
  const fail = /^# fail (\d+)/m.exec(text);
  return {
    passed: pass ? Number(pass[1]) : 0,
    failed: fail ? Number(fail[1]) : 0
  };
}

export function runTests({ cwd, timeoutMs = 240000, run = spawnSync }) {
  const result = run("npm", ["test"], { cwd, encoding: "utf8", timeout: timeoutMs });
  const counts = parseTestOutput(result.stdout ?? "", result.stderr ?? "");
  return {
    ok: result.status === 0 && counts.failed === 0,
    exitCode: result.status,
    ...counts,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.slice(-4000)
  };
}

export function runScan({ cwd, token, host, timeoutMs = 600000, run = spawnSync }) {
  const result = run("npx", ["--yes", "@sonar/scan"], {
    cwd,
    encoding: "utf8",
    timeout: timeoutMs,
    env: { ...process.env, SONAR_TOKEN: token, SONAR_HOST_URL: host }
  });
  return {
    ok: result.status === 0,
    exitCode: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.slice(-4000)
  };
}

// Pure: the one decision the night turns on.
export function verdict({ tests, gate }) {
  if (!tests?.ok) return { accepted: false, reason: `tests failed (${tests?.failed ?? "?"} failing)` };
  if (!gate?.ok) return { accepted: false, reason: `quality gate ${gate?.status ?? "not ok"}${gate?.failed?.length ? `: ${gate.failed.join("; ")}` : ""}` };
  return { accepted: true, reason: "tests green, quality gate green" };
}
