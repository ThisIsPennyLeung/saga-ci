# Tasks

## 1. Repository Ignore and `saga-ci` Runner Updates

- [x] 1.1 Add `_site/` to [`.gitignore`](file:///root/code/saga-ci/.gitignore) and verify `git status` ignores a temporary `_site/` directory.
- [x] 1.2 Add a `[docs] Verify Wiki Docs` (`label: 'docs'`) item to `Parallel Verification Suite` (`maxConcurrency: 4`) in [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) that verifies [`docs/index.html`](file:///root/code/saga-ci/docs/index.html) and [`docs/.nojekyll`](file:///root/code/saga-ci/docs/.nojekyll) exist and `docs/index.html` is non-empty; run `node scripts/ci-runner.ts` locally to verify `[docs] Verify Wiki Docs` reports `SUCCESS`.
- [x] 1.3 Register Step 5 `Stage Pages Site (docs -> _site)` (`hasUndo: true`) in `buildCiWorkflow()` inside [`scripts/ci-runner.ts`](file:///root/code/saga-ci/scripts/ci-runner.ts) with `shouldDo: () => process.env.GITHUB_REF === 'refs/heads/main'`, `do()` copying [`docs/`](file:///root/code/saga-ci/docs) cleanly to `_site/`, and `undo()` removing `_site/`; verify locally with `GITHUB_REF=refs/heads/main node scripts/ci-runner.ts` (`_site/index.html` and `_site/.nojekyll` created, Step 5 `SUCCESS`) and with `GITHUB_REF=refs/heads/feature node scripts/ci-runner.ts` (Step 5 `SKIPPED` / `N/A`, `_site/` not created).
- [x] 1.4 Update [`test/ci-runner.test.mjs`](file:///root/code/saga-ci/test/ci-runner.test.mjs) to assert the 5 top-level steps, 4 parallel verification items (`test`, `exports`, `examples`, `docs`), `shouldDo()` branch gating (`refs/heads/main` vs. other refs), and `undo()` cleanup of `_site/`; run `npm run typecheck && npm run build && npm test` and verify all tests pass.

## 2. Single-Job Push & Pages Workflow Configuration

- [x] 2.1 Update [`.github/workflows/ci.yml`](file:///root/code/saga-ci/.github/workflows/ci.yml) trigger to `on: push` (removing `pull_request` and `workflow_dispatch`), and replace the single unconditional job with mutually exclusive `dogfood-ci` (`if: github.ref != 'refs/heads/main'`, `permissions: contents: read`) and `dogfood-ci-pages` (`if: github.ref == 'refs/heads/main'`, `permissions: contents: read, pages: write, id-token: write`, `environment: github-pages`, `concurrency: { group: pages, cancel-in-progress: false }`) jobs running `node scripts/ci-runner.ts`, followed in `dogfood-ci-pages` by `actions/upload-pages-artifact@v3` (`path: _site`) and `actions/deploy-pages@v4`; validate YAML syntax with a parser check (`node` or `python3 -c 'import yaml; ...'`).

## 3. Cutover and End-to-End Verification

- [ ] 3.1 Switch GitHub Repository **Settings -> Pages -> Build and deployment -> Source** from **Deploy from a branch** to **GitHub Actions** (verifying the `github-pages` environment permits `main`) so GitHub stops running `pages-build-deployment` separately.
- [ ] 3.2 Verify on a non-`main` `push` that only `dogfood-ci` runs (`dogfood-ci-pages` skipped), Step 5 renders `SKIPPED | N/A` in `$GITHUB_STEP_SUMMARY`, and no Pages deployment occurs.
- [ ] 3.3 Verify on a `push` to `main` that only the `CI` workflow (`dogfood-ci-pages` job) executes, `pages-build-deployment` does not run, `$GITHUB_STEP_SUMMARY` shows all steps `SUCCESS`, and the live GitHub Pages wiki updates successfully.
