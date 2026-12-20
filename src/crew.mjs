// The night crew. One workflow run is one job: read an issue, plan it, hand it
// to Tirion, verify it with tests and the SonarQube quality gate, then record
// what really happened. Every step is checkpointed, so a killed process picks
// up at the next un-finished step instead of starting the night again.

import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep
} from "@future-agi/omega-core";
import { commitAll, commitMessage, changedFiles, git } from "./gitops.mjs";
import { runTirion, summarizeTirion } from "./tirion.mjs";
import { runScan, runTests, verdict } from "./verify.mjs";
import { appendLog, issueKey, markIssue } from "./state.mjs";
import { pickSafeIssues } from "./sonar.mjs";

export function briefingFor(issue) {
  return [
    `SonarQube ${issue.rule} (${issue.severity}, ${issue.type})`,
    `file: ${issue.component}${issue.line ? `:${issue.line}` : ""}`,
    `problem: ${issue.message}`,
    issue.effort ? `estimated effort: ${issue.effort}` : null
  ]
    .filter(Boolean)
    .join("\n");
}

// Everything a step needs, injected. Tests replace these with fakes, which is
// how the whole night can be rehearsed without touching a real repo.
export function createCrew({
  cfg,
  state,
  sonar,
  cwd,
  runTirionImpl = runTirion,
  runTestsImpl = runTests,
  runScanImpl = runScan,
  gitRun,
  persist = () => {},
  clock = () => new Date()
}) {
  const gitOpts = gitRun ? { run: gitRun } : {};
  const log = (line) => appendLog(cfg.paths.runsDir, line, clock());

  const scout = tool({
    name: "scout_next_issue",
    description: "Read the open SonarQube issues and choose the next safe one to fix.",
    inputSchema: {},
    execute: async () => {
      const issues = await sonar.issues({ limit: 100 });
      const handled = new Set(
        Object.entries(state.issues)
          .filter(([, v]) => ["fixed", "skipped", "exhausted"].includes(v.status))
          .map(([k]) => k)
      );
      const [issue] = pickSafeIssues(issues, { handled, limit: 1 });
      if (!issue) {
        state.inflight = null;
        return { found: false, openIssues: issues.length };
      }
      state.inflight = { issue, startedAt: clock().toISOString() };
      persist();
      return { found: true, issue, briefing: briefingFor(issue), openIssues: issues.length };
    }
  });

  const fix = tool({
    name: "apply_fix",
    description: "Hand the brief to Tirion, which edits the code, then commit what changed.",
    inputSchema: { brief: "string" },
    execute: async ({ brief }) => {
      const issue = state.inflight?.issue;
      if (!issue) return { changed: false, reason: "nothing in flight" };
      const transcriptPath = `${cfg.paths.runsDir}/tirion/${issue.key}.jsonl`;
      const started = clock();
      const run = await runTirionImpl({
        prompt: brief,
        cwd,
        transcriptPath,
        timeoutMs: cfg.crew.tirionTimeoutMs
      });
      const summary = summarizeTirion(run.stdout ?? "");
      const files = changedFiles(cwd, gitOpts);
      return {
        changed: files.length > 0,
        files,
        exitCode: run.exitCode,
        tirionEvents: summary.eventCount,
        tirionTools: summary.tools,
        seconds: Math.round((clock() - started) / 1000),
        transcriptPath
      };
    }
  });

  const check = tool({
    name: "verify_fix",
    description: "Run the tests and the SonarQube scan, then read the quality gate.",
    inputSchema: {},
    execute: async () => {
      const issue = state.inflight?.issue;
      if (!issue) return { accepted: false, reason: "nothing in flight" };
      const tests = runTestsImpl({ cwd, timeoutMs: cfg.crew.testTimeoutMs });
      let gate = { ok: false, status: "not run" };
      let scan = { ok: false, skipped: true };
      if (tests.ok) {
        scan = runScanImpl({ cwd, token: cfg.sonar.token, host: cfg.sonar.host, timeoutMs: cfg.crew.scanTimeoutMs });
        if (scan.ok) gate = await sonar.gate();
      }
      const decision = verdict({ tests, gate });
      state.lastVerdict = decision;
      persist();
      return {
        accepted: decision.accepted,
        reason: decision.reason,
        tests: { ok: tests.ok, passed: tests.passed, failed: tests.failed },
        scan: { ok: scan.ok, skipped: Boolean(scan.skipped) },
        gate
      };
    }
  });

  const record = tool({
    name: "record_outcome",
    description: "Write the log line, update the crew's state, and push the night's work.",
    inputSchema: { note: "string" },
    execute: async ({ note }) => {
      const issue = state.inflight?.issue;
      if (!issue) {
        log("idle: no safe issue left in the queue, swept again");
        state.cycles += 1;
        state.lastCycleAt = clock().toISOString();
        persist();
        return { recorded: false };
      }
      const last = state.lastVerdict ?? { accepted: false, reason: "no verification ran" };
      const status = last.accepted ? "fixed" : "failed";
      markIssue(state, issue, status, last.reason);
      const attempts = state.issues[issueKey(issue)].attempts;
      if (!last.accepted && attempts >= cfg.crew.maxAttemptsPerIssue) {
        markIssue(state, issue, "exhausted", `gave up after ${attempts} attempts: ${last.reason}`);
      }
      const line = (note || "").trim().replace(/\s+/g, " ").slice(0, 140) || status;
      // The verdict goes in the log first and the agent's words after it, so a
      // cheerful sentence from the model can never hide a red gate.
      log(`${status} ${issue.rule} ${issue.component}:${issue.line ?? 0} - ${last.reason}; ${line}`);
      if (last.accepted) {
        // Only now, with both gates green, does the change become a commit.
        const made = commitAll(cwd, commitMessage(issue, line), gitOpts);
        if (!made.ok) log(`commit failed: ${made.stderr.slice(0, 120)}`);
        else {
          const push = git(cwd, ["push", "origin", `HEAD:${cfg.repo.base}`], gitOpts);
          if (!push.ok) log(`push failed: ${push.stderr.slice(0, 120)}`);
        }
      } else {
        // A rejected change is reverted, not left lying on the branch for the
        // next cycle to trip over.
        const revert = git(cwd, ["checkout", "--", "."], gitOpts);
        git(cwd, ["clean", "-fd", "src", "test"], gitOpts);
        if (!revert.ok) log(`revert failed: ${revert.stderr.slice(0, 120)}`);
      }
      state.inflight = null;
      state.lastVerdict = null;
      state.cycles += 1;
      state.lastCycleAt = clock().toISOString();
      persist();
      return { recorded: true, status, attempts, line };
    }
  });

  const tools = new ToolRegistry();
  for (const definition of [scout, fix, check, record]) tools.register(definition);
  return { tools };
}

export function crewWorkflow(specs) {
  return defineWorkflow({
    id: "night-shift-crew",
    name: "Night shift crew",
    steps: [
      inputStep(),
      toolStep("scout", "scout_next_issue", {}),
      agentStep("brief", specs.planner, {
        input: "Issue to fix:\n{{nodes.scout.content.briefing}}\n\nWrite the brief for the coding agent."
      }),
      toolStep("fix", "apply_fix", { arguments: { brief: "{{nodes.brief.content}}" } }),
      toolStep("verify", "verify_fix", {}),
      agentStep("note", specs.scribe, {
        input:
          "Facts of the job just finished:\n" +
          "issue: {{nodes.scout.content.briefing}}\n" +
          "fixer: changed={{nodes.fix.content.changed}} files={{nodes.fix.content.files}} commit={{nodes.fix.content.commit}}\n" +
          "verification: accepted={{nodes.verify.content.accepted}} reason={{nodes.verify.content.reason}}\n" +
          "Write the one log line."
      }),
      toolStep("record", "record_outcome", { arguments: { note: "{{nodes.note.content}}" } }),
      outputStep("result", { inputFrom: "nodes.record.content" })
    ]
  }).workflow;
}

export function createRunner({ model, tools, onEvent, specs }) {
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  return new AgentWorkflowRunner({ runtime, agents: [specs.planner, specs.scribe], ...(onEvent ? { onEvent } : {}) });
}
