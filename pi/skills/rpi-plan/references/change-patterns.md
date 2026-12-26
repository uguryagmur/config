# Change patterns for existing code

Picking the right pattern decides the phases of a plan: what lands first, how long old and new code coexist, and how every phase keeps the build green. Name it in the plan's **Approach**; the plan reviewer checks that the phases follow it.

| Pattern | Use when | Phases |
|---|---|---|
| [Expand / migrate / contract](#expand--migrate--contract) | an interface, signature, schema or format must change incompatibly | expand → migrate (sharded if large) → contract |
| [Branch by abstraction](#branch-by-abstraction) | a whole component / library must be replaced | abstraction → callers use it → new implementation → switch → remove old |
| [Strangler fig](#strangler-fig) | a big subsystem is rewritten piece by piece over a long time | route one slice → repeat → retire |
| [Feature flag](#feature-flag) | new behavior must ship dark, be compared, or be reversible without a revert | behind flag (off) → turn on → remove flag + old path |
| [Characterization first](#characterization-first) | behavior that is touched has no tests | pin behavior → change |
| [Leaves first](#leaves-first-mikado) | a refactor has hidden prerequisites | Mikado probe → leaf phases → parents → goal |
| [Sharded large-scale change](#sharded-large-scale-change) | the same mechanical edit at many call sites | codemod → expand → shards in parallel → contract |

Patterns combine: a library API change is typically *characterization first* + *expand /
migrate / contract* with a *sharded* migrate phase.

---

## Expand / migrate / contract

Also called *parallel change* (Martin Fowler). Never break callers in one step: first add
the new form next to the old one, then move every caller, then remove the old form.

- **Phases:** 1 expand (+ tests for the new form), 2 migrate (one WP per area/shard),
  3 contract (only after a search for the old form returns nothing).
- **Checks:** every phase builds and passes tests; the contract phase includes the search
  command that proves zero remaining uses.
- **Libraries with external users:** the contract step becomes a deprecation (attribute,
  warning, changelog) and the removal a later major version.

## Branch by abstraction

Replace a component without a long-lived branch: put an abstraction in front of it,
move callers to the abstraction, build the replacement behind it, switch, delete the old one.

- **Phases:** abstraction; callers; new implementation; switch; removal.
- **Checks:** both implementations pass the same test suite (shared tests against the interface).

## Strangler fig

Grow the new system around the old one and route functionality to it slice by slice, until
the old one handles nothing and can be removed. For rewrites too large for one plan.

- **Phases:** facade; one phase (or one RPI run) per slice; retirement.
- **Checks:** per slice, the same inputs give the same outputs through old and new paths
  (characterization tests or a comparison run).

## Feature flag

New behavior lands switched off, is turned on (for tests, a subset, everyone), and the flag
and the old path are removed once it has proven itself.

- **Phases:** flagged implementation (+ tests for both states); enable; cleanup.
- **Checks:** both states are tested until cleanup; the cleanup phase is in the plan, not
  "later".

## Characterization first

When the change touches behavior no test covers, pin what the code does today before
changing it ([characterization-tests](../../characterization-tests/SKILL.md)).

## Leaves first (Mikado)

When prerequisites are hidden, discover them by trying ([mikado-probe](../../mikado-probe/SKILL.md)), then
implement the graph from the leaves up; every phase is a leaf whose prerequisites are done.

- **Phases:** one per leaf (or a group of independent leaves as parallel WPs), then their
  parents, the goal last.

## Sharded large-scale change

The same mechanical edit at many call sites ([large-scale-change](../../large-scale-change/SKILL.md)): a codemod does
the edit, the files are split into shards that are built, tested and committed separately -
in parallel, because their `owns` are disjoint.
