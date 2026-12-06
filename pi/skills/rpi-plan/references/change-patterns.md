# Change patterns for existing code

## For humans: what this is

Most changes to a large existing codebase are one of a handful of shapes that experienced
engineers have named. Picking the right shape decides the phases of a plan: what lands
first, how long old and new code live side by side, and how every phase keeps the build
green and the behavior safe. The planner names the pattern in the plan's **Approach**; the
plan reviewer checks that the phases really follow it.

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

```mermaid
flowchart LR
    E["expand: add new API / column / field; old keeps working"] --> M["migrate: move callers (in shards when many)"]
    M --> V{"old form still used?"}
    V -->|yes| M
    V -->|no| C["contract: delete the old form"]
```

- **Phases:** 1 expand (+ tests for the new form), 2 migrate (one WP per area/shard),
  3 contract (only after a search for the old form returns nothing).
- **Checks:** every phase builds and passes tests; the contract phase includes the search
  command that proves zero remaining uses.
- **Libraries with external users:** the contract step becomes a deprecation (attribute,
  warning, changelog) and the removal a later major version.

## Branch by abstraction

Replace a component without a long-lived branch: put an abstraction in front of it,
move callers to the abstraction, build the replacement behind it, switch, delete the old one.

```mermaid
flowchart LR
    A["introduce an interface over the old component"] --> B["callers use the interface"]
    B --> N["build the new implementation behind it (tested on its own)"]
    N --> S["switch (config / flag), compare"]
    S --> R["remove the old implementation (and maybe the interface)"]
```

- **Phases:** abstraction; callers; new implementation; switch; removal.
- **Checks:** both implementations pass the same test suite (shared tests against the interface).

## Strangler fig

Grow the new system around the old one and route functionality to it slice by slice, until
the old one handles nothing and can be removed. For rewrites too large for one plan.

```mermaid
flowchart LR
    R["router / facade in front of the old system"] --> S1["slice 1 served by the new code"]
    S1 --> S2["slice 2 ..."]
    S2 --> X["old system serves nothing -> remove"]
```

- **Phases:** facade; one phase (or one RPI run) per slice; retirement.
- **Checks:** per slice, the same inputs give the same outputs through old and new paths
  (characterization tests or a comparison run).

## Feature flag

New behavior lands switched off, is turned on (for tests, a subset, everyone), and the flag
and the old path are removed once it has proven itself.

```mermaid
flowchart LR
    F["new path behind a flag, default off"] --> T["tests for both flag states"]
    T --> O["turn on"]
    O --> C["remove flag + old path"]
```

- **Phases:** flagged implementation (+ tests for both states); enable; cleanup.
- **Checks:** both states are tested until cleanup; the cleanup phase is in the plan, not
  "later".

## Characterization first

When the change touches behavior no test covers, pin what the code does today before
changing it ([characterization-tests](../../characterization-tests/SKILL.md)).

```mermaid
flowchart LR
    P["phase 0: characterization tests pass on today's code"] --> C["change"]
    C --> D{"recorded output changed?"}
    D -->|"intended by the plan"| U["update it, with the reason"]
    D -->|not intended| F["fix the regression"]
```

## Leaves first (Mikado)

When prerequisites are hidden, discover them by trying ([mikado-probe](../../mikado-probe/SKILL.md)), then
implement the graph from the leaves up; every phase is a leaf whose prerequisites are done.

```mermaid
flowchart BT
    L1["leaf 1"] --> P1["prerequisite"]
    L2["leaf 2"] --> P1
    P1 --> G(["goal"])
    L3["leaf 3"] --> G
```

- **Phases:** one per leaf (or a group of independent leaves as parallel WPs), then their
  parents, the goal last.

## Sharded large-scale change

The same mechanical edit at many call sites ([large-scale-change](../../large-scale-change/SKILL.md)): a codemod does
the edit, the files are split into shards that are built, tested and committed separately -
in parallel, because their `owns` are disjoint.

```mermaid
flowchart LR
    C["codemod + dry run"] --> E["expand"]
    E --> S1["shard 1"] & S2["shard 2"] & S3["shard n"]
    S1 & S2 & S3 --> K["contract when zero matches remain"]
```
