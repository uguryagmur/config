# Parallel orchestration

Several agents working at once are only faster if they never step on each other. This
skill is the recipe for splitting a big job so that they don't: map the code first, find the
"hub" files everything touches and change those first (alone), then cut the rest into waves
of tasks that each own different files and can be checked on their own, run each wave in
parallel, and let one agent integrate and run the full build and tests. The subagent tool
enforces the split: overlapping file ownership is refused, and edits outside a task's files
are blocked.

```mermaid
flowchart TD
    A(["big task"]) --> M["1. map the code (parallel read-only scouts)"]
    M --> D["2. dependency picture: which change touches and reads what; hub files"]
    D --> W0["3. wave 0: hub files and contracts first (one agent)"]
    W0 --> P{"4. orthogonal? disjoint files, no same-wave dependency, no shared resource"}
    P -->|no| D
    P --> W1["5-6. wave 1: tasks in parallel, each owning its own files"]
    W1 --> W2["wave 2 ... (needs wave 1's results)"]
    W2 --> I["7. integrate: one agent wires up, runs the full build + tests"]
    I --> OK(["done"])
```

Parallel agents are only faster when their work is **orthogonal**: no two agents edit the same file, no agent needs another's output from the same wave, and each piece can be verified alone. Everything else creates merge damage that costs more than it saved. Plan the split carefully; the `subagent` tool enforces the file part.

Agent instructions: [SKILL.md](SKILL.md).
