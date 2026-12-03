# Proposal

## Why

In the documentation wiki (`docs/index.html`), fenced `<pre class="code">` blocks and simulator status badges already use rich light/dark semantic colors, whereas inline `<code>` elements across prose, lists, and tables—including the `Signature` column of `API Reference > CiWorkFlow` and status tokens like `SUCCESS`, `FAILED`, `SKIPPED`, `RUNNING`, and `REVERTED`—all render in flat monochrome gray. Adding semantic status colors, subtle API/token colors, and TypeScript syntax highlighting to the `CiWorkFlow` signature cells makes the wiki easier to scan and visually consistent with the code blocks and simulator.

## What Changes

- **Semantic inline status `<code>` colors (`docs/index.html`):** Style inline status `<code>` tokens (`PENDING`, `RUNNING`, `SUCCESS`, `FAILED`, `SKIPPED`, `REVERTED`, `SHIELDED`, `N/A`, `Undo: FAILED`, `Undo = -`, `Undo: -`) using the wiki's existing light/dark semantic palette (`--green`/`--green-soft`, `--red`/`--red-soft`, `--purple`/`--purple-soft`, `--amber`/`--amber-soft`, `--slate`/`--slate-soft`, `--accent`/`--accent-soft`).
- **API & code token inline `<code>` colors (`docs/index.html`):** Style inline API/config `<code>` tokens (methods like `do()`, `undo()`, `shouldDo()`, `run()`, `registerParallel()`; types/classes like `CiWorkFlow`, `GroupCommand`, `ParallelGroupCommand`, `ICommand<...>`, `StepStatus`, `UndoStatus`; booleans/options/env vars like `true`, `false`, `continueOnError`, `maxConcurrency`, `hasUndo`, `$GITHUB_STEP_SUMMARY`) with subtle theme-aware colors matching `--tok-*` CSS variables, while keeping neutral/generic filenames or plain literals readable.
- **TypeScript syntax highlighting for `API Reference > CiWorkFlow > Signature` (`docs/index.html`):** Render the `Signature` column `<code>` cells in the `CiWorkFlow` API table with `highlightTs(...)` syntax highlighting (matching the highlighted TypeScript blocks for `GroupCommand` and `IWorkflowBuilder<TContext>` below it).
- **Update `docs-wiki` specification (`openspec/specs/docs-wiki/spec.md`):** Add a requirement covering semantic inline `<code>` coloring and TypeScript syntax highlighting for `API Reference > CiWorkFlow` signatures across light and dark themes.

## Capabilities

### New Capabilities
<!-- None -->

### Modified Capabilities
- `docs-wiki`: Add semantic status coloring and API/token coloring for inline `<code>` elements plus TypeScript syntax highlighting for `API Reference > CiWorkFlow` signature cells across light and dark themes.

## Impact

- **Documentation Wiki (`docs/index.html`):** CSS rules for colored inline `<code>` variants (light + dark mode), a small helper/renderer for inline TypeScript signatures in `API Reference > CiWorkFlow`, and an inline-`<code>` classifier/decorator in `renderPage()` that leaves `<pre>` code blocks untouched.
- **Specifications (`openspec/specs/docs-wiki/spec.md`):** Adds one requirement and scenarios for inline `<code>` and `CiWorkFlow` signature coloring.
- **README & Source Code:** No changes to `README.md`, TypeScript library code, tests, or demo workflows.
