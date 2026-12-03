# saga-ci

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.0.0-brightgreen.svg)](package.json)

A lightweight, zero-dependency **Saga-pattern CI/CD workflow runner** for Node.js and TypeScript.  
Wrap deployment and automation steps in a `do()` / `undo()` command contract, compose nested sequential or parallel execution groups, automatically roll back in reverse order on failure, and stream aligned status tables straight to `$GITHUB_STEP_SUMMARY`.

**Documentation Wiki & Live Simulator:** [https://thisispennyleung.github.io/saga-ci/](https://thisispennyleung.github.io/saga-ci/)

---

## Installation

```bash
npm install saga-ci
```

Works with Node.js `>=18.0.0` (compiled ESM `.js` + `.d.ts` type declarations included).

---

## Quick Start

```ts
import { CiWorkFlow } from 'saga-ci';

const workflow = new CiWorkFlow();

workflow.register(
  {
    name: 'Preflight Check',
    shouldDo: () => true,
    do: async () => console.log('Checking credentials...'),
    undo: () => {},
  },
  false // hasUndo = false -> Undo column shows N/A
);

workflow.register({
  name: 'Provision Database',
  shouldDo: () => true,
  do: async () => console.log('Database ready'),
  undo: async () => console.log('Rolling back database'),
});

workflow.registerParallel(
  'Deploy Services',
  [
    {
      command: {
        name: 'Deploy API',
        shouldDo: () => true,
        do: async () => console.log('API deployed'),
        undo: async () => console.log('API reverted'),
      },
      label: 'api',
    },
    {
      command: {
        name: 'Deploy Worker',
        shouldDo: () => true,
        do: async () => console.log('Worker deployed'),
        undo: async () => console.log('Worker reverted'),
      },
      label: 'worker',
    },
  ],
  2 // maxConcurrency
);

await workflow.run();
```

---

## Key Features

- **Reverse-Order Saga Rollback** — Automatically runs `undo()` on completed steps (and failed partial steps inside groups) in reverse order when a failure occurs.
- **Sequential & Parallel Groups** — Nest `GroupCommand` chains inside `ParallelGroupCommand` forks with optional `maxConcurrency` limits, module `label` prefixes, and custom `subStep` numbering.
- **Conditional Skipping (`shouldDo`)** — Return `false` to skip steps cleanly (`SKIPPED` / `N/A`) and exclude them from rollback.
- **Teardown / Audit Mode (`continueOnError`)** — Run all steps forward without rollback and throw a composite error at the end.
- **GitHub Actions `$GITHUB_STEP_SUMMARY`** — Automatically writes aligned Markdown status tables and `> [!CAUTION]` failure callouts on every state change.

---

## GitHub Step Summary Output

When `GITHUB_STEP_SUMMARY` is set in GitHub Actions, `CiWorkFlow` renders:

```markdown
### Deployment Workflow Status Table

| Step | Name                                    | Do      | Undo     |
| :--- | :-------------------------------------- | :------ | :------- |
| 1    | Enable Maintenance Shield               | SUCCESS | REVERTED |
| 2.1  | [auth] Provision Database               | SUCCESS | REVERTED |
| 2.2  | [auth] Run Migrations                   | SUCCESS | REVERTED |
| 2.1  | [billing] Provision Database            | SUCCESS | REVERTED |
| 2.2  | [billing] Run Migrations                | FAILED  | REVERTED |
```

---

## Documentation

Browse the full **Wiki Documentation & Interactive Simulator**:
- [Overview & Concepts](https://thisispennyleung.github.io/saga-ci/#overview)
- [Getting Started](https://thisispennyleung.github.io/saga-ci/#getting-started)
- [Groups & Parallel Forks](https://thisispennyleung.github.io/saga-ci/#groups)
- [Rollback & Error Handling](https://thisispennyleung.github.io/saga-ci/#rollback)
- [API Reference](https://thisispennyleung.github.io/saga-ci/#api)
- [Interactive Simulator](https://thisispennyleung.github.io/saga-ci/#simulator)

---

## Development

```bash
npm run typecheck        # Type-check src/ and examples/
npm run build            # Compile dist/*.js and dist/*.d.ts
npm test                 # Run unit tests (31 tests, Node 24+)
npm run example:basic    # Run basic release pipeline example
npm run example:rollback # Run parallel fork rollback example
npm run example:continue # Run continueOnError teardown example
```

## Releasing to npm

Pushing a version tag matching `v*.*.*` triggers [`.github/workflows/publish.yml`](.github/workflows/publish.yml), which checks that the tag matches `package.json`, runs `typecheck`, `build`, and `npm test`, and publishes with `--provenance --access public`.

1. Add your npm Automation/Granular Access Token as the `NPM_TOKEN` repository secret in GitHub.
2. Push a version tag:

```bash
npm version patch && git push origin main --follow-tags
# or for the current version:
git tag v1.0.0 && git push origin v1.0.0
```

## License

[MIT](LICENSE)
