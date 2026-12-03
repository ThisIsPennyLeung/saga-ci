# Proposal

## Why

[`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) currently splits branch verification and GitHub Pages deployment across two separate YAML jobs (`dogfood-ci` and `dogfood-ci-pages`), undermining `saga-ci`'s single-job orchestration showcase and duplicating checkout/Node/install YAML steps. Merging them into a single job inside a renamed workflow (`.github/workflows/update-page-and-build.yml`) lets `CiWorkFlow` drive conditional Pages staging and gating while still honoring `github-pages` protection on `main`, alongside completing the repository Pages source cutover that retires GitHub's external `pages-build-deployment` runs.

## What Changes

- **Rename primary workflow file and display name**:
  - Rename [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) to `.github/workflows/update-page-and-build.yml` with `name: update-page-and-build`, keeping `on: push` (all branches).
- **Consolidate the two YAML jobs into one single job**:
  - Replace `dogfood-ci` and `dogfood-ci-pages` with a single job (`update-page-and-build`) using a dynamic `environment.name` expression (`github-pages` on `refs/heads/main`, `ci` on non-`main` branches) and dynamic `concurrency.group` (`pages` on `refs/heads/main`, `github.run_id` otherwise) so non-`main` pushes are not blocked by `github-pages` branch protection rules.
- **Let `CiWorkFlow` gate Pages deployment via `$GITHUB_OUTPUT`**:
  - Update [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) so `Stage Pages Site (docs -> _site)` (or post-run output emission) writes `deploy_pages=true` when `CiWorkFlow` runs staging on `refs/heads/main` and `deploy_pages=false` otherwise.
  - Gate `actions/upload-pages-artifact@v3` (`path: _site`) and `actions/deploy-pages@v4` in `.github/workflows/update-page-and-build.yml` on `steps.ci.outputs.deploy_pages == 'true'`.
- **External GitHub Settings prerequisite (no `pages-build-deployment.yml` in git)**:
  - Note explicitly that `pages-build-deployment` is a GitHub-managed workflow (not a file in `.github/workflows/`) and stops only after switching GitHub **Settings -> Pages -> Build and deployment -> Source** from **Deploy from a branch** to **GitHub Actions**.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `ci-workflow`: Rename the primary workflow to `.github/workflows/update-page-and-build.yml` (`name: update-page-and-build`), consolidate `dogfood-ci` and `dogfood-ci-pages` into a single YAML job with dynamic `environment`/`concurrency`, and gate `actions/upload-pages-artifact` / `actions/deploy-pages` on `CiWorkFlow`'s `deploy_pages` output.

## Impact

- [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) -> `.github/workflows/update-page-and-build.yml`: Renamed workflow with one consolidated job.
- [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts): Writes `deploy_pages` (`true`/`false`) to `$GITHUB_OUTPUT` after `CiWorkFlow` completes (with test coverage in [`test/ci-runner.test.mjs`](file:///root/code/saga-ci/test/ci-runner.test.mjs)).
- `openspec/specs/ci-workflow/spec.md`: Updated via delta spec.
- GitHub Repository Settings (manual): **Settings -> Pages -> Build and deployment -> Source** must be set to **GitHub Actions** to retire `pages-build-deployment`.
