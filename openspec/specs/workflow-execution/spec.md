# workflow-execution Specification

## Purpose

Defines top-level sequential saga orchestration in `CiWorkFlow`, covering step registration, conditional skipping, reverse-order compensating rollback, and `continueOnError` mode.

## Requirements

### Requirement: CiWorkFlow registers steps with 1-based numbering and rollback defaults
`CiWorkFlow.register(command, hasUndo)` SHALL append a `StepRecord` with a 1-based `stepNumber`, `doStatus` set to `'PENDING'`, and `undoStatus` set to `'-'` when `hasUndo` is `true` (default) or `'N/A'` when `hasUndo` is `false`, returning `this` for chaining.

#### Scenario: Registering reversible and non-reversible steps
- **WHEN** a caller registers step 1 with `hasUndo = false` and step 2 with default `hasUndo`
- **THEN** `getSteps()` returns step 1 with `stepNumber: 1` and `undoStatus: 'N/A'`, and step 2 with `stepNumber: 2` and `undoStatus: '-'`

### Requirement: CiWorkFlow exposes step records and active position
`CiWorkFlow` SHALL provide `getSteps()` returning the registered `StepRecord` list and `getCurrentPosition()` returning `-1` before execution and the 0-based active index during `run()`.

#### Scenario: Inspecting position before run
- **WHEN** `getCurrentPosition()` is called on a newly constructed `CiWorkFlow` before `run()`
- **THEN** it returns `-1`

### Requirement: Forward execution evaluates shouldDo and tracks completion status
During `run()`, `CiWorkFlow` SHALL execute registered steps sequentially: setting `doStatus` to `'RUNNING'`, skipping `do()` with `doStatus: 'SKIPPED'` and `undoStatus: 'N/A'` when `shouldDo()` returns `false`, otherwise awaiting `do()` and setting `doStatus` to `'SUCCESS'` if still `'RUNNING'`.

#### Scenario: Step skipped via shouldDo is not executed or rolled back
- **WHEN** step 2's `shouldDo()` returns `false` and step 3 fails during `do()`
- **THEN** step 2's `do()` and `undo()` are never invoked, step 2 ends with `doStatus: 'SKIPPED'` and `undoStatus: 'N/A'`, and step 1 is still rolled back

#### Scenario: Command marks itself SKIPPED during do()
- **WHEN** a command mutates its `StepRecord.doStatus` to `'SKIPPED'` inside `do()`
- **THEN** `CiWorkFlow.run()` preserves `'SKIPPED'` instead of overwriting `doStatus` with `'SUCCESS'`

### Requirement: Failure triggers reverse-order compensating rollback by default
When `continueOnError` is `false` (default) and a step throws during `shouldDo()` or `do()`, `CiWorkFlow` SHALL set `doStatus` to `'FAILED'`, store the coerced `Error` on `step.error`, and unwind from the failed index down to index `0`.

#### Scenario: Earlier reversible steps are undone in reverse order
- **WHEN** step 1 (`hasUndo: false`), step 2 (`hasUndo: true`), and step 3 (`hasUndo: true`) run and step 3 throws `'Container API failed'`
- **THEN** `undo()` is invoked only on step 2, step 2 ends with `undoStatus: 'REVERTED'`, step 1 remains `'N/A'`, step 3 ends with `doStatus: 'FAILED'`, and `run()` rejects with the step 3 error

### Requirement: Rollback eligibility respects N/A, SHIELDED, SKIPPED, and group work
During rollback, `CiWorkFlow` SHALL skip `undo()` for steps whose `undoStatus` is `'N/A'` or `'SHIELDED'`, or whose `doStatus` is `'SKIPPED'`; plain steps require `doStatus === 'SUCCESS'`, whereas `GroupCommand` steps require `hasCompensableWork() === true`.

#### Scenario: Shielded step is excluded from rollback
- **WHEN** a completed step has `undoStatus` set to `'SHIELDED'` and a later step fails
- **THEN** `CiWorkFlow` does not call `undo()` on the shielded step

#### Scenario: Failed GroupCommand with compensable child work is undone
- **WHEN** a top-level `GroupCommand` step fails after at least one child started `do()`
- **THEN** `CiWorkFlow` calls `undo()` on that `GroupCommand` step before unwinding earlier top-level steps

### Requirement: Best-effort rollback continues on undo errors and aggregates failures
During rollback, `CiWorkFlow` SHALL transition each eligible step's `undoStatus` to `'RUNNING'` then `'REVERTED'`; if `undo()` throws, it SHALL set `undoStatus` to `'FAILED'`, overwrite `step.error`, continue unwinding remaining earlier steps, and reject with `Deployment failed: <originalMessage> (with <N> rollback failure(s))`.

#### Scenario: Undo failure on step 2 does not halt undo of step 1
- **WHEN** step 3 fails in `do()` and step 2 throws during `undo()` while step 1 succeeds in `undo()`
- **THEN** `undo()` still runs for step 1, step 2 ends with `undoStatus: 'FAILED'`, step 1 ends with `undoStatus: 'REVERTED'`, and `run()` throws an error mentioning both step 3's message and `1 rollback failure(s)`

### Requirement: continueOnError mode runs all steps without rollback and throws composite error
When constructed with `{ continueOnError: true }`, `CiWorkFlow.run()` SHALL mark failed steps as `'FAILED'`, skip all rollback, continue executing subsequent steps, and reject after all steps complete with `Workflow completed with <N> failure(s): <messages>` if any step failed.

#### Scenario: Subsequent steps run after a failure in continueOnError mode
- **WHEN** `new CiWorkFlow({ continueOnError: true })` executes steps 1, 2 (throws), and 3
- **THEN** all three steps execute forward, zero `undo()` calls occur, and `run()` rejects with a composite error listing the 1 failure
