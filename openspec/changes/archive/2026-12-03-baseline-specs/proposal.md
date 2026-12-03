# Proposal

## Why

`saga-ci` is an existing published package (`v1.0.1`) whose OpenSpec directory was recently initialized with no live specifications under `openspec/specs/`. Establishing baseline specifications now captures the library's current externally observable contract so future changes can express exact deltas against a shared source of truth.

## What Changes

- Document the existing behavior of the `saga-ci` library across four cohesive capability specs without modifying any runtime source code, public APIs, or build outputs.
- Explicitly scope out the static documentation site (`docs/index.html`) and GitHub Actions CI/publish workflows (`.github/workflows/`) as non-library artifacts.

## Capabilities

### New Capabilities
- `command-contract`: Command (`ICommand`), workflow builder (`IWorkflowBuilder`), step/group status and entry types, and public ESM package entrypoints.
- `workflow-execution`: Sequential `CiWorkFlow` execution, `shouldDo` / in-execution skipping, reverse-order compensating rollback with best-effort error aggregation, `N/A` and `SHIELDED` undo exclusions, and `continueOnError` mode.
- `group-execution`: `GroupCommand` and `ParallelGroupCommand` sequential/parallel subflows, bounded `maxConcurrency` worker pooling, settle-all-branches error handling, nested branch chains, and reverse-order group compensation.
- `step-summary-reporting`: Recursive leaf flattening, explicit `subStep` and `[label]` inheritance, aligned GitHub Flavored Markdown status table rendering, `> [!CAUTION]` failure callouts, stdout printing, and `$GITHUB_STEP_SUMMARY` synchronization.

### Modified Capabilities
<!-- None: this is the initial baseline specification for the existing codebase. -->

## Impact

- Populates `openspec/specs/` with four baseline capability specifications once synced/archived.
- No changes to `src/`, `test/`, `examples/`, `package.json`, or runtime dependencies.
- Assumes the existing TypeScript sources (`src/*.ts`), unit tests (`test/*.test.mjs`), and `package.json` exports are the authoritative specification source.
