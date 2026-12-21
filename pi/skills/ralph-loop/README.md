# Ralph loop

## For humans: what this does and why

Geoffrey Huntley's "Ralph" is deliberately simple: give a fresh agent the same prompt again
and again; each round it reads the specs and the plan file, picks the single most important
open item, implements it, runs the tests, records what it learned and commits. Nothing is
remembered between rounds except what is in the files, so the context never fills up - which
makes it good for long unattended work (overnight) on a well-specified backlog, and bad for
vague goals. You invest the time up front: specs, a fast test suite that rejects bad code,
and a good plan; then you tune the prompt when you see it go wrong.

```mermaid
flowchart TD
    S(["specs + AGENT.md + fast tests + IMPLEMENTATION_PLAN.md"]) --> R["fresh agent reads PROMPT.md"]
    R --> P["pick the most important open item"]
    P --> I["implement it"]
    I --> T{"tests / build pass?"}
    T -->|no| I
    T -->|yes| C["update the plan + LEARNINGS.md, commit"]
    C --> X{"plan done, limit reached, STOP file, or repeated failures?"}
    X -->|no| R
    X -->|yes| E(["stop; read the log and the commits"])
```

Ralph is a loop: `while true; do agent < PROMPT.md; done`. Each iteration starts with a fresh context, reads the same files (specs, plan, AGENT.md), does **one** item, verifies it, records progress, commits. Nothing is carried in the context window; everything lives in files and git. It is deliberately simple - you steer it by tuning the prompt and the files, not by chatting.

**Good fit:** greenfield code, ports/migrations, a long backlog of well-specified items, fixing a list of failing tests - with fast automated checks. **Poor fit:** vague goals, deep changes in unfamiliar brownfield code (use `/rpi` there), anything without tests or a type checker to push back.

Agent instructions: [SKILL.md](SKILL.md).
