// Every write the crew makes goes through here, so the history stays readable
// and nothing lands on the base branch by accident.

import { spawnSync } from "node:child_process";

export function git(cwd, args, { run = spawnSync } = {}) {
  const result = run("git", args, { cwd, encoding: "utf8" });
  return {
    ok: result.status === 0,
    stdout: (result.stdout ?? "").trim(),
    stderr: (result.stderr ?? "").trim(),
    status: result.status
  };
}

export function commitMessage(issue, note = "") {
  if (issue.kind === "dependency") {
    const dep = issue.dependency;
    return [`chore(deps): ${dep.name} ${dep.current} -> ${dep.latest}`, "", note].filter(Boolean).join("\n");
  }
  const where = `${issue.component}${issue.line ? `:${issue.line}` : ""}`;
  const subject = `fix(quality): ${issue.message.replace(/\s+/g, " ").slice(0, 60)}`;
  return [subject, "", `SonarQube ${issue.rule} (${issue.severity}) at ${where}.`, note].filter(Boolean).join("\n");
}

// Pure: porcelain lines start with a two-character status, and a rename has
// both names on the line. Only the path a person would recognise is kept.
export function parsePorcelain(stdout) {
  return String(stdout)
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const match = /^\s*\S{1,2}\s+(.+)$/.exec(line);
      const path = match ? match[1].trim() : "";
      return path.includes(" -> ") ? path.split(" -> ").at(-1) : path;
    })
    .filter(Boolean);
}

export function changedFiles(cwd, { run } = {}) {
  const result = git(cwd, ["status", "--porcelain"], { ...(run ? { run } : {}) });
  return parsePorcelain(result.stdout);
}

// Only the code a fix touches is staged. The log, the state and the scanner's
// scratch files are not part of a code change, and a commit that sweeps them in
// is a commit nobody can read.
export const CODE_PATHS = ["src", "test", "package.json", "package-lock.json"];

export function commitAll(cwd, message, { run, paths = CODE_PATHS } = {}) {
  const opts = run ? { run } : {};
  const staged = git(cwd, ["add", "--", ...paths], opts);
  if (!staged.ok) return staged;
  const dirty = git(cwd, ["diff", "--cached", "--quiet"], opts);
  if (dirty.status === 0) return { ok: false, status: 0, stdout: "", stderr: "nothing to commit" };
  return git(cwd, ["commit", "-m", message], opts);
}

// Start every cycle on the base branch, up to date. The crew commits there, so
// a stale checkout would turn a good night into a merge conflict.
// Undo a rejected change, and only that. `git checkout -- .` also throws away
// the log line and the state the crew just wrote, which is how a night loses
// the very record of the refusals it is proudest of.
export function revertCode(cwd, { run, paths = CODE_PATHS } = {}) {
  const opts = run ? { run } : {};
  git(cwd, ["checkout", "--", ...paths], opts);
  git(cwd, ["clean", "-fd", "--", "src", "test"], opts);
  return git(cwd, ["status", "--porcelain", "--", ...paths], opts);
}

export function prepareBase(cwd, { base }, { run } = {}) {
  const opts = run ? { run } : {};
  git(cwd, ["fetch", "origin"], opts);
  const current = git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"], opts);
  if (current.stdout !== base) git(cwd, ["checkout", base], opts);
  return git(cwd, ["pull", "--rebase", "origin", base], opts);
}

export function ensureCrewBranch(cwd, { base, crew }, { run } = {}) {
  const opts = run ? { run } : {};
  const current = git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"], opts);
  if (current.stdout === crew) return { ok: true, branch: crew };
  const exists = git(cwd, ["rev-parse", "--verify", `refs/heads/${crew}`], opts);
  const checkout = exists.ok
    ? git(cwd, ["checkout", crew], opts)
    : git(cwd, ["checkout", "-b", crew, `origin/${base}`], opts);
  return { ok: checkout.ok, branch: crew, stderr: checkout.stderr };
}

// The ledger: the log, the state and the morning report belong on the base
// branch where a person will look for them, while the code fixes stay on the
// crew branch for review. A throwaway worktree does the copy.
export function syncLedger(cwd, { base, paths, message }, { run } = {}) {
  const opts = run ? { run } : {};
  const worktree = `${cwd}/.night-ledger`;
  const add = git(cwd, ["worktree", "add", "--detach", worktree, `origin/${base}`], opts);
  if (!add.ok) return { ok: false, stderr: add.stderr };
  try {
    const copy = spawnSync("bash", ["-lc", `mkdir -p '${worktree}/runs' '${worktree}/state' && cp -r '${paths.runsDir}/.' '${worktree}/runs/' && cp -r '${paths.stateDir}/.' '${worktree}/state/'`], { encoding: "utf8" });
    if (copy.status !== 0) return { ok: false, stderr: copy.stderr };
    git(worktree, ["add", "-A"], opts);
    const dirty = git(worktree, ["status", "--porcelain"], opts);
    if (dirty.stdout === "") return { ok: true, committed: false };
    const commit = git(worktree, ["commit", "-m", message], opts);
    if (!commit.ok) return { ok: false, stderr: commit.stderr };
    const push = git(worktree, ["push", "origin", `HEAD:${base}`], opts);
    return { ok: push.ok, committed: true, stderr: push.stderr };
  } finally {
    git(cwd, ["worktree", "remove", "--force", worktree], opts);
  }
}
