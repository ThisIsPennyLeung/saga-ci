## REMOVED Requirements

### Requirement: Fan-out example models concurrent branches between sequential steps
**Reason**: `Fan-out Rollback Example` now fails at step `3` after both parallel branches succeed rather than failing mid-fork at `2.2`, replacing the sibling-settlement failure scenario.
**Migration**: Replaced by `Fan-out and Fan-out Rollback examples model concurrent branches between sequential steps`.

## ADDED Requirements

### Requirement: Fan-out and Fan-out Rollback examples model concurrent branches between sequential steps
Both `Fan-out Example` and `Fan-out Rollback Example` SHALL represent the topology `1 --> (2.1-->2.2, 2.1-->2.2) --> 3` where step `1` completes before the parallel fork begins, the two `(2.1 --> 2.2)` branch chains execute concurrently while preserving `2.1 -> 2.2` ordering inside each branch, and step `3` executes only after both parallel branches succeed.

#### Scenario: Fan-out Example runs branches concurrently and reaches step 3
- **WHEN** the user runs the simulator on `Fan-out Example`
- **THEN** step `1` finishes `SUCCESS` before the parallel fork starts
- **AND** both `2.1` steps enter `RUNNING` concurrently, each branch advances sequentially from `2.1` to `2.2`, and step `3` starts only after both `2.2` steps succeed

#### Scenario: Fan-out Rollback Example fails at step 3 and compensates both branches plus step 1
- **WHEN** the user runs the simulator on `Fan-out Rollback Example`
- **THEN** step `1` and both parallel `(2.1 --> 2.2)` branches complete with `Do = SUCCESS`
- **AND** step `3` starts after both branches succeed and finishes with `Do = FAILED` and `Undo = -` (because plain top-level failed steps are not passed to `undo()`)
- **AND** rollback compensates both `(2.2 -> 2.1)` branches and step `1` in reverse order, marking each reversible completed item `REVERTED`
