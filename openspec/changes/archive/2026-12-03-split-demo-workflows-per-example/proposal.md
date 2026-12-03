# Proposal

## Why

The current demo setup bundles all six documentation wiki scenarios into two monolithic workflows (`.github/workflows/demo-before.yml` and `.github/workflows/demo-after.yml`) controlled by a `workflow_dispatch` `example` dropdown. That makes the GitHub Actions UI cluttered with 26 conditionally skipped jobs in the "Before" graph instead of showing each wiki example cleanly side-by-side in a dedicated Before vs. After pair (6 × 2 = 12 workflows).

## What Changes

- **BREAKING** Replace the two combined demo workflows (`.github/workflows/demo-before.yml` and `.github/workflows/demo-after.yml`) with **12 separate `workflow_dispatch` workflows**—one Before (`Multi-Job`) and one After (`saga-ci`) workflow for each of the six documentation wiki examples:
  1. `[Demo 1: Happy] Before (Multi-Job)` & `[Demo 1: Happy] After (saga-ci)`
  2. `[Demo 2: Rollback] Before (Multi-Job)` & `[Demo 2: Rollback] After (saga-ci)`
  3. `[Demo 3: Fan-out] Before (Multi-Job)` & `[Demo 3: Fan-out] After (saga-ci)`
  4. `[Demo 4: Fan-out Rollback] Before (Multi-Job)` & `[Demo 4: Fan-out Rollback] After (saga-ci)`
  5. `[Demo 5: Continue on Error] Before (Multi-Job)` & `[Demo 5: Continue on Error] After (saga-ci)`
  6. `[Demo 6: Rollback Fail] Before (Multi-Job)` & `[Demo 6: Rollback Fail] After (saga-ci)`
- Remove the `example` dropdown input from all demo workflows since each workflow now represents a single wiki scenario directly.
- Keep `fail_on_demo_error` boolean `workflow_dispatch` input (default `false`) on the four intentional-failure scenario pairs (Demos 2, 4, 5, and 6), and omit it on the two clean-pass scenarios (Demos 1 and 3).
- Keep `scripts/demo-runner.ts` as the shared single-job `saga-ci` runner invoked with `--example <id>` by all six `After` workflows (retaining `--example all` for optional local execution).

## Capabilities

### New Capabilities

<!-- None -->

### Modified Capabilities

- `demo-workflows`: Split the two combined `[Demo]` workflows into six per-example Before/After workflow pairs (12 `workflow_dispatch` workflows) using `[Demo N: <Title>] Before (Multi-Job)` and `[Demo N: <Title>] After (saga-ci)` naming, removing the `example` selector input from workflow dispatches while preserving `fail_on_demo_error` on intentional-failure demos.

## Impact

- `.github/workflows/`: Removes `demo-before.yml` and `demo-after.yml`; adds 12 dedicated `demo-<1..6>-<slug>-{before,after}.yml` workflow files.
- `scripts/demo-runner.ts`: Reused unchanged or minimally adjusted for per-example single-job execution (`--example <id>`).
- `openspec/specs/demo-workflows/spec.md`: Updated via delta spec to reflect the 6 × 2 workflow structure and naming convention.
- `src/` library API, `ci.yml`, `publish.yml`, and `docs/index.html` are unaffected.
