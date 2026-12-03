# Tasks

## 1. `saga-ci` Runner `$GITHUB_OUTPUT` Gating

- [x] 1.1 Update [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) to emit `deploy_pages=true` when `GITHUB_REF === 'refs/heads/main'` and `Stage Pages Site (docs -> _site)` runs, or `deploy_pages=false` otherwise, to `$GITHUB_OUTPUT` (when `GITHUB_OUTPUT` is set); verify locally by running `GITHUB_REF=refs/heads/main GITHUB_OUTPUT=/tmp/gh-out.txt node scripts/ci-runner.ts` and `GITHUB_REF=refs/heads/feature GITHUB_OUTPUT=/tmp/gh-out-feat.txt node scripts/ci-runner.ts` and checking the written `deploy_pages` value.
- [x] 1.2 Add unit tests in [`test/ci-runner.test.mjs`](file:///root/code/saga-ci/test/ci-runner.test.mjs) covering `$GITHUB_OUTPUT` emission (`deploy_pages=true` vs `deploy_pages=false` and no-op when `GITHUB_OUTPUT` is unset); run `npm run typecheck && npm run build && npm test` and verify all tests pass.

## 2. Single-Job Workflow Consolidation and Rename

- [x] 2.1 Rename [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) to `.github/workflows/update-page-and-build.yml` (`name: update-page-and-build`) and consolidate `dogfood-ci` and `dogfood-ci-pages` into a single job (`update-page-and-build`) with `permissions: { contents: read, pages: write, id-token: write }`, `concurrency: { group: "${{ github.ref == 'refs/heads/main' && 'pages' || github.run_id }}", cancel-in-progress: false }`, `environment: { name: "${{ github.ref == 'refs/heads/main' && 'github-pages' || 'ci' }}", url: "${{ steps.deployment.outputs.page_url }}" }`, `id: ci` on `node scripts/ci-runner.ts`, and `if: steps.ci.outputs.deploy_pages == 'true'` on `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4`; validate YAML syntax (`python3 -c 'import yaml; yaml.safe_load(open(".github/workflows/update-page-and-build.yml"))'` or `node` parser check) and verify `.github/workflows/ci.yml` no longer exists.
- [x] 2.2 Check repository files (`README.md`, `docs/`) for any stale `.github/workflows/ci.yml` references and update if found; verify with `rg "ci\.yml" README.md docs/`.

## 3. GitHub Pages Settings Cutover and End-to-End Verification

- [ ] 3.1 Confirm GitHub Repository **Settings -> Pages -> Build and deployment -> Source** is switched from **Deploy from a branch** to **GitHub Actions** (verifying `github-pages` permits `main`) so GitHub stops running `pages-build-deployment`.
- [ ] 3.2 Verify on a non-`main` `push` that the single `update-page-and-build` job runs under the `ci` fallback environment, `Stage Pages Site (docs -> _site)` renders `SKIPPED | N/A`, and artifact upload/deploy steps are skipped.
- [ ] 3.3 Verify on a `push` to `main` that only `update-page-and-build` executes (no `pages-build-deployment` run), `Stage Pages Site (docs -> _site)` succeeds, `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` deploy to `github-pages`, and the live wiki updates cleanly.
