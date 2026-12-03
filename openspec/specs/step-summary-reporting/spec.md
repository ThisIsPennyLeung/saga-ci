# step-summary-reporting Specification

## Purpose

Defines workflow leaf flattening, step numbering and label inheritance, aligned Markdown status table and failure callout rendering, and `$GITHUB_STEP_SUMMARY` synchronization in `CiWorkFlow`.

## Requirements

### Requirement: Nested groups flatten into renderable leaf rows
`CiWorkFlow.renderMarkdownTable()` and `CiWorkFlow.renderErrorsMarkdown()` SHALL flatten each plain top-level step as one leaf and recursively flatten non-empty `GroupCommand` items into their leaf items, rendering an empty nested `GroupCommand` as its own leaf.

#### Scenario: Parallel fork of nested chains renders one row per leaf command
- **WHEN** a workflow contains a top-level parallel group whose items are sequential `GroupCommand` chains
- **THEN** the rendered table contains one row per leaf command and omits container group rows

### Requirement: Leaf step numbers and module labels follow ancestor inheritance rules
When flattening group items, a leaf's displayed `Step` SHALL use (1) its own `subStep` (`displaySubStep`), else (2) its nearest ancestor's `subStep`, else (3) its positional `<parent>.<index+1>` number; its displayed `Name` SHALL prefix `[<label>] ` using its own `label` or its nearest ancestor `label` when present.

#### Scenario: Explicit subStep overrides positional numbering and inherits downward
- **WHEN** an outer group item sets `subStep: '4.1'` and a nested child group overrides `subStep: '4.2'`
- **THEN** unlabelled leaves under the outer item display `'4.1'`, leaves under the inner override display `'4.2'`, and `renderErrorsMarkdown()` uses those displayed step labels

#### Scenario: Positional numbering and label inheritance apply when subStep is omitted
- **WHEN** step 2 is a parallel group containing a sequential chain without `subStep` and with `label: 'auth'` on its items
- **THEN** the chain's leaves render as steps `2.1.1` and `2.1.2` with `[auth] ` prefixed to their names

### Requirement: renderMarkdownTable outputs a space-padded GitHub Flavored Markdown table
`CiWorkFlow.renderMarkdownTable()` SHALL emit `### Deployment Workflow Status Table` followed by a blank line, a 4-column GFM table (`Step`, `Name`, `Do`, `Undo`) with left-aligned dividers (`:---`), minimum column widths of 4, 39, 7, and 8 expanded to fit longer values, and a trailing blank line.

#### Scenario: Table columns expand cleanly while honoring minimum baseline widths
- **WHEN** all step names are shorter than 39 characters
- **THEN** the `Step`, `Name`, `Do`, and `Undo` columns are padded to widths 4, 39, 7, and 8 respectively

### Requirement: renderErrorsMarkdown formats per-leaf CAUTION callouts with execution or rollback phase
When any flattened leaf has an `error`, `CiWorkFlow.renderMarkdownTable()` SHALL append `renderErrorsMarkdown()`, which emits `### ❌ Deployment Failure Details` followed by one `> [!CAUTION]` block per errored leaf containing `> **Step <step> (<name>) - <Execution|Rollback> Failed**` (`Rollback` when `undoStatus === 'FAILED'`, else `Execution`) and a fenced `text` block of `error.stack || error.message`.

#### Scenario: Only errored leaf produces a failure callout
- **WHEN** step 2.2.2 fails during execution and sibling branches are cleanly reverted
- **THEN** `renderErrorsMarkdown()` emits exactly one `> [!CAUTION]` block for `Step 2.2.2` labeled `Execution Failed` and omits reverted siblings

### Requirement: print and writeStepSummary synchronize stdout and GITHUB_STEP_SUMMARY
`CiWorkFlow.print()` SHALL log `renderMarkdownTable()` to `console.log` and call `writeStepSummary()`, which SHALL write the rendered Markdown to `process.env.GITHUB_STEP_SUMMARY` when set (acting as a no-op when unset and catching write errors with a warning log); `CiWorkFlow` SHALL call `print()` on every step and group-item state transition during `run()`.

#### Scenario: Summary file matches rendered Markdown table when GITHUB_STEP_SUMMARY is set
- **WHEN** `GITHUB_STEP_SUMMARY` points to a writable file path and `workflow.run()` executes
- **THEN** the file on disk equals `workflow.renderMarkdownTable()` after completion

#### Scenario: Unset GITHUB_STEP_SUMMARY performs no file write
- **WHEN** `GITHUB_STEP_SUMMARY` is unset and `writeStepSummary()` or `run()` runs
- **THEN** `CiWorkFlow` completes without attempting to write a summary file
