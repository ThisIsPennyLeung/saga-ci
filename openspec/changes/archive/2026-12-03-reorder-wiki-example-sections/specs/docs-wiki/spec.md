## MODIFIED Requirements

### Requirement: Six dedicated example pages pair TypeScript code with an inline interactive simulator
The `Examples` section SHALL contain six pages in order: `Happy Example`, `Rollback Example`, `Fan-out Example`, `Fan-out Rollback Example`, `Don't Roll Back on Fail Example`, and `Rollback Fail Example`, and each page SHALL display its sections in order: `Interactive Simulator` first, followed by `TypeScript Code`, followed by `GitHub Example`.

#### Scenario: Navigating to an example page
- **WHEN** a user selects any of the six pages under `Examples`
- **THEN** the page renders the scenario explanation, followed in order by the inline `Interactive Simulator` (with Run and Reset controls, status table, execution log, and live `$GITHUB_STEP_SUMMARY` Markdown preview), the `TypeScript Code` snippet, and the `GitHub Example` captures section

### Requirement: Wiki example pages include tabbed Before and After GitHub Actions captures
Each of the six pages under `Examples` in `docs/index.html` SHALL include a `GitHub Example` section displaying a tabbed `Before (Multi-Job)` and `After (saga-ci)` comparison with the corresponding PNG capture, direct links to both GitHub Actions runs in Before-then-After order, and click-to-zoom lightbox inspection.

#### Scenario: Switching between Before and After captures on an example page
- **WHEN** a user opens any of the six example pages (`Happy Example`, `Rollback Example`, `Fan-out Example`, `Fan-out Rollback Example`, `Don't Roll Back on Fail Example`, or `Rollback Fail Example`)
- **THEN** the page displays a `GitHub Example` section (after `Interactive Simulator` and `TypeScript Code`) with `Before (Multi-Job)` and `After (saga-ci)` tabs and both GitHub Actions run URLs
- **AND** selecting a tab switches the displayed screenshot and active run metadata between the multi-job Before capture and the single-job `saga-ci` After capture

#### Scenario: Inspecting a screenshot in the lightbox modal
- **WHEN** a user clicks the screenshot preview image in the `GitHub Example` section
- **THEN** a full-screen lightbox overlay opens showing the high-resolution capture with its caption and run link
- **AND** clicking the close control, backdrop, or pressing `Escape` closes the lightbox
