# ci-workflow Specification

## Purpose

Defines the repository's primary GitHub Actions CI pipeline behavior, dogfooding `saga-ci` to orchestrate verification checks, multi-version Node.js compatibility coverage, package export and example smoke tests, and `$GITHUB_STEP_SUMMARY` status reporting.

## Requirements

### Requirement: Primary CI workflow triggers on push
The primary CI workflow in `.github/workflows/update-page-and-build.yml` (`name: update-page-and-build`) SHALL trigger automatically on `push` events across repository branches and SHALL NOT trigger on `pull_request` or `workflow_dispatch`.

#### Scenario: Push to any branch triggers CI pipeline
- **WHEN** a commit is pushed to any branch (including `main` or a feature branch)
- **THEN** the `update-page-and-build` workflow triggers and executes a single YAML-defined job for that push

### Requirement: Primary CI orchestrates verification steps using saga-ci
The primary CI pipeline SHALL execute its verification checks and conditional Pages staging on the primary toolchain runner through a `saga-ci` workflow instance so that step execution, conditional skipping, parallel verification groups, reverse-order rollback, and `$GITHUB_STEP_SUMMARY` table rendering are dogfooded on every CI run.

#### Scenario: Dogfooded CI run emits aligned status table to GitHub Step Summary
- **WHEN** the primary CI job runs on `push` to `main` and completes all checks (`typecheck`, `build`, `test`, package export smoke check, example smoke runs, wiki docs verification, `npm pack --dry-run`, and Pages site staging)
- **THEN** the job writes the `saga-ci` Markdown status table (`### Deployment Workflow Status Table`) to `$GITHUB_STEP_SUMMARY` with `SUCCESS` status for every executed step

#### Scenario: Verification failure halts pipeline and records failure details
- **WHEN** any verification step inside the `saga-ci` CI runner exits non-zero
- **THEN** the CI runner marks that step `FAILED`, rolls back reversible steps in reverse order, writes the failure callout to `$GITHUB_STEP_SUMMARY`, and exits non-zero so the GitHub Actions job fails before Pages upload or deployment runs

### Requirement: CI verifies runtime compatibility on Node.js 24 against declared engine floor
Because `package.json` declares `engines.node >= 24.0.0`, the CI workflow SHALL validate TypeScript compilation, compiled `dist/` package execution, public subpath exports, unit tests, native TypeScript examples, and dry-run packaging on Node.js `24`.

#### Scenario: Compiled exports, unit tests, examples, and dry-run packaging pass on Node 24
- **WHEN** the primary CI job runs on Node.js `24`
- **THEN** TypeScript typechecking, package build, unit tests (`npm test`), compiled ESM imports (`.`, `./ci-workflow`, `./command`, `./group-command`, `./workflow-builder`), example scripts (`examples/01-basic-pipeline.ts`, `examples/02-parallel-fork-rollback.ts`, `examples/03-continue-on-error.ts`), and `npm pack --dry-run` all execute and succeed

### Requirement: Single-job CI conditionally stages and deploys wiki to GitHub Pages on push to main
The workflow SHALL run in a single job that verifies wiki files (`docs/index.html`, `docs/.nojekyll`), runs conditional staging (`_site/`) inside `saga-ci`, and emits `deploy_pages` to `$GITHUB_OUTPUT` to gate `github-pages` deployment on `main` while using a non-protected fallback environment on other branches.

#### Scenario: Push to main verifies, stages, and deploys wiki in one job
- **WHEN** a commit is pushed to `refs/heads/main` and `saga-ci` verification succeeds
- **THEN** the single job targets the `github-pages` environment, `[docs] Verify Wiki Docs` passes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` executes with status `SUCCESS`, `deploy_pages=true` is written to `$GITHUB_OUTPUT`, and the same job uploads `_site/` and deploys to GitHub Pages

#### Scenario: Push to non-main branch skips Pages staging and deployment
- **WHEN** a commit is pushed to a branch other than `refs/heads/main`
- **THEN** the single job targets the `ci` fallback environment instead of failing `github-pages` branch protection, `[docs] Verify Wiki Docs` executes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` records `Do = SKIPPED` and `Undo = N/A` in `$GITHUB_STEP_SUMMARY`, `deploy_pages=false` is written to `$GITHUB_OUTPUT`, and no GitHub Pages artifact upload or deployment runs

#### Scenario: Staging or verification failure cleans up staged output without deploying
- **WHEN** Pages staging or a verification step fails after `Build Package (dist)` or `Stage Pages Site (docs -> _site)` has executed
- **THEN** `saga-ci` executes compensating rollback (`undo()`) to remove `dist/` and any partial `_site/` output, exits non-zero before `$GITHUB_OUTPUT` enables deployment, and GitHub Pages deployment does not run
