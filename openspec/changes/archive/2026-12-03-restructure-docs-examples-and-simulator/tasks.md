# Tasks

## 1. Tree-Based Browser Simulator Engine

- [x] 1.1 Replace the flat `simState` runner in [docs/index.html](file:///root/code/saga-ci/docs/index.html) with a tree-structured simulator engine supporting plain steps, sequential `GroupCommand` chains, and concurrent `ParallelGroupCommand` forks (`Promise.allSettled`), and verify in Node/JS evaluation that `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` runs both `2.1` steps concurrently and waits for both branches to settle before step `3` or rollback begins.
- [x] 1.2 Implement `CiWorkFlow` and `GroupCommand` compensation eligibility in the simulator engine (skipping `undo()` on top-level failed plain steps, `SKIPPED`, and `N/A`; undoing both `SUCCESS` and `FAILED` children inside groups in reverse order; continuing best-effort rollback when an `undo()` fails; skipping rollback when `continueOnError: true`), and verify each rule produces the expected `Do`/`Undo` states, log entries, and `> [!CAUTION]` Markdown output.
- [x] 1.3 Add a reusable inline simulator widget renderer and page-level initialization/cancellation hook (`simRunId` cleanup on navigation) in [docs/index.html](file:///root/code/saga-ci/docs/index.html), and verify `Run Simulation`, `Reset`, and `Copy` work without preset-switcher buttons or stale timer mutations across page switches.

## 2. Wiki Navigation, Example Pages, and Guide Updates

- [x] 2.1 Remove the `Interactive Simulator` (`#simulator`) and `Publishing & GitHub Pages` (`#publishing`) pages from `PAGES` in [docs/index.html](file:///root/code/saga-ci/docs/index.html), rename the `User Guide` group to `Implement Guide`, and verify neither removed page appears in the sidebar or search results while `Examples` sits directly before `Implement Guide`.
- [x] 2.2 Add the six dedicated example pages (`Happy Example`, `Rollback Example`, `Fan-out Example`, `Fan-out Rollback Example`, `Don't Roll Back on Fail Example`, and `Rollback Fail Example`) under `Examples` in [docs/index.html](file:///root/code/saga-ci/docs/index.html), each pairing its complete TypeScript `saga-ci` code with its matching inline simulator, and verify every TypeScript snippet matches its simulator's steps, labels, options, and error messages.

## 3. README and End-to-End Verification

- [x] 3.1 Update [README.md](file:///root/code/saga-ci/README.md) `## Documentation` links to remove `#simulator` and point to the new example page anchors, and verify no `#simulator` or `#publishing` links remain in `README.md` or `docs/index.html`.
- [x] 3.2 Run an automated verification check (extracting and running the simulator script in Node plus `npm test` and `npm run typecheck`) to confirm zero JS syntax/runtime errors across all six scenarios and existing repository tests pass.
