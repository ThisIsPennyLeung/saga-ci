# Spec Delta

## Purpose

Defines the repository's primary GitHub Actions CI pipeline behavior, dogfooding `saga-ci` to orchestrate verification checks, multi-version Node.js compatibility coverage, package export and example smoke tests, and `$GITHUB_STEP_SUMMARY` status reporting.

## ADDED Requirements

### Requirement: Primary CI workflow supports automatic and manual triggers
The primary CI workflow in `.github/workflows/ci.yml` SHALL trigger automatically on `push` and `pull_request` events targeting `main` and SHALL also support manual execution via `workflow_dispatch`.

#### Scenario: Manual dispatch triggers CI pipeline
- **WHEN** a maintainer triggers the `CI` workflow manually via `workflow_dispatch`
- **THEN** the workflow executes the verification pipeline without requiring a git push or pull request

### Requirement: Primary CI orchestrates verification steps using saga-ci
The primary CI pipeline SHALL execute its verification checks on the primary toolchain runner through a `saga-ci` workflow instance so that step execution, conditional skipping, parallel verification groups, and `$GITHUB_STEP_SUMMARY` table rendering are dogfooded on every CI run.

#### Scenario: Dogfooded CI run emits aligned status table to GitHub Step Summary
- **WHEN** the primary CI job completes all verification checks (`typecheck`, `build`, `test`, package export smoke check, example smoke runs, and `npm pack --dry-run`)
- **THEN** the job writes the `saga-ci` Markdown status table (`### Deployment Workflow Status Table`) to `$GITHUB_STEP_SUMMARY` with `SUCCESS` status for executed checks

#### Scenario: Verification failure halts pipeline and records failure details
- **WHEN** any verification step inside the `saga-ci` CI runner exits non-zero
- **THEN** the CI runner marks that step `FAILED`, writes the failure callout to `$GITHUB_STEP_SUMMARY`, and exits non-zero so the GitHub Actions job fails

### Requirement: CI verifies runtime compatibility on Node.js 24 against declared engine floor
Because `package.json` declares `engines.node >= 24.0.0`, the CI workflow SHALL validate TypeScript compilation, compiled `dist/` package execution, public subpath exports, unit tests, native TypeScript examples, and dry-run packaging on Node.js `24`.

#### Scenario: Compiled exports, unit tests, examples, and dry-run packaging pass on Node 24
- **WHEN** the primary CI job runs on Node.js `24`
- **THEN** TypeScript typechecking, package build, unit tests (`npm test`), compiled ESM imports (`.`, `./ci-workflow`, `./command`, `./group-command`, `./workflow-builder`), example scripts (`examples/01-basic-pipeline.ts`, `examples/02-parallel-fork-rollback.ts`, `examples/03-continue-on-error.ts`), and `npm pack --dry-run` all execute and succeed
