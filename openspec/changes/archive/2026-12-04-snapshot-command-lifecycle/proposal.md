# Proposal

## Why

In real CI/CD sagas, reversible steps frequently need to capture pre-execution state once, compare against it before mutating (`shouldDo`), decide during rollback whether compensation is actually needed (`shouldUndo`), and restore that captured state (`undo`). Today `ICommand` has no `takeSnapshot` or `shouldUndo` lifecycle hooks, forcing commands like `SyncPackageVersionCommand` and `Configure npm Token Auth` to duplicate reads, stash ad-hoc backups on mutable `this.state` or closures, and rely on a static `hasUndo` registration flag instead of explicit command logic; meanwhile, commands have no access to workflow execution state or shared typed runtime data.

## What Changes

- **BREAKING**: Replace the `ICommand` interface with an abstract base class `Command<TData = unknown, TSnapshot = unknown>` requiring explicit implementations (no default methods) of `name`, `takeSnapshot(context)`, `shouldDo(context, snapshot)`, `do(context, snapshot)`, `shouldUndo(context, snapshot)`, and `undo(context, snapshot)`.
- **BREAKING**: Introduce `WorkflowContext<TData>` passed to every command lifecycle method, combining a scoped read-only `workflow` execution view (step statuses, active position, rollback/failure state) with a shared typed user bag (`data: TData`).
- **BREAKING**: Remove the static `hasUndo` registration flag from `CiWorkFlow.register(...)` and `GroupEntryOptions`; `shouldUndo(context, snapshot)` is now mandatory on every `Command`.
- **BREAKING**: Replace string-union-only status types with erasable `as const` enum objects + types (`DoStatus` and `UndoStatus`), adding `UndoStatus.SKIPPED` (`'SKIPPED'`) for steps whose `shouldUndo()` returns `false`.
- **BREAKING**: Unify rollback eligibility so the runner (`CiWorkFlow` and `GroupCommand`) gates out `PENDING`, `SKIPPED`, `SHIELDED`, and snapshot-failed steps, while invoking `shouldUndo(context, snapshot)` on both `SUCCESS` and `FAILED` steps uniformly (removing the plain top-level vs. group `FAILED` discrepancy).
- Migrate all repository examples (`examples/*.ts`), CI/publish/demo runners (`scripts/*.ts`), unit tests (`test/*.test.mjs`), `README.md`, and the documentation wiki (`docs/index.html`, including the inline simulator, TypeScript snippets, `Commands & Lifecycle`, `Groups & Parallel Forks`, and `API Reference`) to the new contract.

## Capabilities

### New Capabilities
<!-- None; all changes evolve existing capabilities -->

### Modified Capabilities
- `command-contract`: Replace `ICommand` and `hasUndo` with the required abstract `Command` class, `WorkflowContext<TData>`, and `DoStatus` / `UndoStatus` enum objects.
- `workflow-execution`: Run `takeSnapshot` -> `shouldDo` -> `do` forward and runner-gated `shouldUndo` -> `undo` backward across `SUCCESS` and `FAILED` steps using `WorkflowContext<TData>`.
- `group-execution`: Extend `Command` in `GroupCommand`, track per-item snapshots, drop `hasUndo`, and gate child `shouldUndo` -> `undo` during group rollback.
- `docs-wiki`: Update `docs/index.html` (guide pages, API reference, all 6 TypeScript examples, inline simulator, and token styling) and `README.md` to reflect `Command`, `WorkflowContext`, `DoStatus`/`UndoStatus` enums, and `shouldUndo` behavior.

## Impact

- **Core library (`src/`)**: `ICommand.ts` (or `Command.ts` preserving `./command` export), `ci-workflow.ts`, `GroupCommand.ts`, `IWorkflowBuilder.ts`, `index.ts`, `package.json` (if module filename changes; `./command` subpath remains intact).
- **Repo automation (`scripts/`)**: `workflow-steps.ts`, `ci-runner.ts`, `publish-runner.ts`, `demo-runner.ts`.
- **Examples & Docs**: `examples/01-basic-pipeline.ts`, `examples/02-parallel-fork-rollback.ts`, `examples/03-continue-on-error.ts`, `README.md`, `docs/index.html`.
- **Tests (`test/`)**: All `test/*.test.mjs` suites updated to subclass `Command` and cover snapshots, `WorkflowContext`, `shouldUndo`, and enum statuses.
