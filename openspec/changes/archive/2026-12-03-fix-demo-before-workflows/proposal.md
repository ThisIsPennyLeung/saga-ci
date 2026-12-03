# Proposal

## Why

Live GitHub Actions runs of the `[Demo N: ...] Before (Multi-Job)` workflows surfaced two mismatches with the intended demo scenarios:
1. `[Demo 1: Happy] Before (Multi-Job)` skips Step 4 (`Promote Release v1.4.0`) because GitHub Actions' implicit `if: success()` evaluates `false` when an ancestor job (`warm_cache`, Step 2) was skipped, putting `Before` out of sync with `[Demo 1: Happy] After (saga-ci)` (which runs Step 1 `SUCCESS`, Step 2 `SKIPPED`, Step 3 `SUCCESS`, Step 4 `SUCCESS`).
2. `[Demo 2/4/5/6] Before (Multi-Job)` default `fail_on_demo_error` to `false` (setting `continue-on-error: true` on failing steps), which causes every job in the GitHub Actions graph to display as passed/green alongside a raw `Error: Process completed with exit code 1.` annotation instead of visibly showing the failing job(s) as failed (red) while downstream rollback or `continue-on-error` jobs continue executing. Meanwhile, `[Demo 2/4/5/6] After (saga-ci)` already works as intended by keeping `fail_on_demo_error` defaulting to `false` and rendering `FAILED` / `REVERTED` / `> [!CAUTION]` details cleanly in the Job Summary.

## What Changes

- Fix `promote_release` (Step 4) in `.github/workflows/demo-1-happy-before.yml` with an explicit `if:` guard so it executes and succeeds after `build_bundle` (Step 3) even though `warm_cache` (Step 2) is skipped, keeping Step 1–4 outcomes (`SUCCESS`, `SKIPPED`, `SUCCESS`, `SUCCESS`) in sync with `demo-1-happy-after.yml`.
- Change `fail_on_demo_error` default from `false` to `true` in the four intentional-failure `Before` workflows (`demo-2-rollback-before.yml`, `demo-4-fanout-rollback-before.yml`, `demo-5-continue-on-error-before.yml`, `demo-6-rollback-fail-before.yml`) so failing job(s) render as failed (red) in GitHub Actions while downstream rollback / continuation jobs still run and pass.
- Leave all six `[Demo N: ...] After (saga-ci)` workflows unchanged (`fail_on_demo_error` continues to default to `false` in Demos 2, 4, 5, and 6 `After`).

## Capabilities

### New Capabilities

### Modified Capabilities
- `demo-workflows`: Update the intentional-failure run-outcome requirement so `Before` workflows default `fail_on_demo_error` to `true` (showing failed jobs in red while downstream undo/continuation jobs still run) while `After` workflows continue defaulting `fail_on_demo_error` to `false`, and clarify that Demo 1 `Before` executes Steps 1, 3, and 4 cleanly while skipping only Step 2.

## Impact

- `.github/workflows/demo-1-happy-before.yml`
- `.github/workflows/demo-2-rollback-before.yml`
- `.github/workflows/demo-4-fanout-rollback-before.yml`
- `.github/workflows/demo-5-continue-on-error-before.yml`
- `.github/workflows/demo-6-rollback-fail-before.yml`
- `openspec/specs/demo-workflows/spec.md` (via delta spec)
- No changes to `src/`, `scripts/demo-runner.ts`, or `demo-*-after.yml`.
