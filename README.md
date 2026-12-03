# saga-ci

**`saga-ci`** is a lightweight, zero-dependency TypeScript workflow engine for CI/CD pipelines built around the **Command / Saga pattern** (`CiWorkFlow`, `ICommand`, `GroupCommand`, `ParallelGroupCommand`, and `IWorkflowBuilder`).

> **Why `saga-ci`?**  
> Every step implements forward execution (`do()`) and compensating rollback (`undo()`). When a step or parallel branch fails, `saga-ci` automatically unwinds completed work in reverse order—while streaming a space-padded GitHub Flavored Markdown status matrix directly to stdout and `$GITHUB_STEP_SUMMARY`.

## Features

- **Saga Compensating Rollback** — Automatic reverse-order `undo()` when a step fails, including partial-effect compensation for failed group items and best-effort continuation if an `undo()` itself throws.
- **Sequential & Parallel Groups** — Compose flat steps, sequential sub-chains (`GroupCommand`), and bounded parallel forks (`ParallelGroupCommand` / `registerParallel(..., maxConcurrency)`).
- **Nested Branch Chains & Labels** — Nest sequential chains inside parallel forks with module labels (`[auth]`, `[billing]`) and explicit `subStep` numbering overrides (`4.1`, `4.2`).
- **Conditional Execution (`shouldDo`)** — Skip idempotent or already-converged steps cleanly (`SKIPPED` / `N/A`) and exclude them from rollback.
- **Teardown / Audit Mode (`continueOnError`)** — Run all steps forward without rollback and surface a composite error at the end.
- **GitHub Step Summary Integration** — Renders aligned Markdown tables and `> [!CAUTION]` failure callouts with stack traces to `$GITHUB_STEP_SUMMARY` on every state transition.
- **Zero Runtime Dependencies** — Runs natively on Node.js 24+ using built-in TypeScript type stripping.

## Project Structure

```text
saga-ci/
├── package.json
├── tsconfig.json
├── README.md
├── src/
│   ├── index.ts              # Public barrel exports
│   ├── ci-workflow.ts        # CiWorkFlow orchestrator & Markdown renderer
│   ├── ICommand.ts           # ICommand, StepStatus, UndoStatus, StepRecord contracts
│   ├── GroupCommand.ts       # GroupCommand & ParallelGroupCommand (nested & bounded parallel)
│   └── IWorkflowBuilder.ts   # IWorkflowBuilder<TContext> interface
├── examples/
│   ├── 01-basic-pipeline.ts          # Builder, conditional skip, bounded parallel builds
│   ├── 02-parallel-fork-rollback.ts  # Nested fork chains + reverse-order rollback
│   └── 03-continue-on-error.ts       # Teardown pipeline with continueOnError: true
├── test/
│   ├── ci-workflow.test.mjs
│   ├── group-command.test.mjs
│   ├── group-render.test.mjs
│   └── group-rollback.test.mjs
└── docs/
    └── index.html            # Standalone interactive documentation & live workflow simulator
```

## Quick Start

Requires **Node.js >= 24.0.0** (uses native TypeScript execution).

```bash
# Run unit tests (31 tests)
npm test

# Run included examples
npm run example:basic
npm run example:rollback
npm run example:continue
```

### Minimal Example

```ts
import { CiWorkFlow } from './src/index.ts';

const workflow = new CiWorkFlow();

workflow.register(
  {
    name: 'Preflight Check',
    shouldDo: () => true,
    do: async () => console.log('Checking credentials...'),
    undo: () => {},
  },
  false // hasUndo = false -> Undo column shows N/A
);

workflow.register({
  name: 'Provision Database',
  shouldDo: () => true,
  do: async () => console.log('Creating database...'),
  undo: async () => console.log('Dropping database...'),
});

workflow.registerParallel(
  'Deploy Services',
  [
    {
      command: {
        name: 'Deploy API',
        shouldDo: () => true,
        do: async () => console.log('API deployed'),
        undo: async () => console.log('API rolled back'),
      },
      label: 'api',
    },
    {
      command: {
        name: 'Deploy Worker',
        shouldDo: () => true,
        do: async () => console.log('Worker deployed'),
        undo: async () => console.log('Worker rolled back'),
      },
      label: 'worker',
    },
  ],
  2 // maxConcurrency
);

await workflow.run();
```

## API Overview

### `CiWorkFlow`

| Method | Description |
| :--- | :--- |
| `new CiWorkFlow(options?)` | Creates a workflow (`options.continueOnError?: boolean`, default `false`). |
| `register(command, hasUndo = true)` | Registers a top-level `ICommand`. Sets initial undo status to `'-'` or `'N/A'`. |
| `registerGroup(name, entries, parallel = false, maxConcurrency?, continueOnError?)` | Registers a `GroupCommand` as a top-level step and wires live table printing. |
| `registerParallel(name, entries, maxConcurrency?, continueOnError?)` | Shorthand for `registerGroup(..., true, ...)`. |
| `run()` | Executes all steps forward; triggers reverse-order `undo()` on failure unless `continueOnError` is enabled. |
| `renderMarkdownTable()` | Returns the aligned GitHub Flavored Markdown status table (plus failure callouts if any). |
| `renderErrorsMarkdown()` | Returns `> [!CAUTION]` blocks for failed `Execution` or `Rollback` steps. |
| `writeStepSummary()` | Writes `renderMarkdownTable()` to `process.env.GITHUB_STEP_SUMMARY` when set. |
| `print()` | Logs the rendered table to stdout and calls `writeStepSummary()`. |

### `ICommand<TParams, TState>`

- `name: string` — Display name in the status table and failure callouts.
- `shouldDo(): Promise<boolean> | boolean` — Return `false` to skip execution (`SKIPPED` / `N/A`).
- `do(): Promise<void> | void` — Forward action.
- `undo(): Promise<void> | void` — Compensating action invoked during rollback.

### `GroupEntryOptions`

Wrap a command inside a `GroupCommand` with extra metadata:

```ts
{
  command: myCommand,
  hasUndo: true,     // defaults to true
  label: 'auth',     // prefixes row name as "[auth] <name>" and inherits down nested groups
  subStep: '4.1',    // overrides positional step number (e.g. "2.1.1") and inherits down
}
```

### Status Values

- **Do (`StepStatus`)**: `PENDING` → `RUNNING` → `SUCCESS` | `FAILED` | `SKIPPED`
- **Undo (`UndoStatus`)**: `-` | `N/A` | `SHIELDED` → `RUNNING` → `REVERTED` | `FAILED`

## GitHub Actions Integration

In a GitHub Actions workflow step, `CiWorkFlow` automatically detects `$GITHUB_STEP_SUMMARY` and updates the job summary on every step transition:

```yaml
- name: Run Deployment Pipeline
  run: node scripts/deploy.ts
```

Example rendered output in GitHub Actions:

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

## Static Documentation & Simulator Page

Open [`docs/index.html`](docs/index.html) directly in any browser—or serve it locally:

```bash
python3 -m http.server 8080 --directory docs
```

The static page includes an interactive Saga simulator that steps through happy-path, parallel-fork rollback, undo-failure, and `continueOnError` scenarios while generating live GitHub Step Summary Markdown.

## Naming Note

This standalone extraction uses the project name **`saga-ci`** (matching the Command/Saga pattern in `ICommand.ts`). If you prefer a different package or repository name, `ci-saga`, `ci-workflow`, `step-saga`, or `rollforward` are easy drop-in alternatives—just update `"name"` in `package.json`.
