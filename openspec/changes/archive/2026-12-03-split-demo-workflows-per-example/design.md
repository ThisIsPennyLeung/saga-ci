# Design

## Context

Currently, `.github/workflows/demo-before.yml` (26 jobs) and `.github/workflows/demo-after.yml` (1 job) multiplex all six wiki examples behind a `workflow_dispatch` `example` input. See `proposal.md` for motivation and `specs/demo-workflows/spec.md` for the updated requirements.

## Goals / Non-Goals

**Goals:**
- Provide 12 self-contained `workflow_dispatch` YAML files (6 Before + 6 After) whose names sort in numbered pairs (`[Demo 1: ...] After` / `[Demo 1: ...] Before` through `Demo 6`) in the GitHub Actions sidebar.
- Keep each `Before` workflow focused solely on its scenario's multi-job `needs:` / `if:` DAG so users see the exact job graph without 20+ unrelated skipped jobs.
- Reuse `scripts/demo-runner.ts` (`--example <id>`) across all 6 `After` workflows so scenario definitions stay centralized and consistent with the wiki examples.

**Non-Goals:**
- Changing the `saga-ci` runtime (`src/`), `ci.yml`, `publish.yml`, or `docs/index.html`.
- Removing `--example all` support from `scripts/demo-runner.ts` (keeping it available for local testing does no harm and requires no extra maintenance).

## Decisions

### 1. Workflow Naming and File Layout
Each wiki example maps to a numbered file pair in `.github/workflows/`:

| # | Wiki Example | `Before` File & Name | `After` File & Name | `fail_on_demo_error` |
|---|---|---|---|---|
| 1 | Happy Example | `demo-1-happy-before.yml`<br>`[Demo 1: Happy] Before (Multi-Job)` | `demo-1-happy-after.yml`<br>`[Demo 1: Happy] After (saga-ci)` | No |
| 2 | Rollback Example | `demo-2-rollback-before.yml`<br>`[Demo 2: Rollback] Before (Multi-Job)` | `demo-2-rollback-after.yml`<br>`[Demo 2: Rollback] After (saga-ci)` | Yes (default `false`) |
| 3 | Fan-out Example | `demo-3-fanout-before.yml`<br>`[Demo 3: Fan-out] Before (Multi-Job)` | `demo-3-fanout-after.yml`<br>`[Demo 3: Fan-out] After (saga-ci)` | No |
| 4 | Fan-out Rollback Example | `demo-4-fanout-rollback-before.yml`<br>`[Demo 4: Fan-out Rollback] Before (Multi-Job)` | `demo-4-fanout-rollback-after.yml`<br>`[Demo 4: Fan-out Rollback] After (saga-ci)` | Yes (default `false`) |
| 5 | Don't Roll Back on Fail Example | `demo-5-continue-on-error-before.yml`<br>`[Demo 5: Continue on Error] Before (Multi-Job)` | `demo-5-continue-on-error-after.yml`<br>`[Demo 5: Continue on Error] After (saga-ci)` | Yes (default `false`) |
| 6 | Rollback Fail Example | `demo-6-rollback-fail-before.yml`<br>`[Demo 6: Rollback Fail] Before (Multi-Job)` | `demo-6-rollback-fail-after.yml`<br>`[Demo 6: Rollback Fail] After (saga-ci)` | Yes (default `false`) |

**Alternatives considered:**
- `[Demo] Before 1: ...` / `[Demo] After 1: ...`: Groups all Before workflows apart from all After workflows in the sidebar, making per-example comparison harder.
- Keeping `demo-before.yml` and `demo-after.yml` alongside the 12 workflows: Creates 14 demo workflows and duplicates maintenance. Replacing them keeps the Actions sidebar clean.

### 2. Per-Scenario `Before` Job Expressions
Extracting each scenario from `demo-before.yml` into its own file lets us strip all `inputs.example == '...' || inputs.example == 'all'` guards from job `if:` conditions, leaving only the genuine GitHub Actions orchestration conditions (`if: false`, `if: always()`, `if: failure()`, `needs.<job>.result`, `needs.<job>.outputs.failed`, `!cancelled()`). Job IDs inside each file can remain concise and readable.

### 3. Shared `After` Runner Invocation
Each `demo-<N>-<slug>-after.yml` runs a single `ubuntu-latest` job (`actions/checkout@v6`, `actions/setup-node@v5` with Node `24` and `cache: 'npm'`, `npm ci`, and `node scripts/demo-runner.ts --example <id> --fail-on-error ... --delay-ms 300`). Demos 1 and 3 pass `--fail-on-error false` directly without exposing the input.

### 4. `Before` Workflow `fail_on_demo_error` Semantics
In Demos 2, 4, 5, and 6 `Before` workflows, intentional-failure steps keep `continue-on-error: ${{ !inputs.fail_on_demo_error }}` and set `failed=true` in `$GITHUB_OUTPUT` so downstream `if:` conditions trigger rollback (Demos 2, 4, 6) or continue-on-error forward jobs (Demo 5) identically whether `fail_on_demo_error` is `false` (green check) or `true` (red failure).

## Risks / Trade-offs

- **12 YAML files in `.github/workflows/`** → Controlled by consistent `demo-<1..6>-<slug>-{before,after}.yml` naming and `workflow_dispatch`-only triggers so push/PR CI stays clean.
- **No local `act`/GitHub Actions runner in repo** → Mitigated by YAML syntax validation and running `node scripts/demo-runner.ts --example <id>` locally for all 6 scenarios during verification.
