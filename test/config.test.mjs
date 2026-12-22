import test from "node:test";
import assert from "node:assert/strict";
import { assertReady, loadConfig } from "../src/config.mjs";

test("defaults describe this project", () => {
  const cfg = loadConfig({});
  assert.equal(cfg.sonar.host, "https://sonarcloud.io");
  assert.equal(cfg.sonar.projectKey, "ChethankumarGS_agentic-team");
  assert.equal(cfg.repo.crew, "main");
  assert.equal(cfg.crew.maxAttemptsPerIssue, 2);
});

test("the environment wins over the defaults", () => {
  const cfg = loadConfig({ SONAR_TOKEN: "t", SONAR_PROJECT_KEY: "other", CREW_MAX_ATTEMPTS: "5", CREW_RUNS_DIR: "/tmp/runs" });
  assert.equal(cfg.sonar.token, "t");
  assert.equal(cfg.sonar.projectKey, "other");
  assert.equal(cfg.crew.maxAttemptsPerIssue, 5);
  assert.equal(cfg.paths.runsDir, "/tmp/runs");
});

test("the crew refuses to run without a sonar token", () => {
  assert.throws(() => assertReady(loadConfig({})), /missing SONAR_TOKEN/);
  assert.equal(assertReady(loadConfig({ SONAR_TOKEN: "t" })).sonar.token, "t");
});

test("loadConfig exercises all configuration fields and env mappings", () => {
  const cfg = loadConfig({
    SONAR_HOST_URL: "https://custom.sonar",
    SONAR_TOKEN: "token123",
    SONAR_ORG: "custom-org",
    SONAR_PROJECT_KEY: "custom-proj",
    GH_OWNER: "custom-owner",
    GH_REPO: "custom-repo",
    GH_BASE_BRANCH: "develop",
    GH_CREW_BRANCH: "feature",
    CREW_MAX_ISSUES: "10",
    CREW_MAX_ATTEMPTS: "3",
    CREW_TEST_TIMEOUT_MS: "10000",
    CREW_TIRION_TIMEOUT_MS: "20000",
    CREW_SCAN_TIMEOUT_MS: "30000",
    CREW_STATE_DIR: "custom-state",
    CREW_RUNS_DIR: "custom-runs"
  });

  assert.equal(cfg.sonar.host, "https://custom.sonar");
  assert.equal(cfg.sonar.token, "token123");
  assert.equal(cfg.sonar.org, "custom-org");
  assert.equal(cfg.sonar.projectKey, "custom-proj");
  assert.equal(cfg.repo.owner, "custom-owner");
  assert.equal(cfg.repo.name, "custom-repo");
  assert.equal(cfg.repo.base, "develop");
  assert.equal(cfg.repo.crew, "feature");
  assert.equal(cfg.crew.maxIssuesPerNight, 10);
  assert.equal(cfg.crew.maxAttemptsPerIssue, 3);
  assert.equal(cfg.crew.testTimeoutMs, 10000);
  assert.equal(cfg.crew.tirionTimeoutMs, 20000);
  assert.equal(cfg.crew.scanTimeoutMs, 30000);
  assert.equal(cfg.paths.stateDir, "custom-state");
  assert.equal(cfg.paths.runsDir, "custom-runs");
});

test("assertReady checks both token and projectKey", () => {
  assert.throws(() => assertReady({ sonar: { token: "", projectKey: "key" } }), /missing SONAR_TOKEN/);
  assert.throws(() => assertReady({ sonar: { token: "token", projectKey: "" } }), /missing SONAR_PROJECT_KEY/);
  assert.throws(() => assertReady({ sonar: { token: "", projectKey: "" } }), /missing SONAR_TOKEN, SONAR_PROJECT_KEY/);
});
