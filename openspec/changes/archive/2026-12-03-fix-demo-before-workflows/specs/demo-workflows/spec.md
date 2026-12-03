## MODIFIED Requirements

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
