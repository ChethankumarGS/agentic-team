import test from "node:test";
import assert from "node:assert/strict";
import { buildTirionArgs, summarizeTirion } from "../src/tirion.mjs";

test("tirion runs headless and non-interactive", () => {
  const args = buildTirionArgs({ prompt: "fix it" });
  assert.deepEqual(args.slice(0, 2), ["--prompt", "fix it"]);
  assert.ok(args.includes("jsonl"));
  assert.ok(args.includes("auto-approve-ask"));
  assert.ok(args.includes("--build-provider-profile"));
  assert.ok(args.includes("--build-base-model"));
});

test("buildTirionArgs builds expected arguments with custom options", () => {
  const args = buildTirionArgs({ prompt: "hello", access: "full", provider: "anthropic", model: "claude-3" });
  assert.deepEqual(args, [
    "--prompt",
    "hello",
    "--format",
    "jsonl",
    "--access",
    "full",
    "--prompt-permission-mode",
    "auto-approve-ask",
    "--build-provider-profile",
    "anthropic",
    "--build-base-model",
    "claude-3"
  ]);
});

test("the transcript summary keeps the last thing tirion said", () => {
  const stream = [
    JSON.stringify({ type: "start" }),
    JSON.stringify({ type: "tool", tool: "read_file" }),
    JSON.stringify({ text: "Removed the unused variable." }),
    "not json at all",
    JSON.stringify({ text: "Tests still pass." })
  ].join("\n");
  const summary = summarizeTirion(stream);
  assert.equal(summary.eventCount, 4);
  assert.equal(summary.lastText, "Tests still pass.");
  assert.deepEqual(summary.tools, ["read_file"]);
});

test("an empty or broken stream is survivable", () => {
  assert.equal(summarizeTirion("").eventCount, 0);
  assert.equal(summarizeTirion("}{").lastText, "");
});

import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTirion } from "../src/tirion.mjs";

function fakeChild({ out = "", err = "", code = 0 } = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => {};
  setImmediate(() => {
    if (out) child.stdout.emit("data", out);
    if (err) child.stderr.emit("data", err);
    child.emit("close", code);
  });
  return child;
}

test("runTirion keeps the transcript and reports the exit code", async () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-tirion-"));
  const transcriptPath = join(dir, "runs", "tirion", "AY1.jsonl");
  const run = await runTirion({
    prompt: "fix it",
    cwd: dir,
    transcriptPath,
    spawnImpl: () => fakeChild({ out: `${JSON.stringify({ text: "done" })}\n` })
  });
  assert.equal(run.exitCode, 0);
  assert.equal(readFileSync(transcriptPath, "utf8").trim(), JSON.stringify({ text: "done" }));
  assert.equal(summarizeTirion(run.stdout).lastText, "done");
});

test("a failing tirion is reported, not hidden", async () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-tirion-"));
  const run = await runTirion({ prompt: "fix it", cwd: dir, transcriptPath: join(dir, "t.jsonl"), spawnImpl: () => fakeChild({ err: "boom", code: 1 }) });
  assert.equal(run.exitCode, 1);
  assert.match(run.stderr, /boom/);
});

test("runTirion handles timeout and process killing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-tirion-"));
  let killed = false;
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = (signal) => {
    killed = signal;
    child.emit("close", null);
  };
  const run = await runTirion({
    prompt: "timeout test",
    cwd: dir,
    transcriptPath: join(dir, "t.jsonl"),
    timeoutMs: 10,
    spawnImpl: () => child
  });
  assert.equal(killed, "SIGTERM");
  assert.equal(run.exitCode, null);
});

test("runTirion captures stdout and stderr chunks correctly", async () => {
  const dir = mkdtempSync(join(tmpdir(), "crew-tirion-"));
  const run = await runTirion({
    prompt: "chunks test",
    cwd: dir,
    transcriptPath: join(dir, "t.jsonl"),
    spawnImpl: () => {
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => {};
      setImmediate(() => {
        child.stdout.emit("data", Buffer.from("stdout chunk "));
        child.stdout.emit("data", "more stdout");
        child.stderr.emit("data", Buffer.from("stderr chunk"));
        child.emit("close", 0);
      });
      return child;
    }
  });
  assert.equal(run.stdout, "stdout chunk more stdout");
  assert.equal(run.stderr, "stderr chunk");
  assert.equal(run.exitCode, 0);
});
