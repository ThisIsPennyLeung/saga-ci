# Proposal

## Why

`README.md` currently repeats installation and wiki navigation links in dedicated `## Installation` and `## Documentation` sections, includes a `## License` section despite already displaying the MIT badge at the top, and separates every section with `---` horizontal rules. Streamlining these sections makes `README.md` shorter and easier to scan on GitHub and npm while surfacing the install command immediately under the Documentation Wiki link.

## What Changes

- **Add inline install line under the Documentation Wiki link (`README.md`):** Add `**Install:** \`npm install saga-ci\`` directly below `**Documentation Wiki & Live Simulator:** [https://thisispennyleung.github.io/saga-ci/](https://thisispennyleung.github.io/saga-ci/)`.
- **Remove redundant `README.md` sections:** Remove the `## Installation`, `## Documentation`, and `## License` sections from `README.md` (preserving the MIT badge and `LICENSE` link at the top of the file, plus the `Documentation Wiki & Live Simulator` link).
- **Remove horizontal rule dividers (`README.md`):** Remove all `---` thematic break lines between sections in `README.md`.
- **Update `docs-wiki` specification (`openspec/specs/docs-wiki/spec.md`):** Update README section requirements to remove the obsolete `## Documentation` links requirement, drop clauses requiring `## Documentation` and `## License` to remain present, and specify the compact header `**Install:**` line without `## Installation`, `## Documentation`, `## License`, or `---` section dividers.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `docs-wiki`: Remove the `## Documentation` section requirement, update the `README` consumer-focus and final-section requirements so they no longer require `## Documentation` or `## License` to remain, and add a requirement for the compact header `**Install:** \`npm install saga-ci\`` line and removal of `---` section dividers.

## Impact

- **Package README (`README.md`):** Removes `## Installation`, `## Documentation`, `## License`, and all `---` lines; adds `**Install:** \`npm install saga-ci\`` directly beneath `**Documentation Wiki & Live Simulator:**`.
- **Specifications (`openspec/specs/docs-wiki/spec.md`):** Delta spec updates README-related requirements to align with the simplified structure.
- **Wiki & Source Code:** No changes to `docs/index.html`, TypeScript source files, tests, or `LICENSE` file.
