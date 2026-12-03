# Proposal

## Why

The repository's primary CI pipeline (`.github/workflows/ci.yml`) still executes plain sequential shell steps (`typecheck`, `build`, `test`, `npm pack --dry-run`) without using `saga-ci` itself, leaving `$GITHUB_STEP_SUMMARY` rendering, parallel group orchestration, compiled package export verification, and Node `>=18.0.0` compatibility unexercised in real GitHub Actions runs. In addition, while the documentation wiki explains why single-job `saga-ci` orchestration outperforms multi-job GitHub Actions YAML across six core scenarios, there are no live runnable GitHub Actions demo workflows allowing maintainers or users to manually trigger and compare the "Before" (multi-job YAML) and "After" (single-job `saga-ci`) experience side-by-side.

## What Changes

- **Review and dogfood the CI pipeline (`.github/workflows/ci.yml`) & align package engine on Node 24**:
  - Update `package.json` `engines.node` from `>=18.0.0` to `>=24.0.0` (alongside the matching Node.js badges/notes in `README.md` and `docs/index.html`) so the declared runtime floor matches the native TypeScript execution used by tests, examples, and CI.
  - Replace the plain sequential YAML check steps in `.github/workflows/ci.yml` with a `saga-ci`-powered CI runner script (using `CiWorkFlow` and parallel `GroupCommand` verification steps) running on Node `24` that streams live status tables to `$GITHUB_STEP_SUMMARY`.
  - Add `workflow_dispatch` trigger support alongside `push` and `pull_request` on `main`.
  - Add smoke checks for compiled `dist/` package subpath exports and `examples/*.ts` alongside `typecheck`, `build`, `test`, and `npm pack --dry-run`.
  - Preserve `.github/workflows/publish.yml` behavior as specified in `publish-workflow` (noting lockfile hygiene and shared validation observations in the review/design without altering tag-triggered npm release semantics).
- **Add manually-triggered `[Demo]` Before / After comparison workflows**:
  - Add `.github/workflows/demo-before.yml` named `[Demo] Before: Multi-Job GitHub Actions` triggered via `workflow_dispatch`, modeling all six wiki examples (`happy`, `rollback`, `fanout`, `fanout-rollback`, `continue-on-error`, `rollback-fail`) using native GitHub Actions multi-job `needs:`, `if: failure()`, and cross-job coordination.
  - Add `.github/workflows/demo-after.yml` named `[Demo] After: Single-Job saga-ci` triggered via `workflow_dispatch`, modeling the exact same six wiki examples inside a single GitHub Actions job powered by `saga-ci`, emitting aligned `$GITHUB_STEP_SUMMARY` status tables and `> [!CAUTION]` failure details.
  - Support selecting any individual wiki example or running `all` six scenarios from the `workflow_dispatch` input UI, with explicit control over whether intentional-failure demos fail the GitHub Actions run status.

## Capabilities

### New Capabilities
- `ci-workflow`: Defines the repository's primary CI pipeline dogfooding `saga-ci` for verification, multi-version Node compatibility checks, package export/example smoke tests, manual dispatch, and `$GITHUB_STEP_SUMMARY` reporting.
- `demo-workflows`: Defines the pair of manually-triggered `[Demo]` GitHub Actions workflows (`[Demo] Before: Multi-Job GitHub Actions` and `[Demo] After: Single-Job saga-ci`) covering all six wiki examples side-by-side.

### Modified Capabilities
- `command-contract`: Update the declared minimum Node.js engine requirement from `>=18.0.0` to `>=24.0.0`.

## Impact

- `package.json`, `README.md`, `docs/index.html`: Minimum supported Node.js engine updated from `>=18.0.0` to `>=24.0.0`.
- `.github/workflows/ci.yml`: Updated to trigger on `push`/`pull_request`/`workflow_dispatch` on Node `24` and invoke the dogfooded `saga-ci` CI runner.
- `.github/workflows/demo-before.yml` and `.github/workflows/demo-after.yml`: New manually-triggered (`workflow_dispatch`) demo workflows whose names begin with `[Demo]`.
- Repository scripts (e.g., `scripts/` or `.github/scripts/`): New TypeScript/Node runner scripts for dogfooded CI verification and the six wiki demo scenarios (excluded from the published npm tarball via `package.json`'s `"files"` allowlist).
- `package.json`: Optional convenience scripts if needed; published package exports (`src/`, `dist/`) and public TypeScript APIs remain unchanged.
