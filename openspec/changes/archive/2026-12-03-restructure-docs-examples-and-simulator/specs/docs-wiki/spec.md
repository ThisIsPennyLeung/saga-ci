# Spec Delta

## Purpose

Defines the navigation layout, paired code-and-simulator example pages, and accurate browser workflow simulation behavior for the `saga-ci` documentation wiki.

## ADDED Requirements

### Requirement: Wiki navigation organizes Introduction, Examples, Implement Guide, and Reference & Tools
The documentation wiki sidebar SHALL present groups in the order `Introduction`, `Examples`, `Implement Guide`, and `Reference & Tools`, without an `Interactive Simulator` page or a `Publishing & GitHub Pages` page.

#### Scenario: Viewing the restructured sidebar and guide section
- **WHEN** a user opens the documentation wiki
- **THEN** `Examples` appears directly before `Implement Guide` in the sidebar navigation
- **AND** `Implement Guide` replaces the previous `User Guide` group label
- **AND** neither `Interactive Simulator` nor `Publishing & GitHub Pages` appears in navigation or search results

### Requirement: Six dedicated example pages pair TypeScript code with an inline interactive simulator
The `Examples` section SHALL contain six pages in order: `Happy Example`, `Rollback Example`, `Fan-out Example`, `Fan-out Rollback Example`, `Don't Roll Back on Fail Example`, and `Rollback Fail Example`, and each page SHALL display both a complete `saga-ci` TypeScript example and an interactive simulator configured for that scenario.

#### Scenario: Navigating to an example page
- **WHEN** a user selects any of the six pages under `Examples`
- **THEN** the page renders the scenario explanation, the corresponding TypeScript code snippet, and an inline simulator initialized to that scenario's steps with Run and Reset controls, status table, execution log, and live `$GITHUB_STEP_SUMMARY` Markdown preview

### Requirement: Fan-out example models concurrent branches between sequential steps
Both `Fan-out Example` and `Fan-out Rollback Example` SHALL represent the topology `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` where step `1` completes before the parallel fork begins, the two `(2.1 --> 2.2)` branch chains execute concurrently while preserving `2.1 -> 2.2` ordering inside each branch, and step `3` executes only after both parallel branches succeed.

#### Scenario: Fan-out Example runs branches concurrently and reaches step 3
- **WHEN** the user runs the simulator on `Fan-out Example`
- **THEN** step `1` finishes `SUCCESS` before the parallel fork starts
- **AND** both `2.1` steps enter `RUNNING` concurrently, each branch advances sequentially from `2.1` to `2.2`, and step `3` starts only after both `2.2` steps succeed

#### Scenario: Fan-out Rollback Example settles sibling branch before compensating
- **WHEN** the user runs the simulator on `Fan-out Rollback Example` where one branch fails at `2.2`
- **THEN** the sibling branch settles before rollback begins, step `3` remains `PENDING` and never runs, and rollback compensates both branches (including the failed `2.2` group child) and step `1` in reverse order

### Requirement: Simulator rollback eligibility matches CiWorkFlow and GroupCommand semantics
The browser simulator SHALL follow `saga-ci` compensation rules: plain top-level `FAILED` steps are not passed to `undo()`, `SKIPPED` and `hasUndo: false` (`N/A`) steps are excluded from `undo()`, children inside a group (`SUCCESS` or `FAILED`) are undone in reverse order, an `undo()` failure marks `Undo = FAILED` and continues compensating earlier eligible steps, and `continueOnError: true` runs all steps forward without rollback.

#### Scenario: Top-level plain step failure skips undo on itself
- **WHEN** a top-level plain step fails in `Rollback Example` or `Rollback Fail Example`
- **THEN** the failed top-level step retains `Do = FAILED` and `Undo = -` while earlier reversible `SUCCESS` steps are undone in reverse order

#### Scenario: Best-effort undo failure continues unwinding earlier steps
- **WHEN** the user runs `Rollback Fail Example` and an intermediate step throws during `undo()`
- **THEN** that step records `Undo = FAILED` and appears in the `> [!CAUTION]` failure details with phase `Rollback`, while earlier reversible steps still execute `undo()` and become `REVERTED`

#### Scenario: Don't Roll Back on Fail runs all steps without undo
- **WHEN** the user runs `Don't Roll Back on Fail Example` (`continueOnError: true`)
- **THEN** steps after a failed step still execute forward, zero `undo()` operations run, and the status label finishes with `FAILED (NO ROLLBACK)`

### Requirement: README documentation links reflect removed simulator anchor
[README.md](file:///root/code/saga-ci/README.md) SHALL NOT link to the removed `#simulator` page and SHALL link to valid documentation anchors on the wiki.

#### Scenario: Checking documentation links in README
- **WHEN** a reader inspects the `## Documentation` section of `README.md`
- **THEN** no link points to `#simulator`, and example links point to the new example page anchors
