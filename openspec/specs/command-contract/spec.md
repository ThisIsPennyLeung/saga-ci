# command-contract Specification

## Purpose

Defines the core command, workflow builder, status lifecycle, and public ESM package entrypoints that consumers implement and import when using `saga-ci`.

## Requirements

### Requirement: Command contract encapsulates forward and compensating actions
The library SHALL export an abstract base `Command<TData = unknown, TSnapshot = unknown>` class requiring subclass implementation of readonly `name` and explicit abstract methods `takeSnapshot(context)`, `shouldDo(context, snapshot)`, `do(context, snapshot)`, `shouldUndo(context, snapshot)`, and `undo(context, snapshot)` without default implementations, rejecting plain object literals.

#### Scenario: Synchronous and asynchronous command implementations satisfy ICommand
- **WHEN** a consumer defines a `Command` subclass whose five lifecycle methods return plain values/void or `Promise`s
- **THEN** the subclass instance is accepted by `CiWorkFlow` registration and `GroupCommand` constructors

#### Scenario: Plain object literal without Command inheritance is rejected
- **WHEN** a consumer attempts to register or pass a plain object literal instead of a `Command` subclass
- **THEN** TypeScript typechecking rejects it and runtime registration/group construction rejects non-`Command` instances

### Requirement: Step and undo lifecycle statuses are strictly typed
The library SHALL export erasable `as const` enum objects and types `DoStatus` (`PENDING`, `RUNNING`, `SUCCESS`, `FAILED`, `SKIPPED`) and `UndoStatus` (`NONE: '-'`, `NA: 'N/A'`, `RUNNING`, `REVERTED`, `FAILED`, `SKIPPED`, `SHIELDED`), plus `StepRecord` (`stepNumber`, `command`, `doStatus`, `undoStatus`, optional `snapshot`, `hasSnapshot`, optional `error`).

#### Scenario: StepRecord captures execution and rollback state
- **WHEN** a workflow step is registered and inspected via `getSteps()`
- **THEN** each `StepRecord` exposes its 1-based `stepNumber`, `command`, typed `doStatus`, typed `undoStatus`, `hasSnapshot`, optional `snapshot`, and optional `error`

#### Scenario: Enum values work under both TypeScript and native Node.js type stripping
- **WHEN** a consumer imports `DoStatus` and `UndoStatus` and accesses `DoStatus.SUCCESS` or `UndoStatus.SKIPPED` in TypeScript executed directly by Node.js
- **THEN** type resolution succeeds and runtime execution resolves the string status values without `--experimental-transform-types`

### Requirement: Group entries accept bare commands or configured options
The library SHALL define `GroupEntry` as either a bare `Command` instance or a `GroupEntryOptions` object containing `command` and optional `label` and `subStep` fields, without any `hasUndo` flag.

#### Scenario: GroupEntryOptions configures child metadata
- **WHEN** a caller supplies a `GroupEntryOptions` object with `label` or `subStep`
- **THEN** the group treats the entry equivalently to a bare `Command` for execution while applying the configured label prefix and explicit step number, delegating rollback eligibility to `shouldUndo`

### Requirement: Workflow builder contract produces configured CiWorkFlow instances
The library SHALL export the `IWorkflowBuilder<TData = unknown>` interface with a `build(data: TData): CiWorkFlow<TData>` method.

#### Scenario: Builder constructs a workflow from typed context
- **WHEN** a consumer implements `IWorkflowBuilder<TData>`
- **THEN** calling `build(data)` returns a configured `CiWorkFlow<TData>` instance ready for execution

### Requirement: Package exposes ESM root and subpath entrypoints with TypeScript declarations
The package SHALL declare `"type": "module"`, require Node.js `>=24.0.0`, have zero runtime dependencies, and export ESM JavaScript and `.d.ts` declarations for `.`, `./ci-workflow`, `./command`, `./group-command`, and `./workflow-builder`.

#### Scenario: Consumer imports public symbols from root or subpath exports
- **WHEN** a downstream ESM or TypeScript consumer imports `CiWorkFlow`, `GroupCommand`, `ParallelGroupCommand`, or public types from `'saga-ci'` or its declared subpaths
- **THEN** module resolution and TypeScript type resolution succeed via the `dist/` entrypoint mappings

### Requirement: WorkflowContext exposes scoped read-only workflow info and shared user data
The library SHALL export `WorkflowContext<TData>`, `ScopedWorkflowView`, and `StepView` passed to `Command` lifecycle methods: `data` provides the shared mutable user bag `TData`, while `workflow` provides read-only step statuses, active position, `continueOnError`, `isRollingBack`, and optional `failure` without exposing `do`, `undo`, or `run`.

#### Scenario: Command reads workflow state and shares typed data across steps
- **WHEN** a command executes `takeSnapshot(context)`, `shouldDo(context, snapshot)`, `do(context, snapshot)`, `shouldUndo(context, snapshot)`, or `undo(context, snapshot)`
- **THEN** `context.workflow.steps` and `context.workflow.currentStep` expose read-only `StepView` records (`step`, `name`, `doStatus`, `undoStatus`, optional `error`) and `context.data` exposes the shared typed user bag across steps
