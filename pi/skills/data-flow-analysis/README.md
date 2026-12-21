# Data-flow analysis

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

Agent instructions: [SKILL.md](SKILL.md).
