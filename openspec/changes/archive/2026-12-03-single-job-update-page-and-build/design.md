# Design

## Context

See [`proposal.md`](file:///root/code/saga-ci/openspec/changes/single-job-update-page-and-build/proposal.md) for motivation and [`openspec/specs/ci-workflow/spec.md`](file:///root/code/saga-ci/openspec/specs/ci-workflow/spec.md) for the current specification.

Currently, [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) defines two mutually exclusive jobs (`dogfood-ci` and `dogfood-ci-pages`) because `actions/deploy-pages@v4` requires `environment: github-pages`, and GitHub's default `github-pages` environment restricts deployments to `main`. Putting `environment: github-pages` unconditionally on one job rejects non-`main` pushes before step 1, while passing an empty string `""` to `environment.name` causes a GitHub Actions validation error.

Meanwhile, [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) already runs `CiWorkFlow` with a branch-gated `Stage Pages Site (docs -> _site)` command (`shouldDo: () => process.env.GITHUB_REF === 'refs/heads/main'`).

## Goals / Non-Goals

**Goals:**
- Consolidate [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) into a single YAML job inside `.github/workflows/update-page-and-build.yml` (`name: update-page-and-build`).
- Keep `github-pages` environment protection (`main`-only) intact without blocking feature-branch pushes before step 1.
- Let `CiWorkFlow` ([`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts)) drive conditional Pages staging and expose the deployment gate (`deploy_pages`) to GitHub Actions via `$GITHUB_OUTPUT`.
- Keep zero new npm dependencies by continuing to use `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` (Option A).

**Non-Goals:**
- Implementing `@actions/artifact` uploads or OIDC/Pages REST API polling inside Node.js (`scripts/ci-runner.ts`).
- Creating or modifying `.github/workflows/publish.yml` or any `demo-*.yml` workflows.
- Deleting any `pages-build-deployment.yml` file (none exists in git; retiring `pages-build-deployment` requires changing GitHub Repository **Settings -> Pages -> Source** to **GitHub Actions**).

## Decisions

### 1. Single YAML job with dynamic `environment` fallback and dynamic `concurrency`

- **Choice**: Merge `dogfood-ci` and `dogfood-ci-pages` into one job (`update-page-and-build`) in `.github/workflows/update-page-and-build.yml` with:
  - `permissions: { contents: read, pages: write, id-token: write }`
  - `environment: { name: "${{ github.ref == 'refs/heads/main' && 'github-pages' || 'ci' }}", url: "${{ steps.deployment.outputs.page_url }}" }`
  - `concurrency: { group: "${{ github.ref == 'refs/heads/main' && 'pages' || github.run_id }}", cancel-in-progress: false }`
- **Rationale**:
  - On `main`, `environment.name` resolves to `github-pages` (passing `main` branch protection and supplying the required OIDC claim for `actions/deploy-pages@v4`), and `concurrency.group` resolves to `pages` so `main` deploys never race.
  - On any other branch, `environment.name` resolves to `ci` (an unprotected environment auto-created by GitHub on first use), and `concurrency.group` resolves to `github.run_id` so feature branches run in parallel without queuing behind `main` deployments.
  - Because GitHub Actions treats `url` as optional when empty, `${{ steps.deployment.outputs.page_url }}` is harmlessly empty when `deployment` is skipped on non-`main` pushes.
- **Alternatives considered**:
  - *Keeping two YAML jobs (`dogfood-ci` / `dogfood-ci-pages`)*: Rejected because duplicating checkout/Node/install YAML jobs contradicts `saga-ci`'s single-job orchestration showcase.
  - *Using `environment: ${{ ... || '' }}`*: Rejected because GitHub Actions fails validation when `environment.name` evaluates to an empty string.
  - *Restricting `on: push` to `branches: [main]`*: Rejected so feature branches still receive CI verification on push.

### 2. Gate official Pages actions via `CiWorkFlow` `$GITHUB_OUTPUT` (`deploy_pages`)

- **Choice**: In [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts), add a small helper (e.g., `writeDeployOutput(shouldDeploy, outputPath = process.env.GITHUB_OUTPUT)`) executed after `await workflow.run()` succeeds, writing `deploy_pages=true` when `process.env.GITHUB_REF === 'refs/heads/main'` (and `_site` was staged) or `deploy_pages=false` otherwise. In `.github/workflows/update-page-and-build.yml`, give the `node scripts/ci-runner.ts` step `id: ci` and guard `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` with `if: steps.ci.outputs.deploy_pages == 'true'`.
- **Rationale**: Keeps branching/staging logic inside `scripts/ci-runner.ts` (`CiWorkFlow`), ensures rollback (`undo()`) cleans up `dist/` and `_site/` on failure before exiting non-zero, and keeps official Pages upload/deploy actions cleanly gated on `CiWorkFlow`'s outcome without adding `@actions/artifact` or custom OIDC HTTP logic.
- **Alternatives considered**:
  - *Option B (in-process upload + OIDC API deploy inside `scripts/ci-runner.ts`)*: Rejected per user selection of Option A to avoid maintaining GitHub's internal artifact/OIDC protocol in `scripts/`.

## Risks / Trade-offs

- **Auto-creation of the `ci` GitHub environment on first non-`main` push** -> GitHub automatically creates an unprotected `ci` environment with no deployment restrictions, which appears in **Settings -> Environments**. *Mitigation*: Leave `ci` unprotected (or explicitly add no branch restriction) so feature branches never block.
- **External `pages-build-deployment` still controlled by GitHub Pages settings** -> Renaming/merging the workflow in git does not turn off GitHub's branch-based `pages-build-deployment` workflow. *Mitigation*: Include the manual cutover check (**Settings -> Pages -> Build and deployment -> Source = GitHub Actions**) in `tasks.md`.
- **Workflow badges or links pointing to `ci.yml`** -> Any external links referencing `.github/workflows/ci.yml` would break after rename. *Mitigation*: Search repo docs/README for `ci.yml` references during implementation.
