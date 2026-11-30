import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PreviewResolveError,
  assertSchemaCompatible,
  deploymentUrlFromStatuses,
  migrationChanges,
  pickVercelPreview,
  validatePullRequest,
  type PullRequest,
} from "./resolve";

const SHA = "b62c6a82c4faa2d531b01cda00591fb8022725f4";
const PR: PullRequest = {
  number: 189,
  state: "open",
  author_association: "OWNER",
  head: { sha: SHA, ref: "fix/security-next-16-4", repo: { full_name: "Tecnokaizen/copyflow" } },
  base: { ref: "main", repo: { full_name: "Tecnokaizen/copyflow" } },
};
const throwsResolve = (fn: () => unknown, pattern: RegExp) =>
  assert.throws(fn, (e: unknown) => e instanceof PreviewResolveError && pattern.test(e.message));

describe("e2e preview pr: pull request", () => {
  it("accepts an open same-repo PR at its exact head", () => {
    validatePullRequest(PR, SHA);
  });
  it("refuses forks, closed PRs, short or stale SHAs", () => {
    throwsResolve(() => validatePullRequest({ ...PR, head: { ...PR.head, repo: { full_name: "evil/copyflow" } } }, SHA), /forks/);
    throwsResolve(() => validatePullRequest({ ...PR, head: { ...PR.head, repo: null } }, SHA), /forks/);
    throwsResolve(() => validatePullRequest({ ...PR, state: "closed" }, SHA), /not open/);
    throwsResolve(() => validatePullRequest({ ...PR, author_association: "CONTRIBUTOR" }, SHA), /not trusted/);
    throwsResolve(() => validatePullRequest({ ...PR, author_association: "NONE" }, SHA), /not trusted/);
    throwsResolve(() => validatePullRequest(PR, "b62c6a8"), /40-hex/);
    throwsResolve(() => validatePullRequest(PR, "0".repeat(40)), /not the PR head/);
  });
});

describe("e2e preview pr: deployment", () => {
  const base = { sha: SHA, environment: "Preview", creator: { login: "vercel[bot]" } };
  it("picks the newest Vercel Preview deployment for the SHA", () => {
    const picked = pickVercelPreview(
      [
        { ...base, id: 1, created_at: "2026-11-29T20:00:00Z" },
        { ...base, id: 2, created_at: "2026-11-29T21:00:00Z" },
        { ...base, id: 3, environment: "staging", creator: { login: "Tecnokaizen" }, created_at: "2026-11-29T22:00:00Z" },
        { ...base, id: 4, sha: "1".repeat(40), created_at: "2026-11-29T23:00:00Z" },
      ],
      SHA,
    );
    assert.equal(picked.id, 2);
  });
  it("refuses deployments not created by Vercel", () => {
    throwsResolve(() => pickVercelPreview([{ ...base, id: 1, creator: { login: "someone" }, created_at: "x" }], SHA), /no Vercel Preview/);
  });
  it("requires a ready immutable URL", () => {
    assert.equal(
      deploymentUrlFromStatuses([
        { state: "pending", created_at: "2026-11-29T20:00:00Z" },
        { state: "success", environment_url: "https://copyflow-kye16nfc3-tecnokaizen.vercel.app", created_at: "2026-11-29T20:01:00Z" },
      ]),
      "https://copyflow-kye16nfc3-tecnokaizen.vercel.app",
    );
    throwsResolve(() => deploymentUrlFromStatuses([{ state: "in_progress", created_at: "x" }]), /not ready/);
    throwsResolve(() => deploymentUrlFromStatuses([]), /not ready/);
    throwsResolve(
      () => deploymentUrlFromStatuses([{ state: "success", environment_url: "https://copyflow-git-main-tecnokaizen.vercel.app", created_at: "x" }]),
      /immutable/,
    );
    throwsResolve(
      () => deploymentUrlFromStatuses([{ state: "success", environment_url: "https://app.gestcopy.com", created_at: "x" }]),
      /immutable/,
    );
  });
});

describe("e2e preview pr: schema compatibility", () => {
  it("lists migration changes and requires explicit Staging confirmation", () => {
    const changes = migrationChanges([
      { filename: "supabase/migrations/20261129220000_x.sql", status: "added" },
      { filename: "lib/x.ts", status: "modified" },
    ]);
    assert.deepEqual(changes, ["added supabase/migrations/20261129220000_x.sql"]);
    throwsResolve(() => assertSchemaCompatible(changes, false), /schema_applied_in_staging/);
    assertSchemaCompatible(changes, true);
    assertSchemaCompatible([], false);
  });
});
