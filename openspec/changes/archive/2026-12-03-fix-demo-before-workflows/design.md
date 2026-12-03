# Design

## Context

See [proposal.md](./proposal.md) for motivation. The project defines six paired GitHub Actions demo workflows under `.github/workflows/demo-{1..6}-*-{before,after}.yml`. Currently:
- `demo-1-happy-before.yml` omits an explicit `if:` on `promote_release` (`needs: [build_bundle]`), causing GitHub Actions' implicit `if: success()` to evaluate `false` because upstream ancestor `warm_cache` has `result == 'skipped'`.
- `demo-2-rollback-before.yml`, `demo-4-fanout-rollback-before.yml`, `demo-5-continue-on-error-before.yml`, and `demo-6-rollback-fail-before.yml` already guard their downstream undo / continuation jobs with `needs.<job>.result == 'failure'` (and `outputs.failed == 'true'` in Demos 2, 4, 6), but default `fail_on_demo_error` to `false` (turning `continue-on-error` to `true`), hiding job failures as green checkmarks with only raw `Process completed with exit code 1.` annotations.

## Goals / Non-Goals

**Goals:**
- Ensure `demo-1-happy-before.yml` executes `preflight` (success), `warm_cache` (skipped), `build_bundle` (success), and `promote_release` (success) in sync with `demo-1-happy-after.yml`.
- Ensure intentional-failure `Before` workflows (Demos 2, 4, 5, 6) show failed (red) status on their failing job(s) by default while still running all downstream rollback / continuation jobs.
- Preserve existing `After` workflow behavior unchanged (`fail_on_demo_error` continues defaulting to `false`).

**Non-Goals:**
- Changing `src/`, `scripts/demo-runner.ts`, or any `demo-*-after.yml` workflow.
- Making GitHub Actions report a green overall workflow badge when a job in the DAG fails (GitHub Actions always marks the overall workflow run failed if any job fails).

## Decisions

### 1. Explicit `if:` guard on `promote_release` in `demo-1-happy-before.yml`
- **Decision:** Add `if: ${{ !cancelled() && needs.build_bundle.result == 'success' }}` to `promote_release`.
- **Rationale:** GitHub Actions' implicit `if: success()` checks the entire transitive `needs` graph and returns `false` when `warm_cache` is `skipped`. Checking `needs.build_bundle.result == 'success'` explicitly scopes the check to the direct dependency `build_bundle` while respecting cancellation (`!cancelled()`).
- **Alternatives considered:** Adding `needs: [warm_cache, build_bundle]` with `|| skipped` — rejected because `promote_release` logically depends only on `build_bundle`.

### 2. Default `fail_on_demo_error` to `true` in `Before` failure workflows (keep input)
- **Decision:** Change `workflow_dispatch.inputs.fail_on_demo_error.default` from `false` to `true` in `demo-2-rollback-before.yml`, `demo-4-fanout-rollback-before.yml`, `demo-5-continue-on-error-before.yml`, and `demo-6-rollback-fail-before.yml`, keeping `continue-on-error: ${{ !inputs.fail_on_demo_error }}` and all existing `needs.<job>.result == 'failure'` conditions.
- **Rationale:** Minimal, reversible change. When dispatched with defaults (`fail_on_demo_error: true`), `continue-on-error` is `false`, so the failing job(s) exit `1` and turn red in GitHub Actions while every downstream `undo_*` / continuation job (whose `if:` checks `!cancelled()` and `result == 'failure'` / `outputs.failed == 'true'`) still runs and turns green. Users can still pass `fail_on_demo_error: false` if they explicitly want a green run.
- **Alternatives considered:** Removing `fail_on_demo_error` and `continue-on-error` entirely from `Before` — rejected because preserving the optional toggle avoids breaking callers who manually pass `fail_on_demo_error: false` while still delivering red failing jobs by default.

## Risks / Trade-offs

- **Overall workflow run shows failed in GitHub Actions Actions tab for `Before` failure demos** → Expected and desired: in GitHub Actions, a red job always marks the overall workflow run failed. Downstream rollback/continuation jobs inside the run still execute and show green.
- **Demo 4 `Before` output checks when a job fails** → Verified by inspection of `demo-4-fanout-rollback-before.yml`: `switch_traffic` uses `needs.billing_run_migrations.result == 'success'`, `undo_auth_migrations` and `undo_billing_migrations` check `needs.billing_run_migrations.result == 'failure' || ...`, and `undo_shield` checks `undo_auth_db` / `undo_billing_db` `result == 'success'`. All paths work when `billing_run_migrations` fails with `result == 'failure'`.
