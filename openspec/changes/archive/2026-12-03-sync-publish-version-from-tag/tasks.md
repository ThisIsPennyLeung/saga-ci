# Tasks

## 1. Publish Workflow Version Sync

- [x] 1.1 Update `.github/workflows/publish.yml` to run `npm ci` before modifying manifests, then replace the `Verify tag matches package.json version` failure step with `TAG_VERSION="${GITHUB_REF_NAME#v}"` and `npm version "$TAG_VERSION" --no-git-tag-version --allow-same-version`; verify YAML syntax is valid and the step order is `Checkout` -> `Setup Node 24` -> `Install dependencies` -> `Sync package version from tag` -> `Typecheck` -> `Build package` -> `Run unit tests` -> `Publish to npm`.
- [x] 1.2 Verify locally (and revert any temporary edits) that `npm version 1.0.2 --no-git-tag-version --allow-same-version` and `npm version 1.0.1 --no-git-tag-version --allow-same-version` both exit `0` and update `package.json` and `package-lock.json` cleanly, while a non-semver input exits non-zero.

## 2. Release Documentation & Verification

- [x] 2.1 Update the "Releasing to npm" section in `README.md` to document creating a `v*.*.*` tag or GitHub Release directly (explaining that CI automatically syncs `package.json` from the tag and local `npm version` is optional); verify links and commands in `README.md` match `.github/workflows/publish.yml`.
- [x] 2.2 Run `npm run typecheck`, `npm run build`, `npm test`, and `npm pack --dry-run` after all edits and confirm all checks pass with a clean `git status` showing only intended changes.

## Workflow follow-up

- Push/merge the change to `main`, then create a new release tag (such as `v1.0.3`) or delete and recreate `v1.0.2` on the updated `main` commit so GitHub Actions runs the updated `.github/workflows/publish.yml`.
- Archive the OpenSpec change after release verification is complete.
