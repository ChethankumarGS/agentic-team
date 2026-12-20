// The crew's second chore. When the SonarQube queue is empty there is still
// real work: the dependencies nobody has looked at since the last time someone
// ran `npm outdated`. One package per cycle, same two gates.

import { spawnSync } from "node:child_process";

// Packages the crew must not touch on its own: the framework it runs on, and
// anything whose name marks it as tooling for the night itself.
const HANDS_OFF = [/^@future-agi\//, /^@sonar\//, /^c8$/];

export function parseOutdated(text) {
  try {
    const data = JSON.parse(text || "{}");
    return Object.entries(data).map(([name, info]) => ({
      name,
      current: info.current ?? null,
      wanted: info.wanted ?? null,
      latest: info.latest ?? null
    }));
  } catch {
    return [];
  }
}

export function majorOf(version) {
  const match = /^(\d+)/.exec(String(version ?? ""));
  return match ? Number(match[1]) : null;
}

// Pure: one safe update. A major version bump can change an API and turn the
// night into guesswork, so those wait for a person.
export function pickDependency(outdated, { handled = new Set(), limit = 1 } = {}) {
  return outdated
    .filter((dep) => dep.latest !== null && dep.current !== null && dep.latest !== dep.current)
    .filter((dep) => !HANDS_OFF.some((pattern) => pattern.test(dep.name)))
    .filter((dep) => majorOf(dep.latest) === majorOf(dep.current))
    .filter((dep) => !handled.has(`${dep.name}@${dep.latest}`))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function runOutdated(cwd, { run = spawnSync } = {}) {
  const result = run("npm", ["outdated", "--json"], { cwd, encoding: "utf8", timeout: 120000 });
  // npm exits non-zero when something is outdated; that is the normal answer.
  return parseOutdated(result.stdout ?? "");
}

export function depIssue(dep) {
  return {
    key: `dep:${dep.name}@${dep.latest}`,
    kind: "dependency",
    rule: "dependency",
    type: "DEPENDENCY",
    severity: "MAJOR",
    component: "package.json",
    line: null,
    message: `Update ${dep.name} ${dep.current} -> ${dep.latest}`,
    effort: null,
    dependency: dep
  };
}

export function depBriefing(dep) {
  return [
    `Dependency update: ${dep.name}`,
    `installed: ${dep.current}`,
    `latest in the same major version: ${dep.latest}`,
    "Run: npm install " + dep.name + "@" + dep.latest,
    "Constraints: update only this package and its lockfile entries, do not change any other dependency,",
    "do not edit src/ or test/ unless the package's own types force it, and keep the change under about 20 lines.",
    "Verify with: npm test"
  ].join("\n");
}
