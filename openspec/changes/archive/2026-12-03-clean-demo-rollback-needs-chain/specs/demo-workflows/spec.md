## MODIFIED Requirements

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
