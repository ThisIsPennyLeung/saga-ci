# Tasks

## 1. Baseline Spec Verification

- [x] 1.1 Run `openspec validate baseline-specs --strict` and verify all four delta specs pass strict schema and scenario validation with zero errors or warnings
- [x] 1.2 Audit `specs/command-contract/spec.md` against `src/ICommand.ts`, `src/IWorkflowBuilder.ts`, `src/index.ts`, and `package.json`, and run `npm run typecheck` and `npm run build` to confirm exported types and entrypoints match
- [x] 1.3 Audit `specs/workflow-execution/spec.md`, `specs/group-execution/spec.md`, and `specs/step-summary-reporting/spec.md` against `src/ci-workflow.ts`, `src/GroupCommand.ts`, and `test/*.test.mjs`, and run `npm test` to confirm all 31 tests pass with no behavior gaps

## Workflow follow-up

- Sync the validated baseline specs into `openspec/specs/` or archive the `baseline-specs` change (`openspec archive baseline-specs`) so all four capabilities become live specs.
- Run `openspec list --specs` and `openspec validate --all --strict` after archiving to verify the live specs are active and valid.
