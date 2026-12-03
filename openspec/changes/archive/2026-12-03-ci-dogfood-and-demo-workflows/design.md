# Design

## Context

See [proposal.md](./proposal.md) and the `ci-workflow` / `demo-workflows` specs for motivation and requirements.

### Current CI Pipeline Review
Inspecting `.github/workflows/` and `package.json` reveals:
- `.github/workflows/ci.yml` runs on `push` / `pull_request` (`main`) only (no `workflow_dispatch`), on a single Node `24` job with plain sequential `run:` steps (`npm ci`, `npm run typecheck`, `npm run build`, `npm test`, `npm pack --dry-run`). It does not exercise `saga-ci` itself and does not smoke-test compiled `dist/` subpath exports or `examples/*.ts`.
- Meanwhile, `package.json` declared `"engines": { "node": ">=18.0.0" }`, even though existing `test/*.test.mjs` and `examples/*.ts` files import `../src/*.ts` directly using Node 24's native TypeScript execution. Updating the declared engine floor to `>=24.0.0` aligns `package.json`, `README.md`, `docs/index.html`, tests, examples, and CI on Node `24`.
- `.github/workflows/publish.yml` is governed by `openspec/specs/publish-workflow/spec.md` (`v*.*.*` tag trigger, `npm ci`, tag version sync, validation, OIDC/`NPM_TOKEN` publish) and works as specified.
- Both `package-lock.json` and `pnpm-lock.yaml` exist in the repository root; existing workflows consistently use `npm ci`.

### Key Runtime Constraints
- `package.json` declares `"type": "module"`, `"engines": { "node": ">=24.0.0" }`, and five ESM export entrypoints (`.`, `./ci-workflow`, `./command`, `./group-command`, `./workflow-builder`) pointing to `./dist/*.js` and `./dist/*.d.ts`.
- Source TypeScript files (`src/*.ts`, `examples/*.ts`, `scripts/*.ts`) use `.ts` import extensions (`allowImportingTsExtensions: true`), executing natively under Node `24`.
- `CiWorkFlow.writeStepSummary()` overwrites `process.env.GITHUB_STEP_SUMMARY` (`fs.writeFileSync`) on every step transition, which works seamlessly for one `CiWorkFlow` per job but would overwrite prior tables if multiple `CiWorkFlow` instances wrote directly to the same `$GITHUB_STEP_SUMMARY` file in one run.

## Goals / Non-Goals

**Goals:**
- Align the project's declared Node.js engine floor on `>=24.0.0` across `package.json`, `README.md`, `docs/index.html`, and `command-contract`.
- Dogfood `saga-ci` (`CiWorkFlow` + `GroupCommand`) inside `.github/workflows/ci.yml` via a TypeScript runner (`scripts/ci-runner.ts`) on Node `24`, generating live `$GITHUB_STEP_SUMMARY` tables on every CI run while verifying compiled `dist/` ESM exports, unit tests, and `examples/*.ts`.
- Provide two separate manually-triggered (`workflow_dispatch`) comparison workflows—`[Demo] Before: Multi-Job GitHub Actions` and `[Demo] After: Single-Job saga-ci`—that implement all six wiki examples (`happy`, `rollback`, `fanout`, `fanout-rollback`, `continue-on-error`, `rollback-fail`) plus an `all` option.

**Non-Goals:**
- Modifying `.github/workflows/publish.yml` or changing any `publish-workflow` requirements.
- Changing `saga-ci` library runtime behavior (`src/`), public TypeScript exports, or adding runtime npm dependencies.
- Publishing `scripts/` in the npm package (`package.json` `"files"` remains `["dist", "README.md", "LICENSE"]`).

## Decisions

### 1. Dogfooded CI Runner (`scripts/ci-runner.ts`) + Single-Job `ci.yml` on Node 24
- **Choice**: Keep `.github/workflows/ci.yml` as a single fast `dogfood-ci` job on `ubuntu-latest` with Node `24` (plus `workflow_dispatch` trigger):
  - Executes `node scripts/ci-runner.ts`, which uses `CiWorkFlow` sequentially and in parallel:
    - Step 1 (`hasUndo: false`): `Typecheck (tsc -p tsconfig.json)` (`npm run typecheck`)
    - Step 2 (`hasUndo: true`): `Build Package (dist/)` (`npm run build`, with `undo()` cleaning `dist/` on rollback)
    - Step 3 (`registerParallel(..., 3)`):
      - `Unit Tests` (`npm test`)
      - `Verify Dist Exports` (runs `node` import check against all 5 `package.json` `exports` subpaths)
      - `Smoke-Test Examples` (runs `examples/01-basic-pipeline.ts`, `examples/02-parallel-fork-rollback.ts`, `examples/03-continue-on-error.ts`)
    - Step 4 (`hasUndo: false`): `Verify npm Pack Contents` (`npm pack --dry-run`)
- **Alternative considered**: Keeping `engines.node >= 18.0.0` and adding a Node `18`–`24` matrix. Rejected after confirming existing `test/*.test.mjs` import `../src/*.ts` directly and the project targets Node `24` (`>=24.0.0`).

### 2. Two Separate `[Demo]` Workflows with `example` + `fail_on_demo_error` Inputs
- **Choice**: Create `.github/workflows/demo-before.yml` (`[Demo] Before: Multi-Job GitHub Actions`) and `.github/workflows/demo-after.yml` (`[Demo] After: Single-Job saga-ci`), both triggered solely by `workflow_dispatch` with:
  - `example` (`choice`, default `'all'`): `all`, `happy`, `rollback`, `fanout`, `fanout-rollback`, `continue-on-error`, `rollback-fail`.
  - `fail_on_demo_error` (`boolean`, default `false` in `demo-after.yml` so `all` completes with full summary visibility; toggleable to `true` to assert red-build exit status).
- **Alternative considered**: One combined workflow with a `mode: before | after` input, or 12 separate workflow files (6 before + 6 after). Rejected because two workflows give a clean side-by-side `[Demo] Before` vs `[Demo] After` comparison in the Actions list without cluttering the sidebar with 12 entries.

### 3. Implementing All Six Wiki Examples in `demo-before.yml` vs `demo-after.yml`
- **Before (`demo-before.yml`)**:
  - Uses explicit GitHub Actions `jobs:` per scenario gated by `if: ${{ inputs.example == '<id>' || inputs.example == 'all' }}`:
    1. `happy`: 4 sequential jobs (`happy-preflight` → `happy-cache` [skipped via `if: false`] → `happy-build` → `happy-promote`).
    2. `rollback`: 4 forward jobs (`rb-preflight` → `rb-shield` → `rb-preview` → `rb-smoke` [fails]) + 2 `if: failure()` rollback jobs (`rb-undo-preview` → `rb-undo-shield`).
    3. `fanout`: `fo-shield` → concurrent `[fo-auth-1 -> fo-auth-2]` and `[fo-billing-1 -> fo-billing-2]` → `fo-switch-traffic`.
    4. `fanout-rollback`: `frb-shield` → concurrent `[frb-auth-1 -> frb-auth-2]` and `[frb-billing-1 -> frb-billing-2 (fails)]` → skipped `frb-switch-traffic` + `if: failure()` rollback jobs unwinding both branches and `frb-shield`.
    5. `continue-on-error`: `coe-drain` → `coe-delete-container` (fails) → `coe-delete-dns` (`if: ${{ !cancelled() && (inputs.example == 'continue-on-error' || inputs.example == 'all') }}`) → `coe-purge-cache` (`if: ${{ !cancelled() && ... }}`).
    6. `rollback-fail`: `rbf-ip` → `rbf-db` → `rbf-worker` (fails) → `rbf-undo-db` (`if: failure()`, fails undo) → `rbf-undo-ip` (`if: always() && ...`, still runs best-effort).
  - Note: In native GitHub Actions YAML, `if: failure()` only triggers when an upstream job actually exits non-zero. Therefore `demo-before.yml` uses real job failures on the failing steps so GitHub Actions' `if: failure()` graph executes authentically (meaning `demo-before.yml` ends failed whenever an intentional-failure scenario is included, while `demo-after.yml` supports `fail_on_demo_error` cleanly in code).
- **After (`demo-after.yml` + `scripts/demo-runner.ts`)**:
  - Single job `run-saga-demo` on `ubuntu-latest` (Node `24`, `npm ci`, runs `node scripts/demo-runner.ts --example ...`).
  - `scripts/demo-runner.ts` builds the exact `CiWorkFlow` / `GroupCommand` topology matching each of the six wiki pages in `docs/index.html`.
  - When a single scenario is chosen, `CiWorkFlow` writes directly to `$GITHUB_STEP_SUMMARY`.
  - When `all` is chosen, `scripts/demo-runner.ts` runs all six scenarios sequentially, temporarily isolating `process.env.GITHUB_STEP_SUMMARY` per scenario so `writeFileSync` does not clobber earlier tables, and then writes a combined Markdown report containing all six labeled sections to `$GITHUB_STEP_SUMMARY`.

## Risks / Trade-offs

- **GitHub Actions runner startup latency in `demo-before.yml` (`all` mode)**: Running all ~35 jobs in `demo-before.yml` consumes noticeable GitHub Actions minutes compared to 1 job in `demo-after.yml` → **Mitigation**: Keep `example` selectable per scenario (`happy`, `fanout`, etc.) and keep simulated step sleep brief (`300–500ms`) so runner boot overhead itself clearly demonstrates the Before/After contrast without excessive runtime.
- **Native GitHub Actions `if: failure()` semantics vs `all` mode**: In `demo-before.yml`, triggering `if: failure()` requires the upstream job to fail, so running `all` in `demo-before.yml` will end with a red workflow badge due to the 4 intentional-failure scenarios → **Mitigation**: Document this in `demo-before.yml` step logs/summaries and explain how `saga-ci` handles structured error reporting without losing subsequent scenarios.
- **Shell execution inside `scripts/ci-runner.ts`**: Spawning `npm` child processes via `node:child_process` (`execFile` / `spawn`) must stream stdout/stderr clearly and surface exit codes as `Error` messages so `CiWorkFlow` renders readable `> [!CAUTION]` blocks → **Mitigation**: Implement a small helper wrapping `spawn` with inherited/captured output and non-zero exit rejection.
