# Proposal

## Why

On the six `Examples` pages in the documentation wiki (`docs/index.html`), the `TypeScript Code` snippet currently appears before the `Interactive Simulator`, and the real GitHub Actions screenshot section is titled `Real GitHub Actions Runs`. Moving the `Interactive Simulator` first lets readers try each workflow immediately before inspecting the TypeScript implementation and real GitHub Actions captures, while renaming the screenshot section to `GitHub Example` makes the section heading more concise.

## What Changes

- **Reorder sections on all six wiki `Examples` pages (`docs/index.html`):** Update `example-happy`, `example-rollback`, `example-fanout`, `example-fanout-rollback`, `example-continue-on-error`, and `example-rollback-fail` so each page renders `Interactive Simulator` first, followed by `TypeScript Code`, followed by `GitHub Example` (`realRunsWidget(...)`).
- **Rename `Real GitHub Actions Runs` to `GitHub Example` (`docs/index.html`):** Update the `<h2>` heading inside `realRunsWidget(simId)` from `Real GitHub Actions Runs` to `GitHub Example` (and update any matching inline CSS comment if helpful).
- **Update `docs-wiki` specification (`openspec/specs/docs-wiki/spec.md`):** Update the example page requirements to reflect the new section ordering (`Interactive Simulator` → `TypeScript Code` → `GitHub Example`) and the renamed `GitHub Example` heading.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `docs-wiki`: Reorder the six `Examples` pages so `Interactive Simulator` appears before `TypeScript Code` and `GitHub Example`, and rename the `Real GitHub Actions Runs` section heading to `GitHub Example`.

## Impact

- **Documentation Wiki (`docs/index.html`):** Reorders template blocks in all six `example-*` `PAGES` entries and updates `<h2>Real GitHub Actions Runs</h2>` in `realRunsWidget(simId)` to `<h2>GitHub Example</h2>`. The right-hand `On this page` TOC (`renderToc()`) and simulator/lightbox JavaScript (`initRunsCard` / `simId`) adapt automatically because headings are collected dynamically and DOM IDs/data attributes are unchanged.
- **Specifications (`openspec/specs/docs-wiki/spec.md`):** Delta spec updates the example-page ordering and `GitHub Example` heading requirements.
- **README & Source Code:** No changes to `README.md`, TypeScript source files, tests, or demo workflows.
