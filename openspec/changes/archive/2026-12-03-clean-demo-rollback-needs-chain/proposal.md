# Proposal

## Why

In the three rollback `Before (Multi-Job)` demo workflows (`demo-2-rollback-before.yml`, `demo-4-fanout-rollback-before.yml`, and `demo-6-rollback-fail-before.yml`), every `undo_*` job includes direct `needs:` edges back to earlier forward jobs alongside the failing/preceding job. Those extra `needs:` references draw crossing bypass lines across the GitHub Actions workflow graph instead of showing a clean chain where only the failing step connects into the rollback sequence and each compensation step connects only to the previous compensation step.

## What Changes

- Update `.github/workflows/demo-2-rollback-before.yml` so `undo_preview` depends solely on `[run_smoke_tests]` and `undo_shield` depends solely on `[undo_preview]`, dropping redundant forward-job `needs:` edges (`provision_preview`, `enable_shield`) and their direct `needs.<forward>.result == 'success'` checks.
- Update `.github/workflows/demo-4-fanout-rollback-before.yml` so `undo_auth_migrations` and `undo_billing_migrations` depend solely on `[switch_traffic]`, `undo_auth_db` depends solely on `[undo_auth_migrations]`, `undo_billing_db` depends solely on `[undo_billing_migrations]`, and `undo_shield` depends solely on `[undo_auth_db, undo_billing_db]`, removing all 7 bypass `needs:` edges from `enable_shield`, `auth_provision_db`, `auth_run_migrations`, `billing_provision_db`, and `billing_run_migrations`.
- Update `.github/workflows/demo-6-rollback-fail-before.yml` so `undo_database` depends solely on `[deploy_worker]` and `undo_ip` depends solely on `[undo_database]`, dropping redundant forward-job `needs:` edges (`create_database`, `allocate_ip`) and their direct checks.
- Update the `demo-workflows` spec so rollback `Before` workflows require a clean `needs:` chain (only the failing step connects into rollback, and each subsequent `undo_*` job depends only on its preceding `undo_*` job(s)) while preserving identical execution and `fail_on_demo_error` semantics.

## Capabilities

### New Capabilities

### Modified Capabilities
- `demo-workflows`: Refine `Before workflow models scenarios using native multi-job GitHub Actions YAML` so rollback `Before` workflows (Demos 2, 4, and 6) connect only the failing step to the entry rollback job(s) and chain each subsequent `undo_*` job solely from its preceding `undo_*` job(s) without forward-to-undo bypass `needs:` edges.

## Impact

- `.github/workflows/demo-2-rollback-before.yml`
- `.github/workflows/demo-4-fanout-rollback-before.yml`
- `.github/workflows/demo-6-rollback-fail-before.yml`
- `openspec/specs/demo-workflows/spec.md` (via delta spec)
- No changes to `src/`, `scripts/`, `docs/`, `demo-1-happy-before.yml`, `demo-3-fanout-before.yml`, `demo-5-continue-on-error-before.yml`, or any `demo-*-after.yml` workflow.
