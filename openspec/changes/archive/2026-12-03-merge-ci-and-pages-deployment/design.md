# Design

## Context

See [`proposal.md`](file:///root/code/saga-ci/openspec/changes/merge-ci-and-pages-deployment/proposal.md) for motivation and [`openspec/specs/ci-workflow/spec.md`](file:///root/code/saga-ci/openspec/specs/ci-workflow/spec.md) for the current CI specification.

Currently:
- [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) runs a single `dogfood-ci` job invoking `node scripts/ci-runner.ts` on Node `24`.
- GitHub Pages deploys [`docs/`](file:///root/code/saga-ci/docs) (`docs/index.html` and `docs/.nojekyll`) via GitHub's built-in branch-based `pages-build-deployment` dynamic workflow whenever commits reach `main`, completely uncoupled from `CI`.
- GitHub's `actions/deploy-pages` requires a job configured with `environment: github-pages` and permissions `pages: write` and `id-token: write`. By default, GitHub creates the `github-pages` environment with a `Selected branches: main` deployment branch policy, and GitHub Actions does not support conditionally blanking out `environment:` via an expression on a single job without failing environment validation or branch protection checks on non-`main` pushes.

## Goals / Non-Goals

**Goals:**
- Consolidate CI verification and GitHub Pages wiki deployment into [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) triggered solely on `on: push`.
- Ensure **only one runner job** executes per `push` (zero multi-job handoff, checkout, or `npm ci` duplication on `main` pushes).
- Keep the `github-pages` environment branch protection policy (`main` only) intact while still running CI on feature-branch pushes.
- Use `saga-ci` ([`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts)) to verify wiki assets on every push and conditionally stage `_site/` with reversible rollback on `main`.

**Non-Goals:**
- Re-implementing GitHub's `@actions/artifact` twirp/blob upload protocol or OIDC Pages REST API polling inside Node.js.
- Modifying [`.github/workflows/publish.yml`](file:///root/code/saga-ci/.github/workflows/publish.yml), [`.github/workflows/demo-before.yml`](file:///root/code/saga-ci/.github/workflows/demo-before.yml), [`.github/workflows/demo-after.yml`](file:///root/code/saga-ci/.github/workflows/demo-after.yml), or the core `saga-ci` library (`src/`).
- Changing the static wiki site content or navigation in [`docs/index.html`](file:///root/code/saga-ci/docs/index.html).

## Decisions

### 1. Single executed job per push via mutually exclusive job definitions (`dogfood-ci` vs. `dogfood-ci-pages`)

- **Choice**: Define two mutually exclusive jobs in [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) (optionally sharing setup/run steps cleanly or keeping the 5-step YAML block concise):
  - `dogfood-ci`: `if: github.ref != 'refs/heads/main'`, `permissions: { contents: read }`, runs checkout, setup Node `24`, `npm ci`, and `node scripts/ci-runner.ts`.
  - `dogfood-ci-pages`: `if: github.ref == 'refs/heads/main'`, `permissions: { contents: read, pages: write, id-token: write }`, `environment: { name: github-pages, url: ${{ steps.deployment.outputs.page_url }} }`, `concurrency: { group: pages, cancel-in-progress: false }`, runs checkout, setup Node `24`, `npm ci`, `node scripts/ci-runner.ts`, `actions/upload-pages-artifact@v3` (`path: _site`), and `actions/deploy-pages@v4`.
- **Rationale**: On any `push`, GitHub evaluates the mutually exclusive `if:` conditions and boots **exactly one job/runner**:
  - Pushing to `main` boots only `dogfood-ci-pages` (single checkout, single `npm ci`, `saga-ci` verification + staging, and immediate same-runner artifact upload & deploy).
  - Pushing to any other branch boots only `dogfood-ci` with least-privilege `contents: read` and never triggers `github-pages` environment branch protection failures or `pages` concurrency queuing.
- **Alternatives considered**:
  - *Single unconditional job block with `environment: github-pages`*: Rejected because non-`main` pushes are rejected before step 1 by GitHub's default `github-pages` branch protection unless maintainers manually weaken environment branch rules to allow all branches.
  - *Two sequential jobs (`dogfood-ci` -> `deploy-pages` with `needs: dogfood-ci`)*: Rejected per explicit single-job preference to avoid runner startup/handoff overhead on `main`.

### 2. Hybrid `saga-ci` verification/staging + official GitHub Pages actions

- **Choice**: Extend [`buildCiWorkflow()`](file:///root/code/saga-ci/scripts/ci-runner.ts#L103-L170) in [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) to:
  1. Add `[docs] Verify Wiki Docs` (`label: 'docs'`) to `Parallel Verification Suite` (raising `maxConcurrency` from `3` to `4`) to assert [`docs/index.html`](file:///root/code/saga-ci/docs/index.html) and [`docs/.nojekyll`](file:///root/code/saga-ci/docs/.nojekyll) exist and `docs/index.html` is non-empty and contains valid basic HTML/script structure.
  2. Register Step 5 `Stage Pages Site (docs -> _site)` (`hasUndo: true`) with `shouldDo: () => process.env.GITHUB_REF === 'refs/heads/main'`, `do()` copying `docs/` cleanly to `_site/`, and `undo()` removing `_site/` via `fs.rmSync('_site', { recursive: true, force: true })`.
  3. Immediately after `node scripts/ci-runner.ts` exits `0` in `dogfood-ci-pages`, run `actions/upload-pages-artifact@v3` (`with: { path: _site }`) and `actions/deploy-pages@v4`.
- **Rationale**: Keeps `saga-ci` as the single orchestrator for all build/test/docs checks, conditional `main`-only gating, `$GITHUB_STEP_SUMMARY` reporting (`SUCCESS` vs. `SKIPPED`), and clean rollback (`undo()`), while delegating artifact tar/blob upload and OIDC deployment to GitHub's maintained official actions without adding `@actions/artifact` dependencies or fragile internal API code.
- **Alternatives considered**:
  - *Full in-process upload/deploy in `scripts/ci-runner.ts`*: Rejected because it requires adding `@actions/artifact` and re-implementing OIDC JWT exchange and Pages deployment polling inside `saga-ci`'s own dev script.

### 3. Concurrency scoping

- **Choice**: Apply `concurrency: { group: pages, cancel-in-progress: false }` on `dogfood-ci-pages` only.
- **Rationale**: Prevents concurrent `main` deployments from racing or being cancelled mid-deploy while allowing feature-branch `dogfood-ci` runs to execute independently without queuing behind `main` deployments.

## Risks / Trade-offs

- **External GitHub Settings dependency not enforced by git** -> Until **Settings -> Pages -> Build and deployment -> Source** is switched to **GitHub Actions**, `pages-build-deployment` will still run on `main` pushes alongside `CI`, and `actions/deploy-pages` may fail if Pages is not configured for GitHub Actions. *Mitigation*: Document the cutover step explicitly in `tasks.md` and verify on the first `main` push after merging.
- **Duplicated 4-step runner preamble between `dogfood-ci` and `dogfood-ci-pages`** -> Only checkout/Node setup/`npm ci`/`node scripts/ci-runner.ts` (~12 lines) are repeated; a local composite action could deduplicate them later if the preamble grows.
- **Removal of `pull_request` and `workflow_dispatch` triggers** -> PRs without a branch push in the repo or manual dispatches will no longer trigger `CI` automatically. *Mitigation*: Intentional per user requirement (`on: push` only); restoring `workflow_dispatch` later is a one-line YAML change.

## Migration Plan

1. Update [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts), [`test/ci-runner.test.mjs`](file:///root/code/saga-ci/test/ci-runner.test.mjs), [`.gitignore`](file:///root/code/saga-ci/.gitignore), and [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml), and run `npm test` locally.
2. In GitHub Repository **Settings -> Pages -> Build and deployment -> Source**, change from **Deploy from a branch** to **GitHub Actions** (confirming `github-pages` environment permits `main`).
3. Push to a non-`main` branch (or inspect summary locally) to verify `dogfood-ci` runs alone and marks Step 5 `SKIPPED`.
4. Push to `main` and confirm only the `CI` workflow (`dogfood-ci-pages` job) runs, `pages-build-deployment` no longer triggers, and the wiki deploys cleanly.
