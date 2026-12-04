# docs-wiki Specification

## Purpose

Defines the navigation layout, paired code-and-simulator example pages, and accurate browser workflow simulation behavior for the `saga-ci` documentation wiki.

## Requirements

### Requirement: Wiki navigation organizes Introduction, Examples, Implement Guide, and Reference & Tools
The documentation wiki sidebar SHALL present groups in the order `Introduction`, `Examples`, `Implement Guide`, and `Reference & Tools`, without an `Interactive Simulator` page or a `Publishing & GitHub Pages` page.

#### Scenario: Viewing the restructured sidebar and guide section
- **WHEN** a user opens the documentation wiki
- **THEN** `Examples` appears directly before `Implement Guide` in the sidebar navigation
- **AND** `Implement Guide` replaces the previous `User Guide` group label
- **AND** neither `Interactive Simulator` nor `Publishing & GitHub Pages` appears in navigation or search results

### Requirement: Six dedicated example pages pair TypeScript code with an inline interactive simulator
The `Examples` section SHALL contain six pages in order: `Happy Example`, `Rollback Example`, `Fan-out Example`, `Fan-out Rollback Example`, `Don't Roll Back on Fail Example`, and `Rollback Fail Example`, and each page SHALL display its sections in order: `Interactive Simulator` first, followed by `TypeScript Code`, followed by `GitHub Example`.

#### Scenario: Navigating to an example page
- **WHEN** a user selects any of the six pages under `Examples`
- **THEN** the page renders the scenario explanation, followed in order by the inline `Interactive Simulator` (with Run and Reset controls, status table, execution log, and live `$GITHUB_STEP_SUMMARY` Markdown preview), the `TypeScript Code` snippet, and the `GitHub Example` captures section

### Requirement: Fan-out and Fan-out Rollback examples model concurrent branches between sequential steps
Both `Fan-out Example` and `Fan-out Rollback Example` SHALL represent the topology `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` where step `1` completes before the parallel fork begins, the two `(2.1 --> 2.2)` branch chains execute concurrently while preserving `2.1 -> 2.2` ordering inside each branch, and step `3` executes only after both parallel branches succeed.

#### Scenario: Fan-out Example runs branches concurrently and reaches step 3
- **WHEN** the user runs the simulator on `Fan-out Example`
- **THEN** step `1` finishes `SUCCESS` before the parallel fork starts
- **AND** both `2.1` steps enter `RUNNING` concurrently, each branch advances sequentially from `2.1` to `2.2`, and step `3` starts only after both `2.2` steps succeed

#### Scenario: Fan-out Rollback Example fails at step 3 and compensates both branches plus step 1
- **WHEN** the user runs the simulator on `Fan-out Rollback Example`
- **THEN** step `1` and both parallel `(2.1 --> 2.2)` branches complete with `Do = SUCCESS`
- **AND** step `3` starts after both branches succeed and finishes with `Do = FAILED`, evaluating `shouldUndo(context, snapshot)` which returns `false` (`Undo = SKIPPED`) when no partial mutation requires compensation
- **AND** rollback compensates both `(2.2 -> 2.1)` branches and step `1` in reverse order, marking each item whose `shouldUndo` returns `true` as `REVERTED`

### Requirement: Simulator rollback eligibility matches CiWorkFlow and GroupCommand semantics
The browser simulator SHALL mirror `saga-ci` compensation rules: `PENDING`, `SKIPPED`, and `SHIELDED` items are excluded from `shouldUndo`; eligible `SUCCESS` and `FAILED` items evaluate `shouldUndo(context, snapshot)`, marking `Undo = SKIPPED` on `false` or running `undo()` on `true`; `undo()` failures mark `FAILED` and continue unwinding; and `continueOnError: true` skips rollback.

#### Scenario: Top-level plain step failure skips undo on itself
- **WHEN** a top-level plain step fails in `Rollback Example` or `Rollback Fail Example` with `shouldUndo` returning `false`
- **THEN** the failed top-level step records `Do = FAILED` and `Undo = SKIPPED` while earlier eligible `SUCCESS` steps are undone in reverse order

#### Scenario: Best-effort undo failure continues unwinding earlier steps
- **WHEN** the user runs `Rollback Fail Example` and an intermediate step throws during `undo()`
- **THEN** that step records `Undo = FAILED` and appears in the `> [!CAUTION]` failure details with phase `Rollback`, while earlier reversible steps still execute `undo()` and become `REVERTED`

#### Scenario: Don't Roll Back on Fail runs all steps without undo
- **WHEN** the user runs `Don't Roll Back on Fail Example` (`continueOnError: true`)
- **THEN** steps after a failed step still execute forward, zero `undo()` operations run, and the status label finishes with `FAILED (NO ROLLBACK)`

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
- **AND** the top MIT badge (`LICENSE` link) and `Documentation Wiki & Live Simulator` link remain intact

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

### Requirement: Inline simulator stacks execution log above step summary preview
The inline interactive simulator in `docs/index.html` SHALL stack the `Execution & Rollback Log` pane vertically above the `GITHUB_STEP_SUMMARY` Markdown preview pane so the aligned status table renders at full simulator width.

#### Scenario: Viewing log and summary layout on desktop and mobile
- **WHEN** a user views the inline simulator on any example page
- **THEN** `Execution & Rollback Log` renders directly above `GITHUB_STEP_SUMMARY` in a single-column vertical stack rather than side-by-side columns

### Requirement: README includes a final Before and After GitHub Actions runs section
`README.md` SHALL include a `Real GitHub Actions Demos (Before vs After)` section as its last section, listing all six scenarios with direct links to the Before (multi-job) and After (`saga-ci`) GitHub Actions runs and screenshots.

#### Scenario: Reading the final section of README
- **WHEN** a reader scrolls to the end of `README.md`
- **THEN** the final section presents the six Before/After demo pairs with links to the Before run, After run, and `docs/assets/` screenshots in Before-then-After order

### Requirement: README surfaces inline install command and omits redundant sections and dividers
`README.md` SHALL display `**Install:** \`npm install saga-ci\`` directly beneath the `**Documentation Wiki & Live Simulator:**` link in the intro header, SHALL omit dedicated `## Installation`, `## Documentation`, and `## License` sections, and SHALL NOT use `---` horizontal rule dividers between sections.

#### Scenario: Inspecting compact README header and section structure
- **WHEN** a reader opens `README.md`
- **THEN** `**Install:** \`npm install saga-ci\`` appears directly under `**Documentation Wiki & Live Simulator:** [https://thisispennyleung.github.io/saga-ci/](https://thisispennyleung.github.io/saga-ci/)`
- **AND** no `## Installation`, `## Documentation`, or `## License` headings appear in `README.md`
- **AND** no standalone `---` horizontal rule dividers appear between sections

### Requirement: Wiki inline code uses semantic status and token coloring
Inline `<code>` elements inside documentation wiki articles (`docs/index.html`, excluding fenced `<pre>` blocks) SHALL apply semantic status colors for workflow status tokens and subtle syntax-token colors for API methods, types, booleans, and configuration options across both light and dark themes.

#### Scenario: Viewing status tokens in prose and Status Transitions
- **WHEN** a user views pages containing status `<code>` tokens such as `SUCCESS`, `FAILED`, `SKIPPED`, `RUNNING`, `PENDING`, `REVERTED`, `SHIELDED`, or `N/A`
- **THEN** each status `<code>` element renders with its corresponding semantic status tint and text color matching the simulator badge palette in both light and dark themes

#### Scenario: Viewing API method, type, and option tokens inline
- **WHEN** a user reads inline `<code>` elements referencing API methods (such as `takeSnapshot()`, `shouldDo()`, `do()`, `shouldUndo()`, `undo()`, `run()`), types (`CiWorkFlow`, `GroupCommand`, `Command`, `WorkflowContext`, `DoStatus`, `UndoStatus`), or booleans/options (`true`, `false`, `continueOnError`, `maxConcurrency`)
- **THEN** those inline `<code>` elements display subtle theme-aware syntax colors while fenced `<pre>` blocks and headings remain properly styled

### Requirement: API Reference CiWorkFlow signatures use TypeScript syntax highlighting
The `Signature` column of the `CiWorkFlow` table on the `API Reference` page (`#api` in `docs/index.html`) SHALL render each method signature `<code>` cell with TypeScript syntax highlighting.

#### Scenario: Inspecting CiWorkFlow method signatures on API Reference
- **WHEN** a user navigates to the `API Reference` page (`#api`) and views the `CiWorkFlow` table
- **THEN** every `<code>` element in the `Signature` column reflects the updated `Command`-based signatures (without `hasUndo`) and displays TypeScript token colors for keywords, types, methods, parameters, and defaults in both light and dark themes

### Requirement: Wiki documentation and TypeScript code snippets reflect Command, snapshot, and WorkflowContext
`docs/index.html` (`Commands & Lifecycle`, `Groups & Parallel Forks`, `API Reference`, and the `TypeScript Code` snippets on all six example pages) and `README.md` SHALL document and demonstrate subclassing `Command<TData, TSnapshot>`, implementing all five `(context, snapshot)` lifecycle methods, passing `WorkflowContext<TData>`, and using `DoStatus` and `UndoStatus` enum objects without `ICommand` or `hasUndo`.

#### Scenario: Reading Commands & Lifecycle and Example TypeScript snippets
- **WHEN** a user visits `Commands & Lifecycle` (`#commands`) or views the `TypeScript Code` section of any of the six example pages
- **THEN** the documentation and code snippets use `extends Command`, show `takeSnapshot`, `shouldDo`, `do`, `shouldUndo`, and `undo` with `(context, snapshot)` parameters, and omit `ICommand` and `hasUndo`
