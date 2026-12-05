---
name: ralph-loop
description: Set up and run a Ralph loop - the same prompt given to a fresh-context agent over and over, one item per iteration, with specs, a prioritized plan file and test backpressure carrying state between iterations. Use for long unattended (overnight) work on a well-specified backlog or greenfield project, or when the user asks for "ralph".
---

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
    T -->|yes| C["update the plan + AGENT.md, commit"]
    C --> X{"plan done, limit reached, STOP file, or repeated failures?"}
    X -->|no| R
    X -->|yes| E(["stop; read the log and the commits"])
```

Ralph is a loop: `while true; do agent < PROMPT.md; done`. Each iteration starts with a fresh context, reads the same files (specs, plan, AGENT.md), does **one** item, verifies it, records progress, commits. Nothing is carried in the context window; everything lives in files and git. It is deliberately simple - you steer it by tuning the prompt and the files, not by chatting.

**Good fit:** greenfield code, ports/migrations, a long backlog of well-specified items, fixing a list of failing tests - with fast automated checks. **Poor fit:** vague goals, deep changes in unfamiliar brownfield code (use `/rpi` there), anything without tests or a type checker to push back.

## Set up (do this with the user)

1. **Branch:** `git switch -c ralph/<topic>` (Ralph commits every iteration).
2. **Specs** (`specs/*.md`, one topic per file): talk through the requirements with the user first, then write them. Specs are the source of truth; wrong specs = wrong code.
3. **AGENT.md:** exact commands to build, run, type-check and test, plus short learnings. Template: [references/AGENT.md](references/AGENT.md). Verify every command works now.
4. **Backpressure:** there must be fast checks that reject bad code (tests, type checker, linter, compiler warnings as errors). Add them first if missing.
5. **Prompts:** copy and adapt [references/PROMPT_plan.md](references/PROMPT_plan.md) and [references/PROMPT_build.md](references/PROMPT_build.md) into the project root (`PROMPT_plan.md`, `PROMPT.md`). Fill in the real paths (specs, source, plan) and project-specific rules.
6. **Plan:** run the planning loop to generate `IMPLEMENTATION_PLAN.md` (prioritized, one iteration-sized item per bullet): `ralph_loop` with `prompt_file: "PROMPT_plan.md"`, `max_iterations: 2`. Review the plan with the user.

## Run

- **Inside pi:** call `ralph_loop` (defaults: `PROMPT.md`, 25 iterations, marker `<promise>COMPLETE</promise>`). Each iteration is a fresh `ralph` subagent (its model/thinking are set with `/orchestra`); progress shows live; logs go to `thoughts/ralph/<run>/iter-NNN.md`.
- **Outside pi (overnight in tmux):** `<this skill dir>/scripts/ralph.sh -n 40` from the project root, in its own tmux window. `-h` shows the options.
- **Stop:** Esc (inside pi), Ctrl+C (script), or gracefully after the current iteration: `touch thoughts/ralph/STOP`.

The loop ends by itself when an iteration's final message contains the completion marker, after N failed iterations in a row, or at the iteration limit.

## Tune (this is the actual work)

Watch the first iterations. When Ralph does something wrong, add a "sign" to PROMPT.md - a short, specific rule ("search before implementing; X already exists in src/y"), not a long essay. Typical signs: no placeholders; one item per iteration; run only the tests for the changed unit; record discoveries in the plan; keep AGENT.md current; explain why each test exists.
- Plan drifting or bloated → delete it and run the planning prompt again.
- Codebase broken and Ralph cannot recover → `git reset --hard <last good commit>` and restart, with a new sign.
- Wrong thing built → the specs are wrong; fix them first.

## Report

After a run: iterations done, commits (`git log --oneline <start>..`), what the plan says is left, failures and their causes, cost, and suggested prompt tuning.
