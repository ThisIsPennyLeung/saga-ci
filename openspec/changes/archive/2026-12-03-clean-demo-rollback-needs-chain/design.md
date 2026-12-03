# Design

## Context

See [proposal.md](./proposal.md) for motivation. Across the six `Before (Multi-Job)` workflows under `.github/workflows/demo-{1..6}-*-before.yml`:
- Demos 1, 3, and 5 already form clean DAGs with no bypass edges.
- Demos 2, 4, and 6 currently list earlier forward jobs alongside the failing/preceding job in each `undo_*` job's `needs:` array (2 extra edges in Demo 2, 7 extra edges in Demo 4, and 2 extra edges in Demo 6).

In GitHub Actions, each entry in `needs:` renders an edge in the workflow run graph. Because every forward job in Demos 2, 4, and 6 executes linearly (or in strict fan-out/fan-in stages) without `if: always()` or `continue-on-error` prior to the intentional failure job, the failing job can only execute if all upstream forward jobs succeeded.

## Goals / Non-Goals

**Goals:**
- Simplify `needs:` and `if:` expressions across `demo-2-rollback-before.yml`, `demo-4-fanout-rollback-before.yml`, and `demo-6-rollback-fail-before.yml` so only the failing step connects into the rollback subgraph and each `undo_*` job connects solely to its preceding `undo_*` job(s).
- Preserve identical runtime execution, skipped-branch protection, and `fail_on_demo_error` (`true` and `false`) behavior across all three workflows.

**Non-Goals:**
- Changing forward-step topologies, job names, log outputs, or `fail_on_demo_error` defaults.
- Modifying `demo-1-happy-before.yml`, `demo-3-fanout-before.yml`, `demo-5-continue-on-error-before.yml`, any `demo-*-after.yml` workflow, `scripts/demo-runner.ts`, `docs/index.html`, or `src/`.

## Decisions

### 1. Rely on transitive forward gating in `if:` expressions when removing forward `needs:` edges
- **Decision:** Remove direct forward-job IDs from every `undo_*` `needs:` array and remove the corresponding `needs.<forward>.result == 'success'` clauses from each `if:` expression:
  - **Demo 2 (`demo-2-rollback-before.yml`)**:
    - `undo_preview`: `needs: [run_smoke_tests]`, `if: ${{ !cancelled() && (needs.run_smoke_tests.result == 'failure' || needs.run_smoke_tests.outputs.failed == 'true') }}`
    - `undo_shield`: `needs: [undo_preview]`, `if: ${{ !cancelled() && (needs.undo_preview.result == 'success' || needs.undo_preview.result == 'failure') }}`
  - **Demo 4 (`demo-4-fanout-rollback-before.yml`)**:
    - `undo_auth_migrations` & `undo_billing_migrations`: `needs: [switch_traffic]`, `if: ${{ !cancelled() && (needs.switch_traffic.result == 'failure' || needs.switch_traffic.outputs.failed == 'true') }}`
    - `undo_auth_db`: `needs: [undo_auth_migrations]`, `if: ${{ !cancelled() && needs.undo_auth_migrations.result == 'success' }}`
    - `undo_billing_db`: `needs: [undo_billing_migrations]`, `if: ${{ !cancelled() && needs.undo_billing_migrations.result == 'success' }}`
    - `undo_shield`: `needs: [undo_auth_db, undo_billing_db]`, `if: ${{ !cancelled() && (needs.undo_auth_db.result == 'success' || needs.undo_billing_db.result == 'success') }}`
  - **Demo 6 (`demo-6-rollback-fail-before.yml`)**:
    - `undo_database`: `needs: [deploy_worker]`, `if: ${{ !cancelled() && (needs.deploy_worker.result == 'failure' || needs.deploy_worker.outputs.failed == 'true') }}`
    - `undo_ip`: `needs: [undo_database]`, `if: ${{ !cancelled() && (needs.undo_database.result == 'failure' || needs.undo_database.outputs.failed == 'true' || needs.undo_database.result == 'success') }}`
- **Rationale:** Every forward job preceding the failure job uses GitHub Actions' default `success()` gating (or explicit `needs.*.result == 'success'` on `switch_traffic`). If any earlier forward job fails or is skipped, the failing job is `skipped` (`result == 'skipped'`, `outputs.failed != 'true'`), so the entry `undo_*` job evaluates to `false` and is skipped, and downstream `undo_*` jobs check only `'success'`/`'failure'` (never `'skipped'`), preventing unintended execution.
- **Alternatives considered:** Removing forward edges only on the entry `undo_*` jobs while keeping `[auth_provision_db, undo_auth_migrations]` etc. on later `undo_*` jobs — rejected because it leaves crossing edges in Demo 4 and does not clean up Demos 2 and 6.

## Risks / Trade-offs

- **Skipped upstream job could accidentally trigger an `undo_*` job if an `if:` clause allowed `'skipped'`** → Mitigated by ensuring entry `undo_*` conditions check only `result == 'failure' || outputs.failed == 'true'` and subsequent `undo_*` conditions check only `'success'` (or `'success' || 'failure'` in Demos 2 and 6), never `always()` or `'skipped'`.
- **Existing unarchived `fix-demo-before-workflows` change** → Its `demo-workflows` delta modifies `Each wiki example has a dedicated Before and After demo workflow pair` and `Intentional failure demos support configurable run outcome`, whereas this change modifies `Before workflow models scenarios using native multi-job GitHub Actions YAML`, so the spec deltas do not overlap.
