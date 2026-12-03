# Tasks

## 1. Update README.md

- [x] 1.1 Add a `## Background` section to `README.md` (between the intro/wiki link and `## Installation`) explaining why native multi-job GitHub Actions workflows are slow and awkward for parallel fan-outs, conditional skips, and reverse-order rollbacks, and how `saga-ci` runs all of them in a single job; verify by inspecting `README.md` for clear consumer-focused motivation and valid Markdown formatting.
- [x] 1.2 Remove the `## Development` and `## Releasing to npm` sections from `README.md` while keeping `## Documentation` (with no `#simulator` links) and `## License` intact; verify via grep/inspection that neither removed heading remains and all `## Documentation` links still match anchors in `docs/index.html`.

## 2. Update Documentation Wiki (`docs/index.html`)

- [x] 2.1 Add a `Background` section to the `#overview` page in `docs/index.html` (using existing wiki styles such as `table.wiki-table` and/or `.callout`) contrasting multi-job GitHub Actions YAML orchestration with single-job `saga-ci` execution (parallelism, conditional skips, rollback, and `$GITHUB_STEP_SUMMARY` reporting), and verify the HTML/JS template in `docs/index.html` parses cleanly with no syntax errors (`node --check` or script extraction check) and preserves all existing `#overview` sections and navigation.

## 3. Consistency Verification

- [x] 3.1 Run `npm test` and `npm run typecheck` (or validate `docs/index.html` rendering/links and `openspec validate readme-cleanup-and-background`) to confirm nothing in the repository regressed and all OpenSpec requirements for `docs-wiki` are satisfied.
