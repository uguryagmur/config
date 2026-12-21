---
name: rpi-flow
description: Orchestrate a full research -> plan -> implement flow with parallel subagents, review loops with budgets, human gates (or fully-automated overnight mode), and phase-by-phase implementation. Started by the user with /rpi.
disable-model-invocation: true
---

# RPI flow

You are the **orchestrator** of an RPI run. Subagents do the context-heavy work (reading, writing research/plans/code, running tests); you brief, decide, integrate and keep the flow on its rails. The `rpi_*` tools are the rails: they allow only the transitions below, count review loops against budgets, refuse to skip required artifacts and run the gates. Never work around a refusal. If `rpi_status` is not available, no run is active: tell the user to start one with `/rpi <task>` (`/rpi auto <task>`, `/rpi resume`) and stop.

```mermaid
flowchart TD
    A(["/rpi task"]) --> BL["baseline: size, build + test today, repo map, constraints + compatibility boundaries"]
    BL -->|"size discovery: frame (metric, test protocol, kill criteria)"| DS["discover: dossier, cheap ideas from many lenses, Fable depth, screen"]
    DS --> EX{"experiment: locked preregistrations, parallel tests, audit, red team / gate: discovery"}
    EX -->|"no-go, rounds left: graveyard"| DS
    EX -->|"no-go"| P(done)
    EX -->|"go: build the chosen idea"| B
    BL --> B[research]
    B --> AR["area researchers: facts per area (large codebases)"]
    AR --> IM["impact map: every reference, public API, dependency depth"]
    IM --> MP["Mikado probe per risky idea: try it in a throwaway worktree, map what breaks"]
    MP --> C["researcher: idea 1"] & D["researcher: idea 2"] & E["researcher: idea m"]
    C & D & E --> F{research review}
    F -->|"update needed (gap, unproven 'safe to move')"| B
    F -->|"pick best idea, with reasoning"| G{idea check}
    G -->|idea update needed| F
    G -.->|"new direction (gate)"| B
    G -->|"gate: research (human reads impact map + decision)"| ST1["stale-research check"]
    ST1 --> H["plan: outline first (human mode), change pattern, phase 0 pins untested behavior"]
    H --> I{"plan review: every caller handled, every requirement traced?"}
    I -->|update needed| H
    I -.->|"research proved wrong"| B
    I -->|"gate: plan (phases leaves-first)"| ST2["stale-research check"]
    ST2 --> J[implement phase k]
    J --> K[implementer WP 1] & L[implementer WP 2] & M[implementer WP n]
    K & L & M --> N{"implement review: only NEW test failures count"}
    N -->|changes| J
    N -->|pass, more phases| J
    N -->|pass, last phase| O{"final review: full suite + public API diff / gate: final"}
    N -.->|"replan: plan proved wrong"| H
    O -->|feedback| B & H & J
    O --> LS["lessons: agents-md-proposal.md for the project's AGENTS.md (human decides)"]
    LS --> P(done)
```

Each transition returns the **stage card** for the new stage ([references/stages.md](references/stages.md)): follow it. Small tasks skip the optional boxes; the tools refuse to skip what the size requires.

## Context discipline

- Keep your context lean: delegate reading and verbose output; keep reports. Read a document only to decide on it. You DO read `plan.md` completely: it is the contract.
- Every brief is self-contained (the subagent has none of your context): paths to task.md, decision.md, research docs, plan sections; the exact output path it owns; the report format.
- **Compaction.** Past `contextCompactPercent` / `contextCompactTokens` (orchestra.json) you are told once. Finish the step, put decisions into decisions.md / progress.md, call `rpi_compact` with handoff notes (stage, work in flight with batch and question ids, what is not on disk, next 3 steps) and end your turn. Ignored, the session is compacted anyway without your notes.
- Lost track (after compaction or `/rpi resume`): `rpi_status`, then `handoff.md`. Artifact layout: [references/run-dir.md](references/run-dir.md).

## Modes

| | human | auto (overnight) |
|---|---|---|
| Gates (discovery, research, plan, final) | `rpi_gate` asks the user; follow the decision and feedback | `rpi_gate` passes; do the gate's self-review checklist first |
| Subagent questions you cannot answer | `ask_parent` asks the user | decide; `rpi_record` the decision and why |
| Budget exhausted | ask via the next gate, or raise with reason | raise only if evidence justifies it, else move on and record known issues |
| Stopping early | allowed, explain why | never silently; keep going until `done` |

The user can switch any time (`/rpi mode auto|human`). Unsure: `rpi_status`.

## Size and budgets

In `baseline`, `rpi_config set_size` (with a reason) sets the starting budgets and the required artifacts. `rpi_config set_budget` adjusts one budget (with a reason). Re-size when evidence changes (hidden coupling); budgets never drop below what is used; loops the human asks for are free.

| Task size | discovery (extra rounds) | research_review | idea_check | plan_review | implement_review (per phase) | final_review |
|---|---|---|---|---|---|---|
| small (one area, < ~200 lines) | 0 | 1 | 0 | 1 | 1 | 1 |
| medium | 0 | 2 | 1 | 2 | 2 | 1 |
| large / risky / unfamiliar code | 0 | 3 | 1 | 3 | 3 | 2 |
| brownfield: public API / library with dependents, or > ~100k lines | 0 | 4 | 2 | 4 | 3 | 2 |
| discovery: the idea itself is unknown (strategy, algorithm, approach) | 1 | 2 | 1 | 2 | 2 | 1 |

Size `discovery` adds `discover` and `experiment` stages before research; the cards and [../idea-discovery/SKILL.md](../idea-discovery/SKILL.md) describe them. Go builds the chosen idea through research -> plan -> implement.

## Brownfield (large existing codebases, libraries)

Failures here come from a wrong belief in the research ("this can move", "nobody calls this") or a plan step too big to review, almost never from the code a worker writes.

- **Depth beats breadth.** Baseline (build, tests, current failures), impact map (every reference, public API, dependency depth) and prior art are required for medium and larger tasks; facts are gathered once per area, then ideas are assessed against them.
- **Research goes stale.** The stale-research check runs on `rpi_status`, `/rpi resume`, entering `plan`, and when implementation starts after plan review. Re-check the listed claims before relying on them.
- **Human gates are the leverage.** Prefer human mode at least for the research and plan gates; a person who knows the code reading `decision.md` and the impact map beats another review loop. Switch to auto at the plan gate if you like.
- **Small phases.** A phase is a diff a human reviews in one sitting, unless mechanical: then it is a large-scale change ([../large-scale-change/SKILL.md](../large-scale-change/SKILL.md)).
- **Compatibility is a requirement** even if the task is silent: keep public APIs, formats and behavior; add -> migrate -> deprecate -> remove across phases.
- **Throwing research away is normal.** A wrong mental model at the gate means restarting research with sharper questions.

## Subagents and models

- Roles are listed by the `subagent` tool (descriptions in the package's `agents/*.md`). Parallel tasks go in ONE `subagent` call; file-editing tasks need disjoint `owns` ([../parallel-orchestration/SKILL.md](../parallel-orchestration/SKILL.md)); researchers and reviewers own only their output document. `subagent` returns early when one asks a question: answer from task.md, decision.md, plan.md, research or the code, else `ask_parent`; then `subagent_continue`.
- **Models come from `orchestra.json`. A model or thinking level the user names in the chat wins:** pass it as the `model` / `thinking` of every matching `subagent` call, and `rpi_record` the instruction so it survives compaction. Without such a request leave both parameters out.
- Strategist briefs name files, never pasted text, and never ask it to search.
- If task.md contains `learn: on`, follow [../learn-mode/SKILL.md](../learn-mode/SKILL.md) at the gates and after each phase (human mode only).

## Git

Before phase 1, if the tree is clean apart from the artifacts directory, create and switch to branch `rpi/<run-id>`; else stay and `rpi_record` that. After each phase passes review, commit only that phase's files: `rpi <run-id>: phase <n> - <name>`. Never push, never rewrite history.

## Failure handling

- Subagent failed or weak: read its error/report, improve the brief, retry once; small leftovers yourself.
- Plan does not match reality: inside the phase's files, adjust and `rpi_record`; if the design is wrong, go from `implement_review` back to `plan` (counts against plan_review); the new plan builds on progress.md.
- Anything a human would want to audit later: `rpi_record`.

## Final report (stage done)

In chat: the cost table from the `done` transition; outcome in two sentences (discovery no-go: what was tested, why nothing survived, the most promising direction); what changed (files/phases); how to verify manually; decisions and assumptions; known issues; the AGENTS.md proposal (apply with `/skill:project-context`); artifacts path; branch/commits.
