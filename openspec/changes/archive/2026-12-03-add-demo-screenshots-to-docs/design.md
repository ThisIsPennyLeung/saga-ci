# Design

## Context

`docs/index.html` is a self-contained static SPA wiki with a `PAGES` registry, a `renderToc()` helper that automatically indexes `#article h2, #article h3` headings, and an inline simulator (`simulatorWidget` + `initSimulator`) embedded on each of the six pages in `Examples`. Currently `.sim-split` uses `grid-template-columns: 1fr 1fr` on viewports wider than `820px`, and `.article-wrap` caps article width at `880px`. `scripts/ci-runner.ts` stages GitHub Pages by copying `docs/` recursively into `_site/`, so any assets placed under `docs/assets/` are published at relative path `assets/<file>.png`.

Twelve real GitHub Actions screenshots currently sit untracked in `docs/asserts/` alongside twelve `https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/...` URLs (Before/After pairs for Demos 1–6).

## Goals / Non-Goals

**Goals:**
- Render full-width Before/After GitHub Actions screenshot previews with tabbed switching (`Before (Multi-Job)` | `After (saga-ci)`), duration/job comparison metadata, clickable run links in Before-then-After order, and a lightweight lightbox zoom modal in `docs/index.html`.
- Stack the simulator's `Execution & Rollback Log` above `GITHUB_STEP_SUMMARY` (`1fr`) so aligned Markdown tables render cleanly without narrow-column wrapping.
- Add a concise `Real GitHub Actions Demos (Before vs After)` final section to `README.md` with links to all 12 runs and `docs/assets/` screenshots.
- Standardize the screenshot directory from `docs/asserts/` to `docs/assets/` and verify relative paths work under both `docs/` and staged `_site/`.

**Non-Goals:**
- Modifying `CiWorkFlow`, `GroupCommand`, `scripts/demo-runner.ts`, or `.github/workflows/demo-*.yml`.
- Rewriting or rebasing git history, or automatically re-running GitHub Actions workflows to capture new screenshots.
- Adding a build step or external image/lightbox library to `docs/index.html`.

## Decisions

### 1. Tabbed `realRunsWidget(config)` + Shared Lightbox Modal in `docs/index.html`
- **Choice:** Add a reusable `realRunsWidget(demoConfig)` helper in `docs/index.html` rendered under `<h2>Real GitHub Actions Runs</h2>` on each of the six `Examples` pages, backed by a small `DEMO_RUNS` map keyed by `simId`. Use two tabs (`Before (Multi-Job)` with job count/duration and `After (saga-ci)` with single-job duration), defaulting to `After (saga-ci)` (or `Before` -> `After` toggle) while always showing both Before and After GitHub Actions run links in the header/footer bar so readers see both links regardless of active tab. Clicking the image opens a single shared `<div id="imgLightbox">` overlay with `Escape`/backdrop/close-button dismissal.
- **Rationale:** Inside the `880px` `.article-wrap` column, side-by-side images (~`400px` wide) make GitHub Actions job graphs and summary tables illegible, while stacking all images vertically doubles page height. Tabs preserve full `~840px` preview width, keep pages compact, and leverage event delegation inside `docs/index.html` with zero external dependencies.
- **Alternative considered:** Side-by-side 2-column image grid; rejected because screenshot text becomes too small without zooming.

### 2. Vertical Simulator Split (`.sim-split`)
- **Choice:** Update `.sim-split` in `docs/index.html` to `grid-template-columns: 1fr;`, replace `.sim-pane + .sim-pane { border-left: 1px solid var(--border); }` with `border-top: 1px solid var(--border);`, and increase `#mdPreview` `max-height` (e.g., `320px`) so the full `Deployment Workflow Status Table` and `> [!CAUTION]` failure details are readable without tight vertical clipping.
- **Rationale:** Matches the user's requested up-and-down layout and removes horizontal squeezing on the fixed-width Markdown table.

### 3. Asset Directory Naming (`docs/assets/`)
- **Choice:** Rename `docs/asserts/` to `docs/assets/` and reference images as `assets/demo-*.png` in `docs/index.html` and `docs/assets/demo-*.png` in `README.md`. *(Recorded assumption from user confirmation; trivial to keep as `docs/asserts/` if requested before apply.)*
- **Rationale:** Standard naming (`assets` rather than `asserts`), verified to copy recursively via `fs.cpSync('docs', '_site', { recursive: true })` in `scripts/ci-runner.ts` while leaving `verifyWikiDocs()` checks intact.

### 4. `README.md` Final Section Placement
- **Choice:** Append `## Real GitHub Actions Demos (Before vs After)` as the last section of `README.md` (after `## License`, keeping `## Documentation` and `## License` intact as required by `docs-wiki`) using a clean Markdown table with columns `Demo`, `Before (Multi-Job)`, and `After (saga-ci)` linking to the exact GitHub Actions run URLs and relative `docs/assets/*.png` images, plus a brief note on Demo 4's pending After screenshot refresh if applicable.
- **Rationale:** Directly satisfies placing the showcase as the last section of `README.md` while keeping the top of `README.md` focused on installation and quick start.

## Risks / Trade-offs

- **Demo 4 After screenshot discrepancy (`demo-4-fan-out-rollback-after.png`)** → The existing capture from run `47177563113` (commit `d7eacbe`) shows Step 2.2 `[billing] Run Migrations` failing rather than Step 3 `Switch Traffic & Finalize` (which `scripts/demo-runner.ts` and `demo-4-fan-out-rollback-before.png` now demonstrate). Mitigation: integrate the current image and URL `47177563113` cleanly, add an explicit caption/note if desired, and keep the mapping centralized in `DEMO_RUNS` so swapping the PNG and URL after a fresh workflow run is a two-line edit.
- **Large inline image rendering in light theme** → All 12 captures are dark-mode GitHub UI screenshots. Mitigation: frame screenshots with a `1px solid var(--border)` rounded card and subtle elevation so dark captures sit cleanly inside both light and dark wiki themes.
