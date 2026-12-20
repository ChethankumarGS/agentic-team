// All tunables in one place, read from the environment so the same code runs
// locally and in the night shift workflow.

const DEFAULTS = {
  sonarHost: "https://sonarcloud.io",
  sonarOrg: "chethankumargs",
  projectKey: "ChethankumarGS_agentic-team",
  baseBranch: "main",
  crewBranch: "nightshift/crew",
  owner: "ChethankumarGS",
  repo: "agentic-team",
  stateDir: "state",
  runsDir: "runs",
  maxIssuesPerNight: 40,
  maxAttemptsPerIssue: 2,
  testTimeoutMs: 240000,
  tirionTimeoutMs: 900000,
  scanTimeoutMs: 600000
};

export function loadConfig(env = process.env) {
  const cfg = {
    sonar: {
      host: env.SONAR_HOST_URL ?? DEFAULTS.sonarHost,
      token: env.SONAR_TOKEN ?? "",
      org: env.SONAR_ORG ?? DEFAULTS.sonarOrg,
      projectKey: env.SONAR_PROJECT_KEY ?? DEFAULTS.projectKey
    },
    repo: {
      owner: env.GH_OWNER ?? DEFAULTS.owner,
      name: env.GH_REPO ?? DEFAULTS.repo,
      base: env.GH_BASE_BRANCH ?? DEFAULTS.baseBranch,
      crew: env.GH_CREW_BRANCH ?? DEFAULTS.crewBranch
    },
    crew: {
      maxIssuesPerNight: Number(env.CREW_MAX_ISSUES ?? DEFAULTS.maxIssuesPerNight),
      maxAttemptsPerIssue: Number(env.CREW_MAX_ATTEMPTS ?? DEFAULTS.maxAttemptsPerIssue),
      testTimeoutMs: Number(env.CREW_TEST_TIMEOUT_MS ?? DEFAULTS.testTimeoutMs),
      tirionTimeoutMs: Number(env.CREW_TIRION_TIMEOUT_MS ?? DEFAULTS.tirionTimeoutMs),
      scanTimeoutMs: Number(env.CREW_SCAN_TIMEOUT_MS ?? DEFAULTS.scanTimeoutMs)
    },
    paths: {
      stateDir: env.CREW_STATE_DIR ?? DEFAULTS.stateDir,
      runsDir: env.CREW_RUNS_DIR ?? DEFAULTS.runsDir
    }
  };
  return cfg;
}

// The crew refuses to pretend. Without a Sonar token there is nothing real to
// read, so it says so instead of inventing a queue.
export function assertReady(cfg) {
  const missing = [];
  if (!cfg.sonar.token) missing.push("SONAR_TOKEN");
  if (!cfg.sonar.projectKey) missing.push("SONAR_PROJECT_KEY");
  if (missing.length > 0) {
    throw new Error(`night crew is not configured: missing ${missing.join(", ")}`);
  }
  return cfg;
}
