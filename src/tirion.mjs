// Tirion is the crew's only pair of hands on the code. The agents decide what
// to change; Tirion writes the change. It runs headless, so a fix is just
// another command with a transcript we keep.

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const TIRION_PROVIDER = process.env.TIRION_PROVIDER ?? "google";
export const TIRION_MODEL = process.env.TIRION_MODEL ?? "gemini-3.5-flash-lite";

export function buildTirionArgs({ prompt, access = "workspace", provider = TIRION_PROVIDER, model = TIRION_MODEL }) {
  return [
    "--prompt",
    prompt,
    "--format",
    "jsonl",
    "--access",
    access,
    "--prompt-permission-mode",
    "auto-approve-ask",
    "--build-provider-profile",
    provider,
    "--build-base-model",
    model
  ];
}

// One headless turn. The transcript is written to runs/tirion/ so the demo and
// the log can point at what actually happened, not a summary of it.
export function runTirion({ prompt, cwd, transcriptPath, timeoutMs = 900000, env = process.env, spawnImpl = spawn }) {
  mkdirSync(join(transcriptPath, ".."), { recursive: true });
  return new Promise((resolve) => {
    const child = spawnImpl("tirion", buildTirionArgs({ prompt }), {
      cwd,
      env: { ...env, TIRION_TELEMETRY: "off" },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      writeFileSync(transcriptPath, stdout);
      resolve({ exitCode: code, stdout, stderr, transcriptPath });
    });
  });
}

// Pure: pull the useful facts out of Tirion's JSONL stream so the log reads
// like a person wrote it.
export function summarizeTirion(stdout) {
  const events = [];
  for (const line of String(stdout).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    try {
      events.push(JSON.parse(trimmed));
    } catch {
      // a partial line at the end of a stream is not an error worth stopping for
    }
  }
  const texts = events
    .filter((e) => typeof e.text === "string" && e.text.trim() !== "")
    .map((e) => e.text.trim());
  const toolNames = events
    .filter((e) => typeof e.tool === "string" || typeof e.toolName === "string")
    .map((e) => e.tool ?? e.toolName);
  return {
    eventCount: events.length,
    lastText: texts.at(-1) ?? "",
    tools: [...new Set(toolNames)].slice(0, 12)
  };
}
