# Debug

For "it fails and I do not know why". An agent left alone tends to change the first line that looks suspicious, see the
error disappear and call it done. This skill makes it prove the cause first.

```mermaid
flowchart TD
    A(["it fails"]) --> R["one command that shows the failure"]
    R -->|"cannot reproduce"| Q(["asks you for what is missing"])
    R --> N["narrow down: git bisect, smaller input, halve the path, sanitizers"]
    N --> C["name the cause: file, line, why it gives this symptom"]
    C --> P{"does a prediction from it come true?"}
    P -->|"no"| N
    P -->|"yes"| F["smallest fix of the cause"]
    F --> T["passes with the fix, fails without it"]
    T --> K(["the reproduction stays as a test"])
```

How to ask: *"The export test fails since yesterday, find out why"*, or `/skill:debug <what you see>`. The most useful
things to give are the exact command and output, and when it last worked. Say *"only find the cause"* if you want to fix
it yourself.

Bisecting happens in a separate worktree, so your checkout is not touched.

Agent instructions: [SKILL.md](SKILL.md).
