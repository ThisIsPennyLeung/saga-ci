# command-contract Specification

## Purpose

Defines the core command, workflow builder, status lifecycle, and public ESM package entrypoints that consumers implement and import when using `saga-ci`.

## Requirements

### Requirement: Command contract encapsulates forward and compensating actions
The library SHALL export the `ICommand<TParams, TState>` interface requiring a readonly `name`, `shouldDo()`, `do()`, and `undo()` methods (each synchronous or Promise-returning), and optional `parameters` and mutable `state` fields.

#### Scenario: Synchronous and asynchronous command implementations satisfy ICommand
- **WHEN** a consumer defines a command whose `shouldDo`, `do`, and `undo` methods return either plain values/void or `Promise`s, with optional `parameters` and `state`
- **THEN** the command is accepted by `CiWorkFlow` registration and `GroupCommand` constructors without requiring subclassing

### Requirement: Step and undo lifecycle statuses are strictly typed
The library SHALL define `StepStatus` (`'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'SKIPPED'`), `UndoStatus` (`'-' | 'N/A' | 'RUNNING' | 'REVERTED' | 'FAILED' | 'SHIELDED'`), and `StepRecord` (`stepNumber`, `command`, `doStatus`, `undoStatus`, optional `error`).

#### Scenario: StepRecord captures execution and rollback state
- **WHEN** a workflow step is registered and inspected via `getSteps()`
- **THEN** each `StepRecord` exposes its 1-based `stepNumber`, `command`, typed `doStatus`, typed `undoStatus`, and optional `error`

### Requirement: Group entries accept bare commands or configured options
The library SHALL define `GroupEntry` as either a bare `ICommand` or a `GroupEntryOptions` object containing `command` and optional `hasUndo`, `label`, and `subStep` fields.

#### Scenario: GroupEntryOptions configures child metadata
- **WHEN** a caller supplies a `GroupEntryOptions` object with `hasUndo`, `label`, or `subStep`
- **THEN** the group treats the entry equivalently to a bare `ICommand` for execution while applying the configured rollback eligibility, label prefix, and explicit step number

### Requirement: Workflow builder contract produces configured CiWorkFlow instances
The library SHALL export the `IWorkflowBuilder<TContext>` interface with a `build(context: TContext): CiWorkFlow` method.

#### Scenario: Builder constructs a workflow from typed context
- **WHEN** a consumer implements `IWorkflowBuilder<TContext>`
- **THEN** calling `build(context)` returns a configured `CiWorkFlow` instance ready for execution

### Requirement: Package exposes ESM root and subpath entrypoints with TypeScript declarations
The package SHALL declare `"type": "module"`, require Node.js `>=24.0.0`, have zero runtime dependencies, and export ESM JavaScript and `.d.ts` declarations for `.`, `./ci-workflow`, `./command`, `./group-command`, and `./workflow-builder`.

#### Scenario: Consumer imports public symbols from root or subpath exports
- **WHEN** a downstream ESM or TypeScript consumer imports `CiWorkFlow`, `GroupCommand`, `ParallelGroupCommand`, or public types from `'saga-ci'` or its declared subpaths
- **THEN** module resolution and TypeScript type resolution succeed via the `dist/` entrypoint mappings
