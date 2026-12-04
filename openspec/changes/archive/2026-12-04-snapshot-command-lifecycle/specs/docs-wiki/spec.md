# Spec Delta

## MODIFIED Requirements

### Requirement: Fan-out and Fan-out Rollback examples model concurrent branches between sequential steps
Both `Fan-out Example` and `Fan-out Rollback Example` SHALL represent the topology `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` where step `1` completes before the parallel fork begins, the two `(2.1 --> 2.2)` branch chains execute concurrently while preserving `2.1 -> 2.2` ordering inside each branch, and step `3` executes only after both parallel branches succeed.

#### Scenario: Fan-out Example runs branches concurrently and reaches step 3
- **WHEN** the user runs the simulator on `Fan-out Example`
- **THEN** step `1` finishes `SUCCESS` before the parallel fork starts
- **AND** both `2.1` steps enter `RUNNING` concurrently, each branch advances sequentially from `2.1` to `2.2`, and step `3` starts only after both `2.2` steps succeed

#### Scenario: Fan-out Rollback Example fails at step 3 and compensates both branches plus step 1
- **WHEN** the user runs the simulator on `Fan-out Rollback Example`
- **THEN** step `1` and both parallel `(2.1 --> 2.2)` branches complete with `Do = SUCCESS`
- **AND** step `3` starts after both branches succeed and finishes with `Do = FAILED`, evaluating `shouldUndo(context, snapshot)` which returns `false` (`Undo = SKIPPED`) when no partial mutation requires compensation
- **AND** rollback compensates both `(2.2 -> 2.1)` branches and step `1` in reverse order, marking each item whose `shouldUndo` returns `true` as `REVERTED`

### Requirement: Simulator rollback eligibility matches CiWorkFlow and GroupCommand semantics
The browser simulator SHALL mirror `saga-ci` compensation rules: `PENDING`, `SKIPPED`, and `SHIELDED` items are excluded from `shouldUndo`; eligible `SUCCESS` and `FAILED` items evaluate `shouldUndo(context, snapshot)`, marking `Undo = SKIPPED` on `false` or running `undo()` on `true`; `undo()` failures mark `FAILED` and continue unwinding; and `continueOnError: true` skips rollback.

#### Scenario: Top-level plain step failure skips undo on itself
- **WHEN** a top-level plain step fails in `Rollback Example` or `Rollback Fail Example` with `shouldUndo` returning `false`
- **THEN** the failed top-level step records `Do = FAILED` and `Undo = SKIPPED` while earlier eligible `SUCCESS` steps are undone in reverse order

#### Scenario: Best-effort undo failure continues unwinding earlier steps
- **WHEN** the user runs `Rollback Fail Example` and an intermediate step throws during `undo()`
- **THEN** that step records `Undo = FAILED` and appears in the `> [!CAUTION]` failure details with phase `Rollback`, while earlier eligible steps still execute `undo()` and become `REVERTED`

#### Scenario: Don't Roll Back on Fail runs all steps without undo
- **WHEN** the user runs `Don't Roll Back on Fail Example` (`continueOnError: true`)
- **THEN** steps after a failed step still execute forward, zero `shouldUndo`/`undo` operations run, and the status label finishes with `FAILED (NO ROLLBACK)`

### Requirement: Wiki inline code uses semantic status and token coloring
Inline `<code>` elements inside documentation wiki articles (`docs/index.html`, excluding fenced `<pre>` blocks) SHALL apply semantic status colors for workflow status tokens and subtle syntax-token colors for API methods, types, booleans, and configuration options across both light and dark themes.

#### Scenario: Viewing status tokens in prose and Status Transitions
- **WHEN** a user views pages containing status `<code>` tokens such as `SUCCESS`, `FAILED`, `SKIPPED`, `RUNNING`, `PENDING`, `REVERTED`, `SHIELDED`, or `N/A`
- **THEN** each status `<code>` element renders with its corresponding semantic status tint and text color matching the simulator badge palette in both light and dark themes

#### Scenario: Viewing API method, type, and option tokens inline
- **WHEN** a user reads inline `<code>` elements referencing API methods (such as `takeSnapshot()`, `shouldDo()`, `do()`, `shouldUndo()`, `undo()`, `run()`), types (`CiWorkFlow`, `GroupCommand`, `Command`, `WorkflowContext`, `DoStatus`, `UndoStatus`), or booleans/options (`true`, `false`, `continueOnError`, `maxConcurrency`)
- **THEN** those inline `<code>` elements display subtle theme-aware syntax colors while fenced `<pre>` blocks and headings remain properly styled

### Requirement: API Reference CiWorkFlow signatures use TypeScript syntax highlighting
The `Signature` column of the `CiWorkFlow` table on the `API Reference` page (`#api` in `docs/index.html`) SHALL render each method signature `<code>` cell with TypeScript syntax highlighting.

#### Scenario: Inspecting CiWorkFlow method signatures on API Reference
- **WHEN** a user navigates to the `API Reference` page (`#api`) and views the `CiWorkFlow` table
- **THEN** every `<code>` element in the `Signature` column reflects the updated `Command`-based signatures (without `hasUndo`) and displays TypeScript token colors for keywords, types, methods, parameters, and defaults in both light and dark themes

## ADDED Requirements

### Requirement: Wiki documentation and TypeScript code snippets reflect Command, snapshot, and WorkflowContext
`docs/index.html` (`Commands & Lifecycle`, `Groups & Parallel Forks`, `API Reference`, and the `TypeScript Code` snippets on all six example pages) and `README.md` SHALL document and demonstrate subclassing `Command<TData, TSnapshot>`, implementing all five `(context, snapshot)` lifecycle methods, passing `WorkflowContext<TData>`, and using `DoStatus` and `UndoStatus` enum objects without `ICommand` or `hasUndo`.

#### Scenario: Reading Commands & Lifecycle and Example TypeScript snippets
- **WHEN** a user visits `Commands & Lifecycle` (`#commands`) or views the `TypeScript Code` section of any of the six example pages
- **THEN** the documentation and code snippets use `extends Command`, show `takeSnapshot`, `shouldDo`, `do`, `shouldUndo`, and `undo` with `(context, snapshot)` parameters, and omit `ICommand` and `hasUndo`
