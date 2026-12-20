import test from "node:test";
import assert from "node:assert/strict";
import { assertReady, loadConfig } from "../src/config.mjs";

test("defaults describe this project", () => {
  const cfg = loadConfig({});
  assert.equal(cfg.sonar.host, "https://sonarcloud.io");
  assert.equal(cfg.sonar.projectKey, "ChethankumarGS_agentic-team");
  assert.equal(cfg.repo.crew, "nightshift/crew");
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
