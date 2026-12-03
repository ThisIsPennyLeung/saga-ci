# Proposal

## Why

In `[Demo 4: Fan-out Rollback] Before (Multi-Job)` (`.github/workflows/demo-4-fanout-rollback-before.yml`), Step 2.2 (`billing_run_migrations`) currently fails mid-fork, causing `switch_traffic` (Step 3, skipped) and the `undo_*` jobs to sit in the same GitHub Actions DAG column rather than showing rollback flowing cleanly after Step 3. Moving Demo 4's intentional failure to Step 3 across the `Before` workflow, `After` demo runner, wiki example, and specs gives AI agents and readers a clear, consistent `1 -> (2.1->2.2 || 2.1->2.2) -> 3 (fails) -> rollback` reference where `Before` and `After` match 1-to-1.

## What Changes

- Update `.github/workflows/demo-4-fanout-rollback-before.yml` so both `auth` and `billing` (`2.1 -> 2.2`) chains succeed, `switch_traffic` (Step 3) executes and fails (respecting `fail_on_demo_error`), and the rollback jobs (`undo_auth_migrations` & `undo_billing_migrations` -> `undo_auth_db` & `undo_billing_db` -> `undo_shield`) run strictly downstream of `switch_traffic`, omitting an undo job for the failed plain Step 3 to match `saga-ci` plain-step rollback semantics.
- Update `scripts/demo-runner.ts` (`'fanout-rollback'`) so `[Demo 4: Fan-out Rollback] After (saga-ci)` matches the same Step 3 failure and post-fork rollback (`2.2` -> `2.1` -> `Step 1` reverted; Step 3 `Do = FAILED`, `Undo = -`).
- Update `docs/index.html` (`example-fanout-rollback` copy, TypeScript snippet, and `fanoutRollback` simulator configuration) so the documentation wiki matches Demo 4's post-Step-3 failure and rollback behavior.
- Update `demo-workflows` and `docs-wiki` specs to reflect Step 3 failure and post-Step-3 rollback for Demo 4 / `Fan-out Rollback Example`.

## Capabilities

### New Capabilities

### Modified Capabilities
- `demo-workflows`: Update the `Before` fan-out requirement/scenario so `[Demo 4: Fan-out Rollback] Before (Multi-Job)` runs both parallel branches to completion, fails at Step 3 (`switch_traffic`), and runs the multi-job rollback chain strictly after Step 3 in parity with `[Demo 4: Fan-out Rollback] After (saga-ci)`.
- `docs-wiki`: Update `Fan-out Rollback Example` requirement/scenario so Step 3 executes after both parallel branches succeed, fails as a plain top-level step (`Do = FAILED`, `Undo = -`), and triggers reverse-order compensation of both `(2.1 -> 2.2)` branches and Step 1.

## Impact

- `.github/workflows/demo-4-fanout-rollback-before.yml`
- `scripts/demo-runner.ts` (and `[Demo 4: Fan-out Rollback] After (saga-ci)` behavior when invoking `--example fanout-rollback`)
- `docs/index.html` (`example-fanout-rollback` page and `fanoutRollback` simulator config)
- `openspec/specs/demo-workflows/spec.md` (via delta spec)
- `openspec/specs/docs-wiki/spec.md` (via delta spec)
- `examples/02-parallel-fork-rollback.ts` and `README.md` are unaffected (they illustrate a standalone `GroupCommand` mid-fork failure without Step 3).
