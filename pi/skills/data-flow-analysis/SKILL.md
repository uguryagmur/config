---
name: data-flow-analysis
description: Use when asked how data moves through a codebase, where a value comes from or goes, or to visualize a pipeline or call chain - produces a verified report with Mermaid diagrams.
---

# Data-flow analysis

Trace one piece of data; deliver a verified report with diagrams.

## 1. Frame the trace

Subject and type, entry/end, question (origin, destination, consumers, path/bug, copies, thread safety). Ask only if ambiguous; else state it. Trace forward from sources, backward from sinks, until they meet.

## 2. Trace every hop (verify in code - never guess)

One row per hop (table in [references/report-template.md](references/report-template.md)): function, `path:line`, passed via (argument, return, member, global/static, closure, callback, event/queue, IPC/network, file/DB), **shape in -> shape out** (type, fields, units, encoding, nullability; GPU host/device), transformation, path condition, side effects, error path. **Every hop needs `path:line`**; mark inferred claims.

**Alternatives are the point** - check:
- `if`/`switch`, early returns, error paths; feature flags/config; `#ifdef`/build flags/platform
- virtual dispatch/interfaces (all implementations + selection); function pointers, callbacks, registries
- templates/overloads (chosen instantiation/overload); async/threads/queues; retries/fallbacks/caches
- C++ ownership/lifetime, value/`const&`/pointer/move per hand-off (dangling, UAF, copies)

Mark the main path and each alternative's condition.

## 3. Split large flows across subagents

Split by path or module boundary; run `data-flow-tracer`s in parallel (one `subagent` call). Each owns its hop-table file: `owns: ["<dir>/segment-<n>.md"]`; read-only otherwise. Brief: subject, segment start/end, hop-table format. Merge: segment ends meet, resolve conflicts from code, fill gaps.

## 4. Draw (read [references/diagrams.md](references/diagrams.md) first)

Always:
1. **Data-flow overview** - `flowchart TD`, subgraph per module/layer/process/thread, shapes by role (source/transform/decision/store/sink), edges label shape passed, dotted edges = alternatives + conditions.
2. **Call stack** - `sequenceDiagram`, `alt`/`opt`/`loop`/`par` for alternatives, `Note` for shape changes.
3. **Shape evolution** - `classDiagram`, one class per shape, arrows labeled by the transforming function.
Optional: `stateDiagram-v2` (lifecycle), `erDiagram` (persisted data), an extra flowchart per complex alternative.
Diagrams must match the hop table (names, order). >~40 nodes -> split by layer or path.

## 5. Validate and deliver

Write report from [references/report-template.md](references/report-template.md) to `thoughts/dataflow/YYYY-MM-DD-<subject>.md` (or where the user asks).
- `node <skill dir>/scripts/check-mermaid.mjs <report.md>` validates diagrams (`--show` renders); fix all it reports.
- `node <skill dir>/scripts/mermaid-html.mjs <report.md> --open`: zoomable browser view.
- Chat: summary, main path (`a() -> b() -> c()`), key diagram inline, risks, report path.

## Quality bar

- Every hop has `path:line` evidence; inferred claims marked with confidence.
- Name losses, duplicates, unexpected mutation, use-after-free, races, truncation, mis-conversion (units, encoding, signedness, precision).
- List what is not static (reflection, dynamic loading, runtime config) and how to confirm it (log, breakpoint, test).
