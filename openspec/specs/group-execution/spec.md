# group-execution Specification

## Purpose

Defines sequential and parallel subflow orchestration in `GroupCommand` and `ParallelGroupCommand`, including bounded concurrency, nested branch chains, and reverse-order group compensation.

## Requirements

### Requirement: Workflows and callers can construct sequential and parallel groups
`CiWorkFlow.registerGroup` and `CiWorkFlow.registerParallel` SHALL register a `GroupCommand` at the next top-level `stepNumber` (inheriting `CiWorkFlow.continueOnError` when omitted), `ParallelGroupCommand` SHALL construct a `GroupCommand` with `parallel` set to `true`, and `GroupCommand` SHALL extend `Command` without any `hasUndo` flag on `GroupItem` or `GroupEntryOptions`.

#### Scenario: Group entries initialize positional subSteps and undo defaults
- **WHEN** a `GroupCommand` is constructed with `baseStepNumber` and an array of `GroupEntry` items
- **THEN** each `GroupItem` receives a positional `subStep` (`"<base>.<i+1>"` or `"<i+1>"` when base is empty), `doStatus: 'PENDING'`, `undoStatus: '-'`, `hasSnapshot: false`, and optional `label` and `displaySubStep`

### Requirement: Sequential groups execute in order and obey continueOnError
When `parallel` is `false`, `GroupCommand.do(context, snapshot)` SHALL execute items sequentially, capturing each item's `snapshot` via `takeSnapshot(context)` before `shouldDo(context, itemSnapshot)`, honoring `shouldDo() === false` (`'SKIPPED'` / `'N/A'`) and self-skipped `'SKIPPED'`; on error it SHALL stop immediately unless `continueOnError` is `true`, in which case it continues and throws `Sequential execution failed in <N> task(s) for "<name>": <messages>`.

#### Scenario: Sequential group halts at first failure by default
- **WHEN** item 2 of a 3-item sequential `GroupCommand` throws during `do(context, itemSnapshot)` with `continueOnError` set to `false`
- **THEN** item 1 is `'SUCCESS'`, item 2 is `'FAILED'`, item 3 remains `'PENDING'`, and `do()` rejects with item 2's error

#### Scenario: Sequential group continues in continueOnError mode
- **WHEN** item 2 of a 3-item sequential `GroupCommand` throws during `do(context, itemSnapshot)` with `continueOnError` set to `true`
- **THEN** item 3 still executes with its own snapshot and `do()` rejects with a composite sequential failure message after item 3 settles

### Requirement: Parallel groups settle all branches and respect maxConcurrency
When `parallel` is `true`, `GroupCommand.do(context, snapshot)` SHALL execute items concurrently—capturing each item's `snapshot` before `shouldDo(context, itemSnapshot)`, bounded to `maxConcurrency` active workers when `0 < maxConcurrency < items.length`—wait for all branches to settle, and throw `Parallel execution failed in <N> task(s): <messages>` if any branch rejected.

#### Scenario: Bounded concurrency limits simultaneous active tasks
- **WHEN** a parallel group of 5 tasks runs with `maxConcurrency = 2`
- **THEN** at most 2 tasks run concurrently at any moment and all 5 reach `'SUCCESS'`

#### Scenario: Failing parallel branch lets siblings settle before rejecting
- **WHEN** one branch in a parallel group fails early while sibling branches or nested chains are still running
- **THEN** all sibling branches finish executing before `do()` rejects with an error containing the failure count and message

### Requirement: Nested GroupCommand chains propagate progress and report compensable work
A `GroupCommand` containing nested `GroupCommand` items SHALL return `true` from `shouldDo(context, snapshot)`, report `shouldUndo(context, snapshot)` as `hasCompensableWork()`, forward child `onStepChange` notifications upward, and report `hasCompensableWork() === true` iff any leaf descendant has `hasSnapshot === true` and `doStatus` `'SUCCESS'` or `'FAILED'`.

#### Scenario: Nested chain runs strictly sequentially inside a parallel fork
- **WHEN** a `ParallelGroupCommand` contains two sequential `GroupCommand` branch chains
- **THEN** the chains run concurrently with each other while commands inside each chain execute strictly in order

#### Scenario: Group with only PENDING or SKIPPED leaves has no compensable work
- **WHEN** `hasCompensableWork()` is called on a group whose leaves are all `'PENDING'` or `'SKIPPED'`
- **THEN** it returns `false`

### Requirement: Group rollback compensates started leaves in reverse order on a best-effort basis
`GroupCommand.undo(context, snapshot)` SHALL iterate items in reverse order, gating out `PENDING`, `SKIPPED`, `N/A`, `SHIELDED`, and `!hasSnapshot` items, evaluating `shouldUndo(context, item.snapshot)` on remaining items (`SKIPPED` on `false`, `undo` on `true`), continuing on errors, and throwing `Group rollback encountered <N> failure(s) in "<name>": <messages>` if any `shouldUndo` or `undo` failed.

#### Scenario: Failed leaf is compensated alongside earlier succeeded leaves
- **WHEN** a group fails on item 2 after item 1 succeeded and item 3 never started
- **THEN** item 3 (`'PENDING'`) is ignored, item 2 invokes `undo()` when `shouldUndo` returns `true` (or marks `'SKIPPED'` when `false`), and item 1 invokes `undo()` when `shouldUndo` returns `true`

#### Scenario: Undo failure inside group does not stop remaining compensations
- **WHEN** item 2's `undo(context, item.snapshot)` throws inside a 3-item group whose items all succeeded and returned `true` from `shouldUndo`
- **THEN** `undo()` runs in order 3, 2, 1, item 2 ends with `undoStatus: 'FAILED'` and `item.error` updated, items 3 and 1 end with `'REVERTED'`, and `undo()` rejects with the aggregate rollback error
