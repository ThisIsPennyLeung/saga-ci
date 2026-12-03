# Proposal

## Why

The tag-triggered npm publish workflow (`.github/workflows/publish.yml`) currently fails whenever a release tag (such as `v1.0.2`) is created on GitHub without first running `npm version` locally and pushing a version-bump commit. Because the intended release process is tagging and creating releases directly on GitHub, CI should synchronize the package version from the pushed tag automatically instead of aborting on mismatch.

## What Changes

- Replace the strict tag-vs-`package.json` failure guard in `.github/workflows/publish.yml` with automatic version synchronization in the CI workspace using the pushed `v*.*.*` tag (`TAG_VERSION="${GITHUB_REF_NAME#v}"`).
- Run `npm ci` against the committed lockfile before applying the tag version with `npm version --no-git-tag-version --allow-same-version`, then run `typecheck`, `build`, `test`, and `npm publish`.
- Keep workflow permissions minimal (`contents: read`, `id-token: write`) so CI does not push commits back to `main`.
- Update the "Releasing to npm" section in `README.md` to document creating a tag/release on GitHub directly (with local `npm version` optional).

## Capabilities

### New Capabilities
- `publish-workflow`: Tag-triggered GitHub Actions npm publish behavior, including extracting the version from `v*.*.*` tags, synchronizing `package.json` and `package-lock.json` in the CI workspace, verifying typecheck/build/tests, and publishing via token or OIDC trusted publishing.

### Modified Capabilities
<!-- None: existing library capabilities under openspec/specs/ are unaffected. -->

## Impact

- `.github/workflows/publish.yml`: Modified release job steps (no trigger or permission expansion).
- `README.md`: Updated release instructions.
- No changes to `src/`, `test/`, `examples/`, `package.json` dependencies, or runtime library exports.
- Existing `v1.0.2` remote tag note: GitHub Actions executes `.github/workflows/publish.yml` from the tagged commit (`d926466`), so publishing after merging this change requires pushing a new tag (e.g., `v1.0.3`) or recreating `v1.0.2` on the updated `main` commit.
