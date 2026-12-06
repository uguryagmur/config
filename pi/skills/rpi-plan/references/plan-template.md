# Plan: <title>

## Overview
What we are building and why (3-5 lines). Links: task, research, decision.

## Current state
Key facts the plan relies on, each with `path:line`. Constraints discovered.

## Desired end state
Observable behavior after the plan is done, and how to verify it.

## Not doing
Explicitly out of scope.

## Impact and compatibility
- Public API / formats / config that change, and how (added, changed, deprecated, removed); semver consequence.
- Dependents affected (inside the repo: packages, bindings, examples; outside: known users) and how each is handled.
- Baseline test state this plan starts from (pre-existing failures: `research/01-baseline.md`).

## Traceability
Every requirement, compatibility boundary and constraint, where it is delivered and how it is proven (see the rpi-analyze skill).

| # | Requirement / constraint (source) | Phase / WP | Verification | Status |
|---|---|---|---|---|
| R1 | ... (task.md) | 1 / WP 1.1 | `command` or test name | planned |
| C1 | ... (baseline: constraint, or task.md: boundary) | all | ... | planned |

## Approach
**Pattern:** <expand / migrate / contract | branch by abstraction | strangler fig | feature flag | characterization first | leaves first | sharded large-scale change - see change-patterns.md>
The design and why; alternatives rejected and why. How the phases follow the pattern.

Phase numbering: the flow records every `## Phase` below, in this order, including Phase 0
(`rpi_config set_phases`). The flow's phase n is the n-th entry of that list, so a Phase 0
written here is flow phase 1.

---

## Phase 0: Pin current behavior (only when untested behavior is touched)
**Goal:** characterization tests for the behavior the change touches, passing on the unchanged code.
- **Owns:** `tests/characterization/` (or the project's test location)
- **Covers:** which entry points / callers from the impact map, which inputs
- **Verify:** the new tests pass at the base commit; run twice to rule out flakiness

---

## Phase 1: <descriptive name>
**Goal:** what this phase accomplishes.  **Depends on:** -

### WP 1.1: <name>
- **Owns:** `src/types/session.ts`, `include/session.h`
- **Change:** what to add/modify (be specific; code sketches where they remove ambiguity)
- **Contract:** signatures / data shapes other WPs rely on
- **Verify:** `make test-session` (fast, targeted; the full suite runs once per phase)
- **Callers handled:** references from the impact map this WP updates

### WP 1.2: <name>
- **Owns:** `src/store/`
- ...

### Success criteria
#### Automated
- [ ] Builds: `make`
- [ ] Unit tests: `make test`
- [ ] Type-check / lint: `...`
#### Manual
- [ ] Feature behaves as expected when ...

### Progress
(filled in during implementation: what was done, deviations, results)

---

## Phase 2: <name>
**Goal:** ...  **Depends on:** Phase 1
...

---

## Testing strategy
Unit, integration, manual steps; key edge cases.

## Risks and mitigations
| Risk | Likelihood | Mitigation |

## Migration / rollback
If applicable.

## References
- Research: `thoughts/research/...`
- Similar implementation: `path:line`
