# Proposal

## Why

The documentation wiki ([docs/index.html](file:///root/code/saga-ci/docs/index.html)) currently hides all interactive demonstrations behind a single `Interactive Simulator` page at the bottom of `Reference & Tools`, without pairing each scenario with its TypeScript code. In addition, the simulator executes parallel fan-out branches sequentially and calls `undo()` on failed top-level plain steps, misrepresenting actual `saga-ci` engine behavior, while the `Publishing & GitHub Pages` page and `User Guide` label no longer match the desired documentation structure.

## What Changes

- Remove the standalone `Interactive Simulator` page (`#simulator`) and `Publishing & GitHub Pages` page (`#publishing`) from [docs/index.html](file:///root/code/saga-ci/docs/index.html).
- Add a new **Examples** section in the sidebar **before** the guide section, split into six dedicated pages, each containing both the full TypeScript code and an inline interactive simulator:
  1. **Happy Example** — sequential steps with `shouldDo()` skip and `hasUndo: false` (`N/A`).
  2. **Rollback Example** — sequential steps where a step failure triggers reverse-order `undo()` of previously succeeded steps (without undoing the failed plain step itself).
  3. **Fan-out Example** — `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` where the two sequential branch chains inside the parallel fork run concurrently, both settle, and step `3` executes afterward.
  4. **Fan-out Rollback Example** — `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` where one branch fails at `2.2`, the parallel fork waits for the sibling branch to settle, compensates both branches (`SUCCESS` and `FAILED` group children in reverse order) plus step `1`, and never executes step `3`.
  5. **Don't Roll Back on Fail Example** — `new CiWorkFlow({ continueOnError: true })` executing all steps forward without triggering rollback.
  6. **Rollback Fail Example** — best-effort rollback where an `undo()` throws `FAILED`, yet remaining earlier compensations still execute.
- Replace the flat sequential simulator loop in [docs/index.html](file:///root/code/saga-ci/docs/index.html) with an engine modeled faithfully on `CiWorkFlow` and `GroupCommand` (concurrent branch chains in parallel groups, waiting for all branches to settle before continuing or rolling back, and matching top-level vs. group-child undo eligibility).
- Rename the `User Guide` sidebar group to `Implement Guide`.
- Update documentation links in [README.md](file:///root/code/saga-ci/README.md) so the removed `#simulator` anchor is replaced with links to the new example pages.

## Capabilities

### New Capabilities
- `docs-wiki`: Static documentation wiki navigation, example pages pairing TypeScript snippets with inline simulators, and an accurate browser simulation of `CiWorkFlow` and `GroupCommand` execution/rollback semantics.

### Modified Capabilities
<!-- No existing runtime library specs are modified. -->

## Impact

- [docs/index.html](file:///root/code/saga-ci/docs/index.html): Sidebar groups, page definitions (`PAGES`), simulator runner, and page initialization logic.
- [README.md](file:///root/code/saga-ci/README.md): Documentation links referencing `#simulator`.
- No changes to `src/` runtime code, `package.json`, or `.github/workflows/`.
