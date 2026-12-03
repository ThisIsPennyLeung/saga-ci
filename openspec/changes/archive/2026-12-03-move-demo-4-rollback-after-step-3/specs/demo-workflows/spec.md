## MODIFIED Requirements

### Requirement: Before workflow models scenarios using native multi-job GitHub Actions YAML
Each `[Demo N: <Example>] Before (Multi-Job)` workflow SHALL express its scenario's steps, conditional skips, parallel fan-out branches, and failure compensations as separate GitHub Actions `jobs` connected with `needs:` and `if:` (`success()`, `failure()`, `!cancelled()`), illustrating per-job runner overhead and cross-job rollback YAML complexity without unrelated scenario jobs in the graph.

#### Scenario: Before fan-out runs parallel branches across separate runner jobs
- **WHEN** `[Demo 3: Fan-out] Before (Multi-Job)` runs
- **THEN** step 1 runs in its own job before separate `auth` and `billing` branch jobs execute concurrently via `needs:` dependencies and succeed, followed by a downstream finalize job (`switch_traffic`)

#### Scenario: Before fan-out rollback executes rollback after step 3 failure
- **WHEN** `[Demo 4: Fan-out Rollback] Before (Multi-Job)` runs
- **THEN** step 1 runs in its own job before separate `auth` and `billing` branch chains (`2.1` then `2.2`) execute concurrently and succeed
- **AND** step 3 (`switch_traffic`) runs after both branches succeed and fails (respecting `fail_on_demo_error`)
- **AND** the rollback job layer (`undo_auth_migrations` and `undo_billing_migrations` -> `undo_auth_db` and `undo_billing_db` -> `undo_shield`) executes strictly downstream of step 3 without an undo job for the failed plain step 3
