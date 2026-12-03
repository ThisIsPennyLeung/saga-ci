# Tasks

## 1. Create the 6 Multi-Job Before Workflows

- [x] 1.1 Create `.github/workflows/demo-1-happy-before.yml` (`[Demo 1: Happy] Before (Multi-Job)`) and `.github/workflows/demo-3-fanout-before.yml` (`[Demo 3: Fan-out] Before (Multi-Job)`) with `workflow_dispatch`-only triggers and no `example` or `fail_on_demo_error` inputs, stripping `inputs.example` guards from job `if:` conditions; verify YAML structure and job `needs:`/`if:` graph match Wiki Examples 1 and 3.
- [x] 1.2 Create `.github/workflows/demo-2-rollback-before.yml` (`[Demo 2: Rollback] Before (Multi-Job)`), `.github/workflows/demo-4-fanout-rollback-before.yml` (`[Demo 4: Fan-out Rollback] Before (Multi-Job)`), `.github/workflows/demo-5-continue-on-error-before.yml` (`[Demo 5: Continue on Error] Before (Multi-Job)`), and `.github/workflows/demo-6-rollback-fail-before.yml` (`[Demo 6: Rollback Fail] Before (Multi-Job)`) with `workflow_dispatch` `fail_on_demo_error` boolean input (`default: false`), preserving `continue-on-error` and `$GITHUB_OUTPUT` failure propagation without `inputs.example` guards; verify YAML structure and rollback/continue-on-error job dependencies match Wiki Examples 2, 4, 5, and 6.

## 2. Create the 6 Single-Job After Workflows

- [x] 2.1 Create `.github/workflows/demo-1-happy-after.yml` (`[Demo 1: Happy] After (saga-ci)`) and `.github/workflows/demo-3-fanout-after.yml` (`[Demo 3: Fan-out] After (saga-ci)`) invoking `node scripts/demo-runner.ts --example <id> --fail-on-error false --delay-ms 300` inside a single `ubuntu-latest` job (`workflow_dispatch` with no inputs); verify both `--example happy` and `--example fanout` execute cleanly locally and render expected Step Summary tables.
- [x] 2.2 Create `.github/workflows/demo-2-rollback-after.yml` (`[Demo 2: Rollback] After (saga-ci)`), `.github/workflows/demo-4-fanout-rollback-after.yml` (`[Demo 4: Fan-out Rollback] After (saga-ci)`), `.github/workflows/demo-5-continue-on-error-after.yml` (`[Demo 5: Continue on Error] After (saga-ci)`), and `.github/workflows/demo-6-rollback-fail-after.yml` (`[Demo 6: Rollback Fail] After (saga-ci)`) with `workflow_dispatch` `fail_on_demo_error` boolean input (`default: false`) passing `--example <id> --fail-on-error "$DEMO_FAIL_ON_ERROR" --delay-ms 300`; verify all four scenarios run locally with both `--fail-on-error false` (exit 0 + Step Summary tables/callouts) and `--fail-on-error true` (non-zero exit after rollback/reporting).

## 3. Remove Combined Demo Workflows and Verify Repository Checks

- [x] 3.1 Delete `.github/workflows/demo-before.yml` and `.github/workflows/demo-after.yml` and confirm `.github/workflows/` contains exactly the 12 `demo-<1..6>-*-{before,after}.yml` files alongside `ci.yml` and `publish.yml`.
- [x] 3.2 Parse-validate all 12 demo YAML files and run `npm run typecheck && npm run build && npm test` to confirm no regressions across the repository.
