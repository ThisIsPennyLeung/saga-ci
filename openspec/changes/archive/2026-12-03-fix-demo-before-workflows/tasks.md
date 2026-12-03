# Tasks

## 1. Fix Demo 1 Before Happy Path

- [x] 1.1 Add `if: ${{ !cancelled() && needs.build_bundle.result == 'success' }}` to the `promote_release` job in `.github/workflows/demo-1-happy-before.yml` and verify YAML validity plus that `promote_release` still depends on `[build_bundle]` without skipping Step 4 when `warm_cache` is skipped.

## 2. Default `fail_on_demo_error` to `true` in Before Failure Demos

- [x] 2.1 Update `workflow_dispatch.inputs.fail_on_demo_error.default` from `false` to `true` in `.github/workflows/demo-2-rollback-before.yml` and verify `undo_preview` and `undo_shield` `if:` conditions continue matching `needs.run_smoke_tests.result == 'failure'`.
- [x] 2.2 Update `workflow_dispatch.inputs.fail_on_demo_error.default` from `false` to `true` in `.github/workflows/demo-4-fanout-rollback-before.yml` and verify `switch_traffic` skips while `undo_auth_*`, `undo_billing_*`, and `undo_shield` `if:` conditions match `needs.billing_run_migrations.result == 'failure'`.
- [x] 2.3 Update `workflow_dispatch.inputs.fail_on_demo_error.default` from `false` to `true` in `.github/workflows/demo-5-continue-on-error-before.yml` and verify `delete_dns` and `purge_cache` `if:` conditions match `needs.delete_container.result == 'failure'`.
- [x] 2.4 Update `workflow_dispatch.inputs.fail_on_demo_error.default` from `false` to `true` in `.github/workflows/demo-6-rollback-fail-before.yml` and verify `undo_database` and `undo_ip` `if:` conditions match `result == 'failure'`.

## 3. Verification

- [x] 3.1 Parse-validate all modified `.github/workflows/demo-*-before.yml` files as valid YAML, verify `demo-*-after.yml` files remain unmodified (`fail_on_demo_error` still defaults to `false`), and run `npm test` to confirm the existing suite passes.
