# Design

## Context

See `proposal.md` for motivation and scope. Currently:
- `.github/workflows/publish.yml` runs `scripts/publish-runner.ts` on `v*.*.*` tag pushes, while `.github/workflows/update-page-and-build.yml` runs `scripts/ci-runner.ts` on every `push` (including tags).
- `scripts/ci-runner.ts` already gates GitHub Pages deployment via a `saga-ci` command (`StagePagesSiteCommand`) and `writeDeployOutput`, which writes `deploy_pages=true|false` to `$GITHUB_OUTPUT`.
- `scripts/publish-runner.ts` uses `PublishWorkflowBuilder` and supports OIDC Trusted Publishing (`!npmToken`) and Token + Provenance (`Boolean(npmToken)`), but neither `PublishToNpmCommand` invocation supplies `--tag <dist-tag>` when publishing a prerelease version.

## Goals / Non-Goals

**Goals:**
- Fix prerelease publishing failures by resolving and passing `--tag <dist-tag>` to `npm publish` whenever a release version has a prerelease identifier.
- Consolidate `.github/workflows/publish.yml` and `.github/workflows/update-page-and-build.yml` into `.github/workflows/ci-and-deploy.yml` (`name: ci-and-deploy`).
- Keep GitHub Pages deployment inside the first job (`ci-and-build`) and gate a second job (`publish-npm`) from a `saga-ci` release-tag check command via `$GITHUB_OUTPUT` -> job `outputs:`.

**Non-Goals:**
- Auto-publishing commits on `main` without a release tag.
- Removing `PublishWorkflowBuilder` or `scripts/publish-runner.ts` (still used by the `publish-npm` job for version sync, packing, dual auth, and rollback).
- Changing `README.md` or `docs/` unless workflow links exist (verified: none reference `update-page-and-build.yml` or `publish.yml`).

## Decisions

### 1. Workflow Rename: `.github/workflows/ci-and-deploy.yml` (`name: ci-and-deploy`)
- **Choice**: Rename `update-page-and-build.yml` to `ci-and-deploy.yml` (`name: ci-and-deploy`), with Job 1 `ci-and-build` and Job 2 `publish-npm`.
- **Rationale**: Accurately reflects all three responsibilities (CI verification, GitHub Pages deploy, and npm publish) without hardcoding only one deploy target.
- **Alternative considered**: `ci.yml` (`name: CI`) — shorter, equally valid if preferred; trivial to adjust before applying, though whichever filename is chosen must match npmjs.com's Trusted Publisher settings.

### 2. Two-Job Architecture with Job-Level Output Gating
- **Choice**:
  ```
  Job 1: ci-and-build (env: github-pages on main | ci otherwise)
    - runs node scripts/ci-runner.ts
    - includes CheckReleaseTagCommand (shouldDo: GITHUB_REF starts with refs/tags/v)
    - writes deploy_pages, publish_npm, release_tag to $GITHUB_OUTPUT
    - uploads & deploys Pages if deploy_pages == 'true'
          |
          | outputs.publish_npm == 'true'
          v
  Job 2: publish-npm (needs: ci-and-build, if: needs.ci-and-build.outputs.publish_npm == 'true')
    - permissions: contents: read, id-token: write
    - no github-pages environment (clean OIDC Trusted Publishing isolation)
    - runs node scripts/publish-runner.ts --tag "${{ needs.ci-and-build.outputs.release_tag }}"
  ```
- **Rationale**:
  - `actions/deploy-pages@v4` requires Job 1 to use the `github-pages` environment on `main` (and `ci` fallback on tags/branches). Keeping `publish-npm` in Job 2 isolates npm OIDC Trusted Publishing from `github-pages` / `ci` environment restrictions.
  - Running `publish-runner.ts` in Job 2 keeps full `saga-ci` orchestration, `SyncPackageVersionCommand`, `PackTarballCommand`, dual auth (`NPM_TOKEN` / OIDC), and reverse-order rollback intact on release runs.
- **Alternative considered**: Packing `.tgz` in Job 1 and running raw `npm publish` via `actions/upload-artifact` in Job 2 — avoids re-running checks in Job 2, at the cost of losing `publish-runner.ts`'s `saga-ci` Step Summary table and `SyncPackageVersionCommand` encapsulation for `publish-npm`. Keeping `publish-runner.ts` in Job 2 is simpler and preserves existing test coverage.

### 3. Output Emission Timing for `publish_npm` (Rollback Safety)
- **Choice**: `CheckReleaseTagCommand` (`name: 'Check npm Release Tag'`) checks `process.env.GITHUB_REF?.startsWith('refs/tags/v')` in `shouldDo()`, validates the stripped tag via `normalizeTagVersion` (imported from `scripts/publish-runner.ts`) in `do()`, and stores the validated tag. `writeWorkflowOutputs` (extending/generalizing `writeDeployOutput` in `scripts/ci-runner.ts`) writes `deploy_pages`, `publish_npm`, and `release_tag` to `$GITHUB_OUTPUT` **after `await workflow.run()` completes** (and writes `false` values in `catch`).
- **Rationale**: Writing `$GITHUB_OUTPUT` after `workflow.run()` (rather than inside `Command.do()`) guarantees that if `CheckReleaseTagCommand` succeeded and a subsequent step failed, `publish_npm=true` is never accidentally left in `$GITHUB_OUTPUT`. Calling `normalizeTagVersion` inside Job 1 also ensures invalid `v*` tags fail fast during Job 1 with full rollback instead of failing later in Job 2.

### 4. Prerelease `--tag <dist-tag>` Resolution
- **Choice**: Add `resolveNpmDistTag(version: string, explicitDistTag?: string): string | undefined` in `scripts/publish-runner.ts` (and accept optional `distTag?: string` on `PublishContext` plus `--dist-tag <tag>` in `parseCliArgs`):
  - If `explicitDistTag` is provided (non-empty), return it.
  - Otherwise check the semver prerelease portion (after `-` and before any `+build`):
    - If absent (stable release like `1.0.3`), return `undefined` (npm uses default `latest`).
    - If present, split the prerelease by `.` and take the first segment: if it is non-numeric and valid as a dist-tag (matches `/^[A-Za-z][0-9A-Za-z-]*$/`), return it lowercased (e.g., `1.0.3-beta.1` -> `beta`, `1.0.3-rc.0` -> `rc`); otherwise (e.g., `1.0.3-0`), fall back to `'next'`.
  - When `distTag` is defined, append `['--tag', distTag]` to `argsForTarball` in both Token + Provenance and OIDC Trusted Publishing commands.
- **Rationale**: Preserves backward compatibility for stable releases (unchanged CLI args asserted by existing tests in `test/publish-runner.test.mjs`) while automatically unblocking prereleases like `-alpha.1`, `-beta.0`, `-rc.1`, or `-0`.

## Risks / Trade-offs

- **[Risk] npmjs.com OIDC Trusted Publishing still bound to `publish.yml`** -> Mitigation: Document in proposal/tasks/final handoff that the npmjs.com Trusted Publisher entry for `saga-ci` must be updated from `publish.yml` to `ci-and-deploy.yml` (with matching blank/`npm` environment) before the next tag release.
- **[Risk] Existing unit test expectations in `test/ci-runner.test.mjs`** -> Mitigation: `test/ci-runner.test.mjs` asserts `steps.length === 5` and `writeDeployOutput` signature. Update `test/ci-runner.test.mjs` for the new 6th step (`Check npm Release Tag`) while keeping `writeDeployOutput` exported (or delegating cleanly) so tests stay clear and well-structured.
- **[Risk] Duplicate check execution on tag pushes** -> Mitigation: Job 1 runs `ci-runner.ts` and Job 2 runs `publish-runner.ts` (~15s extra on tag pushes only); accepted trade-off to keep Job 2 self-contained with full `saga-ci` rollback and summary reporting.
