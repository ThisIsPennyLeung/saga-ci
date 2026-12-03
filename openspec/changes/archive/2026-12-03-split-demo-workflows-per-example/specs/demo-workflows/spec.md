# Spec Delta

## ADDED Requirements

### Requirement: Each wiki example has a dedicated Before and After demo workflow pair
The repository SHALL provide six paired Before/After workflows corresponding 1-to-1 to the six documentation wiki examples (`Happy`, `Rollback`, `Fan-out`, `Fan-out Rollback`, `Continue on Error`, and `Rollback Fail`) without an `example` selector input.

#### Scenario: All six wiki examples map to numbered workflow files
- **WHEN** inspecting `.github/workflows/`
- **THEN** the following six Before/After pairs exist:
  - `demo-1-happy-before.yml` (`[Demo 1: Happy] Before (Multi-Job)`) and `demo-1-happy-after.yml` (`[Demo 1: Happy] After (saga-ci)`)
  - `demo-2-rollback-before.yml` (`[Demo 2: Rollback] Before (Multi-Job)`) and `demo-2-rollback-after.yml` (`[Demo 2: Rollback] After (saga-ci)`)
  - `demo-3-fanout-before.yml` (`[Demo 3: Fan-out] Before (Multi-Job)`) and `demo-3-fanout-after.yml` (`[Demo 3: Fan-out] After (saga-ci)`)
  - `demo-4-fanout-rollback-before.yml` (`[Demo 4: Fan-out Rollback] Before (Multi-Job)`) and `demo-4-fanout-rollback-after.yml` (`[Demo 4: Fan-out Rollback] After (saga-ci)`)
  - `demo-5-continue-on-error-before.yml` (`[Demo 5: Continue on Error] Before (Multi-Job)`) and `demo-5-continue-on-error-after.yml` (`[Demo 5: Continue on Error] After (saga-ci)`)
  - `demo-6-rollback-fail-before.yml` (`[Demo 6: Rollback Fail] Before (Multi-Job)`) and `demo-6-rollback-fail-after.yml` (`[Demo 6: Rollback Fail] After (saga-ci)`)

#### Scenario: Dispatching any demo workflow runs only its dedicated wiki scenario
- **WHEN** a user manually dispatches any `[Demo N: <Example>] Before (Multi-Job)` or `[Demo N: <Example>] After (saga-ci)` workflow
- **THEN** only that scenario's jobs or steps execute, matching the topology, conditional skips, and failure/rollback semantics defined for that example on the documentation wiki

### Requirement: Per-example After workflows execute inside a single job using saga-ci
Each `[Demo N: <Example>] After (saga-ci)` workflow SHALL run its wiki scenario inside a single GitHub Actions job using `saga-ci` (`CiWorkFlow` and `GroupCommand`) and SHALL write the resulting aligned Markdown status table and `> [!CAUTION]` failure callouts (when applicable) to `$GITHUB_STEP_SUMMARY`.

#### Scenario: Single-job After run renders Step Summary for its scenario
- **WHEN** any `[Demo N: <Example>] After (saga-ci)` workflow runs (such as `[Demo 4: Fan-out Rollback] After (saga-ci)`)
- **THEN** all forward steps, parallel branches, and compensating `undo()` rollbacks execute within one GitHub Actions job and `$GITHUB_STEP_SUMMARY` displays the final `saga-ci` status table and failure callouts

## MODIFIED Requirements

### Requirement: Demo workflows use [Demo] naming prefix and manual-only triggers
The repository SHALL provide twelve separate GitHub Actions workflows (six Before/After pairs) whose `name` values follow `[Demo N: <Example>] Before (Multi-Job)` and `[Demo N: <Example>] After (saga-ci)` (`N` from `1` to `6`) and whose trigger is strictly `workflow_dispatch`.

#### Scenario: Demo workflows are manually triggered and never run on push or PR
- **WHEN** code is pushed to any branch or a pull request is opened
- **THEN** none of the twelve `[Demo N: ...]` workflows trigger automatically
- **AND** all twelve appear in the GitHub Actions UI grouped by demo number with a `Run workflow` (`workflow_dispatch`) trigger

### Requirement: Before workflow models scenarios using native multi-job GitHub Actions YAML
Each `[Demo N: <Example>] Before (Multi-Job)` workflow SHALL express its scenario's steps, conditional skips, parallel fan-out branches, and failure compensations as separate GitHub Actions `jobs` connected with `needs:` and `if:` (`success()`, `failure()`, `!cancelled()`), illustrating per-job runner overhead and cross-job rollback YAML complexity without unrelated scenario jobs in the graph.

#### Scenario: Before fan-out runs parallel branches across separate runner jobs
- **WHEN** `[Demo 3: Fan-out] Before (Multi-Job)` or `[Demo 4: Fan-out Rollback] Before (Multi-Job)` runs
- **THEN** step 1 runs in its own job before separate `auth` and `billing` branch jobs execute concurrently via `needs:` dependencies, followed by a downstream finalize or `if: failure()` rollback job layer

### Requirement: Intentional failure demos support configurable run outcome
The eight workflows for the four intentional-failure scenarios (Demos 2, 4, 5, and 6 Before and After) SHALL provide a `workflow_dispatch` boolean input `fail_on_demo_error` (defaulting to `false`) so users can choose whether an intentional-failure demo exits non-zero or completes cleanly after demonstrating rollback and summary reporting.

#### Scenario: Real failure status when fail_on_demo_error is enabled
- **WHEN** a user runs an intentional-failure scenario workflow with `fail_on_demo_error` enabled (`true`)
- **THEN** rollback/error reporting executes as specified and the workflow job finishes with a failed status

#### Scenario: Clean summary inspection when fail_on_demo_error is disabled
- **WHEN** a user runs an intentional-failure scenario workflow with `fail_on_demo_error` disabled (`false`)
- **THEN** the workflow still triggers the simulated errors and rollbacks, renders the `FAILED` / `REVERTED` / `> [!CAUTION]` summary output (in `After`), and completes cleanly so the full job graph and Step Summary remain inspectable

## REMOVED Requirements

### Requirement: Both demo workflows cover all six documentation wiki scenarios
**Reason**: Replaced by six separate Before/After workflow pairs (12 workflows total), removing the `example` choice input and `all` workflow dispatch mode.
**Migration**: Dispatch the desired `[Demo N: <Example>] Before (Multi-Job)` or `[Demo N: <Example>] After (saga-ci)` workflow directly; `scripts/demo-runner.ts --example all` remains available for local CLI execution.

### Requirement: After workflow executes scenarios inside a single job using saga-ci
**Reason**: Replaced by per-example `After` workflows (`Per-example After workflows execute inside a single job using saga-ci`), eliminating the single combined `all` GitHub Actions dispatch.
**Migration**: Dispatch individual `[Demo N: <Example>] After (saga-ci)` workflows in GitHub Actions, or run `node scripts/demo-runner.ts --example all` locally.
