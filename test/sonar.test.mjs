import test from "node:test";
import assert from "node:assert/strict";
import { SonarClient, buildIssuesUrl, gateSummary, gateUrl, normalizeIssue, pickSafeIssues, severityRank } from "../src/sonar.mjs";

const raw = (over = {}) => ({
  key: "k1",
  rule: "javascript:S1481",
  type: "CODE_SMELL",
  severity: "MAJOR",
  component: "ChethankumarGS_agentic-team:src/a.mjs",
  line: 4,
  message: "Remove this unused variable",
  ...over
});

test("issue url asks for unresolved code smells on the project", () => {
  const url = new URL(buildIssuesUrl({ host: "https://sonarcloud.io", projectKey: "p" }));
  assert.equal(url.pathname, "/api/issues/search");
  assert.equal(url.searchParams.get("componentKeys"), "p");
  assert.equal(url.searchParams.get("types"), "CODE_SMELL");
  assert.equal(url.searchParams.get("resolved"), "false");
});

test("gate url carries the branch when there is one", () => {
  assert.match(gateUrl({ host: "https://sonarcloud.io", projectKey: "p", branch: "nightshift/crew" }), /branch=nightshift%2Fcrew/);
  assert.doesNotMatch(gateUrl({ host: "https://sonarcloud.io", projectKey: "p" }), /branch=/);
});

test("only safe issues in our own source are picked, worst first", () => {
  const issues = [
    normalizeIssue(raw({ key: "a", severity: "MINOR", component: "x:src/b.mjs" })),
    normalizeIssue(raw({ key: "b", severity: "CRITICAL", component: "x:src/c.mjs" })),
    normalizeIssue(raw({ key: "c", type: "VULNERABILITY" })),
    normalizeIssue(raw({ key: "d", component: "x:test/d.test.mjs" })),
    normalizeIssue(raw({ key: "e", rule: "java:S1135" }))
  ];
  const picked = pickSafeIssues(issues, { limit: 5 });
  assert.deepEqual(picked.map((i) => i.key), ["b", "a"]);
});

test("handled issues are not offered twice", () => {
  const issue = normalizeIssue(raw());
  const handled = new Set(["ChethankumarGS_agentic-team:src/a.mjs:4:javascript:S1481"]);
  assert.equal(pickSafeIssues([issue], { handled }).length, 0);
});

test("severity ranking is stable", () => {
  assert.ok(severityRank("BLOCKER") > severityRank("CRITICAL"));
  assert.equal(severityRank("unknown"), 0);
});

test("gate summary names the conditions that failed", () => {
  assert.equal(gateSummary(null).ok, false);
  const red = gateSummary({ status: "ERROR", conditions: [{ status: "OK" }, { status: "ERROR", metric: "new_coverage", actualValue: "61.2", errorThreshold: "80" }] });
  assert.equal(red.ok, false);
  assert.match(red.failed[0], /new_coverage/);
  assert.equal(gateSummary({ status: "OK", conditions: [] }).ok, true);
});

test("the client sends the token and maps the response", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers.Authorization });
    if (String(url).includes("issues")) return { ok: true, json: async () => ({ issues: [raw()] }) };
    return { ok: true, json: async () => ({ projectStatus: { status: "OK", conditions: [] } }) };
  };
  const client = new SonarClient({ host: "https://sonarcloud.io", token: "t", projectKey: "p", fetchImpl });
  const issues = await client.issues();
  assert.equal(issues[0].rule, "javascript:S1481");
  assert.equal((await client.gate("main")).ok, true);
  assert.equal(calls[0].auth, "Bearer t");
});

test("a failing sonar call is an error, not an empty queue", async () => {
  const client = new SonarClient({ host: "https://sonarcloud.io", token: "t", projectKey: "p", fetchImpl: async () => ({ ok: false, status: 401, text: async () => "unauthorized" }) });
  await assert.rejects(() => client.issues(), /sonar 401/);
});
