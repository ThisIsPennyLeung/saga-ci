# Proposal

## Why

Currently, pushing to `main` runs two disconnected pipelines: [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) (`CI`) and GitHub's built-in `pages-build-deployment` workflow triggered by branch-based Pages publishing from [`docs/`](file:///root/code/saga-ci/docs). Because `pages-build-deployment` runs independently of `CI`, documentation can deploy even when tests or builds fail, and every `main` push creates two separate workflow runs. Merging GitHub Pages deployment into the `saga-ci`-orchestrated CI pipeline ensures documentation only deploys after verification passes, runs on every `push` with a single executed job per run, and surfaces wiki staging directly in `$GITHUB_STEP_SUMMARY`.

## What Changes

- **Trigger CI on `push` across branches and gate Pages deployment to `main` (**BREAKING** for PR/manual triggers)**:
  - Update [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) to trigger on `push` (all branches), removing `pull_request` and `workflow_dispatch` triggers.
  - Execute a single job per workflow run using two mutually exclusive job definitions (`dogfood-ci` when `github.ref != 'refs/heads/main'` and `dogfood-ci-pages` when `github.ref == 'refs/heads/main'`), keeping `environment: github-pages` and `pages: write` / `id-token: write` scoped strictly to `main` so feature-branch pushes are not blocked by `github-pages` environment branch protection rules while `main` pushes run verification and Pages deployment in one runner without multi-job handoff overhead.
  - Upload and deploy the staged site (`_site/`) in the `main` job via `actions/upload-pages-artifact` and `actions/deploy-pages` only after `scripts/ci-runner.ts` succeeds, protected by `pages` concurrency (`cancel-in-progress: false`).
- **Extend `saga-ci` runner ([`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts)) to verify and conditionally stage wiki Pages**:
  - Add `[docs] Verify Wiki Docs` (`label: 'docs'`) to the `Parallel Verification Suite` (`maxConcurrency: 4`) to verify [`docs/index.html`](file:///root/code/saga-ci/docs/index.html) and [`docs/.nojekyll`](file:///root/code/saga-ci/docs/.nojekyll) exist and are non-empty/valid on every push.
  - Register a reversible conditional step `Stage Pages Site (docs -> _site)` (`shouldDo: () => process.env.GITHUB_REF === 'refs/heads/main'`) that copies [`docs/`](file:///root/code/saga-ci/docs) into `_site/` on `main` (cleaning `_site/` in `undo()` on rollback) and renders `SKIPPED` / `N/A` in `$GITHUB_STEP_SUMMARY` on non-`main` pushes.
- **Ignore staged output in git**:
  - Add `_site/` to [`.gitignore`](file:///root/code/saga-ci/.gitignore).
- **External repository setting prerequisite**:
  - Switch GitHub **Settings -> Pages -> Build and deployment -> Source** from **Deploy from a branch** to **GitHub Actions** so GitHub stops firing the separate `pages-build-deployment` workflow.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `ci-workflow`: Switch CI trigger to `on: push` (all branches), add wiki docs verification to the parallel verification suite, add conditional `main`-only Pages staging in `scripts/ci-runner.ts`, and deploy GitHub Pages in the single `main` job after `saga-ci` verification succeeds.

## Impact

- [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml): Trigger, mutually exclusive single-job definitions (`dogfood-ci` / `dogfood-ci-pages`), permissions, `pages` concurrency, and `actions/upload-pages-artifact` / `actions/deploy-pages` steps.
- [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts): `buildCiWorkflow()` adds `[docs] Verify Wiki Docs` inside `Parallel Verification Suite` and conditional reversible `Stage Pages Site (docs -> _site)` step.
- [`test/ci-runner.test.mjs`](file:///root/code/saga-ci/test/ci-runner.test.mjs): Updated unit assertions covering the 5 top-level steps, 4 parallel verification items, and conditional `shouldDo()` / `undo()` behavior for `Stage Pages Site (docs -> _site)`.
- [`.gitignore`](file:///root/code/saga-ci/.gitignore): Ignores `_site/`.
- GitHub Repository Settings (manual): Pages source must be changed to **GitHub Actions** to retire `pages-build-deployment`.
- Published npm package (`src/`, `dist/`, `package.json`) and [`.github/workflows/publish.yml`](file:///root/code/saga-ci/.github/workflows/publish.yml) are unaffected.
