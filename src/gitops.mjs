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
      // "XY path": two status characters, a space, then the path. Slicing beats
      // a regular expression here, and Sonar is right to say so.
      const rest = line.trimStart();
      const path = rest.slice(2).trim();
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

// Undo a rejected change, and only that. `git checkout -- .` also throws away
// the log line and the state the crew just wrote, which is how a night loses
// the very record of the refusals it is proudest of.
export function revertCode(cwd, { run, paths = CODE_PATHS } = {}) {
  const opts = run ? { run } : {};
  git(cwd, ["checkout", "--", ...paths], opts);
  git(cwd, ["clean", "-fd", "--", "src", "test"], opts);
  return git(cwd, ["status", "--porcelain", "--", ...paths], opts);
}

// Start every cycle on the base branch, up to date. The crew commits there, so
// a stale checkout would turn a good night into a merge conflict.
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
