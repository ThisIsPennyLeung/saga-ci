# Tasks

## 1. Update Wiki Example Sections and Heading

- [x] 1.1 Rename `<h2>Real GitHub Actions Runs</h2>` to `<h2>GitHub Example</h2>` inside `realRunsWidget(simId)` in `docs/index.html` and verify via `rg` that zero `Real GitHub Actions Runs` headings remain in `docs/index.html`.
- [x] 1.2 Reorder the rendered template blocks in all six `Examples` pages (`example-happy`, `example-rollback`, `example-fanout`, `example-fanout-rollback`, `example-continue-on-error`, and `example-rollback-fail`) in `docs/index.html` so each page renders `<h2>Interactive Simulator</h2>` (`simulatorWidget(...)`) first, followed by `<h2>TypeScript Code</h2>` (`codeBlock('ts', ...)`), followed by `${realRunsWidget(...)}`; verify via `rg -n` that in all six pages `Interactive Simulator` precedes `TypeScript Code` and `realRunsWidget` comes last.

## 2. Verification

- [x] 2.1 Run `npm test` and execute a quick Node/DOM sanity check (or script parse check) on `docs/index.html` confirming valid inline JavaScript syntax, all six example pages render sections in `Interactive Simulator` → `TypeScript Code` → `GitHub Example` order, and simulator/tab/lightbox handlers remain intact.
