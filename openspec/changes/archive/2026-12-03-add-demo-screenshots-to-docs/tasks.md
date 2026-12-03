# Tasks

## 1. Screenshot Assets Setup

- [x] 1.1 Rename `docs/asserts/` to `docs/assets/` containing all 12 demo PNG screenshots (`demo-1-happy-{before,after}.png` through `demo-6-rollback-fail-{before,after}.png`) and verify all 12 files exist under `docs/assets/`.

## 2. Documentation Wiki (`docs/index.html`)

- [x] 2.1 Update `.sim-split` and `.sim-pane` CSS (plus `#mdPreview` max-height) in `docs/index.html` so `Execution & Rollback Log` stacks vertically above `GITHUB_STEP_SUMMARY` at full simulator width, and verify in a rendered check or DOM/style inspection that `.sim-split` uses `grid-template-columns: 1fr`.
- [x] 2.2 Add CSS and shared `#imgLightbox` modal markup + `Escape`/backdrop/close-button event handling in `docs/index.html` for full-width tabbed Before/After run cards and click-to-zoom image inspection.
- [x] 2.3 Add `DEMO_RUNS` metadata (mapping all 6 `simId`s to their Before and After `assets/demo-*.png` paths, durations, and Before-then-After GitHub Actions run URLs) and `realRunsWidget(simId)` helper, and wire tab switching and lightbox triggers for all 6 `Examples` pages (`Happy`, `Rollback`, `Fan-out`, `Fan-out Rollback`, `Don't Roll Back on Fail`, `Rollback Fail`); verify every `assets/*.png` path and all 12 `https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/...` URLs match existing files and user-provided URLs.

## 3. Package README (`README.md`)

- [x] 3.1 Append `## Real GitHub Actions Demos (Before vs After)` as the last section of `README.md` (preserving existing `## Documentation` and `## License` sections) with a 6-row table linking Before (multi-job) and After (`saga-ci`) GitHub Actions runs and `docs/assets/*.png` screenshots in Before-then-After order, and verify all 12 links resolve cleanly to valid URLs and existing `docs/assets/` files.

## 4. Verification

- [x] 4.1 Run `npm test` and `node scripts/ci-runner.ts` (or `GITHUB_REF=refs/heads/main node scripts/ci-runner.ts` staging check, cleaning `_site` afterward if needed) to verify unit tests, `verifyWikiDocs()`, and recursive `docs/assets/` staging into `_site/assets/` succeed without errors.

## Workflow follow-up

- Optionally re-run `[Demo 4: Fan-out Rollback] After (saga-ci)` against current `main` (Step 3 failure) and swap `docs/assets/demo-4-fan-out-rollback-after.png` plus run URL `47177563113` in `docs/index.html` and `README.md` if you want Demo 4 After to match the updated Step 3 failure.
- Archive the change once implementation and review are complete.
