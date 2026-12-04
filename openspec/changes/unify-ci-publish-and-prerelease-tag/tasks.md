# Tasks

## 1. Fix Prerelease npm Dist-Tag Publishing

- [x] 1.1 Add `resolveNpmDistTag(version, explicitDistTag)` and optional `distTag` / `--dist-tag` support to `scripts/publish-runner.ts` (avoiding circular side effects if imported by `scripts/ci-runner.ts`), and append `--tag <dist-tag>` to both Token + Provenance and OIDC Trusted Publishing `npm publish` command arguments when a dist-tag is resolved; verify with `npm run typecheck`.
- [x] 1.2 Add unit tests in `test/publish-runner.test.mjs` covering stable versions (no `--tag`), named prereleases (`v1.2.0-beta.1` -> `--tag beta`), numeric prereleases (`v1.2.0-0` -> `--tag next`), explicit `distTag` override, and both OIDC and token publish modes; verify with `node --test test/publish-runner.test.mjs`.

## 2. Add Release-Tag Gate Command to CI Runner

- [x] 2.1 Add `CheckReleaseTagCommand` (`CHECK_RELEASE_TAG_STEP_NAME = 'Check npm Release Tag'`) to `scripts/ci-runner.ts` that activates on `refs/tags/v*` (`GITHUB_REF`), validates the stripped tag with `normalizeTagVersion`, and updates output emission (`writeDeployOutput` / `writeWorkflowOutputs`) to write `deploy_pages`, `publish_npm`, and `release_tag` to `$GITHUB_OUTPUT`; verify with `npm run typecheck`.
- [x] 2.2 Update and expand `test/ci-runner.test.mjs` to cover the 6-step `buildCiWorkflow()` layout, tag-ref gating (`refs/tags/v1.0.3`, `refs/tags/v1.0.3-beta.1`, `refs/heads/main`, invalid `refs/tags/v1.0.3-bad!`), and `$GITHUB_OUTPUT` emission for `deploy_pages`, `publish_npm`, and `release_tag` on success and failure; verify with `node --test test/ci-runner.test.mjs`.

## 3. Unify GitHub Actions Workflow

- [x] 3.1 Rename `.github/workflows/update-page-and-build.yml` to `.github/workflows/ci-and-deploy.yml` (`name: ci-and-deploy`), expose `deploy_pages`, `publish_npm`, and `release_tag` job outputs on the first job (`ci-and-build`), add the gated `publish-npm` job (`needs: ci-and-build`, `if: needs.ci-and-build.outputs.publish_npm == 'true'`) running `node scripts/publish-runner.ts --tag "${{ needs.ci-and-build.outputs.release_tag }}"`, and verify YAML structure and job/output references cleanly.
- [x] 3.2 Delete `.github/workflows/publish.yml` and verify no remaining workflow files or scripts reference `.github/workflows/publish.yml` or `update-page-and-build.yml`.

## 4. End-to-End Verification

- [x] 4.1 Run `npm run typecheck`, `npm run build`, and `npm test` after all edits and confirm every check and test passes without errors.
- [x] 4.2 Run a dry-run smoke check of `scripts/publish-runner.ts` with a prerelease tag (e.g., `node scripts/publish-runner.ts --tag v1.0.2-beta.1 --dry-run`) and verify clean exit and workspace state.

## Workflow follow-up

- Update npmjs.com OIDC Trusted Publishing configuration for `saga-ci` from `publish.yml` to `ci-and-deploy.yml` (matching the `publish-npm` job's environment configuration) before pushing the next release tag.
- Archive the change once implementation and verification are complete.
