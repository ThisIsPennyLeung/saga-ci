# saga-ci

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D24.0.0-brightgreen.svg)](package.json)

A lightweight, zero-dependency **Saga-pattern CI/CD workflow runner** for Node.js and TypeScript.  
Subclass `Command` with explicit `takeSnapshot()`, `shouldDo()`, `do()`, `shouldUndo()`, and `undo()` methods, share scoped `WorkflowContext` across steps, compose nested sequential or parallel execution groups, automatically roll back in reverse order on failure, and stream aligned status tables straight to `$GITHUB_STEP_SUMMARY`.

**Documentation Wiki & Live Simulator:** [https://thisispennyleung.github.io/saga-ci/](https://thisispennyleung.github.io/saga-ci/)  
**Install:** `npm install saga-ci`

## Background

Splitting a deployment pipeline across native GitHub Actions jobs (`needs:`, `strategy.matrix`, `if: failure()`) quickly becomes slow and brittle when you need parallel fan-outs, conditional steps, or reliable rollbacks:

- **Per-job startup overhead:** Every separate GitHub Actions job pays runner queue wait time, VM boot, `actions/checkout`, and toolchain/dependency setup—turning fine-grained parallel steps into minutes of waiting.
- **Awkward cross-job rollback:** GitHub Actions has no built-in Saga/compensation model; tracking which steps actually ran, skipping converged work, and unwinding partial failures across jobs requires passing outputs or artifacts and writing fragile `if: failure()` cleanup YAML.

`saga-ci` moves that orchestration inside a **single GitHub Actions job**. In one Node.js/TypeScript process, you get in-process async parallelism (`maxConcurrency`), snapshot-based state checks (`takeSnapshot` + `shouldDo` + `shouldUndo`), automatic reverse-order `undo()` rollback across sequential and parallel groups, and live Markdown status tables in `$GITHUB_STEP_SUMMARY`—without waiting on extra runners.

## Quick Start

```ts
import { CiWorkFlow, Command } from 'saga-ci';
import type { WorkflowContext } from 'saga-ci';

interface DeployData {
  dbReady: boolean;
}

class PreflightCommand extends Command<DeployData, void> {
  public readonly name = 'Preflight Check';
  public takeSnapshot(): void {}
  public shouldDo(): boolean {
    return true;
  }
  public async do(): Promise<void> {
    console.log('Checking credentials...');
  }
  public shouldUndo(): boolean {
    return false;
  }
  public undo(): void {}
}

class ProvisionDbCommand extends Command<DeployData, { dbReady: boolean }> {
  public readonly name = 'Provision Database';
  public takeSnapshot(ctx: WorkflowContext<DeployData>) {
    return { dbReady: ctx.data.dbReady };
  }
  public shouldDo(_ctx: WorkflowContext<DeployData>, snap: { dbReady: boolean }): boolean {
    return !snap.dbReady;
  }
  public async do(ctx: WorkflowContext<DeployData>): Promise<void> {
    ctx.data.dbReady = true;
    console.log('Database ready');
  }
  public shouldUndo(ctx: WorkflowContext<DeployData>, snap: { dbReady: boolean }): boolean {
    return ctx.data.dbReady !== snap.dbReady;
  }
  public async undo(ctx: WorkflowContext<DeployData>, snap: { dbReady: boolean }): Promise<void> {
    ctx.data.dbReady = snap.dbReady;
    console.log('Rolling back database');
  }
}

const workflow = new CiWorkFlow<DeployData>({ data: { dbReady: false } });
workflow.register(new PreflightCommand());
workflow.register(new ProvisionDbCommand());

workflow.registerParallel(
  'Deploy Services',
  [
    { command: deployApiCommand, label: 'api' },
    { command: deployWorkerCommand, label: 'worker' },
  ],
  2 // maxConcurrency
);

await workflow.run();
```

## Key Features

- **Snapshot-Driven Saga Lifecycle (`Command`)** — Every step explicitly implements `takeSnapshot(context)`, `shouldDo(context, snapshot)`, `do(context, snapshot)`, `shouldUndo(context, snapshot)`, and `undo(context, snapshot)`.
- **Scoped `WorkflowContext<TData>`** — Gives every command a read-only `context.workflow` view of step statuses (`DoStatus` / `UndoStatus`) alongside a typed shared `context.data` bag.
- **Reverse-Order Saga Rollback** — Automatically evaluates `shouldUndo()` and runs `undo()` on eligible `SUCCESS` and `FAILED` steps in reverse order when a failure occurs (`UndoStatus.SKIPPED` when `shouldUndo()` returns `false`).
- **Sequential & Parallel Groups** — Nest `GroupCommand` chains inside `ParallelGroupCommand` forks with optional `maxConcurrency` limits, module `label` prefixes, and custom `subStep` numbering.
- **Conditional Skipping (`shouldDo`)** — Return `false` to skip steps cleanly (`SKIPPED` / `N/A`) and exclude them from rollback.
- **Teardown / Audit Mode (`continueOnError`)** — Run all steps forward without rollback and throw a composite error at the end.
- **GitHub Actions `$GITHUB_STEP_SUMMARY`** — Automatically writes aligned Markdown status tables and `> [!CAUTION]` failure callouts on every state change.

## GitHub Step Summary Output

When `GITHUB_STEP_SUMMARY` is set in GitHub Actions, `CiWorkFlow` renders:

```markdown
### Deployment Workflow Status Table

| Step | Name                                    | Do      | Undo     |
| :--- | :-------------------------------------- | :------ | :------- |
| 1    | Enable Maintenance Shield               | SUCCESS | REVERTED |
| 2.1  | [auth] Provision Database               | SUCCESS | REVERTED |
| 2.2  | [auth] Run Migrations                   | SUCCESS | REVERTED |
| 2.1  | [billing] Provision Database            | SUCCESS | REVERTED |
| 2.2  | [billing] Run Migrations                | FAILED  | REVERTED |
```

## Real GitHub Actions Demos (Before vs After)

Compare real GitHub Actions runs executing each wiki scenario across **multi-job YAML (Before)** vs **single-job `saga-ci` (After)**:

| Demo | Before (Multi-Job) | After (`saga-ci`) |
| :--- | :--- | :--- |
| **1. Happy Path** | [Run #3 (20s, 4 jobs)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47184205577) · [Screenshot](docs/assets/demo-1-happy-before.png) | [Run #2 (16s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47177472557) · [Screenshot](docs/assets/demo-1-happy-after.png) |
| **2. Rollback** | [Run #3 (47s, 6 jobs)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47184185918) · [Screenshot](docs/assets/demo-2-rollback-before.png) | [Run #2 (14s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47177503002) · [Screenshot](docs/assets/demo-2-rollback-after.png) |
| **3. Fan-out** | [Run #3 (27s, 6 jobs)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47184170199) · [Screenshot](docs/assets/demo-3-fan-out-before.png) | [Run #2 (18s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47177533461) · [Screenshot](docs/assets/demo-3-fan-out-after.png) |
| **4. Fan-out Rollback** | [Run #5 (50s, 11 jobs)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47184458849) · [Screenshot](docs/assets/demo-4-fan-out-rollback-before.png) | [Run #3 (20s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47189117791) · [Screenshot](docs/assets/demo-4-fan-out-rollback-after.png) |
| **5. Continue on Error** | [Run #3 (30s, 4 jobs)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47184151296) · [Screenshot](docs/assets/demo-5-continue-on-error-before.png) | [Run #2 (18s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47177592290) · [Screenshot](docs/assets/demo-5-continue-on-error-after.png) |
| **6. Rollback Fail** | [Run #3 (37s, 5 jobs)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47184135857) · [Screenshot](docs/assets/demo-6-rollback-fail-before.png) | [Run #2 (15s, 1 job)](https://github.com/ThisIsPennyLeung/saga-ci/actions/runs/47177620197) · [Screenshot](docs/assets/demo-6-rollback-fail-after.png) |

> **Note:** Each screenshot preview and interactive simulator is also embedded directly on its corresponding [Documentation Wiki example page](https://thisispennyleung.github.io/saga-ci/#example-happy).
