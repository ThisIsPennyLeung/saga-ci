# Design

## Context

See `proposal.md` for motivation. Key codebase constraints:
- `package.json` defines `"type": "module"`, `"engines": { "node": ">=24.0.0" }`, zero runtime dependencies, and runs `scripts/*.ts` and `examples/*.ts` directly via `node <file>.ts` (native TypeScript type stripping, which rejects non-erasable `enum` syntax).
- `package.json` exposes subpath `./command` alongside `.`, `./ci-workflow`, `./group-command`, and `./workflow-builder`.
- `docs/index.html` embeds an interactive browser simulator mirroring `CiWorkFlow` and `GroupCommand` execution, TypeScript code examples, guide articles, and an inline syntax/status highlighter.

## Goals / Non-Goals

**Goals:**
- Enforce an explicit 5-step command lifecycle (`takeSnapshot`, `shouldDo`, `do`, `shouldUndo`, `undo`) via an abstract `Command` class with no default implementations and no `hasUndo` flag.
- Pass a scoped `WorkflowContext<TData>` (read-only workflow execution info + shared mutable `data` bag) and the step's captured `snapshot` to every lifecycle method.
- Provide `DoStatus` and `UndoStatus` as enum-style constants + types compatible with native Node.js type stripping.
- Unify rollback gating in `CiWorkFlow` and `GroupCommand` so `PENDING`, `SKIPPED`, `SHIELDED`, and snapshot-failed steps never enter `shouldUndo`, while `SUCCESS` and `FAILED` steps uniformly evaluate `shouldUndo(context, snapshot)`.
- Keep all examples, CI/publish/demo scripts, `README.md`, `docs/index.html` (guide, API reference, code snippets, and simulator), and unit tests consistent with the new contract.

**Non-Goals:**
- Keeping backward compatibility with `ICommand` object literals or `hasUndo` parameters (this is an intentional breaking API change).
- Changing the multi-job `Before` workflows in `.github/workflows/demo-*-before.yml`, which model native multi-job GitHub Actions YAML rather than `saga-ci` APIs.
- Deep-cloning `WorkflowContext.data` or `snapshot` values automatically (commands are responsible for returning an immutable/isolated snapshot value from `takeSnapshot`).

## Decisions

### 1. Abstract `Command<TData, TSnapshot>` Class With Structural-Bypass Guard
- **Decision**: Define `export abstract class Command<TData = unknown, TSnapshot = unknown>` (in `src/Command.ts` or keeping `src/ICommand.ts` filename / re-exporting via `./command` in `package.json`—keep `./command` subpath export intact) with:
  - `abstract readonly name: string;`
  - `protected readonly _commandBrand = true;` (prevents TypeScript structural typing from accepting `{ ... }` plain object literals)
  - `abstract takeSnapshot(context: WorkflowContext<TData>): Promise<TSnapshot> | TSnapshot;`
  - `abstract shouldDo(context: WorkflowContext<TData>, snapshot: TSnapshot): Promise<boolean> | boolean;`
  - `abstract do(context: WorkflowContext<TData>, snapshot: TSnapshot): Promise<void> | void;`
  - `abstract shouldUndo(context: WorkflowContext<TData>, snapshot: TSnapshot): Promise<boolean> | boolean;`
  - `abstract undo(context: WorkflowContext<TData>, snapshot: TSnapshot): Promise<void> | void;`
- **Runtime guard**: `CiWorkFlow.register` and `GroupCommand` constructor validate `cmd instanceof Command` (throwing a `TypeError` if not).
- **Alternatives considered**: Keeping an `ICommand` interface with optional `takeSnapshot?` / `shouldUndo?` — rejected because the goal is to force every implementer to explicitly declare snapshot, forward, and compensation behavior without silent defaults.

### 2. Erasable `as const` Enum Objects (`DoStatus`, `UndoStatus`)
- **Decision**: Export `DoStatus` and `UndoStatus` as `const ... = { ... } as const` objects paired with same-named types:
  - `DoStatus`: `PENDING: 'PENDING'`, `RUNNING: 'RUNNING'`, `SUCCESS: 'SUCCESS'`, `FAILED: 'FAILED'`, `SKIPPED: 'SKIPPED'` (can keep `export type StepStatus = DoStatus` only if needed internally, or migrate cleanly to `DoStatus` everywhere).
  - `UndoStatus`: `NONE: '-'`, `NA: 'N/A'`, `RUNNING: 'RUNNING'`, `REVERTED: 'REVERTED'`, `FAILED: 'FAILED'`, `SKIPPED: 'SKIPPED'`, `SHIELDED: 'SHIELDED'`.
- **Rationale**: Gives consumers `DoStatus.SUCCESS` / `UndoStatus.SKIPPED` enum ergonomics while remaining 100% erasable under Node.js native `.ts` execution (`node scripts/ci-runner.ts`, `node examples/*.ts`) without requiring `--experimental-transform-types`.
- **Status semantics without `hasUndo`**:
  - Steps start at `DoStatus.PENDING`, `UndoStatus.NONE` (`'-'`).
  - If `shouldDo` returns `false`, `doStatus` -> `DoStatus.SKIPPED` and `undoStatus` -> `UndoStatus.NA` (`'N/A'`).
  - During rollback, if `shouldUndo` returns `false`, `undoStatus` -> `UndoStatus.SKIPPED` (`'SKIPPED'`).

### 3. Scoped `WorkflowContext<TData>` Construction
- **Decision**: Define:
  ```ts
  export interface StepView {
    readonly step: string;
    readonly name: string;
    readonly doStatus: DoStatus;
    readonly undoStatus: UndoStatus;
    readonly error?: Error;
  }

  export interface ScopedWorkflowView {
    readonly currentStep: StepView;
    readonly steps: ReadonlyArray<StepView>;
    readonly currentPosition: number;
    readonly continueOnError: boolean;
    readonly isRollingBack: boolean;
    readonly failure?: Error;
  }

  export interface WorkflowContext<TData = unknown> {
    data: TData;
    readonly workflow: ScopedWorkflowView;
  }
  ```
- **Construction**: `CiWorkFlow<TData>` accepts `{ continueOnError?: boolean; data?: TData }` in constructor and optional `data?: TData` override in `run(data?)` (defaulting `data` to `{}` as `TData` if omitted). `WorkflowContext` is created with fresh read-only `StepView` snapshots/getters for each step or group-item invocation so commands cannot access `StepRecord.command` or `CiWorkFlow.run()` without explicit unsafe casting.
- **Alternative considered**: Passing `CiWorkFlow` directly as context — rejected to avoid exposing `run()`, `register()`, or direct `command.do()`/`undo()` methods to step implementations.

### 4. Snapshot Timing, Failure Isolation, and Unified Rollback Gating
- **Forward per step / group item**:
  1. Set `doStatus = DoStatus.RUNNING`, refresh output (`print()` / `onStepChange()`).
  2. Call `const snapshot = await cmd.takeSnapshot(context)` and store `snapshot` on the `StepRecord` / `GroupItem` (along with `hasSnapshot = true` or `snapshotFailed` marker—remember `snapshot` itself can legitimately be `undefined`, so track snapshot completion explicitly with a boolean `hasSnapshot: boolean`!).
  3. Call `const shouldExec = await cmd.shouldDo(context, snapshot)`. If `false`, set `doStatus = DoStatus.SKIPPED`, `undoStatus = UndoStatus.NA`, refresh, and skip `do()`.
  4. Otherwise await `cmd.do(context, snapshot)`. If `doStatus` is still `DoStatus.RUNNING`, set `doStatus = DoStatus.SUCCESS`.
- **On `takeSnapshot` / `shouldDo` / `do` throw**:
  - Set `doStatus = DoStatus.FAILED`, `error = caughtError`. Note: if `takeSnapshot` threw, `hasSnapshot` remains `false`.
- **Rollback gating (`CiWorkFlow` and `GroupCommand`)**:
  - Exclude any item where:
    - `doStatus === DoStatus.PENDING` or `doStatus === DoStatus.SKIPPED`
    - `undoStatus === UndoStatus.NA` or `undoStatus === UndoStatus.SHIELDED`
    - `!hasSnapshot` (snapshot never completed)
    - For nested `GroupCommand`, `!cmd.hasCompensableWork()` (where `hasCompensableWork()` checks `leaf.hasSnapshot && (leaf.doStatus === DoStatus.SUCCESS || leaf.doStatus === DoStatus.FAILED)`).
  - For every eligible item (`SUCCESS` or `FAILED`, both top-level and inside groups):
    - Call `const needsUndo = await cmd.shouldUndo(context, item.snapshot)`
    - If `false`: set `undoStatus = UndoStatus.SKIPPED` (and refresh table).
    - If `true`: set `undoStatus = UndoStatus.RUNNING`, refresh, await `cmd.undo(context, item.snapshot)`, set `undoStatus = UndoStatus.REVERTED` (on success) or `UndoStatus.FAILED` (on throw from `shouldUndo` or `undo`).
- **Rationale**: Tracking `hasSnapshot: boolean` avoids conflating a valid `undefined` snapshot (for stateless commands) with a failed `takeSnapshot()` call. Evaluating `shouldUndo` on `FAILED` steps at both levels removes the previous asymmetry between `CiWorkFlow` and `GroupCommand`.

### 5. `GroupCommand` Implementing `Command`
- **Decision**: `GroupCommand<TData, TSnapshot = GroupSnapshot>` extends `Command<TData, TSnapshot>`:
  - `takeSnapshot(context)` returns group metadata (e.g. `undefined` or `{ itemCount }`), while each child `GroupItem` independently captures its own `item.snapshot` immediately before its `item.command.shouldDo(context, item.snapshot)`.
  - `shouldDo(_context, _snapshot)` returns `true`.
  - `do(context, _snapshot)` executes child items sequentially or in parallel (with `maxConcurrency` worker pool), forwarding `context`.
  - `shouldUndo(_context, _snapshot)` returns `this.hasCompensableWork()`.
  - `undo(context, _snapshot)` iterates child items in reverse order using the same gating (`hasSnapshot`, `doStatus`, `undoStatus`, `shouldUndo`) and forwards `context`.
- **Note**: `GroupCommand` needs the `WorkflowContext<TData>` when `GroupCommand.do` or `GroupCommand.undo` is invoked directly in unit tests (outside `CiWorkFlow.run()`). `GroupCommand` can accept an optional `context` fallback or construct a local `WorkflowContext` from its own `items` when invoked standalone without a parent `CiWorkFlow`.

### 6. Wiki Simulator, Documentation, Examples, and Scripts
- **Scripts & Examples**: Convert all inline `{ name, shouldDo, do, undo }` literals and helper factories (`makeStep` in `scripts/demo-runner.ts`, `createCommandStep` / `createBuildDistCommand` / etc. in `scripts/workflow-steps.ts`, `SyncPackageVersionCommand` / `PackTarballCommand` / auth/publish steps in `scripts/publish-runner.ts`, `StagePagesSiteCommand` in `scripts/ci-runner.ts`, and `examples/01..03`) to `Command` subclasses using `WorkflowContext` and snapshots. For example:
  - `SyncPackageVersionCommand`: `takeSnapshot` reads `package.json` & `package-lock.json` once; `shouldDo` compares against target version; `do` runs `npm version`; `shouldUndo` compares current disk manifests against `snapshot` (or checks `snapshot` exists & manifests changed); `undo` restores from `snapshot`.
  - `Configure npm Token Auth`: `takeSnapshot` captures `{ hadPrevious, previousContent }` from `npmrcPath`; `do` writes token and marks `context.data.npmrcConfigured = true` (or `shouldUndo` compares current `~/.npmrc` against `snapshot`); `undo` restores or deletes `~/.npmrc`.
  - `PackTarballCommand`: stores `tarballPath` on `context.data` (or command instance) and checks existence in `shouldUndo`.
  - `StagePagesSiteCommand`: `shouldUndo` checks `fs.existsSync('_site')` (or compares against pre-step `_site` snapshot).
- **Wiki (`docs/index.html`) & `README.md`**:
  - Update `Commands & Lifecycle` (`#commands`), `Groups & Parallel Forks` (`#groups`), and `API Reference` (`#api`) to document `Command`, `WorkflowContext`, `DoStatus`, `UndoStatus`, and removal of `hasUndo`.
  - Update all 6 `TypeScript Code` blocks in `docs/index.html` and the `README.md` Quick Start snippet.
  - Update `SIM_SCENARIOS` and simulator engine (`cloneNode`, `executeStepLeaf`, `executeGroupDo`, `undoTree`, `badge`, inline token highlighter) in `docs/index.html`: replace `hasUndo` with `shouldUndo` behavior (`true` / `false`), update `FAILED` top-level steps to evaluate `shouldUndo`, and render `SKIPPED` badge when `shouldUndo` returns `false`.

## Risks / Trade-offs

- **Breaking API surface**: Removing `ICommand` and `hasUndo` breaks all existing callers. -> *Mitigation*: Clear migration in `examples/`, `scripts/`, `README.md`, `docs/index.html`, and comprehensive tests in `test/`.
- **Standalone `GroupCommand.do()` / `undo()` calls in tests**: Previously `fork.do()` and `fork.undo()` took zero arguments. -> *Mitigation*: When `GroupCommand` is called via `CiWorkFlow`, `CiWorkFlow` passes the real `WorkflowContext`; in `GroupCommand`, `context` is required on the `Command` signature, and tests/callers pass a `WorkflowContext` (or a small helper `createWorkflowContext` / `GroupCommand` method). Let's make sure `WorkflowContext` creation is easy or documented in `API Reference`.
- **Parallel branches mutating `context.data`**: Concurrent branches inside `ParallelGroupCommand` share the same `context.data` reference. -> *Mitigation*: Document that parallel steps should write to distinct keys on `context.data` rather than mutating shared fields concurrently.
