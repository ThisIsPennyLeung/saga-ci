# Design

## Context

`docs/index.html` already defines light and dark CSS custom properties (`--green`, `--green-soft`, `--red`, `--red-soft`, `--amber`, `--amber-soft`, `--purple`, `--purple-soft`, `--slate`, `--slate-soft`, `--accent`, `--accent-soft`, and `--tok-kw`, `--tok-type`, `--tok-fn`, `--tok-prop`, `--tok-num`, `--tok-str`) alongside `highlightTs(code)` for fenced `<pre class="code">` blocks. See `proposal.md` for motivation.

## Goals / Non-Goals

**Goals:**
- Give inline status `<code>` chips semantic status colors matching `.badge-*` in both light and dark themes.
- Give inline API method, class/type, boolean, and configuration `<code>` chips subtle syntax-token colors using `--tok-*` variables.
- Highlight the 10 `Signature` `<code>` cells in `API Reference > CiWorkFlow` using the existing `highlightTs()` tokenizer.

**Non-Goals:**
- Changing syntax highlighting rules for fenced `<pre class="code">` blocks, simulator badges, or `README.md`.
- Adding external CSS or syntax-highlighting dependencies (keep `docs/index.html` self-contained).

## Decisions

1. **Reuse `highlightTs()` via an `inlineTs(sig)` helper for `API Reference > CiWorkFlow > Signature`:**
   - Wrap each signature in `<code class="code-ts">${highlightTs(sig)}</code>` instead of duplicating tokenization logic or hardcoding `<span class="tok-*">` markup across 10 table rows.
   - Alternative considered: hand-writing `<span>` tags per signature cell — rejected as noisy and error-prone.
2. **Post-render inline `<code>` classifier (`decorateInlineCode()`) inside `renderPage()`:**
   - Query `#article code` excluding `pre code`, `h1 code`, `h2 code`, `h3 code`, and `.code-ts` so fenced blocks, heading titles, and pre-highlighted TypeScript signatures are never double-processed.
   - Classify trimmed `textContent` against exact status tokens (`SUCCESS`, `FAILED` / `Undo: FAILED`, `SKIPPED`, `RUNNING`, `PENDING`, `REVERTED`, `SHIELDED`, `N/A` / `Undo = -` / `Undo: -` / `-`) and API/code categories (method calls ending in `)`, PascalCase types/classes such as `CiWorkFlow`/`GroupCommand`/`ICommand...`, booleans/numbers/options/env vars such as `true`/`false`/`continueOnError`/`maxConcurrency`/`hasUndo`/`GITHUB_STEP_SUMMARY`).
   - Alternative considered: manually adding `class="..."` to ~80+ `<code>` tags across all `PAGES` templates — rejected because it clutters every template string and risks drift if new prose `<code>` tags are added later.
3. **Theme-safe CSS classes (`code.code-st-*`, `code.code-fn`, `code.code-type`, `code.code-kw`, `code.code-prop`):**
   - Use existing CSS custom properties (`--green`, `--green-soft`, etc. and `--tok-*`) with subtle tinted borders/backgrounds for status chips and clean text colors (preserving `--bg-code` background) for API/token chips so both `[data-theme="light"]` and `[data-theme="dark"]` maintain strong contrast.

## Risks / Trade-offs

- [Unclassified generic inline `<code>` such as filenames (`deploy.ts`) or step numbers (`1`, `2.1`)] → Keep neutral default `code` styling for anything outside status/API categories so coloring stays intentional rather than rainbow noise.
- [`highlightTs()` parameter highlighting inside signatures like `options?: CiWorkFlowOptions`] → Verify `highlightTs()` handles `?` before `:` or adjust the regex/CSS only if needed without breaking existing `<pre>` TypeScript blocks.
