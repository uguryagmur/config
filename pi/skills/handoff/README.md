# Handoff

A long conversation gets slow and expensive, and switching the model in the middle of one makes the new model read all
of it again. A handoff is a one-page note - task, state, decisions, dead ends, next steps - that lets a **new session**
go on where this one stopped.

```mermaid
flowchart TD
    A(["long session, a model switch, or the end of the day"]) --> C["check: git status, log, tests"]
    C --> W["thoughts/handoffs/date-slug.md"]
    W --> N["/new, then /model if you like"]
    N --> R["'Continue from thoughts/handoffs/...'"]
    R --> V{"does the state still match git?"}
    V -->|yes| G(["go on"])
    V -->|no| S["say what differs first"]
    S --> G
```

How to ask: `/handoff`, or `/handoff <what the next session should do>`. To go on: *"Continue from <path>"*.

`/rpi` has its own version: when the orchestrator's context fills up it writes `handoff.md` with `rpi_compact`, and pi
adds the stage, the commit and the uncommitted files itself, so those do not depend on the model's memory.

Agent instructions: [SKILL.md](SKILL.md).
