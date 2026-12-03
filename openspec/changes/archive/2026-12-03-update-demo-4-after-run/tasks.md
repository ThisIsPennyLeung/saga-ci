# Tasks

## 1. Update Demo 4 After Metadata in Documentation

- [x] 1.1 Update `DEMO_RUNS.fanoutRollback.after` in `docs/index.html` (`url: 'https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47189117791'`, `runLabel: '3'`, `meta: '20s · 1 job'`, `caption: 'After (saga-ci): Single-job parallel rollback and Step Summary table (20s total).'`, and remove the obsolete `note` property) and verify via `rg` and DOM/rendering checks that no stale `47177563113`, `22s · 1 job`, or Step 2.2 discrepancy note remains in `DEMO_RUNS` while `assets/demo-4-fan-out-rollback-after.png` resolves on disk.
- [x] 1.2 Update row `4. Fan-out Rollback` and the section note in `README.md` (`[Run #3 (20s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47189117791)` and remove the parenthetical Run `#2` Step 2.2 discrepancy sentence) and verify via `rg` that `README.md` and `docs/index.html` reference `47189117791`, `Run #3`, and `20s` consistently.

## 2. Final Verification

- [x] 2.1 Run `npm test` and verify `docs/assets/demo-4-fan-out-rollback-after.png` exists alongside all 12 `docs/assets/demo-*.png` files and zero references to `47177563113` remain in `docs/` or `README.md`.
