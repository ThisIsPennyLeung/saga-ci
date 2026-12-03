# Design

## Context

See [proposal.md](file:///root/code/saga-ci/openspec/changes/restructure-docs-examples-and-simulator/proposal.md) for motivation and scope.
[docs/index.html](file:///root/code/saga-ci/docs/index.html) is a self-contained zero-build single-file static HTML/CSS/JS wiki deployed from `docs/`. Currently:
- `PAGES` defines 9 pages across `Introduction`, `User Guide`, and `Reference & Tools`, with a single `#simulator` page holding 4 presets (`SCENARIOS`) and a `#publishing` page.
- `initSimulator()` drives a flat `for` loop over `simState` rows, which forces parallel branches to execute sequentially and incorrectly triggers `undo()` on failed top-level plain steps (whereas [src/ci-workflow.ts](file:///root/code/saga-ci/src/ci-workflow.ts) and [src/GroupCommand.ts](file:///root/code/saga-ci/src/GroupCommand.ts) run parallel forks via `Promise.allSettled`, only undo `SUCCESS` plain top-level steps, and undo both `SUCCESS` and `FAILED` children inside groups).

## Goals / Non-Goals

**Goals:**
- Split the monolithic simulator into 6 focused pages under a new `Examples` group placed before `Implement Guide` (formerly `User Guide`), and remove `#simulator` and `#publishing`.
- Display the runnable TypeScript code directly above an inline interactive simulator on every example page, keeping the existing wiki styling, syntax highlighter, search, dark/light theme, and `$GITHUB_STEP_SUMMARY` Markdown generator.
- Implement a tree-structured simulator runner in [docs/index.html](file:///root/code/saga-ci/docs/index.html) that faithfully models sequential steps, parallel forks containing nested sequential chains (`1 --> (2.1-->2.2, 2.1-->2.2) --> 3`), `shouldDo()` skipping, `continueOnError`, and best-effort reverse-order compensation.
- Update [README.md](file:///root/code/saga-ci/README.md) documentation anchors to match the new page IDs.

**Non-Goals:**
- Introducing a build step, bundler, or TypeScript compiler in the browser to execute user-edited code dynamically; each example page pairs a static TypeScript snippet with its matching declarative scenario definition.
- Modifying `src/`, `examples/`, `package.json`, or `.github/workflows/`.

## Decisions

### 1. Declarative Tree Workflow Model for the Browser Simulator
- **Choice**: Represent each example's simulator configuration as a tree of nodes (`plain` step or `group` with `parallel: boolean`, `children`, `label`, `subStep`) mirroring `CiWorkFlow` + `GroupCommand`, paired with a flat list of leaf references for table/Markdown rendering.
- **Rationale**: A flat row array cannot express concurrent execution of `(2.1-->2.2, 2.1-->2.2)` nor distinguish a top-level plain failure (not undone) from a nested group child failure (undone). Mirroring `CiWorkFlow` + `GroupCommand` directly in ~90 lines of plain JS guarantees identical behavior across all 6 examples and makes future examples trivial to add.
- **Alternative considered**: Hand-coding custom async timelines per example page. Rejected because it duplicates state-machine logic six times and risks drifting from real `saga-ci` behavior.

### 2. Six Example Pages and Exact Topologies
Each page uses a distinct kebab-case hash ID and pairs TypeScript code with a matching tree scenario:
1. `example-happy` (**Happy Example**): `1` Preflight (`hasUndo: false`) -> `2` Warm Cache (`shouldDo: () => false`, `SKIPPED`/`N/A`) -> `3` Build Artifact -> `4` Deploy Release. Ends `SUCCESS`.
2. `example-rollback` (**Rollback Example**): `1` Preflight (`hasUndo: false`) -> `2` Enable Maintenance Shield -> `3` Provision Preview Env -> `4` Smoke Test (throws `FAILED`). Top-level step `4` is NOT undone (`Undo = -`), while `3` and `2` revert in reverse order (`REVERTED`) and `1` stays `N/A`.
3. `example-fanout` (**Fan-out Example**): `1` Enable Maintenance Shield -> parallel fork of two sequential chains (`auth`: `2.1` Provision Database -> `2.2` Run Migrations; `billing`: `2.1` Provision Database -> `2.2` Run Migrations) -> `3` Switch Traffic & Finalize. Both branches start concurrently, `2.1 -> 2.2` runs sequentially per branch, and step `3` starts only after both chains succeed.
4. `example-fanout-rollback` (**Fan-out Rollback Example**): Same `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` topology, where `[billing] 2.2 Run Migrations` fails. `[auth]` finishes settling (`2.2` completes `SUCCESS`), step `3` remains `PENDING` (never starts), and rollback compensates `[billing]` (`2.2` FAILED -> REVERTED, `2.1` SUCCESS -> REVERTED), then `[auth]` (`2.2` -> `2.1`), then step `1` (`REVERTED`). Matches [examples/02-parallel-fork-rollback.ts](file:///root/code/saga-ci/examples/02-parallel-fork-rollback.ts) plus step `3` showing the post-fork continuation gate.
5. `example-continue-on-error` (**Don't Roll Back on Fail Example**): `new CiWorkFlow({ continueOnError: true })` with `1` Drain Traffic (`hasUndo: false`), `2` Delete Preview Container (throws `FAILED`), `3` Delete Preview DNS Record (runs anyway, `SUCCESS`), `4` Purge Edge Cache (`SUCCESS`). Zero `undo()` calls; ends `FAILED (NO ROLLBACK)`.
6. `example-rollback-fail` (**Rollback Fail Example**): `1` Allocate Static IP -> `2` Create Cloud Database (`undo()` throws `'Drop database refused (active lease)'`) -> `3` Deploy Edge Worker (throws `'Worker bundle exceeded size limit'`). Step `3` (top-level plain step) is not undone (`Undo = -`), step `2` attempts `undo()` and becomes `Undo = FAILED` (emitting a `Rollback Failed` `> [!CAUTION]` callout alongside step `3`'s `Execution Failed` callout), and best-effort rollback still runs `undo()` on step `1` (`REVERTED`).

### 3. Page Rendering and Single-Active Simulator Lifecycle
- **Choice**: Embed a shared `renderSimulatorWidget(title)` HTML helper inside each example page's `render()` and invoke `initSimulator(page.simId)` from `renderPage()` whenever `page.simId` is present (canceling any in-flight `simRunId` when navigating away).
- **Rationale**: Reuses the existing `.sim-box` CSS and keeps only one simulator mounted at a time, preventing stale timers from mutating detached DOM nodes on hash navigation.

### 4. Sidebar & README Cleanup
- **Choice**: Rename `group: 'User Guide'` to `group: 'Implement Guide'`, place `group: 'Examples'` immediately after `Introduction` and before `Implement Guide`, remove `simulator` and `publishing` entries from `PAGES`, and update [README.md](file:///root/code/saga-ci/README.md) links from `#simulator` to the new example pages (`#example-happy`, `#example-fanout-rollback`, etc.).

## Risks / Trade-offs

- **Static snippet vs. JS simulator drift** -> Mitigated by writing each TypeScript snippet and its JS tree scenario side-by-side in the same page entry with identical step names, `subStep` numbers, `label`s, `hasUndo`, `continueOnError`, and error strings, and verifying every scenario in headless Node/browser checks.
- **Broken deep links to `#simulator` or `#publishing`** -> Acceptable per explicit user request to remove those pages; `currentPageId()` in [docs/index.html](file:///root/code/saga-ci/docs/index.html) already falls back cleanly to `'overview'` for unknown hashes.
