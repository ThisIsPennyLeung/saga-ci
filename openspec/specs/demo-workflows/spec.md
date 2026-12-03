# demo-workflows Specification

## Purpose

Defines the pair of manually-triggered (`workflow_dispatch`) `[Demo]` GitHub Actions workflows that contrast naive multi-job GitHub Actions YAML ("Before") against single-job `saga-ci` orchestration ("After") across all six documentation wiki examples.

## Requirements

### Requirement: Demo workflows use [Demo] naming prefix and manual-only triggers
The repository SHALL provide twelve separate GitHub Actions workflows (six Before/After pairs) whose `name` values follow `[Demo N: <Example>] Before (Multi-Job)` and `[Demo N: <Example>] After (saga-ci)` (`N` from `1` to `6`) and whose trigger is strictly `workflow_dispatch`.

#### Scenario: Demo workflows are manually triggered and never run on push or PR
- **WHEN** code is pushed to any branch or a pull request is opened
- **THEN** none of the twelve `[Demo N: ...]` workflows trigger automatically
- **AND** all twelve appear in the GitHub Actions UI grouped by demo number with a `Run workflow` (`workflow_dispatch`) trigger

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

#### Scenario: Demo 1 Before executes Steps 1, 3, and 4 while skipping only Step 2
- **WHEN** `[Demo 1: Happy] Before (Multi-Job)` is dispatched
- **THEN** Step 1 (`preflight`) succeeds, Step 2 (`warm_cache`) is skipped, Step 3 (`build_bundle`) succeeds, and Step 4 (`promote_release`) executes and succeeds, matching `[Demo 1: Happy] After (saga-ci)`

### Requirement: Before workflow models scenarios using native multi-job GitHub Actions YAML
Each `[Demo N: <Example>] Before (Multi-Job)` workflow SHALL express its steps, conditional skips, parallel branches, and compensations as separate GitHub Actions `jobs` connected with `needs:` and `if:` (`success()`, `failure()`, `!cancelled()`). In rollback `Before` workflows, only the failing job SHALL connect via `needs:` to the entry rollback job(s), and each subsequent `undo_*` job SHALL depend solely on its preceding `undo_*` job(s).

#### Scenario: Before fan-out runs parallel branches across separate runner jobs
- **WHEN** `[Demo 3: Fan-out] Before (Multi-Job)` runs
- **THEN** step 1 runs in its own job before separate `auth` and `billing` branch jobs execute concurrently via `needs:` dependencies and succeed, followed by a downstream finalize job (`switch_traffic`)

#### Scenario: Before sequential rollback chains strictly from the failing step
- **WHEN** `[Demo 2: Rollback] Before (Multi-Job)` runs
- **THEN** steps 1 through 3 (`preflight` -> `enable_shield` -> `provision_preview`) succeed and step 4 (`run_smoke_tests`) fails (respecting `fail_on_demo_error`)
- **AND** `undo_preview` depends via `needs:` solely on `[run_smoke_tests]` and `undo_shield` depends solely on `[undo_preview]` without bypass `needs:` edges from `provision_preview` or `enable_shield`

#### Scenario: Before fan-out rollback executes rollback after step 3 failure
- **WHEN** `[Demo 4: Fan-out Rollback] Before (Multi-Job)` runs
- **THEN** step 1 runs in its own job before separate `auth` and `billing` branch chains (`2.1` then `2.2`) execute concurrently and succeed
- **AND** step 3 (`switch_traffic`) runs after both branches succeed and fails (respecting `fail_on_demo_error`)
- **AND** the rollback job layer (`undo_auth_migrations` and `undo_billing_migrations` -> `undo_auth_db` and `undo_billing_db` -> `undo_shield`) executes strictly downstream of step 3 without an undo job for the failed plain step 3
- **AND** `undo_auth_migrations` and `undo_billing_migrations` depend via `needs:` solely on `[switch_traffic]`, `undo_auth_db` depends solely on `[undo_auth_migrations]`, `undo_billing_db` depends solely on `[undo_billing_migrations]`, and `undo_shield` depends solely on `[undo_auth_db, undo_billing_db]`

#### Scenario: Before rollback-fail chains strictly from the failing step through best-effort compensation
- **WHEN** `[Demo 6: Rollback Fail] Before (Multi-Job)` runs
- **THEN** steps 1 and 2 (`allocate_ip` -> `create_database`) succeed and step 3 (`deploy_worker`) fails (respecting `fail_on_demo_error`)
- **AND** `undo_database` depends via `needs:` solely on `[deploy_worker]` and fails (respecting `fail_on_demo_error`)
- **AND** `undo_ip` depends via `needs:` solely on `[undo_database]` and still executes and succeeds without bypass `needs:` edges from `create_database` or `allocate_ip`

### Requirement: Per-example After workflows execute inside a single job using saga-ci
Each `[Demo N: <Example>] After (saga-ci)` workflow SHALL run its wiki scenario inside a single GitHub Actions job using `saga-ci` (`CiWorkFlow` and `GroupCommand`) and SHALL write the resulting aligned Markdown status table and `> [!CAUTION]` failure callouts (when applicable) to `$GITHUB_STEP_SUMMARY`.

#### Scenario: Single-job After run renders Step Summary for its scenario
- **WHEN** any `[Demo N: <Example>] After (saga-ci)` workflow runs (such as `[Demo 4: Fan-out Rollback] After (saga-ci)`)
- **THEN** all forward steps, parallel branches, and compensating `undo()` rollbacks execute within one GitHub Actions job and `$GITHUB_STEP_SUMMARY` displays the final `saga-ci` status table and failure callouts

### Requirement: Intentional failure demos support configurable run outcome
The eight workflows for the four intentional-failure scenarios (Demos 2, 4, 5, and 6 Before and After) SHALL provide a `workflow_dispatch` boolean input `fail_on_demo_error`—defaulting to `true` in the `Before` workflows so failing jobs visibly fail in GitHub Actions while downstream rollback or continuation jobs still run, and defaulting to `false` in the `After` workflows so single-job runs complete cleanly while rendering rollback and summary details.

#### Scenario: Real failure status when fail_on_demo_error is enabled
- **WHEN** a user runs an intentional-failure scenario workflow with `fail_on_demo_error` enabled (`true`, the default for `Before`)
- **THEN** the intentional-failure job(s) or step exit non-zero and render as failed in GitHub Actions
- **AND** in `Before` workflows, downstream rollback or `continue-on-error` continuation jobs still execute
- **AND** in `After` workflows, rollback and `$GITHUB_STEP_SUMMARY` rendering still complete before the job finishes with a failed status

#### Scenario: Clean summary inspection when fail_on_demo_error is disabled
- **WHEN** a user runs an intentional-failure scenario workflow with `fail_on_demo_error` disabled (`false`, the default for `After`)
- **THEN** the workflow still triggers the simulated errors and rollbacks, renders the `FAILED` / `REVERTED` / `> [!CAUTION]` summary output (in `After`), and completes cleanly without failing the workflow job
