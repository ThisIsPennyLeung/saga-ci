# Spec Delta

## Purpose

Defines the tag-triggered npm release workflow behavior so pushing a version tag or creating a GitHub Release synchronizes package metadata in CI and publishes the package safely.

## ADDED Requirements

### Requirement: Tag-triggered publish execution
The release workflow SHALL trigger automatically when a git tag matching `v*.*.*` is pushed to the repository.

#### Scenario: Release tag pushed from GitHub Release or git CLI
- **WHEN** a tag matching `v*.*.*` (such as `v1.0.3`) is pushed to the repository
- **THEN** the publish workflow starts and executes the release job

### Requirement: Workspace version synchronization from tag
The publish workflow SHALL derive the package version by stripping the leading `v` prefix from the pushed tag name and apply that version to the CI workspace manifests before running validation and publishing, without failing when the committed `package.json` version differs.

#### Scenario: Tag version differs from committed package.json
- **WHEN** tag `v1.0.3` is pushed while committed `package.json` has version `1.0.1`
- **THEN** CI updates the workspace `package.json` and `package-lock.json` versions to `1.0.3` without creating git commits or tags

#### Scenario: Tag version already matches committed package.json
- **WHEN** tag `v1.0.3` is pushed and committed `package.json` already has version `1.0.3`
- **THEN** version synchronization succeeds idempotently and proceeds to validation

#### Scenario: Invalid non-semver tag suffix
- **WHEN** a tag matching `v*.*.*` has an invalid semver suffix after stripping `v`
- **THEN** the version synchronization step exits non-zero and aborts publishing

### Requirement: Clean dependency install prior to version mutation
The publish workflow SHALL install dependencies from the committed lockfile before mutating workspace manifest versions, and SHALL run typechecking, build, and unit tests before publishing.

#### Scenario: Pre-publish verification sequence
- **WHEN** the release job runs
- **THEN** `npm ci` completes before the workspace version is updated, and `typecheck`, `build`, and unit tests all pass before `npm publish` runs

### Requirement: Repository immutability and authentication modes
The publish workflow SHALL operate with read-only repository contents permissions (`contents: read`) and OIDC token permission (`id-token: write`), publishing with `--provenance --access public` when `NPM_TOKEN` is configured or `--access public` via npm OIDC Trusted Publishing otherwise.

#### Scenario: Publish using OIDC trusted publishing
- **WHEN** `NPM_TOKEN` is unset in workflow secrets
- **THEN** the workflow publishes the updated version to npm using `npm publish --access public` without writing back to git

#### Scenario: Publish using configured npm token
- **WHEN** `NPM_TOKEN` is configured in workflow secrets
- **THEN** the workflow writes the registry auth token to `~/.npmrc` and publishes using `npm publish --provenance --access public`
