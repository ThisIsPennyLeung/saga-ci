# Design

## Context

See [proposal.md](./proposal.md) for motivation and scope, and [`specs/publish-workflow/spec.md`](./specs/publish-workflow/spec.md) for updated behavioral requirements.

Current repository constraints observed in the codebase:
- [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) and [`.github/workflows/demo-after.yml`](file:///root/code/saga-ci/.github/workflows/demo-after.yml) run `actions/checkout@v6`, `actions/setup-node@v5` (Node 24), `npm ci`, and then delegate orchestration to a single TypeScript runner (`node scripts/ci-runner.ts` / `node scripts/demo-runner.ts`) executed via Node 24 native TypeScript support.
- [`.github/workflows/publish.yml`](file:///root/code/saga-ci/.github/workflows/publish.yml) still executes plain sequential YAML steps (`npm version`, `typecheck`, `build`, `npm test`, `npm publish`) and does not run dist export smoke checks, example smoke tests, or tarball checks.
- [`package.json`](file:///root/code/saga-ci/package.json) defines `"prepublishOnly": "npm run typecheck && npm run build && npm test"` and `"engines": { "node": ">=24.0.0" }`.
- [`src/ci-workflow.ts`](file:///root/code/saga-ci/src/ci-workflow.ts) wires `groupCmd.onStepChange = () => this.print()` inside `CiWorkFlow.registerGroup()` / `registerParallel()` (not in `register()`), and only invokes `undo()` on top-level steps whose `doStatus === 'SUCCESS'`. By contrast, [`src/GroupCommand.ts`](file:///root/code/saga-ci/src/GroupCommand.ts) invokes `undo()` on group children with `doStatus === 'SUCCESS' || doStatus === 'FAILED'`, enabling rollback of partial failures inside a group.
- [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) already implements `runChildCommand` (stripping `GITHUB_STEP_SUMMARY` from child processes and capturing tail output for clean `> [!CAUTION]` error reporting) and exports `buildCiWorkflow()`.

## Goals / Non-Goals

**Goals:**
- Orchestrate the entire post-`npm ci` publish pipeline inside `saga-ci` using `IWorkflowBuilder<PublishContext>`, `CiWorkFlow.registerGroup()`, `ParallelGroupCommand`, and stateful `ICommand<TParams, TState>` classes.
- Share `runChildCommand` and verification step/group builders between [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) and `scripts/publish-runner.ts` without altering `buildCiWorkflow()`'s observable CI behavior.
- Guarantee clean reverse-order rollback of `package.json`, `package-lock.json`, `dist/`, packed `.tgz` tarballs, and `~/.npmrc` on failure, and avoid leaking `NODE_AUTH_TOKEN` in stdout/stderr or `$GITHUB_STEP_SUMMARY`.
- Make `PublishWorkflowBuilder` deterministic and unit-testable in `test/publish-runner.test.mjs` via injected context and command runner options.

**Non-Goals:**
- Changing `src/` library runtime behavior or public package exports.
- Adding `workflow_dispatch` triggers or altering `publish.yml`'s `push.tags: ['v*.*.*']` trigger, `contents: read`, or `id-token: write` permissions.
- Publishing `scripts/` in the npm package (`package.json` `"files"` remains `["dist", "README.md", "LICENSE"]`).

## Decisions

### 1. Use `IWorkflowBuilder<PublishContext>` + `registerGroup()` Topology in `scripts/publish-runner.ts`
- **Choice**: Implement `PublishWorkflowBuilder implements IWorkflowBuilder<PublishContext>` in `scripts/publish-runner.ts`, organizing steps into three `workflow.registerGroup(...)` stages:
  1. `Release Preparation` (sequential group):
     - `1.1` `[prep] Validate Semver Tag` (`hasUndo: false`): validates `ctx.tag` starts with `v` and matches semver (`^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$`) before any mutation.
     - `1.2` `[prep] Sync Package Version from Tag` (`hasUndo: true`): `SyncPackageVersionCommand` checks `package.json` and `package-lock.json` versions in `shouldDo()`, snapshots both files' exact UTF-8 contents into `this.state` in `do()`, runs `npm version <version> --no-git-tag-version --allow-same-version`, and restores both snapshots in `undo()`.
  2. `Build & Verification` (sequential group containing a nested `ParallelGroupCommand`):
     - `2.1` `[build] Typecheck (tsc)` (`hasUndo: false`)
     - `2.2` `[build] Build Package (dist)` (`hasUndo: true`, `undo()` removes `dist/`)
     - `2.3` Nested `ParallelGroupCommand('Parallel Verification Suite', ..., '', 3)`:
       - `2.3.1` `[test] Unit Tests` (`hasUndo: false`)
       - `2.3.2` `[exports] Verify Dist Exports` (`hasUndo: false`)
       - `2.3.3` `[examples] Smoke-Test Examples` (`hasUndo: false`)
     - `2.4` `[pack] Pack Package Tarball` (`hasUndo: true`): `PackTarballCommand` runs `npm pack --json` (or parses tarball filename from `npm pack` output), stores `this.state.tarballPath`, and deletes the `.tgz` in `undo()`.
  3. `npm Release` (sequential group):
     - `3.1` `[auth] Configure npm Token Auth` (`hasUndo: true`, `shouldDo: () => !ctx.dryRun && Boolean(ctx.npmToken)`): backs up existing `~/.npmrc` (if any) into `this.state` and writes `//registry.npmjs.org/:_authToken=${ctx.npmToken}` with `0o600` permissions; `undo()` restores or deletes `~/.npmrc`.
     - `3.2` `[publish] Publish to npm (Token + Provenance)` (`hasUndo: false`, `shouldDo: () => !ctx.dryRun && Boolean(ctx.npmToken)`): runs `npm publish <tarballPath> --provenance --access public --ignore-scripts` and cleans up temporary `~/.npmrc` in a `finally` block (since `saga-ci` only runs `undo()` on failure, not on success).
     - `3.3` `[publish] Publish to npm (OIDC Trusted Publishing)` (`hasUndo: false`, `shouldDo: () => !ctx.dryRun && !ctx.npmToken`): runs `npm publish <tarballPath> --access public --ignore-scripts`.
- **Rationale**: Using `workflow.registerGroup(...)` ensures `CiWorkFlow` automatically hooks `onStepChange = () => this.print()` (including nested `ParallelGroupCommand`), and ensures `GroupCommand` calls `undo()` even if `SyncPackageVersionCommand` or `ConfigureNpmAuthCommand` fails mid-`do()`.
- **Alternative considered**: Registering flat top-level steps on `CiWorkFlow`. Rejected because top-level `CiWorkFlow.run()` skips `undo()` on the failing step itself and `register(new GroupCommand(...))` does not wire `onStepChange` table refreshes.

### 2. Share Verification Builders via `scripts/workflow-steps.ts`
- **Choice**: Extract `runChildCommand`, `createCommandStep`, `createVerifyDistExportsCommand`, `createSmokeTestExamplesCommand`, and a shared verification step factory from [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) into a small shared module `scripts/workflow-steps.ts`. Keep `buildCiWorkflow()` in [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) exporting the exact same top-level step names and topology so existing CI behavior and [`test/ci-runner.test.mjs`](file:///root/code/saga-ci/test/ci-runner.test.mjs) remain intact.
- **Alternative considered**: Importing `buildCiWorkflow()` directly into `scripts/publish-runner.ts` or copy-pasting `runChildCommand` + export checks. Rejected because `CiWorkFlow` cannot nest another `CiWorkFlow` and duplicating verification commands risks CI/release drift.

### 3. Publish the Verified `.tgz` Tarball with `--ignore-scripts`
- **Choice**: Run `npm pack` once in step `2.4` and pass the exact produced tarball (`packCmd.state.tarballPath`) to `npm publish <tarball> --ignore-scripts ...` in step `3.2`/`3.3`.
- **Rationale**:
  - Guarantees the exact archive produced and verified in `Build & Verification` is what gets uploaded to npm.
  - Prevents npm's `prepublishOnly` hook (`npm run typecheck && npm run build && npm test`) from silently re-executing outside `saga-ci` after `saga-ci` has already verified those steps (while preserving `prepublishOnly` in `package.json` for local manual `npm publish`).
- **Alternative considered**: Running bare `npm publish` without packing or `--ignore-scripts`. Rejected because it duplicates `typecheck`/`build`/`test` outside `saga-ci`'s status table and leaves no tracked tarball artifact to clean up on rollback.

### 4. Secret Hygiene & Testability
- **Choice**:
  - Never include `NODE_AUTH_TOKEN` in command CLI args, log messages, or thrown `Error` messages; write `~/.npmrc` directly via `fs.writeFileSync` and strip `GITHUB_STEP_SUMMARY` from child processes.
  - Allow `PublishWorkflowBuilder` to accept an optional command runner dependency (defaulting to `runChildCommand`) and CLI `--dry-run` flag so `test/publish-runner.test.mjs` can exercise `shouldDo()` branches, `state` capture, and `undo()` rollback in temporary directories without hitting npm.

## Risks / Trade-offs

- **Auth token file cleanup on successful publish**: `saga-ci`'s `undo()` only executes on failure, so a successful `3.1 Configure npm Token Auth` + `3.2 Publish` would leave `~/.npmrc` behind on persistent runners → **Mitigation**: Restore/remove the workflow-written `~/.npmrc` inside `3.2`'s `finally` block (using a shared state holder with `3.1`) while keeping `3.1`'s `undo()` for failures occurring before `3.2` runs.
- **Node 24 native `.ts` import constraints across `scripts/`**: All imports between `scripts/publish-runner.ts`, `scripts/ci-runner.ts`, and `scripts/workflow-steps.ts` must use explicit `.ts` extensions (`allowImportingTsExtensions: true` in `tsconfig.json`) and stay outside `tsconfig.build.json` (`src/**/*.ts`) → **Mitigation**: Keep shared helpers under `scripts/`, verify `npm run typecheck` covers `scripts/**/*.ts`, and confirm `npm pack --dry-run` / `PackTarballCommand` excludes `scripts/`.
- **`npm pack` output parsing**: Different npm versions may emit notices alongside the tarball filename → **Mitigation**: Use `npm pack --json` (parsing the first entry's `filename`) or trim the last non-empty line, and verify the resolved `.tgz` file exists on disk before storing `this.state.tarballPath`.
