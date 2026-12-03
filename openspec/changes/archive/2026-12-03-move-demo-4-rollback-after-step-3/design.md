# Design

## Context

See [proposal.md](./proposal.md) for motivation. Currently, Demo 4 (`Fan-out Rollback`) triggers its intentional failure at `2.2 [billing]` (`billing_run_migrations` in `.github/workflows/demo-4-fanout-rollback-before.yml`, `'fanout-rollback'` in `scripts/demo-runner.ts`, and `example-fanout-rollback` / `fanoutRollback` in `docs/index.html`). Because `switch_traffic` (Step 3) and the initial `undo_*` jobs share `needs: [auth_run_migrations, billing_run_migrations]`, GitHub Actions renders Step 3 (skipped) and `Undo 2.2` in the same graph column. Moving the intentional failure to Step 3 (`switch_traffic`) places the rollback chain strictly downstream of Step 3 while maintaining 1-to-1 parity across `Before`, `After`, the demo runner, and the documentation wiki.

## Goals / Non-Goals

**Goals:**
- Make `.github/workflows/demo-4-fanout-rollback-before.yml` execute `1 -> (2.1->2.2 || 2.1->2.2) -> 3 (fails) -> rollback` cleanly in the GitHub Actions DAG, respecting `fail_on_demo_error`.
- Keep `[Demo 4: Fan-out Rollback] After (saga-ci)` (`scripts/demo-runner.ts`), the wiki example (`docs/index.html`), and the specs aligned on the same Step 3 failure and `Do = FAILED / Undo = -` behavior.
- Match `saga-ci` compensation semantics exactly (no undo job for a failed plain top-level Step 3; reverse-order compensation for completed group branches `2.2 -> 2.1` and Step 1).

**Non-Goals:**
- Changing `src/` core workflow or group execution semantics.
- Changing Demos 1, 2, 3, 5, or 6 (already aligned in structure and parity).
- Modifying `examples/02-parallel-fork-rollback.ts`, `README.md`, or the Step Summary docs snippet (`docs/index.html` `step-summary` page), which demonstrate a standalone `GroupCommand` mid-fork failure without Step 3.

## Decisions

### 1. Move intentional failure from `billing_run_migrations` (2.2) to `switch_traffic` (Step 3) in `demo-4-fanout-rollback-before.yml`
- **Decision:** Remove `outputs.failed` and the failing step from `billing_run_migrations` so both `auth` and `billing` `(2.1 -> 2.2)` chains succeed. Move `outputs.failed`, `continue-on-error: ${{ !inputs.fail_on_demo_error }}`, and the non-zero failure exit to `switch_traffic` (`name: "Step 3 - Switch Traffic & Finalize (Fails)"`, e.g., `Error: Traffic switch health probe failed (503)`).
- **Rationale:** Places the failure at the post-fork join step so `switch_traffic` runs, fails visibly when `fail_on_demo_error` is `true`, and triggers rollback strictly after Step 3.
- **Alternatives considered:** Keeping the failure at `2.2` and adding `switch_traffic` to `undo_*` `needs:` purely for visual DAG ordering — rejected because the user explicitly wants Step 3 to be the failing point so AI agents reading the YAML see a clean forward-until-failure -> rollback structure.

### 2. Wire `undo_auth_migrations` and `undo_billing_migrations` directly downstream of `switch_traffic` without `undo_switch_traffic`
- **Decision:** Set `needs: [auth_run_migrations, billing_run_migrations, switch_traffic]` (or `needs: [switch_traffic]` with `auth_run_migrations`/`billing_run_migrations` checked via `switch_traffic` preconditions) — specifically `needs: [auth_run_migrations, billing_run_migrations, switch_traffic]` with `if: ${{ !cancelled() && needs.auth_run_migrations.result == 'success' && needs.billing_run_migrations.result == 'success' && (needs.switch_traffic.result == 'failure' || needs.switch_traffic.outputs.failed == 'true') }}` — and do **not** add an `undo_switch_traffic` job.
- **Rationale:** Explicit `needs` on `switch_traffic` guarantees GitHub Actions renders `Undo 2.2 [auth]` and `Undo 2.2 [billing]` in the column immediately after `Step 3`, and checking the two branch results explicitly avoids relying solely on transitive `switch_traffic` gating. Omitting `undo_switch_traffic` matches `CiWorkFlow` semantics where a failed plain top-level step has `Do = FAILED` and `Undo = -`.
- **Alternatives considered:** Adding an `undo_switch_traffic` job — rejected because it would diverge from `saga-ci` plain-step rollback behavior (`After` does not run `undo()` on a failed plain top-level step) and mislead AI agents revamping `Before` into `saga-ci`.

### 3. Synchronize `scripts/demo-runner.ts` (`'fanout-rollback'`) and `docs/index.html` (`example-fanout-rollback` & `fanoutRollback`)
- **Decision:** Update `WIKI_DEMOS['fanout-rollback']` in `scripts/demo-runner.ts` so `billingChain`'s `Run Migrations` succeeds (`delayMs`) and Step 3 (`Switch Traffic & Finalize`) fails (`failDo: 'Traffic switch health probe failed (503)'`). Update `docs/index.html` (`example-fanout-rollback` prose, code snippet, and `SIM_SCENARIOS.fanoutRollback`) to match.
- **Rationale:** Ensures `[Demo 4: Fan-out Rollback] After (saga-ci)` and the interactive wiki simulator produce the exact same execution and rollback outcome as `[Demo 4: Fan-out Rollback] Before (Multi-Job)`.
- **Alternatives considered:** Leaving `After` / docs failing at `2.2` — rejected because `Before` and `After` would demonstrate conflicting scenarios.

## Risks / Trade-offs

- **Loss of mid-fork `Promise.allSettled` failure showcase in Demo 4** → Acceptable trade-off per user direction; `examples/02-parallel-fork-rollback.ts` and `test/group-rollback.test.mjs` continue covering mid-fork `GroupCommand` branch-failure settlement and child rollback.
- **Existing `fix-demo-before-workflows` delta spec not yet archived** → Its delta modifies `Each wiki example has a dedicated Before and After demo workflow pair` and `Intentional failure demos support configurable run outcome` in `demo-workflows`, while this change modifies `Before workflow models scenarios using native multi-job GitHub Actions YAML`, avoiding delta overlap.
