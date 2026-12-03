# Tasks

## 1. Streamline `README.md` Header and Sections

- [x] 1.1 Add `**Install:** \`npm install saga-ci\`` directly beneath `**Documentation Wiki & Live Simulator:** [https://thisispennyleung.github.io/saga-ci/](https://thisispennyleung.github.io/saga-ci/)` in `README.md` and remove the `## Installation` section; verify the intro displays both lines together with no `## Installation` heading.
- [x] 1.2 Remove the `## Documentation` and `## License` sections from `README.md` (preserving the top MIT badge linking to `LICENSE` and keeping `## Real GitHub Actions Demos (Before vs After)` as the final section); verify via `rg` that `## Documentation` and `## License` do not appear in `README.md`.
- [x] 1.3 Remove all standalone `---` horizontal rule dividers between sections in `README.md` and confirm clean blank-line spacing between consecutive sections via `rg -n '^---$' README.md` returning no matches.

## 2. Verification

- [x] 2.1 Run `npm test` and inspect `README.md` end-to-end to confirm all remaining sections (`Background`, `Quick Start`, `Key Features`, `GitHub Step Summary Output`, and `Real GitHub Actions Demos (Before vs After)`) render cleanly without broken links or `---` dividers.
