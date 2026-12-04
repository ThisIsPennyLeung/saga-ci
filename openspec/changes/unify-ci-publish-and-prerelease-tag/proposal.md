# Proposal

## Why

Publishing a prerelease tag (such as `v1.0.2-beta.1`) currently fails in CI with `npm error You must specify a tag using --tag when publishing a prerelease version.`, because `PublishWorkflowBuilder` passes no `--tag` dist-tag to `npm publish`. At the same time, pushing a `v*.*.*` tag triggers both `.github/workflows/publish.yml` and `.github/workflows/update-page-and-build.yml` redundantly instead of having one unified CI & deployment workflow where a `saga-ci` command gates the downstream npm publish job.

## What Changes

- **Fix prerelease npm publishing in `scripts/publish-runner.ts`**: When the normalized semver version includes a prerelease identifier, automatically pass `--tag <dist-tag>` to `npm publish` in both OIDC Trusted Publishing and Token + Provenance modes (deriving the dist-tag from the prerelease label, e.g. `beta` for `1.0.2-beta.1`, or falling back to `next` when numeric, with optional explicit `--dist-tag` override).
- **Remove standalone publish workflow**: Delete `.github/workflows/publish.yml`.
- **Rename and extend primary CI workflow**: Rename `.github/workflows/update-page-and-build.yml` (`name: update-page-and-build`) to `.github/workflows/ci-and-deploy.yml` (`name: ci-and-deploy`) — **note**: npmjs.com OIDC Trusted Publishing configuration must be updated to match `ci-and-deploy.yml`.
- **Gate downstream `publish-npm` job from a `saga-ci` command**: Add a tag-check command to `scripts/ci-runner.ts` that activates on `refs/tags/v*` pushes, validates the semver release tag, and writes `publish_npm=true|false` to `$GITHUB_OUTPUT` (mirroring `deploy_pages`), exposing it as a job output on the first job to conditionally run a second `publish-npm` job (`node scripts/publish-runner.ts`).

## Capabilities

### New Capabilities
<!-- None; all changes extend or modify existing CI and publish workflow capabilities -->

### Modified Capabilities
- `ci-workflow`: Rename `.github/workflows/update-page-and-build.yml` to `.github/workflows/ci-and-deploy.yml`, add a `saga-ci` tag-detection command in `scripts/ci-runner.ts` that emits `publish_npm` to `$GITHUB_OUTPUT`, and allow the workflow to gate a downstream `publish-npm` job via job outputs.
- `publish-workflow`: Replace the standalone `.github/workflows/publish.yml` trigger with the gated `publish-npm` job inside `.github/workflows/ci-and-deploy.yml`, and require explicit `--tag <dist-tag>` arguments on `npm publish` for prerelease versions.

## Impact

- `.github/workflows/publish.yml` (removed)
- `.github/workflows/update-page-and-build.yml` -> `.github/workflows/ci-and-deploy.yml` (renamed and restructured into 2 jobs)
- `scripts/ci-runner.ts` (new `Command` checking tag refs + `writeDeployOutput` / output helpers)
- `scripts/publish-runner.ts` (prerelease dist-tag resolution + `--dist-tag` CLI option passed to `npm publish`)
- `test/ci-runner.test.mjs`, `test/publish-runner.test.mjs` (unit tests for tag-gate command, `publish_npm` output, and prerelease `--tag`)
- External operational config: npmjs.com Trusted Publisher workflow filename must be updated from `publish.yml` to `ci-and-deploy.yml` (if using OIDC Trusted Publishing).
