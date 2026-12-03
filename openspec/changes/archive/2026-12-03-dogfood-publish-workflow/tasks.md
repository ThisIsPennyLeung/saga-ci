# Tasks

## 1. Shared Verification Step Builders

- [x] 1.1 Extract `runChildCommand`, `createCommandStep`, `createVerifyDistExportsCommand`, and `createSmokeTestExamplesCommand` from `scripts/ci-runner.ts` into `scripts/workflow-steps.ts`, keeping `GITHUB_STEP_SUMMARY` stripped from child processes and returning captured stdout when needed for `npm pack --json`; verify `npm run typecheck` succeeds.
- [x] 1.2 Refactor `scripts/ci-runner.ts` to consume `scripts/workflow-steps.ts` while preserving `buildCiWorkflow()`'s exact step names, labels, `hasUndo` settings, and parallel concurrency; verify `npm test` (including `test/ci-runner.test.mjs`) passes without regressions.

## 2. Publish Workflow Engine Runner (`PublishWorkflowBuilder`)

- [x] 2.1 Implement `scripts/publish-runner.ts` exporting `PublishWorkflowBuilder` (`IWorkflowBuilder<PublishContext>`) with `Release Preparation` (`Validate Semver Tag` and stateful `SyncPackageVersionCommand` with `shouldDo()` skip + `undo()` manifest restoration), `Build & Verification` (typecheck, reversible `dist/` build, nested `ParallelGroupCommand`, and stateful `PackTarballCommand` removing `.tgz` on `undo()`), and `npm Release` (`Configure npm Token Auth` with `0o600` `~/.npmrc` backup/restore, token+provenance publish, and OIDC publish using `--ignore-scripts`), plus CLI entrypoint parsing `GITHUB_REF_NAME`, `NODE_AUTH_TOKEN`, and `--dry-run`; verify `npm run typecheck` passes.
- [x] 2.2 Add `test/publish-runner.test.mjs` testing `PublishWorkflowBuilder` workflow structure, `shouldDo()` skip behavior (already-synced manifests, token vs. OIDC auth, `--dry-run`), invalid semver tag rejection, and `undo()` rollback restoring `package.json`, `package-lock.json`, `dist/`, packed `.tgz`, and `~/.npmrc` in temporary workspaces; verify `npm test` passes all unit tests.

## 3. GitHub Actions Workflow Integration & End-to-End Verification

- [x] 3.1 Update `.github/workflows/publish.yml` to retain `on.push.tags: ['v*.*.*']`, `permissions` (`contents: read`, `id-token: write`), `actions/checkout@v6`, `actions/setup-node@v5` (`node-version: '24'`, `cache: 'npm'`), and `npm ci`, and replace the remaining inline shell steps with `node scripts/publish-runner.ts` passing `GITHUB_REF_NAME` and `NODE_AUTH_TOKEN`; verify YAML syntax and permissions/triggers match `specs/publish-workflow/spec.md`.
- [x] 3.2 Run `npm run typecheck`, `npm run build`, `npm test`, and a local `node scripts/publish-runner.ts --dry-run` smoke run (with `GITHUB_REF_NAME=v1.0.1` and temporary `GITHUB_STEP_SUMMARY`) and verify the emitted `### Deployment Workflow Status Table` renders `SKIPPED`/`SUCCESS` cleanly with `npm pack --dry-run` confirming `scripts/` stays excluded from the published tarball.
