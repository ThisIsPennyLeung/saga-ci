# Design

## Context

See `proposal.md` for motivation. Currently `.github/workflows/publish.yml` runs on `push.tags: ['v*.*.*']` with `permissions: { contents: read, id-token: write }`, checks out the tagged commit, sets up Node 24 with npm cache, and aborts in `Verify tag matches package.json version` whenever `${GITHUB_REF_NAME#v}` differs from `package.json`'s `version`. `README.md` (lines 128-139) documents that local `npm version` check. Neither `src/` nor `test/` reads `package.json`'s `version` at runtime.

## Goals / Non-Goals

**Goals:**
- Allow creating a GitHub Release or pushing a `v*.*.*` tag directly without running `npm version` locally first.
- Keep `.github/workflows/publish.yml` idempotent if a developer *does* run `npm version` locally before tagging.
- Preserve existing `npm ci` lockfile determinism, pre-publish checks (`typecheck`, `build`, `test`), and both `NPM_TOKEN` and OIDC Trusted Publishing paths.
- Keep `README.md` release documentation accurate for the GitHub-tag-first workflow.

**Non-Goals:**
- Committing bumped `package.json` / `package-lock.json` versions back to `main` from CI.
- Switching the release trigger from tag pushes to `workflow_dispatch`.
- Changing `.github/workflows/ci.yml` or library runtime behavior (`src/`, `test/`).

## Decisions

1. **Mutate workspace manifests ephemerally in CI with `npm version` instead of failing on mismatch**
   - **Choice:** Run `TAG_VERSION="${GITHUB_REF_NAME#v}"` and `npm version "$TAG_VERSION" --no-git-tag-version --allow-same-version` inside `.github/workflows/publish.yml`.
   - **Rationale:** `npm version` validates semver, updates both `package.json` and `package-lock.json` consistently, skips creating local git commits/tags (`--no-git-tag-version`), and succeeds when `package.json` already matches (`--allow-same-version`).
   - **Alternatives considered:**
     - *Commit version bumps back to `main` from CI:* Rejected because a tag push checks out a detached commit, requires `contents: write`, and conflicts with branch protection or concurrent commits on `main`.
     - *Replace tag trigger with `workflow_dispatch`:* Rejected because the user's release workflow is creating tags/releases on GitHub directly.

2. **Run `npm ci` before mutating `package.json` / `package-lock.json`**
   - **Choice:** Execute `npm ci` first, then run `npm version ... --no-git-tag-version --allow-same-version`, then `npm run typecheck`, `npm run build`, `npm test`, and `npm publish`.
   - **Rationale:** Ensures `npm ci` always installs against the exact committed `package-lock.json` before the lockfile's top-level `version` field is rewritten in the runner workspace.

3. **Document GitHub Release / tag push as the primary release path in `README.md`**
   - **Choice:** Update the "Releasing to npm" section of `README.md` to explain that pushing a `v*.*.*` tag (or publishing a GitHub Release) automatically syncs the package version in CI, while noting local `npm version` remains optional.

## Risks / Trade-offs

- **Committed `package.json` on `main` lags behind published npm version** → Acceptable by design for tag-first releases; npm registry and git tags remain the authoritative record of released versions, and CI reads the tag at publish time.
- **Already-pushed `v1.0.2` tag uses the old workflow file** → GitHub Actions runs `.github/workflows/publish.yml` from the tagged commit (`d926466`), so re-running the failed `v1.0.2` workflow in GitHub UI will still fail. After merging this change to `main`, release either by pushing `v1.0.3` or by deleting and recreating tag `v1.0.2` on the new `main` commit.

## Migration Plan

1. Merge the updated `.github/workflows/publish.yml` and `README.md` to `main`.
2. Create a new tag/release on the updated `main` commit (e.g., `v1.0.3`, or delete remote `v1.0.2` and re-tag `v1.0.2` on `main`).
3. Verify the `Publish to npm` GitHub Actions run completes `npm ci`, version sync, `typecheck`, `build`, `test`, and `npm publish`.
