## ADDED Requirements

### Requirement: README surfaces inline install command and omits redundant sections and dividers
`README.md` SHALL display `**Install:** \`npm install saga-ci\`` directly beneath the `**Documentation Wiki & Live Simulator:**` link in the intro header, SHALL omit dedicated `## Installation`, `## Documentation`, and `## License` sections, and SHALL NOT use `---` horizontal rule dividers between sections.

#### Scenario: Inspecting compact README header and section structure
- **WHEN** a reader opens `README.md`
- **THEN** `**Install:** \`npm install saga-ci\`` appears directly under `**Documentation Wiki & Live Simulator:** [https://thisispennyleung.github.io/saga-ci/](https://thisispennyleung.github.io/saga-ci/)`
- **AND** no `## Installation`, `## Documentation`, or `## License` headings appear in `README.md`
- **AND** no standalone `---` horizontal rule dividers appear between sections

## MODIFIED Requirements

### Requirement: README excludes maintainer-only development and release sections
`README.md` SHALL remain focused on package consumers and SHALL NOT contain a `## Development` section or a `## Releasing to npm` section.

#### Scenario: Inspecting README sections for consumer focus
- **WHEN** a reader inspects `README.md`
- **THEN** neither a `## Development` heading nor a `## Releasing to npm` heading is present
- **AND** the top MIT badge (`LICENSE` link) and `Documentation Wiki & Live Simulator` link remain intact

### Requirement: README includes a final Before and After GitHub Actions runs section
`README.md` SHALL include a `Real GitHub Actions Demos (Before vs After)` section as its last section, listing all six scenarios with direct links to the Before (multi-job) and After (`saga-ci`) GitHub Actions runs and screenshots.

#### Scenario: Reading the final section of README
- **WHEN** a reader scrolls to the end of `README.md`
- **THEN** the final section presents the six Before/After demo pairs with links to the Before run, After run, and `docs/assets/` screenshots in Before-then-After order

## REMOVED Requirements

### Requirement: README documentation links reflect removed simulator anchor
**Reason**: The dedicated `## Documentation` section is removed from `README.md`; readers navigate directly via the top `**Documentation Wiki & Live Simulator:**` link.
**Migration**: Use the top-level `**Documentation Wiki & Live Simulator:**` link (`https://thisispennyleung.github.io/saga-ci/`) in `README.md`.
