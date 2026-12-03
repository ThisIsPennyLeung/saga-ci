# Tasks

## 1. Inline Code CSS & API Signature Highlighting

- [x] 1.1 Add CSS classes in `docs/index.html` for semantic status inline `<code>` chips (`code.code-st-success`, `code.code-st-failed`, `code.code-st-skipped`, `code.code-st-running`, `code.code-st-pending`, `code.code-st-reverted`, `code.code-st-shielded`, `code.code-st-na`) and API/token inline `<code>` variants (`code.code-fn`, `code.code-type`, `code.code-kw`, `code.code-prop`, `code.code-ts`) using existing light and dark theme CSS variables; verify CSS selectors only target inline `<code>` and leave `<pre.code>` untouched.
- [x] 1.2 Add an `inlineTs(sig)` helper in `docs/index.html` using `highlightTs(...)` and update all 10 `Signature` column cells in the `API Reference > CiWorkFlow` table to render `<code class="code-ts">...</code>`; verify `highlightTs` handles optional parameters (`options?: ...`, `parallel?: ...`) cleanly without HTML escaping defects.

## 2. Post-Render Inline `<code>` Decorator & Verification

- [x] 2.1 Implement `decorateInlineCode()` in `docs/index.html` and invoke it in `renderPage()` to classify `#article code` elements (excluding `pre code`, `h1 code`, `h2 code`, `h3 code`, and `.code-ts`) into semantic status and API/token classes; verify `Status Transitions`, `Rollback & Error Handling`, and `Examples` pages receive expected status/API classes while headings and fenced blocks remain unaffected.
- [x] 2.2 Run `npm test` and execute a Node script check against `docs/index.html` verifying valid inline JavaScript syntax, `inlineTs` rendering on `#api`, and `decorateInlineCode()` coverage across status and API inline `<code>` tokens.
