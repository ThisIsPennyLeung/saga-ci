## ADDED Requirements

### Requirement: Wiki inline code uses semantic status and token coloring
Inline `<code>` elements inside documentation wiki articles (`docs/index.html`, excluding fenced `<pre>` blocks) SHALL apply semantic status colors for workflow status tokens and subtle syntax-token colors for API methods, types, booleans, and configuration options across both light and dark themes.

#### Scenario: Viewing status tokens in prose and Status Transitions
- **WHEN** a user views pages containing status `<code>` tokens such as `SUCCESS`, `FAILED`, `SKIPPED`, `RUNNING`, `PENDING`, `REVERTED`, `SHIELDED`, or `N/A`
- **THEN** each status `<code>` element renders with its corresponding semantic status tint and text color matching the simulator badge palette in both light and dark themes

#### Scenario: Viewing API method, type, and option tokens inline
- **WHEN** a user reads inline `<code>` elements referencing API methods (such as `do()`, `undo()`, `shouldDo()`, `run()`), types (`CiWorkFlow`, `GroupCommand`, `ICommand`), or booleans/options (`true`, `false`, `continueOnError`, `maxConcurrency`)
- **THEN** those inline `<code>` elements display subtle theme-aware syntax colors while fenced `<pre>` blocks and headings remain properly styled

### Requirement: API Reference CiWorkFlow signatures use TypeScript syntax highlighting
The `Signature` column of the `CiWorkFlow` table on the `API Reference` page (`#api` in `docs/index.html`) SHALL render each method signature `<code>` cell with TypeScript syntax highlighting.

#### Scenario: Inspecting CiWorkFlow method signatures on API Reference
- **WHEN** a user navigates to the `API Reference` page (`#api`) and views the `CiWorkFlow` table
- **THEN** every `<code>` element in the `Signature` column displays TypeScript token colors for keywords, types, methods, parameters, and defaults in both light and dark themes
