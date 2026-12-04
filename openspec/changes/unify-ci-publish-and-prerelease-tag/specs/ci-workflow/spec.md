# Spec Delta

## MODIFIED Requirements

### Requirement: Primary CI workflow triggers on push
The primary CI workflow in `.github/workflows/ci-and-deploy.yml` (`name: ci-and-deploy`) SHALL trigger automatically on `push` events across repository branches and tags, and SHALL NOT trigger on `pull_request` or `workflow_dispatch`.

#### Scenario: Push to any branch triggers CI pipeline
- **WHEN** a commit is pushed to any branch (including `main` or a feature branch) or a tag is pushed
- **THEN** the `ci-and-deploy` workflow triggers and executes the verification job first

### Requirement: Primary CI orchestrates verification steps using saga-ci
The primary CI pipeline SHALL execute its verification checks, conditional Pages staging, and conditional release-tag gating on the primary toolchain runner through a `saga-ci` workflow instance so that step execution, conditional skipping, parallel verification groups, reverse-order rollback, and `$GITHUB_STEP_SUMMARY` table rendering are dogfooded on every CI run.

#### Scenario: Dogfooded CI run emits aligned status table to GitHub Step Summary
- **WHEN** the primary CI job runs on `push` to `main` and completes all checks (`typecheck`, `build`, `test`, package export smoke check, example smoke runs, wiki docs verification, `npm pack --dry-run`, Pages site staging, and skipped release-tag gating)
- **THEN** the job writes the `saga-ci` Markdown status table (`### Deployment Workflow Status Table`) to `$GITHUB_STEP_SUMMARY` with `SUCCESS` status for executed steps and `SKIPPED` / `N/A` for conditional steps whose ref condition did not match

#### Scenario: Verification failure halts pipeline and records failure details
- **WHEN** any verification step inside the `saga-ci` CI runner exits non-zero
- **THEN** the CI runner marks that step `FAILED`, rolls back reversible steps in reverse order, writes the failure callout to `$GITHUB_STEP_SUMMARY`, and exits non-zero so the GitHub Actions job fails before Pages upload, Pages deployment, or downstream npm publish runs

### Requirement: Single-job CI conditionally stages and deploys wiki to GitHub Pages on push to main
The primary verification job SHALL verify wiki files (`docs/index.html`, `docs/.nojekyll`), run conditional staging (`_site/`) inside `saga-ci`, and emit `deploy_pages` to `$GITHUB_OUTPUT` to gate `github-pages` deployment on `main` within that job while using a non-protected fallback `ci` environment on branches and tags.

#### Scenario: Push to main verifies, stages, and deploys wiki in one job
- **WHEN** a commit is pushed to `refs/heads/main` and `saga-ci` verification succeeds
- **THEN** the verification job targets the `github-pages` environment, `[docs] Verify Wiki Docs` passes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` executes with status `SUCCESS`, `deploy_pages=true` is written to `$GITHUB_OUTPUT`, and the same job uploads `_site/` and deploys to GitHub Pages

#### Scenario: Push to non-main branch skips Pages staging and deployment
- **WHEN** a commit is pushed to a branch other than `refs/heads/main` or a git tag is pushed
- **THEN** the verification job targets the `ci` fallback environment instead of failing `github-pages` branch protection, `[docs] Verify Wiki Docs` executes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` records `Do = SKIPPED` and `Undo = N/A` in `$GITHUB_STEP_SUMMARY`, `deploy_pages=false` is written to `$GITHUB_OUTPUT`, and no GitHub Pages artifact upload or deployment runs

#### Scenario: Staging or verification failure cleans up staged output without deploying
- **WHEN** Pages staging or a verification step fails after `Build Package (dist)` or `Stage Pages Site (docs -> _site)` has executed
- **THEN** `saga-ci` executes compensating rollback (`undo()`) to remove `dist/` and any partial `_site/` output, exits non-zero before `$GITHUB_OUTPUT` enables deployment or downstream publishing, and neither GitHub Pages deployment nor npm publishing runs

## ADDED Requirements

### Requirement: Release tag command gates downstream npm publish job
The primary CI `saga-ci` workflow SHALL include a conditional release-tag check command that activates on release tag pushes (`refs/tags/v*`), validates the semver release tag, and exposes `publish_npm` (and `release_tag`) as `$GITHUB_OUTPUT` job outputs to conditionally enable the downstream `publish-npm` job.

#### Scenario: Push to release tag validates tag and enables publish-npm job
- **WHEN** a tag matching `refs/tags/v*` with a valid semver version (such as `v1.0.3` or `v1.0.3-beta.1`) is pushed and all verification steps succeed
- **THEN** the release-tag check command executes with status `SUCCESS`, `publish_npm=true` and `release_tag=<tag>` are written to `$GITHUB_OUTPUT`, and the downstream `publish-npm` job runs

#### Scenario: Push to branch skips release-tag gate and disables publish-npm job
- **WHEN** a commit is pushed to a branch (such as `refs/heads/main` or `refs/heads/feature`)
- **THEN** the release-tag check command records `Do = SKIPPED` and `Undo = N/A` in `$GITHUB_STEP_SUMMARY`, `publish_npm=false` is written to `$GITHUB_OUTPUT`, and the downstream `publish-npm` job is skipped

#### Scenario: Push to invalid release tag fails verification job and blocks publish-npm job
- **WHEN** a tag starting with `refs/tags/v` has an invalid semver suffix (such as `v1.0.3-bad!`)
- **THEN** the release-tag check command fails (`FAILED`), triggers compensating rollback in the verification job, writes `publish_npm=false` to `$GITHUB_OUTPUT`, exits non-zero, and the downstream `publish-npm` job does not run
