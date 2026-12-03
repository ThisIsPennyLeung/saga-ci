# Spec Delta

## Purpose

Defines the pair of manually-triggered (`workflow_dispatch`) `[Demo]` GitHub Actions workflows that contrast naive multi-job GitHub Actions YAML ("Before") against single-job `saga-ci` orchestration ("After") across all six documentation wiki examples.

## ADDED Requirements

### Requirement: Demo workflows use [Demo] naming prefix and manual-only triggers
The repository SHALL provide two separate GitHub Actions workflows whose `name` values start with `[Demo]` and whose trigger is strictly `workflow_dispatch`:
- `.github/workflows/demo-before.yml` named `[Demo] Before: Multi-Job GitHub Actions`
- `.github/workflows/demo-after.yml` named `[Demo] After: Single-Job saga-ci`

#### Scenario: Demo workflows are manually triggered and never run on push or PR
- **WHEN** code is pushed to any branch or a pull request is opened
- **THEN** neither `[Demo] Before: Multi-Job GitHub Actions` nor `[Demo] After: Single-Job saga-ci` triggers automatically
- **AND** both appear in the GitHub Actions UI with a `Run workflow` (`workflow_dispatch`) trigger

### Requirement: Both demo workflows cover all six documentation wiki scenarios
Both `[Demo] Before: Multi-Job GitHub Actions` and `[Demo] After: Single-Job saga-ci` SHALL accept a `workflow_dispatch` `example` choice input supporting all six wiki examples (`happy`, `rollback`, `fanout`, `fanout-rollback`, `continue-on-error`, `rollback-fail`) as well as an `all` option to run every scenario in one dispatch.

#### Scenario: Selecting an individual wiki example runs only that scenario
- **WHEN** a user manually dispatches either `[Demo]` workflow with `example` set to one of `happy`, `rollback`, `fanout`, `fanout-rollback`, `continue-on-error`, or `rollback-fail`
- **THEN** only that scenario's steps/jobs execute, matching the topology and failure/rollback semantics defined for that example on the documentation wiki

#### Scenario: Selecting all runs every wiki scenario
- **WHEN** a user manually dispatches either `[Demo]` workflow with `example` set to `all`
- **THEN** all six wiki scenarios execute and report their results

### Requirement: Before workflow models scenarios using native multi-job GitHub Actions YAML
`[Demo] Before: Multi-Job GitHub Actions` SHALL express each scenario's steps, conditional skips, parallel fan-out branches, and failure compensations as separate GitHub Actions `jobs` connected with `needs:` and `if:` (`success()`, `failure()`, `!cancelled()`), illustrating per-job runner overhead and cross-job rollback YAML complexity.

#### Scenario: Before fan-out runs parallel branches across separate runner jobs
- **WHEN** `[Demo] Before: Multi-Job GitHub Actions` runs the `fanout` or `fanout-rollback` scenario
- **THEN** step 1 runs in its own job before separate `auth` and `billing` branch jobs execute concurrently via `needs:` dependencies, followed by a downstream finalize or `if: failure()` rollback job layer

### Requirement: After workflow executes scenarios inside a single job using saga-ci
`[Demo] After: Single-Job saga-ci` SHALL run the selected scenario(s) inside a single GitHub Actions job using `saga-ci` (`CiWorkFlow` and `GroupCommand`) and SHALL write the resulting aligned Markdown status table(s) and `> [!CAUTION]` failure callouts to `$GITHUB_STEP_SUMMARY`.

#### Scenario: Single-job After run renders Step Summary for selected scenario
- **WHEN** `[Demo] After: Single-Job saga-ci` runs any single scenario (such as `fanout-rollback`)
- **THEN** all forward steps, parallel branches, and compensating `undo()` rollbacks execute within one GitHub Actions job and `$GITHUB_STEP_SUMMARY` displays the final `saga-ci` status table and failure callouts

#### Scenario: Running all scenarios in After preserves all six summaries
- **WHEN** `[Demo] After: Single-Job saga-ci` runs with `example` set to `all`
- **THEN** `$GITHUB_STEP_SUMMARY` contains labeled sections and status tables for all six wiki examples rather than overwriting earlier tables

### Requirement: Intentional failure demos support configurable run outcome
Because four of the six wiki scenarios (`rollback`, `fanout-rollback`, `continue-on-error`, `rollback-fail`) intentionally trigger execution or rollback errors, the demo workflows SHALL provide a `workflow_dispatch` boolean option (such as `fail_on_demo_error`) so users can choose whether an intentional-failure demo exits non-zero (showing a realistic failed CI run) or completes cleanly after demonstrating rollback and summary reporting (useful when running `all` scenarios).

#### Scenario: Real failure status when fail_on_demo_error is enabled
- **WHEN** a user runs an intentional-failure scenario with `fail_on_demo_error` enabled (`true`)
- **THEN** rollback/error reporting executes as specified and the workflow job finishes with a failed status

#### Scenario: Clean summary inspection when fail_on_demo_error is disabled
- **WHEN** a user runs `all` (or an intentional-failure scenario) with `fail_on_demo_error` disabled (`false`)
- **THEN** the workflow still triggers the simulated errors and rollbacks, renders the `FAILED` / `REVERTED` / `> [!CAUTION]` summary output, and completes cleanly so all scenarios remain observable in one run
