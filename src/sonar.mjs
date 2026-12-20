// Reading SonarQube Cloud. Two questions only: what is still wrong, and does
// the quality gate pass. Both come from the public web API with a token.

const SAFE_TYPES = new Set(["CODE_SMELL"]);
const SAFE_RULES_OFF = new Set(["java:S1135"]); // TODO comments: not ours to judge at night

export function buildIssuesUrl({ host, projectKey, pageSize = 50 }) {
  const url = new URL("/api/issues/search", host);
  url.searchParams.set("componentKeys", projectKey);
  url.searchParams.set("resolved", "false");
  url.searchParams.set("types", "CODE_SMELL");
  url.searchParams.set("ps", String(pageSize));
  url.searchParams.set("s", "SEVERITY");
  url.searchParams.set("asc", "false");
  return url.toString();
}

// SonarQube Cloud's free plan analyses one branch per project, so there is no
// branch to name: the gate describes the code that was just scanned.
export function gateUrl({ host, projectKey }) {
  const url = new URL("/api/qualitygates/project_status", host);
  url.searchParams.set("projectKey", projectKey);
  return url.toString();
}

// Pure: what the crew is willing to touch at 3 AM. Only code smells in the
// crew's own source, never a security hotspot, never a rule it cannot verify.
export function pickSafeIssues(issues, { handled = new Set(), limit = 5, scope = "src/" } = {}) {
  return issues
    .filter((issue) => SAFE_TYPES.has(issue.type))
    .filter((issue) => !SAFE_RULES_OFF.has(issue.rule))
    .filter((issue) => typeof issue.component === "string" && issue.component.includes(scope))
    .filter((issue) => !handled.has(`${issue.component}:${issue.line ?? 0}:${issue.rule}`))
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity))
    .slice(0, limit);
}

export function severityRank(severity) {
  return { BLOCKER: 4, CRITICAL: 3, MAJOR: 2, MINOR: 1, INFO: 0 }[severity] ?? 0;
}

export function normalizeIssue(raw) {
  return {
    key: raw.key,
    rule: raw.rule,
    type: raw.type,
    severity: raw.severity,
    component: raw.component,
    line: raw.line ?? null,
    message: raw.message,
    effort: raw.effort ?? null
  };
}

export function gateSummary(status) {
  if (!status) return { ok: false, reason: "no quality gate status" };
  const failed = (status.conditions ?? []).filter((c) => c.status !== "OK");
  return {
    ok: status.status === "OK",
    status: status.status,
    failed: failed.map((c) => `${c.metric}: ${c.actualValue ?? "n/a"} (needs ${c.comparator ?? ""} ${c.errorThreshold ?? ""})`.trim())
  };
}

export class SonarClient {
  constructor({ host, token, projectKey, fetchImpl = globalThis.fetch }) {
    this.host = host;
    this.token = token;
    this.projectKey = projectKey;
    this.fetchImpl = fetchImpl;
  }

  async #get(url) {
    const res = await this.fetchImpl(url, {
      headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json" }
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`sonar ${res.status} for ${url}: ${body.slice(0, 200)}`);
    }
    return res.json();
  }

  async issues({ limit = 50 } = {}) {
    const data = await this.#get(buildIssuesUrl({ host: this.host, projectKey: this.projectKey, pageSize: limit }));
    return (data.issues ?? []).map(normalizeIssue);
  }

  async gate() {
    const data = await this.#get(gateUrl({ host: this.host, projectKey: this.projectKey }));
    return gateSummary(data.projectStatus);
  }
}
