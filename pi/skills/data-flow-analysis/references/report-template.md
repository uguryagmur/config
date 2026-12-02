---
date: YYYY-MM-DD
git_commit: abc1234
subject: "<data being traced>"
question: "<what we want to know>"
---

# Data flow: <subject>

## Summary
3-6 lines: where the data comes from, the main path, where it ends, the most important alternative paths and risks.

**Main path:** `source -> a() -> b() -> c() -> sink`

## Scope
- Subject: <name, type at entry>
- Entry point(s): `path:line`
- End point(s): `path:line`
- Out of scope: ...

## Overview
```mermaid
flowchart TD
    %% data-flow overview - replace with the real flow (conventions: references/diagrams.md)
    src(["source"]) -->|"shape A"| fn["function()<br/>path:line"]
    fn -->|"shape B"| sink>"sink"]
```

## Main path (hop table)
| # | Function | Location | In (shape) | Out (shape) | Passed via | Transformation | Notes |
|---|---|---|---|---|---|---|---|
| 1 | `parseOrder` | `api/orders.ts:42` | `string` (JSON) | `Order` | argument | JSON parse + validate | throws `SchemaError` |

## Call stack
```mermaid
sequenceDiagram
    %% calls in order, alt/opt/loop for alternatives - replace
    participant A as Caller
    participant B as Callee
    A->>B: call(shape A)
    B-->>A: shape B
```

## Alternative paths
| Branches at | Condition | Path | Differences from main path |
|---|---|---|---|
| `api/orders.ts:57` | `total > limit` | `queueForReview()` -> review table | not priced; stored as ReviewTicket |

(One flowchart per important alternative if it is complex.)

## Shape evolution
```mermaid
classDiagram
    %% one class per shape, arrows labeled with the transforming function - replace
    class ShapeA {
        +field type
    }
    class ShapeB {
        +field type
    }
    ShapeA --> ShapeB : transform()
```

| Stage | Type | Fields that matter | Units / encoding | Ownership / lifetime |
|---|---|---|---|---|

## Lifecycle (optional)
```mermaid
stateDiagram-v2
    [*] --> Created
    Created --> Done : process()
    Done --> [*]
```

## Side effects and shared state
Writes, global/shared state, logging, metrics, caches, threads touching the data.

## Risks and invariants
- Where the data can be lost, duplicated, mutated unexpectedly, mis-converted, raced, used after free.
- Validation gaps; invariants the code relies on (and where they are enforced).

## Unresolved
What could not be determined statically and how to confirm it.

## Confidence
High / medium / low per section, with the reason.

## References
- `path:line` - what is there
