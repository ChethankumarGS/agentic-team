#!/usr/bin/env node
// A refusal you can film in fifteen seconds, with no API keys and no network.
//
// The crew's last act in every cycle is the gate in src/verify.mjs. This script
// breaks one line of real code on purpose, runs the real gate over the real
// tests, and shows it saying no. Then it puts the file back. Nothing is
// committed, nothing is pushed, and the log is not touched.

import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { runTests, verdict } from "../src/verify.mjs";

const target = "src/coverage.mjs";
const real = "return found === 0 ? 0 : hit / found;";
const broken = "return found === 0 ? 0 : hit / (found + 1);";

const before = spawnSync("git", ["status", "--porcelain", "--untracked-files=no", "--", "src"], { encoding: "utf8" }).stdout.trim();
if (before !== "") {
  console.error("src is already modified; commit or stash that first, then run this again:");
  console.error(before);
  process.exit(1);
}

const original = readFileSync(target, "utf8");
if (!original.includes(real)) {
  console.error(`${target} does not contain the line this demo breaks; the file has changed.`);
  process.exit(1);
}

console.log("The crew's last step of every cycle is the gate. Watch it say no.\n");

try {
  writeFileSync(target, original.replace(real, broken));
  console.log(`1. a change lands in ${target}: totalCoverage divides by the wrong number.`);
  console.log("   on a real night this is what Tirion hands back after a fix.\n");

  const tests = runTests({ cwd: process.cwd() });
  const decision = verdict({ tests });

  console.log(`2. npm test: ${tests.passed} passed, ${tests.failed} failed.`);
  console.log(`3. the gate: ${decision.accepted ? "ACCEPTED" : "REFUSED"} - ${decision.reason}.\n`);
  console.log(`   the line the crew would write in runs/night-shift.log:`);
  console.log(`   failed tests ${target} - ${decision.reason}`);
} finally {
  writeFileSync(target, original);
}

const after = spawnSync("git", ["status", "--porcelain", "--untracked-files=no", "--", "src"], { encoding: "utf8" }).stdout.trim();
const last = spawnSync("git", ["log", "-1", "--format=%h %s"], { encoding: "utf8" }).stdout.trim();

console.log("\n4. the change is put back. tree clean: " + (after === "" ? "yes" : "NO"));
console.log(`   nothing was committed: the last commit is still ${last}`);
console.log("\nThat is the whole design: an agent may propose, but the tests and the");
console.log("quality gate decide, and a refusal is written down instead of hidden.");
