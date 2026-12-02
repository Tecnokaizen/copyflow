/**
 * E2E Preview por PR (docs/E2E-PREVIEW-PR-V1.md) — resolución sin secretos.
 *
 * Runs in the `resolve` job of `.github/workflows/e2e-staging.yml`, with the
 * read-only GITHUB_TOKEN and no environment, before any job that holds secrets.
 * It never checks out or executes PR code: it only reads PR metadata through
 * the GitHub REST API and writes step outputs.
 *
 * Contract:
 * - The PR must be open and come from this repository (forks are refused).
 * - The requested SHA must be exactly the PR head (40 hex), so the tested
 *   version is unambiguous and a push during the run is detected later.
 * - The deployment must be the Vercel Preview deployment for that SHA, created
 *   by `vercel[bot]`, with a `success` status and an immutable
 *   `copyflow-<id>-tecnokaizen.vercel.app` URL.
 * - PRs that add or change migrations are refused unless the operator states
 *   that they are already applied in Staging (the Staging DB is shared).
 */
import { appendFileSync } from "node:fs";

export const REPO = "Tecnokaizen/copyflow";
const SHA = /^[0-9a-f]{40}$/;
const TRUSTED_AUTHORS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const DEPLOYMENT_HOST = /^copyflow-(?!git-)[a-z0-9]{6,12}-tecnokaizen\.vercel\.app$/;

export class PreviewResolveError extends Error {
  constructor(message: string) {
    super(`E2E preview resolve: ${message}`);
    this.name = "PreviewResolveError";
  }
}

export type PullRequest = {
  number: number;
  state: string;
  author_association: string;
  head: { sha: string; ref: string; repo: { full_name: string } | null };
  base: { ref: string; repo: { full_name: string } };
};

export type Deployment = { id: number; sha: string; environment: string; creator: { login: string } | null; created_at: string };
export type DeploymentStatus = { state: string; environment_url?: string | null; created_at: string };
export type PrFile = { filename: string; status: string };
export type CheckRun = { name: string; status: string; conclusion: string | null; head_sha: string; app?: { slug?: string } | null };

export type Environment = { name: string; protection_rules?: Array<{ type: string; reviewers?: unknown[] }> };

/**
 * The human review of the candidate SHA is the `staging` environment's
 * required-reviewers gate. Without it, PR mode would hand secrets to candidate
 * code with no human in the loop: fail closed.
 */
export function assertStagingRequiresReviewers(env: Environment | null): void {
  const rule = env?.protection_rules?.find((r) => r.type === "required_reviewers");
  if (!env || env.name !== "staging" || !rule || !Array.isArray(rule.reviewers) || rule.reviewers.length === 0) {
    throw new PreviewResolveError("environment staging must have Required reviewers before PR mode can run");
  }
}

/** Release gate jobs that must have passed on the candidate SHA before secrets are used. */
export const REQUIRED_CHECKS = [
  "App (guards, tests, types, lint, build)",
  "Database (security invariants, tenant isolation)",
] as const;

export function assertReleaseGatePassed(runs: CheckRun[], sha: string): void {
  for (const name of REQUIRED_CHECKS) {
    const run = runs.filter((r) => r.name === name && r.head_sha === sha && r.app?.slug === "github-actions");
    if (run.length === 0) throw new PreviewResolveError(`release gate check "${name}" has not run on this sha`);
    if (run.some((r) => r.status !== "completed" || r.conclusion !== "success")) {
      throw new PreviewResolveError(`release gate check "${name}" has not passed on this sha`);
    }
  }
}

export function validatePullRequest(pr: PullRequest, requestedSha: string, repo = REPO): void {
  if (!SHA.test(requestedSha)) throw new PreviewResolveError("sha must be a full 40-hex commit SHA");
  if (pr.state !== "open") throw new PreviewResolveError(`PR #${pr.number} is not open`);
  if (pr.base.repo.full_name !== repo) throw new PreviewResolveError("PR base is not this repository");
  if (!pr.head.repo || pr.head.repo.full_name !== repo) {
    throw new PreviewResolveError("PRs from forks are never run with Staging secrets");
  }
  // The candidate deployment receives the synthetic E2E login and the Vercel
  // bypass header: only authors already trusted with this repository's code.
  if (!TRUSTED_AUTHORS.has(pr.author_association)) {
    throw new PreviewResolveError(`PR author association ${pr.author_association} is not trusted for Staging E2E`);
  }
  if (pr.head.sha !== requestedSha) {
    throw new PreviewResolveError(`requested sha is not the PR head (head is ${pr.head.sha})`);
  }
}

/** Newest Vercel Preview deployment for exactly this SHA. */
export function pickVercelPreview(deployments: Deployment[], sha: string): Deployment {
  const candidates = deployments
    .filter((d) => d.sha === sha && d.environment === "Preview" && d.creator?.login === "vercel[bot]")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (candidates.length === 0) throw new PreviewResolveError("no Vercel Preview deployment for this sha");
  return candidates[0];
}

/** The newest status decides; it must be `success` with an immutable deployment URL. */
export function deploymentUrlFromStatuses(statuses: DeploymentStatus[]): string {
  const latest = [...statuses].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!latest || latest.state !== "success") {
    throw new PreviewResolveError(`Vercel deployment is not ready (${latest?.state ?? "no status"})`);
  }
  let url: URL;
  try {
    url = new URL(latest.environment_url ?? "");
  } catch {
    throw new PreviewResolveError("Vercel deployment has no environment_url");
  }
  if (url.protocol !== "https:" || !DEPLOYMENT_HOST.test(url.hostname)) {
    throw new PreviewResolveError("environment_url is not an immutable copyflow deployment URL");
  }
  return url.origin;
}

/** Migration files the PR adds, changes or removes. */
export function migrationChanges(files: PrFile[]): string[] {
  return files.filter((f) => f.filename.startsWith("supabase/migrations/")).map((f) => `${f.status} ${f.filename}`);
}

export function assertSchemaCompatible(changes: string[], confirmedAppliedInStaging: boolean): void {
  if (changes.length > 0 && !confirmedAppliedInStaging) {
    throw new PreviewResolveError(
      `PR changes ${changes.length} migration file(s); apply them in Staging first and re-run with schema_applied_in_staging=true`,
    );
  }
}

async function gh<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" },
  });
  if (!response.ok) throw new PreviewResolveError(`GitHub API ${path} → HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function main() {
  const token = process.env.GITHUB_TOKEN ?? "";
  const prNumber = Number(process.env.INPUT_PR);
  const sha = (process.env.INPUT_SHA ?? "").trim();
  const confirmed = process.env.INPUT_SCHEMA_APPLIED_IN_STAGING === "true";
  if (!token) throw new PreviewResolveError("GITHUB_TOKEN is required");
  if (!Number.isInteger(prNumber) || prNumber <= 0) throw new PreviewResolveError("pr must be a positive integer");

  const pr = await gh<PullRequest>(`/repos/${REPO}/pulls/${prNumber}`, token);
  validatePullRequest(pr, sha);

  const deployments = await gh<Deployment[]>(`/repos/${REPO}/deployments?sha=${sha}&environment=Preview&per_page=20`, token);
  const deployment = pickVercelPreview(deployments, sha);
  const statuses = await gh<DeploymentStatus[]>(`/repos/${REPO}/deployments/${deployment.id}/statuses?per_page=20`, token);
  const baseUrl = deploymentUrlFromStatuses(statuses);

  let environment: Environment | null = null;
  try {
    environment = await gh<Environment>(`/repos/${REPO}/environments/staging`, token);
  } catch {
    environment = null;
  }
  assertStagingRequiresReviewers(environment);

  const checks = await gh<{ check_runs: CheckRun[] }>(`/repos/${REPO}/commits/${sha}/check-runs?per_page=100`, token);
  assertReleaseGatePassed(checks.check_runs, sha);

  const files = await gh<PrFile[]>(`/repos/${REPO}/pulls/${prNumber}/files?per_page=100`, token);
  if (files.length >= 100) throw new PreviewResolveError("PR has 100+ files; schema check cannot be exhaustive");
  const changes = migrationChanges(files);
  assertSchemaCompatible(changes, confirmed);

  const outputs = { base_url: baseUrl, sha, pr: String(prNumber), deployment_id: String(deployment.id), migrations: String(changes.length) };
  const outputFile = process.env.GITHUB_OUTPUT;
  if (outputFile) appendFileSync(outputFile, Object.entries(outputs).map(([k, v]) => `${k}=${v}\n`).join(""));
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    appendFileSync(summary, `### E2E Preview por PR\n\n| | |\n|---|---|\n| PR | #${prNumber} (${pr.head.ref}) |\n| SHA | \`${sha}\` |\n| Despliegue | ${baseUrl} |\n| Migraciones en el PR | ${changes.length}${changes.length ? " (confirmadas en Staging)" : ""} |\n| Release gate en el SHA | superado |\n\n**Antes de aprobar el entorno \`staging\`, revisar el diff exacto:** https://github.com/${REPO}/compare/main...${sha}\n`);
  }
  console.log(JSON.stringify(outputs));
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
