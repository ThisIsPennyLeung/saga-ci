# Proposal

## Why

The documentation wiki and `README.md` currently explain how `saga-ci` replaces multi-job GitHub Actions YAML with single-job execution using code snippets and an in-browser simulator, but readers cannot see real GitHub Actions run captures comparing the Before (multi-job) and After (`saga-ci`) workflows side by side. In addition, the inline simulator's side-by-side log and `$GITHUB_STEP_SUMMARY` layout squeezes the aligned Markdown status table horizontally, making it harder to read.

## What Changes

- **Add real GitHub Actions Before/After run captures to all 6 wiki example pages (`docs/index.html`):** Add a `Real GitHub Actions Runs` section to each of the six Example pages (`Happy Example`, `Rollback Example`, `Fan-out Example`, `Fan-out Rollback Example`, `Don't Roll Back on Fail Example`, and `Rollback Fail Example`) using a tabbed `Before (Multi-Job)` / `After (saga-ci)` preview widget, full-width screenshot display, click-to-zoom lightbox modal, and direct links to the twelve GitHub Actions runs (Before followed by After).
- **Stack simulator log and summary vertically (`docs/index.html`):** Change the inline simulator's `.sim-split` container from a two-column left/right split (`1fr 1fr`) to a vertical up-and-down layout (`1fr`) so `Execution & Rollback Log` sits above `GITHUB_STEP_SUMMARY`, giving the Markdown table full article width.
- **Add real GitHub Actions Before/After runs section to `README.md`:** Append a compact Before/After comparison and run-links table as the last section of `README.md` (preserving existing `## Documentation` and `## License` sections, with the new showcase placed at the end).
- **Organize screenshot assets (`docs/assets/`):** Standardize the untracked `docs/asserts/` screenshot folder name to `docs/assets/` (assumed from confirmation; easily kept as `docs/asserts/` if preferred) so relative image paths in `docs/index.html` and `README.md` deploy cleanly via `scripts/ci-runner.ts` (`docs` -> `_site`). Note that `demo-4-fan-out-rollback-after.png` (run `47177563113`) currently reflects an older commit (`d7eacbe`, Step 2.2 failure) and can be swapped once re-captured against current `main` (Step 3 failure).

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `docs-wiki`: Add real GitHub Actions Before/After tabbed screenshot + run-link sections and lightbox zoom to the six example pages, stack the simulator log and `$GITHUB_STEP_SUMMARY` preview vertically, and add a Before/After GitHub Actions runs showcase as the last section of `README.md`.

## Impact

- **Documentation Wiki (`docs/index.html`):** CSS additions for tabbed Before/After run cards and image lightbox modal, updated `.sim-split` layout CSS/preview height, helper rendering for the 6 example pages, and click/keyboard handlers for tab switching and modal close.
- **Documentation Assets (`docs/assets/*.png`):** Twelve PNG screenshots (renamed from `docs/asserts/*.png`) copied automatically into `_site/assets/` by `scripts/ci-runner.ts` during GitHub Pages staging.
- **Package README (`README.md`):** New final section summarizing all 6 Demo Before/After runs with links to the real GitHub Actions runs and screenshots.
- **Existing Tests & Specs:** Remains compatible with `scripts/ci-runner.ts` wiki verification and `test/ci-runner.test.mjs`; updates `openspec/specs/docs-wiki/spec.md` requirements for simulator layout, example page run captures, and `README.md` final section.
