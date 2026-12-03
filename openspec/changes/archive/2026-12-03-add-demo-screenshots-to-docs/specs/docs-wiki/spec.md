## ADDED Requirements

### Requirement: Wiki example pages include tabbed Before and After GitHub Actions captures
Each of the six pages under `Examples` in `docs/index.html` SHALL include a `Real GitHub Actions Runs` section displaying a tabbed `Before (Multi-Job)` and `After (saga-ci)` comparison with the corresponding PNG capture, direct links to both GitHub Actions runs in Before-then-After order, and click-to-zoom lightbox inspection.

#### Scenario: Switching between Before and After captures on an example page
- **WHEN** a user opens any of the six example pages (`Happy Example`, `Rollback Example`, `Fan-out Example`, `Fan-out Rollback Example`, `Don't Roll Back on Fail Example`, or `Rollback Fail Example`)
- **THEN** the page displays a `Real GitHub Actions Runs` section with `Before (Multi-Job)` and `After (saga-ci)` tabs and both GitHub Actions run URLs
- **AND** selecting a tab switches the displayed screenshot and active run metadata between the multi-job Before capture and the single-job `saga-ci` After capture

#### Scenario: Inspecting a screenshot in the lightbox modal
- **WHEN** a user clicks the screenshot preview image in the `Real GitHub Actions Runs` section
- **THEN** a full-screen lightbox overlay opens showing the high-resolution capture with its caption and run link
- **AND** clicking the close control, backdrop, or pressing `Escape` closes the lightbox

### Requirement: Inline simulator stacks execution log above step summary preview
The inline interactive simulator in `docs/index.html` SHALL stack the `Execution & Rollback Log` pane vertically above the `GITHUB_STEP_SUMMARY` Markdown preview pane so the aligned status table renders at full simulator width.

#### Scenario: Viewing log and summary layout on desktop and mobile
- **WHEN** a user views the inline simulator on any example page
- **THEN** `Execution & Rollback Log` renders directly above `GITHUB_STEP_SUMMARY` in a single-column vertical stack rather than side-by-side columns

### Requirement: README includes a final Before and After GitHub Actions runs section
`README.md` SHALL include a `Real GitHub Actions Demos (Before vs After)` section as its last section, listing all six scenarios with direct links to the Before (multi-job) and After (`saga-ci`) GitHub Actions runs and screenshots while keeping `## Documentation` and `## License` intact.

#### Scenario: Reading the final section of README
- **WHEN** a reader scrolls to the end of `README.md`
- **THEN** the final section presents the six Before/After demo pairs with links to the Before run, After run, and `docs/assets/` screenshots in Before-then-After order
- **AND** existing `## Documentation` and `## License` sections remain present
