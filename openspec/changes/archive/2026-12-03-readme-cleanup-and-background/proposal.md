# Proposal

## Why

The `README.md` currently ends with maintainer-only `Development` and `Releasing to npm` sections that distract library consumers, while neither `README.md` nor the documentation wiki explains *why* `saga-ci` orchestrates workflows in TypeScript/Node.js rather than splitting steps across native GitHub Actions jobs. Adding a clear Background section to both docs explains the core motivation: coordinating parallel fan-outs, conditional steps, and reverse-order rollbacks across separate GitHub Actions jobs is slow (per-job runner startup, queue, and checkout overhead) and awkward to compensate, whereas `saga-ci` handles the entire workflow inside a single job.

## What Changes

- Remove the `## Development` and `## Releasing to npm` sections from `README.md` so the README stays focused on package consumers.
- Add a `## Background` section near the top of `README.md` explaining the performance and orchestration limitations of multi-job GitHub Actions workflows for parallel fan-outs and rollbacks, and how `saga-ci` executes them within a single job.
- Update the `#overview` page in `docs/index.html` to include a matching `Background` explanation (including a comparison between multi-job GitHub Actions YAML and single-job `saga-ci` orchestration) alongside the existing Saga pattern callout.

## Capabilities

### New Capabilities

### Modified Capabilities
- `docs-wiki`: Add requirements for documenting the single-job vs. multi-job GitHub Actions background motivation on the `#overview` wiki page and in `README.md`, and for keeping `README.md` free of maintainer-only `Development` and `Releasing to npm` sections.

## Impact

- `README.md`: Section structure updated (added `## Background`, removed `## Development` and `## Releasing to npm`; existing `## Documentation` links preserved).
- `docs/index.html`: `#overview` page content updated with a `Background` section using existing wiki styling (`table.wiki-table`, `.callout`).
- No library runtime code (`src/`), public TypeScript APIs, dependencies, or `.github/workflows/publish.yml` behavior are affected.
