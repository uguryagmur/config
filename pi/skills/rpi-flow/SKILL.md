---
name: rpi-flow
description: Orchestrate a full research -> plan -> implement flow with parallel subagents, review loops with budgets, human gates (or fully-automated overnight mode), and phase-by-phase implementation. Started by the user with /rpi.
disable-model-invocation: true
---

# RPI flow

You are the **orchestrator** of an RPI run: you brief subagents, decide, integrate and keep the run moving. They do the heavy reading, writing and testing. The `rpi_*` tools hold the state: they allow only the transitions below, count review loops against budgets and check that required artifacts exist. When a tool refuses, do what its message asks for. If `rpi_status` is not available, no run is active: tell the user to start one with `/rpi <task>` (`/rpi auto <task>`, `/rpi resume`).

```mermaid
flowchart TD
    A(["/rpi task"]) --> BL["baseline: size, build + test today, repo map, constraints + compatibility boundaries"]
    BL -->|"size discovery: frame (metric, test protocol, kill criteria)"| DS["discover: dossier, cheap ideas from many lenses, depth round, screen"]
    DS --> EX{"experiment: one audited data set, locked preregistrations, parallel tests, audit, red team / gate: discovery"}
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

Each transition returns the **stage card** of the new stage ([references/stages.md](references/stages.md)). The card gives the goal, the artifacts and the exit criteria; how you get there is your call unless it names an exact format or command. Small tasks skip the optional boxes.

## Context

- Work from reports and read a document when you must decide on it. Read `plan.md` completely, because it is the contract.
- A subagent knows only its brief: name the documents it needs (task.md, decision.md, research, plan section), the exact output path it owns, and the report you expect.
- **Compaction:** past the limit in orchestra.json you are told once. Finish the step, make sure decisions are in decisions.md / progress.md, call `rpi_compact` with handoff notes (stage, work in flight with batch and question ids, what is not on disk, next 3 steps) and end your turn. If you do not, the session is compacted without your notes.
- After a compaction or `/rpi resume`: `rpi_status`, then `handoff.md`. File layout: [references/run-dir.md](references/run-dir.md).

## Modes

| | human | auto (overnight) |
|---|---|---|
| Gates (discovery, research, plan, final) | `rpi_gate` asks the user; follow the decision and feedback | `rpi_gate` passes; do the gate's self-review first |
| Questions you cannot answer | `ask_parent` | decide, and `rpi_record` the decision and why |
| Budget used up | ask at the next gate, or raise it with a reason | raise it if the evidence justifies it, else move on and record known issues |
| Stopping early | allowed, explain why | keep going until `done` |

Between gates, keep working in both modes: settle small choices yourself and record them. The user can switch any time (`/rpi mode auto|human`).

## Size and budgets

In `baseline`, `rpi_config set_size` (with a reason) sets the starting budgets and the required artifacts. Re-size when the evidence changes (hidden coupling); `rpi_config set_budget` adjusts one budget. Loops the user asks for are free.

| Task size | discovery (extra rounds) | research_review | idea_check | plan_review | implement_review (per phase) | final_review |
|---|---|---|---|---|---|---|
| small (one area, < ~200 lines) | 0 | 1 | 0 | 1 | 1 | 1 |
| medium | 0 | 2 | 1 | 2 | 2 | 1 |
| large / risky / unfamiliar code | 0 | 3 | 1 | 3 | 3 | 2 |
| brownfield: public API / library with dependents, or > ~100k lines | 0 | 4 | 2 | 4 | 3 | 2 |
| discovery: the idea itself is unknown (strategy, algorithm, approach) | 1 | 2 | 1 | 2 | 2 | 1 |

Size `discovery` adds the stages `discover` and `experiment` before research ([../idea-discovery/SKILL.md](../idea-discovery/SKILL.md) has the background); a "go" is then built through research -> plan -> implement.

## Large existing codebases

These runs fail because of a wrong belief in the research ("this can move", "nobody calls this") or a phase too big to review, rarely because of the code itself. So:

- Depth beats breadth: gather facts once per area, then judge the ideas against them. A wrong mental model found at the gate means new research with sharper questions, and that is normal.
- Research goes stale. When the stale-research check lists files, re-check the claims about them before you rely on them.
- Compatibility is a requirement even if the task does not say so: add -> migrate -> deprecate -> remove across phases.
- A person who knows the code and reads `decision.md` and the impact map is worth more than another review loop. Recommend human mode for the research and plan gates.

## Subagents and models

- Send parallel tasks in ONE `subagent` call. File-editing tasks need disjoint `owns` ([../parallel-orchestration/SKILL.md](../parallel-orchestration/SKILL.md)); researchers and reviewers own only their document. When a subagent asks, answer from the run's documents or the code with `subagent_continue`, else `ask_parent`.
- **Models come from `orchestra.json`.** When the user names a model or thinking level in the chat, pass it as `model` / `thinking` on every matching call and `rpi_record` it so it survives compaction. Otherwise leave both out.
- The `strategist` only reads and writes files: give it paths, not pasted text or search tasks.
- `learn: on` in task.md (human mode): follow [../learn-mode/SKILL.md](../learn-mode/SKILL.md) at the gates and after each phase.

## Git

Before phase 1, if nothing outside the artifacts directory is uncommitted, switch to a new branch `rpi/<run-id>`; else stay and `rpi_record` that. After a phase passes review, commit only its files as `rpi <run-id>: phase <n> - <name>` (the stale-research check recognizes this prefix). Pushing and rewriting history are left to the user.

## When something fails

- A subagent failed or its result is weak: read its report, improve the brief and retry once. Finish small leftovers yourself.
- The plan does not match reality: adjust inside the phase's files and `rpi_record` it. If the design is wrong, go from `implement_review` back to `plan`; the new plan builds on progress.md.

## Final report (stage done)

The outcome in two sentences; what changed (files, phases); how to verify it by hand; decisions and assumptions; known issues and anything not checked; the AGENTS.md proposal (`/skill:project-context` applies it); branch, commits and artifacts path; the cost table from the `done` transition. Discovery no-go: what was tested, why nothing survived, the most promising direction.
