# Proposal

## Why

[`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) already dogfoods `saga-ci` via [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts), whereas [`.github/workflows/publish.yml`](file:///root/code/saga-ci/.github/workflows/publish.yml) still executes plain sequential GitHub Actions YAML steps without compensating rollback, conditional step visibility, `$GITHUB_STEP_SUMMARY` status tables, or package export/example/tarball verification. Moving release orchestration into a `saga-ci` `IWorkflowBuilder` runner (`scripts/publish-runner.ts`) lets the repository dogfood its own workflow engine end-to-end on every release while guaranteeing clean workspace rollback and identical verification coverage before `npm publish`.

## What Changes

- **Dogfood `saga-ci` in the npm publish workflow**:
  - Update [`.github/workflows/publish.yml`](file:///root/code/saga-ci/.github/workflows/publish.yml) so the release job performs `actions/checkout`, `actions/setup-node` (Node 24), and `npm ci`, then hands off release orchestration to `node scripts/publish-runner.ts`.
  - Implement `PublishWorkflowBuilder` (`IWorkflowBuilder<PublishContext>`) in `scripts/publish-runner.ts` using `CiWorkFlow`, `GroupCommand`, `ParallelGroupCommand`, and stateful `ICommand<TParams, TState>` commands.
- **Reversible workspace preparation and auth handling**:
  - Validate the pushed `v*.*.*` semver tag (`Validate Semver Tag`, `hasUndo: false`) and synchronize `package.json` and `package-lock.json` via a conditional, reversible `Sync Package Version from Tag` command (`shouldDo()` skips when both manifests already match; `undo()` restores the pre-mutation manifest contents on downstream failure).
  - Model token auth (`Configure npm Token Auth`) and publish mode (`Publish to npm (Token + Provenance)` vs `Publish to npm (OIDC Trusted Publishing)`) as conditional `saga-ci` commands driven by `shouldDo()`, restoring/cleaning `~/.npmrc` on rollback and avoiding token leakage in logs or error summaries.
- **Align pre-publish verification with CI and publish the verified tarball**:
  - Share verification step builders with [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) so releases run `Typecheck (tsc)`, reversible `Build Package (dist)`, the `Parallel Verification Suite` (`Unit Tests`, `Verify Dist Exports`, `Smoke-Test Examples`), and reversible `Pack Package Tarball` (`npm pack`, removing the `.tgz` in `undo()`).
  - Publish the packed tarball via `npm publish <tarball> --ignore-scripts ...` so npm does not silently re-run `prepublishOnly` outside `saga-ci` tracking.
- **Add unit tests for the publish workflow builder**:
  - Add `test/publish-runner.test.mjs` verifying step structure, `shouldDo()` skip/auth branching, and `undo()` rollback behavior without executing real npm publishes.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `publish-workflow`: Orchestrate tag-triggered npm releases using `saga-ci` (`CiWorkFlow`, `GroupCommand`, `ParallelGroupCommand`, `IWorkflowBuilder`), expanding pre-publish checks to match CI verification + tarball packing, adding reversible rollback on failure, and emitting `$GITHUB_STEP_SUMMARY` status tables and failure callouts.

## Impact

- [`.github/workflows/publish.yml`](file:///root/code/saga-ci/.github/workflows/publish.yml): Delegates post-`npm ci` steps to `node scripts/publish-runner.ts` while preserving `push.tags: ['v*.*.*']`, `contents: read`, `id-token: write`, and `NPM_TOKEN` / OIDC inputs.
- [`scripts/publish-runner.ts`](file:///root/code/saga-ci/scripts/publish-runner.ts) (new): `PublishWorkflowBuilder` and CLI entrypoint reading `GITHUB_REF_NAME`, `NODE_AUTH_TOKEN`, and optional `--dry-run`.
- [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) / shared helper (e.g. `scripts/workflow-steps.ts`): Extracts `runChildCommand` and verification step/group builders for reuse between CI and Publish without altering `buildCiWorkflow()`'s observable behavior.
- [`test/publish-runner.test.mjs`](file:///root/code/saga-ci/test/publish-runner.test.mjs) (new): Unit tests covering `PublishWorkflowBuilder` topology, `shouldDo()` conditions, and `undo()` compensation.
- [`openspec/specs/publish-workflow/spec.md`](file:///root/code/saga-ci/openspec/specs/publish-workflow/spec.md): Updated requirements via delta spec.
- Published npm package (`src/`, `dist/`, `package.json`) remains unchanged; `scripts/` stays excluded from `package.json` `"files"`.
