# Tasks

## 1. Dogfooded CI Runner & Primary Workflow

- [x] 1.1 Create `scripts/ci-runner.ts` using `CiWorkFlow` and `GroupCommand` to run typecheck, package build (with `undo()` cleanup), parallel verification (unit tests, compiled `dist/` subpath export check, and `examples/*.ts` smoke runs), and `npm pack --dry-run`; verify locally with `GITHUB_STEP_SUMMARY=$(mktemp) node scripts/ci-runner.ts` and confirm the generated summary file contains `### Deployment Workflow Status Table` with `SUCCESS` rows.
- [x] 1.2 Add `"scripts/**/*.ts"` to `tsconfig.json` and add a unit test (`test/ci-runner.test.mjs`) verifying `buildCiWorkflow()` step structure; confirm `npm run typecheck && npm test` passes.
- [x] 1.3 Update `package.json`, `README.md`, and `docs/index.html` to set the supported Node.js engine floor to `>=24.0.0`; verify no stale `>=18.0.0` references remain in those files.
- [x] 1.4 Update `.github/workflows/ci.yml` to add `workflow_dispatch` and run the `dogfood-ci` job via `node scripts/ci-runner.ts` on Node `24`; verify YAML validity and confirm `npm pack --dry-run` excludes `scripts/`.

## 2. Demo Runner & `[Demo] After` Single-Job Workflow

- [x] 2.1 Create `scripts/demo-runner.ts` implementing all six wiki scenarios (`happy`, `rollback`, `fanout`, `fanout-rollback`, `continue-on-error`, `rollback-fail`) plus `all` mode using `CiWorkFlow` and `GroupCommand`, supporting `--example <name>` and `--fail-on-error <true|false>` (and preserving all six labeled tables in `$GITHUB_STEP_SUMMARY` when `all` is selected); verify locally by running each individual scenario and `all` with `GITHUB_STEP_SUMMARY` set to a temp file and inspecting the rendered tables and `> [!CAUTION]` callouts.
- [x] 2.2 Create `.github/workflows/demo-after.yml` named `[Demo] After: Single-Job saga-ci` with `workflow_dispatch` inputs (`example` choice for `all` and all six wiki scenarios, plus `fail_on_demo_error` boolean) invoking `node scripts/demo-runner.ts` inside a single job; verify YAML syntax and confirm `workflow_dispatch` is the sole trigger.

## 3. `[Demo] Before` Native Multi-Job Workflow

- [x] 3.1 Create `.github/workflows/demo-before.yml` named `[Demo] Before: Multi-Job GitHub Actions` with `workflow_dispatch` inputs matching `demo-after.yml` (`example` choice for `all` and all six wiki scenarios), implementing each scenario's forward dependencies, skipped jobs, parallel fan-out branches, `continue-on-error` behavior, and `if: failure()` rollback job chains in native multi-job GitHub Actions YAML; verify YAML syntax, confirm `workflow_dispatch` is the sole trigger, and verify every `needs:` reference and `if:` expression matches valid job IDs.

## 4. End-to-End Verification

- [x] 4.1 Run `npm run typecheck`, `npm run build`, `npm test`, `npm pack --dry-run`, `node scripts/ci-runner.ts`, and `node scripts/demo-runner.ts --example all` locally and verify all commands succeed with expected `$GITHUB_STEP_SUMMARY` output and zero unexpected files in the npm package tarball.
