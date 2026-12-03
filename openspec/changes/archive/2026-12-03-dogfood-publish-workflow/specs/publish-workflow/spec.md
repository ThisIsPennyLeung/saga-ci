# Spec Delta

## ADDED Requirements

### Requirement: Publish workflow orchestration and status reporting via saga-ci
The publish workflow SHALL orchestrate its post-install release steps (tag validation, conditional version synchronization, build and verification checks, tarball packing, registry authentication setup, and npm publishing) through a `saga-ci` workflow instance so that conditional skipping, parallel verification, and `$GITHUB_STEP_SUMMARY` reporting are dogfooded on every release run.

#### Scenario: Release run writes aligned status table to GitHub Step Summary
- **WHEN** the publish workflow completes on a `v*.*.*` tag
- **THEN** the runner writes the `saga-ci` Markdown status table (`### Deployment Workflow Status Table`) to `$GITHUB_STEP_SUMMARY` showing `SUCCESS` for executed steps and `SKIPPED` / `N/A` for skipped conditional steps (such as an already-matching manifest version or the inactive auth mode)

#### Scenario: Pre-publish or publish failure halts release and records failure details
- **WHEN** any validation, verification, packing, or publish step exits non-zero
- **THEN** the runner marks that step `FAILED`, records `### ❌ Deployment Failure Details` (`> [!CAUTION]`) in `$GITHUB_STEP_SUMMARY` without exposing registry auth secrets, and exits non-zero so the GitHub Actions job fails

### Requirement: Compensating workspace rollback on pre-publish or publish failure
The publish workflow SHALL snapshot reversible workspace and user-config state before mutating it and SHALL execute reverse-order `undo()` compensation when a downstream step fails.

#### Scenario: Verification or publish failure reverts workspace and auth mutations
- **WHEN** `Sync Package Version from Tag`, `Build Package (dist)`, `Pack Package Tarball`, or `Configure npm Token Auth` succeeded (or partially mutated inside a group) and a subsequent step fails
- **THEN** reverse-order rollback restores `package.json` and `package-lock.json` to their pre-sync contents, removes generated `dist/` and packed `.tgz` artifacts, and reverts any `~/.npmrc` changes made by the workflow

## MODIFIED Requirements

### Requirement: Clean dependency install prior to version mutation
The publish workflow SHALL install dependencies from the committed lockfile before mutating workspace manifest versions, and SHALL run typechecking, build, unit tests, compiled `dist/` export checks, example smoke runs, and tarball packing before publishing.

#### Scenario: Pre-publish verification sequence
- **WHEN** the release job runs
- **THEN** `npm ci` completes before the workspace version is updated, and `typecheck`, `build`, unit tests (`npm test`), compiled ESM subpath imports (`.`, `./ci-workflow`, `./command`, `./group-command`, `./workflow-builder`), example scripts (`examples/01-basic-pipeline.ts`, `examples/02-parallel-fork-rollback.ts`, `examples/03-continue-on-error.ts`), and `npm pack` tarball creation all pass before `npm publish` runs

### Requirement: Repository immutability and authentication modes
The publish workflow SHALL operate with read-only repository contents permissions (`contents: read`) and OIDC token permission (`id-token: write`), publishing the verified packed tarball without re-running `prepublishOnly` scripts (`--ignore-scripts`), using `--provenance --access public` when `NPM_TOKEN` is configured or `--access public` via npm OIDC Trusted Publishing otherwise.

#### Scenario: Publish using OIDC trusted publishing
- **WHEN** `NPM_TOKEN` is unset in workflow secrets
- **THEN** the workflow skips `~/.npmrc` token configuration, publishes the packed `.tgz` tarball using `npm publish <tarball> --access public --ignore-scripts`, and writes nothing back to git

#### Scenario: Publish using configured npm token
- **WHEN** `NPM_TOKEN` is configured in workflow secrets
- **THEN** the workflow writes the registry auth token to `~/.npmrc`, skips the OIDC-only publish step, publishes the packed `.tgz` tarball using `npm publish <tarball> --provenance --access public --ignore-scripts`, and cleans up or reverts the temporary `~/.npmrc` entry without writing back to git
