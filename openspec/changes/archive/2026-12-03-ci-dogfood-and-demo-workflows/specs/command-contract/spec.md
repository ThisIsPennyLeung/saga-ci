# Spec Delta

## MODIFIED Requirements

### Requirement: Package exposes ESM root and subpath entrypoints with TypeScript declarations
The package SHALL declare `"type": "module"`, require Node.js `>=24.0.0`, have zero runtime dependencies, and export ESM JavaScript and `.d.ts` declarations for `.`, `./ci-workflow`, `./command`, `./group-command`, and `./workflow-builder`.

#### Scenario: Consumer imports public symbols from root or subpath exports
- **WHEN** a downstream ESM or TypeScript consumer on Node.js `>=24.0.0` imports `CiWorkFlow`, `GroupCommand`, `ParallelGroupCommand`, or public types from `'saga-ci'` or its declared subpaths
- **THEN** module resolution and TypeScript type resolution succeed via the `dist/` entrypoint mappings
