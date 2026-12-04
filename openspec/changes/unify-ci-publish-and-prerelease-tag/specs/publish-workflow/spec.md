# Spec Delta

## MODIFIED Requirements

### Requirement: Tag-triggered publish execution
The standalone `.github/workflows/publish.yml` workflow SHALL be removed, and npm package publishing SHALL run as a conditional `publish-npm` job inside `.github/workflows/ci-and-deploy.yml` gated by the upstream verification job's `publish_npm == 'true'` output when a valid `v*.*.*` release tag is pushed.

#### Scenario: Release tag pushed from GitHub Release or git CLI
- **WHEN** a valid semver tag matching `v*.*.*` (such as `v1.0.3` or `v1.0.3-beta.1`) is pushed and the upstream verification job succeeds with `publish_npm=true`
- **THEN** the downstream `publish-npm` job starts and executes the npm release pipeline

#### Scenario: Branch push does not execute publish-npm job
- **WHEN** a commit is pushed to `main` or a feature branch (`publish_npm=false`)
- **THEN** the `publish-npm` job is skipped

### Requirement: Repository immutability and authentication modes
The publish workflow SHALL operate with read-only repository contents permissions (`contents: read`) and OIDC token permission (`id-token: write`), publishing the verified packed tarball without re-running `prepublishOnly` scripts (`--ignore-scripts`), using `--provenance --access public` when `NPM_TOKEN` is configured or `--access public` via npm OIDC Trusted Publishing otherwise, and appending `--tag <dist-tag>` whenever publishing a prerelease version.

#### Scenario: Publish using OIDC trusted publishing
- **WHEN** `NPM_TOKEN` is unset in workflow secrets and the release version has no prerelease identifier (such as `1.0.3`)
- **THEN** the workflow skips `~/.npmrc` token configuration, publishes the packed `.tgz` tarball using `npm publish <tarball> --access public --ignore-scripts`, and writes nothing back to git

#### Scenario: Publish prerelease version using OIDC trusted publishing
- **WHEN** `NPM_TOKEN` is unset in workflow secrets and the release version has a prerelease identifier (such as `1.0.3-beta.1`)
- **THEN** the workflow skips `~/.npmrc` token configuration, publishes the packed `.tgz` tarball using `npm publish <tarball> --access public --ignore-scripts --tag beta`, and writes nothing back to git

#### Scenario: Publish using configured npm token
- **WHEN** `NPM_TOKEN` is configured in workflow secrets
- **THEN** the workflow writes the registry auth token to `~/.npmrc`, skips the OIDC-only publish step, publishes the packed `.tgz` tarball using `npm publish <tarball> --provenance --access public --ignore-scripts` (plus `--tag <dist-tag>` for prereleases), and cleans up or reverts the temporary `~/.npmrc` entry without writing back to git

## ADDED Requirements

### Requirement: Prerelease versions specify an explicit npm dist-tag
When the normalized semver version contains a prerelease suffix, the publish pipeline SHALL resolve a valid npm dist-tag and pass `--tag <dist-tag>` to `npm publish` instead of letting npm fail with a missing prerelease tag error.

#### Scenario: Named prerelease identifier maps to matching dist-tag
- **WHEN** releasing a tag whose prerelease starts with a non-numeric identifier (such as `v1.2.0-beta.1`, `v1.2.0-alpha.0`, or `v1.2.0-rc.2`) and no explicit `--dist-tag` override is provided
- **THEN** `npm publish` is invoked with `--tag beta`, `--tag alpha`, or `--tag rc` respectively

#### Scenario: Numeric prerelease identifier falls back to next dist-tag
- **WHEN** releasing a tag whose first prerelease identifier is purely numeric (such as `v1.2.0-0`) and no explicit `--dist-tag` override is provided
- **THEN** `npm publish` is invoked with `--tag next`

#### Scenario: Explicit dist-tag override takes precedence
- **WHEN** an explicit `--dist-tag <tag>` option is supplied to the publish runner
- **THEN** `npm publish` is invoked with `--tag <tag>` for that release
