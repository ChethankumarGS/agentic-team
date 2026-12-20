import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
// The crew's third chore, for when the issue queue and the dependency list are
// both clean: raise the coverage of the code that is least tested. There is
// always a least-tested file, so the night always has something real to do.

// Pure: lcov is a plain block format, and the crew only needs the per-file
// line counts and which lines nobody ran.
export function parseLcov(text) {
  const files = [];
  let current = null;
  for (const line of String(text).split("\n")) {
    if (line.startsWith("SF:")) {
      current = { file: line.slice(3).trim(), found: 0, hit: 0, uncovered: [] };
      files.push(current);
    } else if (current && line.startsWith("DA:")) {
      const [lineNo, count] = line.slice(3).split(",");
      current.found += 1;
      if (Number(count) > 0) current.hit += 1;
      else current.uncovered.push(Number(lineNo));
    } else if (current && line.startsWith("LF:")) {
      current.found = Number(line.slice(3));
    } else if (current && line.startsWith("LH:")) {
      current.hit = Number(line.slice(3));
    }
  }
  return files
    .filter((entry) => entry.found > 0)
    .map((entry) => ({ ...entry, ratio: entry.hit / entry.found }));
}

export function totalCoverage(files) {
  const found = files.reduce((sum, entry) => sum + entry.found, 0);
  const hit = files.reduce((sum, entry) => sum + entry.hit, 0);
  return found === 0 ? 0 : hit / found;
}

// Pure: the file with the most uncovered lines, never one the crew has already
// been round with tonight.
export function pickCoverageGap(files, { handled = new Set(), limit = 1, minUncovered = 3, ignore = [/node_modules/, /^test\//] } = {}) {
  return files
    .filter((entry) => entry.uncovered.length >= minUncovered)
    .filter((entry) => !ignore.some((pattern) => pattern.test(entry.file)))
    .filter((entry) => !handled.has(`cov:${entry.file}`))
    .sort((a, b) => b.uncovered.length - a.uncovered.length || a.ratio - b.ratio)
    .slice(0, limit);
}

export function gapIssue(gap) {
  return {
    key: `cov:${gap.file}`,
    kind: "coverage",
    rule: "coverage",
    type: "COVERAGE",
    severity: "MINOR",
    component: gap.file,
    line: gap.uncovered[0] ?? null,
    message: `Cover ${gap.uncovered.length} untested lines in ${gap.file}`,
    effort: null,
    gap
  };
}

// The uncovered lines themselves, so the brief says what nobody has run rather
// than naming a line number and hoping.
export function uncoveredSnippets(source, gap, limit = 12) {
  const lines = String(source).split("\n");
  return gap.uncovered
    .slice(0, limit)
    .map((lineNo) => `${lineNo}: ${(lines[lineNo - 1] ?? "").trim()}`)
    .filter((entry) => entry.split(": ")[1] !== "");
}

export function gapBriefing(gap, source = "") {
  const snippets = source ? uncoveredSnippets(source, gap) : [];
  return [
    `Coverage gap: ${gap.file}`,
    `covered: ${gap.hit} of ${gap.found} lines (${Math.round(gap.ratio * 100)}%)`,
    `untested lines: ${gap.uncovered.slice(0, 25).join(", ")}`,
    ...(snippets.length > 0 ? ["never executed:", ...snippets] : []),
    "Write tests in the matching file under test/ that exercise those lines.",
    "Constraints: change nothing under src/, add no dependencies, do not delete or weaken an existing test,",
    "and keep the new tests fast and offline. Name the test after the behaviour it pins down.",
    "Verify with: npm test"
  ].join("\n");
}

// The coverage report is a build artefact, so a fresh checkout has none. The
// crew makes one before it looks for a gap, rather than guessing at one.
export function ensureLcov(cwd, { run = spawnSync } = {}) {
  const path = join(cwd, "coverage", "lcov.info");
  if (existsSync(path)) return path;
  run("npx", ["c8", "--reporter=lcov", "node", "--test", "test/*.test.mjs"], { cwd, encoding: "utf8", timeout: 600000 });
  return existsSync(path) ? path : null;
}
