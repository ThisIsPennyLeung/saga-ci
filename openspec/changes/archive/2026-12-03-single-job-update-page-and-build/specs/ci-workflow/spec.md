# Spec Delta

## MODIFIED Requirements

### Requirement: Primary CI workflow triggers on push
The primary CI workflow in `.github/workflows/update-page-and-build.yml` (`name: update-page-and-build`) SHALL trigger automatically on `push` events across repository branches and SHALL NOT trigger on `pull_request` or `workflow_dispatch`.

#### Scenario: Push to any branch triggers CI pipeline
- **WHEN** a commit is pushed to any branch (including `main` or a feature branch)
- **THEN** the `update-page-and-build` workflow triggers and executes a single YAML-defined job for that push

### Requirement: Single-job CI conditionally stages and deploys wiki to GitHub Pages on push to main
The workflow SHALL run in a single job that verifies wiki files (`docs/index.html`, `docs/.nojekyll`), runs conditional staging (`_site/`) inside `saga-ci`, and emits `deploy_pages` to `$GITHUB_OUTPUT` to gate `github-pages` deployment on `main` while using a non-protected fallback environment on other branches.

#### Scenario: Push to main verifies, stages, and deploys wiki in one job
- **WHEN** a commit is pushed to `refs/heads/main` and `saga-ci` verification succeeds
- **THEN** the single job targets the `github-pages` environment, `[docs] Verify Wiki Docs` passes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` executes with status `SUCCESS`, `deploy_pages=true` is written to `$GITHUB_OUTPUT`, and the same job uploads `_site/` and deploys to GitHub Pages

#### Scenario: Push to non-main branch skips Pages staging and deployment
- **WHEN** a commit is pushed to a branch other than `refs/heads/main`
- **THEN** the single job targets the `ci` fallback environment instead of failing `github-pages` branch protection, `[docs] Verify Wiki Docs` executes inside the parallel verification suite, `Stage Pages Site (docs -> _site)` records `Do = SKIPPED` and `Undo = N/A` in `$GITHUB_STEP_SUMMARY`, `deploy_pages=false` is written to `$GITHUB_OUTPUT`, and no GitHub Pages artifact upload or deployment runs

#### Scenario: Staging or verification failure cleans up staged output without deploying
- **WHEN** Pages staging or a verification step fails after `Build Package (dist)` or `Stage Pages Site (docs -> _site)` has executed
- **THEN** `saga-ci` executes compensating rollback (`undo()`) to remove `dist/` and any partial `_site/` output, exits non-zero before `$GITHUB_OUTPUT` enables deployment, and GitHub Pages deployment does not run
