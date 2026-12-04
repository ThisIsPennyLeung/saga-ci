# Tasks

## 1. Command Contract, Context, and Status Enums

- [x] 1.1 Replace `ICommand` and string-union-only statuses in `src/ICommand.ts` (keeping `./command` export compatibility in `package.json` and `src/index.ts`) with erasable `as const` enum objects + types `DoStatus` and `UndoStatus` (including `UndoStatus.SKIPPED`), `WorkflowContext<TData>`, `ScopedWorkflowView`, `StepView`, `StepRecord` (`snapshot`, `hasSnapshot`), and abstract `Command<TData, TSnapshot>` (with protected brand + abstract `name`, `takeSnapshot`, `shouldDo`, `do`, `shouldUndo`, `undo`), and remove `hasUndo` from `GroupEntryOptions`; verify `DoStatus.SUCCESS` and `UndoStatus.SKIPPED` execute cleanly under `node` native `.ts` execution without `--experimental-transform-types`.
- [x] 1.2 Update `src/IWorkflowBuilder.ts` (`IWorkflowBuilder<TData = unknown>` returning `CiWorkFlow<TData>`) and `src/index.ts` exports; verify `npm run typecheck` reports zero errors on `src/` contract files.

## 2. GroupCommand and CiWorkFlow Execution Engine

- [x] 2.1 Refactor `src/GroupCommand.ts` (`GroupCommand`, `ParallelGroupCommand`, `GroupItem`) so `GroupCommand` extends `Command`, enforces `cmd instanceof Command`, drops `hasUndo`, captures per-item `snapshot` + `hasSnapshot` before `shouldDo`, threads `WorkflowContext<TData>`, and gates child `shouldUndo(context, item.snapshot)` -> `undo(context, item.snapshot)` (marking `UndoStatus.SKIPPED` when `shouldUndo` returns `false`), updating `test/group-command.test.mjs`, `test/group-render.test.mjs`, and `test/group-rollback.test.mjs`; verify `node --test test/group-*.test.mjs` passes.
- [x] 2.2 Refactor `src/ci-workflow.ts` (`CiWorkFlow<TData>`) to accept optional `data?: TData` in constructor/`run(data?)`, drop `hasUndo` from `register()`, reject non-`Command` instances at runtime, construct scoped `WorkflowContext<TData>` (read-only `workflow` view + mutable `data`), run `takeSnapshot` -> `shouldDo` -> `do` forward, and evaluate `shouldUndo` -> `undo` uniformly for `SUCCESS` and `FAILED` steps (gating out `PENDING`, `SKIPPED`, `SHIELDED`, and `!hasSnapshot`), updating `test/ci-workflow.test.mjs` to cover snapshots, `WorkflowContext` inspection, `shouldUndo` returning `false` (`UndoStatus.SKIPPED`), and `takeSnapshot` failure isolation; verify `node --test test/ci-workflow.test.mjs` passes.

## 3. Examples and Automation Scripts

- [x] 3.1 Migrate `scripts/workflow-steps.ts`, `scripts/ci-runner.ts`, `scripts/publish-runner.ts`, and `scripts/demo-runner.ts` to subclass `Command` using `takeSnapshot`, `shouldDo`, `do`, `shouldUndo`, `undo`, and `WorkflowContext` (including snapshot-based state restoration and comparison in `SyncPackageVersionCommand`, `Configure npm Token Auth`, `PackTarballCommand`, and `StagePagesSiteCommand`), and update `test/ci-runner.test.mjs` and `test/publish-runner.test.mjs`; verify `node --test test/ci-runner.test.mjs test/publish-runner.test.mjs` and `node scripts/demo-runner.ts --example=happy --delay-ms=0` pass.
- [x] 3.2 Migrate `examples/01-basic-pipeline.ts`, `examples/02-parallel-fork-rollback.ts`, and `examples/03-continue-on-error.ts` to subclass `Command` with `WorkflowContext`, snapshots, and `DoStatus`/`UndoStatus`; verify `npm run example:basic`, `npm run example:rollback`, and `npm run example:continue` execute as expected.

## 4. README and Documentation Wiki (`docs/index.html`)

- [x] 4.1 Update `README.md` Quick Start and feature descriptions to use `extends Command`, `(context, snapshot)` lifecycle methods, `WorkflowContext`, and `DoStatus`/`UndoStatus` without `ICommand` or `hasUndo`; verify every code snippet and link in `README.md` matches the exported API.
- [x] 4.2 Update `docs/index.html` across `Commands & Lifecycle` (`#commands`), `Groups & Parallel Forks` (`#groups`), `API Reference` (`#api`), all six `TypeScript Code` examples, the inline token/status highlighter, and the inline `Interactive Simulator` (`SIM_SCENARIOS`, `cloneNode`, `executeStepLeaf`, `undoTree`, `badge`) so `hasUndo` is removed, `shouldUndo` drives `Undo = SKIPPED` vs `REVERTED` (including on `FAILED` steps), and `[docs] Verify Wiki Docs` passes with valid HTML structure and simulator script syntax.

## 5. Full Package & Integration Verification

- [x] 5.1 Run `npm run typecheck && npm run build && npm test`, verify all five compiled ESM exports (`.`, `./ci-workflow`, `./command`, `./group-command`, `./workflow-builder`) resolve from `dist/`, and re-run `npm run example:basic`, `npm run example:rollback`, and `npm run example:continue` cleanly.
