---
name: data-flow-analysis
description: Use when asked how data moves through a codebase, where a value comes from or goes, or to visualize a pipeline or call chain - produces a verified report with Mermaid diagrams.
---

# Data-flow analysis

Trace one piece of data through the code and deliver a report whose every hop is backed by `path:line`.

## Trace

State the subject and its type, where the trace starts and ends, and the question it answers. Trace forward from the source and backward from the sink until they meet.

Record one row per hop in the table of [references/report-template.md](references/report-template.md): function, location, how the data is passed, **shape in → shape out** (type, fields, units, encoding, nullability, host/device), transformation, path condition, side effects, error path. Mark a hop you inferred but could not confirm.

The alternative paths are usually what the reader is missing. Look for:
- branches, early returns, error paths, retries, fallbacks and caches; feature flags, config, `#ifdef` and platform differences;
- every implementation behind virtual dispatch, interfaces, callbacks and registries, and what selects it; the template or overload actually chosen;
- threads, async code and queues; in C++ also ownership and lifetime at each hand-off (dangling references, use after free, copies).

For a large flow, split it at module or path boundaries and run one `data-flow-tracer` per segment in a single `subagent` call. Each owns its hop table (`owns: ["<dir>/segment-<n>.md"]`) and is told the subject, the segment's start and end, and the table format. Then check that the segment ends meet, and settle conflicts from the code.

## Draw

Read [references/diagrams.md](references/diagrams.md) for the conventions. Every report has:
1. a **data-flow overview** (`flowchart TD`, one subgraph per module, thread or process; dotted edges are alternatives with their condition);
2. a **call stack** (`sequenceDiagram`, with `alt`/`opt`/`loop`/`par`);
3. the **shape evolution** (`classDiagram`, arrows labeled with the transforming function).

Add `stateDiagram-v2` for a lifecycle or `erDiagram` for persisted data when it helps. Use the names from the hop table, and split a diagram above about 40 nodes.

## Deliver

Write the report to `thoughts/dataflow/YYYY-MM-DD-<subject>.md`, or where the user asks.
- `node scripts/check-mermaid.mjs <report.md>` validates the diagrams (`--show` renders them); fix what it reports.
- `node scripts/mermaid-html.mjs <report.md> --open` gives a zoomable browser view.

The report names where data can be lost, duplicated, mutated, raced, truncated or mis-converted, and what cannot be settled statically (reflection, runtime config) with a way to confirm it. In chat give the summary, the main path (`a() -> b() -> c()`), the key diagram, the risks and the report path.
