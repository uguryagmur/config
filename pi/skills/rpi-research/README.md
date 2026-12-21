# RPI research

Before anyone decides how to change code, someone has to find out how it works **today** -
and write it down with sources, so that a planner (human or agent) can trust it without
re-reading the code. This skill does that with several read-only subagents in parallel
(each exploring one area or one candidate idea) and merges their findings into one research
document: facts with `file:line` first, opinions about the ideas clearly separated. In a big
codebase it also maps every caller of what would change, the public API involved and the
dependency depth, because a wrong belief here ("this can be moved", "nobody calls that") is
the most expensive mistake of the whole process.

First step of research -> plan -> implement. The output is a research document a planner can trust without re-reading the code. Bad research produces thousands of bad lines of code, so verify, cite, and keep facts apart from opinions.

> Inside an active `/rpi` flow, follow the flow's stage card (`rpi_status`) instead; this skill is the standalone version.

```mermaid
flowchart TD
    A(["question / ticket"]) --> R["1. read everything given"]
    R --> Q["2. decompose: questions about today + candidate ideas"]
    Q --> F["3. fan out, one subagent call"]
    F --> S["scouts: where things live"] & RS["researchers: one area or idea each"] & DF["data-flow tracer: how data moves"]
    F -.->|large codebase| BW["worker: baseline (commands, current test result)"] & IM["impact: references, public API, dependency depth"] & PA["prior art: git log -S"]
    S & RS & DF & BW & IM & PA --> SY["4. synthesize: live code over docs"]
    SY --> V{"5. verify key claims at path:line"}
    V -->|open questions| F
    V --> W["6. write thoughts/research/date-slug.md"]
    W --> P(["7. present, next: /skill:rpi-plan"])
```

The dashed branch is for large codebases; one extra subagent pass at most for open questions (step 5).

Agent instructions: [SKILL.md](SKILL.md).
