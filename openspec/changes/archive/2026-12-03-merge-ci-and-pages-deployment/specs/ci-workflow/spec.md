# Spec Delta

## REMOVED Requirements

### Requirement: Primary CI workflow supports automatic and manual triggers
**Reason**: Replaced by a `push`-only trigger across all branches so CI executes automatically on every branch push while reserving wiki Pages deployment for pushes to `main`.
**Migration**: Push commits to any branch to run CI verification (`Primary CI workflow triggers on push`); push or merge to `main` to trigger wiki Pages deployment.

## MODIFIED Requirements

### Requirement: Primary CI orchestrates verification steps using saga-ci
The primary CI pipeline SHALL execute its verification checks and conditional Pages staging on the primary toolchain runner through a `saga-ci` workflow instance so that step execution, conditional skipping, parallel verification groups, reverse-order rollback, and `$GITHUB_STEP_SUMMARY` table rendering are dogfooded on every CI run.

#### Scenario: Dogfooded CI run emits aligned status table to GitHub Step Summary
- **WHEN** the primary CI job runs on `push` to `main` and completes all checks (`typecheck`, `build`, `test`, package export smoke check, example smoke runs, wiki docs verification, `npm pack --dry-run`, and Pages site staging)
- **THEN** the job writes the `saga-ci` Markdown status table (`### Deployment Workflow Status Table`) to `$GITHUB_STEP_SUMMARY` with `SUCCESS` status for every executed step

#### Scenario: Verification failure halts pipeline and records failure details
- **WHEN** any verification step inside the `saga-ci` CI runner exits non-zero
- **THEN** the CI runner marks that step `FAILED`, rolls back reversible steps in reverse order, writes the failure callout to `$GITHUB_STEP_SUMMARY`, and exits non-zero so the GitHub Actions job fails before Pages upload or deployment runs

## ADDED Requirements

### Requirement: Primary CI workflow triggers on push
The primary CI workflow in `.github/workflows/ci.yml` SHALL trigger automatically on `push` events across repository branches and SHALL NOT trigger on `pull_request` or `workflow_dispatch`.

#### Scenario: Push to any branch triggers CI pipeline
- **WHEN** a commit is pushed to any branch (including `main` or a feature branch)
- **THEN** the `CI` workflow triggers and executes a single verification job for that push

### Requirement: Single-job CI conditionally stages and deploys wiki to GitHub Pages on push to main
On `push` events targeting `main`, the CI workflow SHALL verify the static wiki files (`docs/index.html` and `docs/.nojekyll`), stage the site output (`_site/`) inside the `saga-ci` runner, and upload and deploy the GitHub Pages artifact within the same single executed job; on `push` events targeting any other branch, the workflow SHALL skip Pages staging and deployment while still executing all verification checks in a single job.

#### Scenario: Push to main verifies, stages, and deploys wiki in one job
- **WHEN** a commit is pushed to `refs/heads/main` and `saga-ci` verification succeeds
- **THEN** `[docs] Verify Wiki Docs` passes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` executes with status `SUCCESS`, and the same job uploads `_site/` and deploys to the `github-pages` environment

#### Scenario: Push to non-main branch skips Pages staging and deployment
- **WHEN** a commit is pushed to a branch other than `refs/heads/main`
- **THEN** `[docs] Verify Wiki Docs` executes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` records `Do = SKIPPED` and `Undo = N/A` in `$GITHUB_STEP_SUMMARY`, and no GitHub Pages artifact upload or deployment runs

#### Scenario: Staging or verification failure cleans up staged output without deploying
- **WHEN** Pages staging or a verification step fails after `Build Package (dist)` or `Stage Pages Site (docs -> _site)` has executed
- **THEN** `saga-ci` executes compensating rollback (`undo()`) to remove `dist/` and any partial `_site/` output, and GitHub Pages deployment does not run
