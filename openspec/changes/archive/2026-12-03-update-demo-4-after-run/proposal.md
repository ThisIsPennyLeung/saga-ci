# Proposal

## Why

`docs/assets/demo-4-fan-out-rollback-after.png` has been updated to a fresh capture from `[Demo 4: Fan-out Rollback] After (saga-ci)` Run `#3` (`https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47189117791`, `20s`, `1 job`), which now demonstrates the updated Step 3 (`Switch Traffic & Finalize`) failure and parallel rollback of Steps `1`, `2.1`, and `2.2`. The documentation wiki (`docs/index.html`) and `README.md` still point to the previous Run `#2` URL (`47177563113`), `22s` duration, and discrepancy notes explaining that Run `#2` failed at Step 2.2 instead of Step 3.

## What Changes

- **Update Demo 4 After metadata in `docs/index.html`:** Update `DEMO_RUNS.fanoutRollback.after` to use `url: 'https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47189117791'`, `runLabel: '3'`, `meta: '20s · 1 job'`, `caption: 'After (saga-ci): Single-job parallel rollback and Step Summary table (20s total).'`, and remove the obsolete `note` about Run `#2` failing at Step 2.2.
- **Update Demo 4 After table row and note in `README.md`:** Update row `4. Fan-out Rollback` in `## Real GitHub Actions Demos (Before vs After)` to link `[Run #3 (20s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47189117791)` and remove the parenthetical discrepancy note about Demo 4 After Run `#2` from the section note.
- **Keep updated screenshot asset (`docs/assets/demo-4-fan-out-rollback-after.png`):** Include the already-replaced PNG capture in the change without modifying the other 11 demo screenshots or any workflow/library code.

## Capabilities

### New Capabilities
<!-- None: documentation asset and run metadata update only (`skip_specs: true`). -->

### Modified Capabilities
<!-- None: no spec-level requirements change in `docs-wiki` or `demo-workflows`. -->

## Impact

- **Documentation Wiki (`docs/index.html`):** Updates `DEMO_RUNS.fanoutRollback.after` metadata and removes the stale `runs-note` text for Demo 4 After.
- **Package README (`README.md`):** Updates the `4. Fan-out Rollback` After link/label and removes the stale Run `#2` disclaimer in `## Real GitHub Actions Demos (Before vs After)`.
- **Documentation Assets (`docs/assets/demo-4-fan-out-rollback-after.png`):** Already updated on disk to Run `#3` (`48e3889`, `20s` total duration, Step 3 failure); copied to `_site/assets/` by `scripts/ci-runner.ts` during Pages staging.
- **Code & Specs:** No TypeScript source, GitHub Actions workflow YAML, or `openspec/specs/` requirement files are modified.
