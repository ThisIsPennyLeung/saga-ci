# Tasks

## 1. Before Multi-Job Workflow (`demo-4-fanout-rollback-before.yml`)

- [x] 1.1 Update `.github/workflows/demo-4-fanout-rollback-before.yml` so `billing_run_migrations` (Step 2.2 `[billing]`) succeeds cleanly without `outputs.failed` or `continue-on-error`, and `switch_traffic` (Step 3) executes after `[auth_run_migrations, billing_run_migrations]` succeed and fails (`outputs.failed`, `continue-on-error: ${{ !inputs.fail_on_demo_error }}`, `exit 1`); verify YAML syntax parses cleanly with Node/YAML or `python3 -c 'import yaml; ...'`.
- [x] 1.2 Update `undo_auth_migrations` and `undo_billing_migrations` in `.github/workflows/demo-4-fanout-rollback-before.yml` to depend on `[auth_run_migrations, billing_run_migrations, switch_traffic]` and trigger when `switch_traffic` fails (`needs.switch_traffic.result == 'failure' || needs.switch_traffic.outputs.failed == 'true'`), leaving `undo_auth_db`, `undo_billing_db`, and `undo_shield` wired downstream without adding an `undo_switch_traffic` job; verify by inspecting the `needs:` and `if:` graph across all 11 jobs.

## 2. After Runner Parity (`scripts/demo-runner.ts`)

- [x] 2.1 Update `WIKI_DEMOS['fanout-rollback']` in `scripts/demo-runner.ts` so `billingChain`'s `Run Migrations` succeeds and Step 3 (`Switch Traffic & Finalize`) fails with `failDo`, matching `.github/workflows/demo-4-fanout-rollback-before.yml` Step 3 failure semantics; verify by running `node scripts/demo-runner.ts --example fanout-rollback --fail-on-error false --delay-ms 10` with `GITHUB_STEP_SUMMARY` set to a temp file and confirming `1`, `2.1`, `2.2` show `SUCCESS / REVERTED`, Step 3 shows `FAILED / -`, and `> [!CAUTION]` reports Step 3.

## 3. Documentation Wiki & Simulator (`docs/index.html`)

- [x] 3.1 Update the `example-fanout-rollback` page prose and TypeScript code example in `docs/index.html` to describe and demonstrate Step 3 (`Switch Traffic & Finalize`) failing after both `(2.1 --> 2.2)` branches succeed, triggering rollback of both branches and Step 1; verify no stale `[billing] 2.2` failure references remain in the `example-fanout-rollback` section.
- [x] 3.2 Update `SIM_SCENARIOS.fanoutRollback` in `docs/index.html` so `[billing] Run Migrations` has `behavior: 'ok'` and `Switch Traffic & Finalize` has `behavior: 'fail'` with the matching error message; verify by checking the simulator config and confirming Step 3 renders `Do = FAILED`, `Undo = -` while Steps `2.2`, `2.1`, and `1` revert in reverse order.

## 4. Integration Verification

- [x] 4.1 Run `npm run typecheck` and `npm test` to confirm all existing TypeScript checks and test suites pass without regressions.
- [x] 4.2 Run `node scripts/demo-runner.ts --example all --fail-on-error false --delay-ms 10` and inspect the Step Summary output for Demo 4 alongside `.github/workflows/demo-4-fanout-rollback-before.yml` to verify 1-to-1 Before/After parity.
