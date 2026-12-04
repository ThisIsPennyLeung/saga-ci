# workflow-execution Specification

## Purpose

Defines top-level sequential saga orchestration in `CiWorkFlow`, covering step registration, conditional skipping, reverse-order compensating rollback, and `continueOnError` mode.

## Requirements

### Requirement: CiWorkFlow registers steps with 1-based numbering and rollback defaults
`CiWorkFlow<TData>.register(command)` SHALL append a `StepRecord` with a 1-based `stepNumber`, `doStatus` set to `DoStatus.PENDING`, and `undoStatus` set to `UndoStatus.NONE` (`'-'`), without accepting a `hasUndo` parameter, returning `this` for chaining.

#### Scenario: Registering reversible and non-reversible steps
- **WHEN** a caller registers step 1 and step 2 via `workflow.register(cmd)`
- **THEN** `getSteps()` returns step 1 with `stepNumber: 1`, `doStatus: 'PENDING'`, and `undoStatus: '-'`, and step 2 with `stepNumber: 2`, `doStatus: 'PENDING'`, and `undoStatus: '-'`

### Requirement: CiWorkFlow exposes step records and active position
`CiWorkFlow` SHALL provide `getSteps()` returning the registered `StepRecord` list and `getCurrentPosition()` returning `-1` before execution and the 0-based active index during `run()`.

#### Scenario: Inspecting position before run
- **WHEN** `getCurrentPosition()` is called on a newly constructed `CiWorkFlow` before `run()`
- **THEN** it returns `-1`

### Requirement: Forward execution evaluates shouldDo and tracks completion status
During `run(data?)`, `CiWorkFlow<TData>` SHALL build a `WorkflowContext<TData>` and execute steps sequentially: setting `doStatus` to `RUNNING`, capturing `snapshot` via `takeSnapshot(context)`, skipping `do()` (`SKIPPED` / `N/A`) when `shouldDo(context, snapshot)` returns `false`, otherwise awaiting `do(context, snapshot)` and setting `SUCCESS` if still `RUNNING`.

#### Scenario: Snapshot is taken once before shouldDo and passed to do and undo
- **WHEN** a step executes forward and later rolls back
- **THEN** `takeSnapshot(context)` runs once before `shouldDo(context, snapshot)`, and that same `snapshot` value is passed to `shouldDo`, `do`, `shouldUndo`, and `undo`

#### Scenario: Step skipped via shouldDo is not executed or rolled back
- **WHEN** step 2's `shouldDo(context, snapshot)` returns `false` and step 3 fails during `do(context, snapshot)`
- **THEN** step 2's `do`, `shouldUndo`, and `undo` are never invoked, step 2 ends with `doStatus: 'SKIPPED'` and `undoStatus: 'N/A'`, and step 1 is still evaluated for rollback

#### Scenario: Command marks itself SKIPPED during do()
- **WHEN** a command sets its step status to `DoStatus.SKIPPED` inside `do(context, snapshot)`
- **THEN** `CiWorkFlow.run()` preserves `'SKIPPED'` instead of overwriting `doStatus` with `'SUCCESS'`

### Requirement: Failure triggers reverse-order compensating rollback by default
When `continueOnError` is `false` and a step throws during `takeSnapshot()`, `shouldDo()`, or `do()`, `CiWorkFlow` SHALL set `doStatus` to `FAILED`, store the coerced `Error` on `step.error`, update `WorkflowContext.workflow` rollback metadata (`isRollingBack`, `failure`), and unwind from the failed index down to index `0`.

#### Scenario: Earlier reversible steps are undone in reverse order
- **WHEN** step 1 (`shouldUndo` returns `false`), step 2 (`shouldUndo` returns `true`), and step 3 (`shouldUndo` returns `false`) run and step 3 throws `'Container API failed'`
- **THEN** rollback evaluates `shouldUndo` in order 3, 2, 1, invokes `undo` only on step 2 (`REVERTED`), marks step 3 and step 1 `SKIPPED`, leaves step 3 `doStatus: 'FAILED'`, and rejects with step 3's error

#### Scenario: Snapshot-failed step does not invoke shouldUndo or undo
- **WHEN** a step throws inside `takeSnapshot(context)` before producing a snapshot
- **THEN** the runner marks it `FAILED`, excludes it from `shouldUndo` and `undo`, and still unwinds earlier eligible steps

### Requirement: Rollback eligibility respects N/A, SHIELDED, SKIPPED, and group work
During rollback, `CiWorkFlow` SHALL gate out `PENDING`, `SKIPPED`, `N/A`, `SHIELDED`, and `!hasSnapshot` steps; for eligible `SUCCESS` or `FAILED` plain steps and `GroupCommand` steps with `hasCompensableWork() === true`, it SHALL call `shouldUndo(context, snapshot)`, setting `UndoStatus.SKIPPED` on `false` or calling `undo(context, snapshot)` on `true`.

#### Scenario: Shielded step is excluded from rollback
- **WHEN** a completed step has `undoStatus` set to `'SHIELDED'` and a later step fails
- **THEN** `CiWorkFlow` does not call `shouldUndo` or `undo` on the shielded step

#### Scenario: Failed GroupCommand with compensable child work is undone
- **WHEN** a top-level `GroupCommand` step fails after at least one child started `do()`
- **THEN** `CiWorkFlow` calls `shouldUndo` and `undo` on that `GroupCommand` step before unwinding earlier top-level steps

#### Scenario: Failed plain step returning true from shouldUndo executes undo
- **WHEN** a top-level plain step fails in `do(context, snapshot)` and its `shouldUndo(context, snapshot)` returns `true`
- **THEN** `CiWorkFlow` invokes `undo(context, snapshot)` and sets `undoStatus` to `'REVERTED'` (or `'FAILED'` on undo error) before unwinding earlier steps

### Requirement: Best-effort rollback continues on undo errors and aggregates failures
During rollback, `CiWorkFlow` SHALL transition each step whose `shouldUndo()` returned `true` to `RUNNING` then `REVERTED`; if `shouldUndo()` or `undo()` throws, it SHALL set `undoStatus` to `FAILED`, overwrite `step.error`, continue unwinding earlier steps, and reject with `Deployment failed: <originalMessage> (with <N> rollback failure(s))`.

#### Scenario: Undo failure on step 2 does not halt undo of step 1
- **WHEN** step 3 fails in `do()` and step 2 throws during `shouldUndo()` or `undo()` while step 1 succeeds in `undo()`
- **THEN** rollback still runs for step 1, step 2 ends with `undoStatus: 'FAILED'`, step 1 ends with `undoStatus: 'REVERTED'`, and `run()` throws an error mentioning both step 3's message and `1 rollback failure(s)`

### Requirement: continueOnError mode runs all steps without rollback and throws composite error
When constructed with `{ continueOnError: true }`, `CiWorkFlow.run()` SHALL mark failed steps as `'FAILED'`, skip all rollback, continue executing subsequent steps, and reject after all steps complete with `Workflow completed with <N> failure(s): <messages>` if any step failed.

#### Scenario: Subsequent steps run after a failure in continueOnError mode
- **WHEN** `new CiWorkFlow({ continueOnError: true })` executes steps 1, 2 (throws), and 3
- **THEN** all three steps execute forward, zero `undo()` calls occur, and `run()` rejects with a composite error listing the 1 failure
