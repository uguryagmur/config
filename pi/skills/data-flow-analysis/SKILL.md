---
name: data-flow-analysis
description: Trace how a piece of data flows through a codebase - sources, every function it passes through, alternative paths and their conditions, how its type/shape/ownership changes - and produce a report with detailed Mermaid diagrams (data-flow flowchart, call-stack sequence diagram, shape-evolution class diagram, lifecycle state diagram). Use when asked how data moves, where a value comes from or goes, or to visualize a pipeline or call chain.
---

# Data-flow analysis

## For humans: what this does and why

"Where does this value come from, what happens to it, and where does it end up?" - this
skill answers that for one piece of data (a field, a struct, a request, a buffer) by
following it through every function it passes, every branch that sends it elsewhere and
every point where its shape changes (parsed, copied, converted, serialized). Each hop is
verified in the code with `file:line`. The result is a report with diagrams you can read
without the code: a flowchart of the path, a sequence diagram of the call stack, a diagram
of how the data's shape changes, and optional lifecycle diagrams.

```mermaid
flowchart TD
    A(["question about one piece of data"]) --> S["1. scope: which data, which question, start and end"]
    S --> L["2. find where it is created and where it ends up"]
    L --> T["3. trace every hop: function, file:line, shape in -> out, branches"]
    T --> B["4. subagents trace separate paths in parallel"]
    B --> D["5. draw: data-flow flowchart, call sequence, shape changes"]
    D --> V["6. validate the diagrams (pi's renderer) and deliver the report"]
```

Goal: a report someone can trust to understand how one piece of data travels - every hop verified in the code, every alternative path with its condition, every change of shape - with diagrams that make it obvious at a glance.

## 1. Scope it (2 minutes, saves hours)

- **Subject:** which data exactly? (a variable, struct/class, message, request field, buffer, DB column). Name it and its type at the start.
- **Question:** origin? destination? every consumer? a specific path or bug? performance/copies? thread-safety?
- **Boundaries:** entry point(s) and the end of the trace (sink), modules in and out of scope.
Ask the user only if the subject is ambiguous; otherwise state your interpretation.

## 2. Locate sources and sinks

- **Sources:** where the data is created or enters: user input, files, network, env/config, DB reads, sensors/devices, constants, other processes.
- **Sinks:** where it ends: responses, writes (file/DB/device), logs/metrics, UI, other processes, destruction.
Search broadly (names, field names, serialization keys, struct members, getters/setters, SQL/columns, message types). Trace **forward** from sources and **backward** from sinks; they must meet.

## 3. Trace every hop (verify in code - never guess)

For each hop record (see the hop table in the report template):
- function/method (qualified) and `path:line`;
- how the data is passed: argument, return, member/field, global/static, closure/lambda capture, callback, event/queue/channel, IPC/network, file/DB;
- **shape in → shape out**: type, relevant fields, units, encoding, nullability; C/C++: value/`const&`/pointer/move, ownership and lifetime, who frees it; GPU: host/device memory;
- transformation: validation, parsing, mapping, filtering, aggregation, copying, (de)serialization;
- condition selecting this path; side effects; error path.

**Alternatives are the point** - find them deliberately: `if`/`switch` branches, early returns and error paths, polymorphism/virtual dispatch/interfaces (list every implementation), function pointers/callbacks/registries, templates/overloads, feature flags and config, retries/fallbacks/caches, async/threads/queues, platform `#ifdef`s. Mark the main path and give each alternative its condition.

## 4. Use subagents for breadth

Large or cross-module flows: split by path or by module boundary and run `data-flow-tracer`s in parallel (one `subagent` call), each owning the hop-table file its brief names (`owns: ["<dir>/segment-<n>.md"]`; read-only otherwise). Brief each with the subject, the start and end points of its segment, and the hop-table format. Then merge: check that segment ends meet, resolve conflicts by reading the code yourself, and fill gaps with a second pass.

## 5. Draw (read [references/diagrams.md](references/diagrams.md) first)

Always:
1. **Data-flow overview** - `flowchart TD`, subgraph per module/layer/process/thread, node shapes by role (source/transform/decision/store/sink), edge labels = the shape passed, dotted edges = alternative paths with their conditions.
2. **Call stack** - `sequenceDiagram` with `alt`/`opt`/`loop`/`par` for alternatives and `Note` for shape changes.
3. **Shape evolution** - `classDiagram`, one class per shape, arrows labeled with the transforming function.
When useful: `stateDiagram-v2` (lifecycle of an entity), `erDiagram` (persisted data), one extra flowchart per important alternative path.
Diagrams must agree with the hop table - same names, same order. More than ~40 nodes → split by layer or path.

## 6. Validate and deliver

- Write the report with [references/report-template.md](references/report-template.md) to `thoughts/dataflow/YYYY-MM-DD-<subject>.md` (or where the user asks).
- Check every diagram renders: `node <this skill dir>/scripts/check-mermaid.mjs <report.md>` - fix everything it reports (`--show` prints the terminal rendering).
- Offer a browser view for big diagrams: `node <this skill dir>/scripts/mermaid-html.mjs <report.md> --open` (zoomable, dark theme).
- In chat: summary, main path in one line (`a() -> b() -> c()`), the key diagram inline (pi renders Mermaid in the terminal), notable risks, and the report path.

## Quality bar

- Every hop has `path:line` evidence; mark anything inferred as such, with confidence.
- Say where data can be lost, duplicated, mutated unexpectedly, used after free, raced, truncated, or mis-converted (units, encodings, signedness, precision).
- List what you could not resolve statically (reflection, dynamic loading, config at runtime) and how to confirm it (a log line, a breakpoint, a test).
