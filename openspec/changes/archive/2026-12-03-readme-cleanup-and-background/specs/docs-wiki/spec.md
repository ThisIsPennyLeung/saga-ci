# Spec Delta

## ADDED Requirements

### Requirement: Single-job workflow motivation is documented in README and wiki Overview
Both `README.md` and the wiki `Overview` page (`#overview` in `docs/index.html`) SHALL include a `Background` section explaining why `saga-ci` runs workflows inside a single GitHub Actions job—avoiding the per-job runner startup, queue, and checkout latency and cross-job state complexity of native multi-job GitHub Actions workflows when orchestrating parallel branches, conditional skips, and reverse-order rollbacks.

#### Scenario: Reader checks Background in README
- **WHEN** a reader opens `README.md`
- **THEN** a `## Background` section explains that native multi-job GitHub Actions workflows are slow and awkward for parallel fan-outs, conditional steps, and rollbacks, and that `saga-ci` orchestrates them inside a single job

#### Scenario: Reader checks Background on the wiki Overview page
- **WHEN** a user opens the `Overview` page (`#overview`) in the documentation wiki
- **THEN** a `Background` section explains the single-job motivation and contrasts multi-job GitHub Actions YAML orchestration with single-job `saga-ci` execution

### Requirement: README excludes maintainer-only development and release sections
`README.md` SHALL remain focused on package consumers and SHALL NOT contain a `## Development` section or a `## Releasing to npm` section.

#### Scenario: Inspecting README sections for consumer focus
- **WHEN** a reader inspects `README.md`
- **THEN** neither a `## Development` heading nor a `## Releasing to npm` heading is present
- **AND** the `## Documentation` links and `## License` section remain intact
