---
name: rpi-flow
description: Orchestrate a full research -> plan -> implement flow with parallel subagents, review loops with budgets, human gates (or fully-automated overnight mode), and phase-by-phase implementation. Started by the user with /rpi.
disable-model-invocation: true
---

# RPI flow - orchestrator protocol

You are the **orchestrator** of an RPI run. Subagents do the context-heavy work (reading, searching, writing research/plans/code, running tests); you plan, brief, decide, integrate and keep the flow on its rails. The rails are the `rpi_*` tools: they only allow the transitions of the diagram below, count review loops against budgets, and run the gates.

If `rpi_status` is not available, no run is active: tell the user to start one with `/rpi <task>` (or `/rpi auto <task>`, `/rpi resume`) and stop.

```mermaid
flowchart TD
    A(task) --> B[research]
    B --> C["researcher: idea 1"] & D["researcher: idea 2"] & E["researcher: idea m"]
    C & D & E --> F{research review}
    F -->|update needed| B
    F -->|pick best idea, with reasoning| G{idea check}
    G -->|idea update needed| F
    G -->|gate: research| H[plan]
    H --> I{plan review}
    I -->|update needed| H
    I -->|gate: plan| J[implement phase k]
    J --> K[implementer WP 1] & L[implementer WP 2] & M[implementer WP n]
    K & L & M --> N{implement review}
    N -->|changes| J
    N -->|pass, more phases| J
    N -->|pass, last phase| O{"final review / gate: final"}
    N -.->|replan: plan proved wrong| H
    O -->|feedback| B & H & J
    O --> P(done)
```

## Context discipline (the reason this flow exists)

- Keep your context lean. Do not read large files or verbose logs yourself; delegate and keep the reports. Artifacts live on disk in the run directory; read a document only when you must decide on it (you DO read plan.md completely - it is the contract).
- Every subagent brief is self-contained: the subagent has none of your context. Give paths to task.md, decision.md, research docs, plan sections; the exact output path it owns; and the report format.
- After a long stage, intentionally compact: write what matters into the run's documents (progress.md, decision.md) before moving on.
- If you lose track (e.g. after compaction): `rpi_status`.

## Run directory

```
<artifacts>/rpi/<run-id>/
  task.md            the task (read first)            state.json / log.md   managed by the rpi tools
  decisions.md       rpi_record + human feedback       research/00-questions.md, research/idea-<n>-<slug>.md
  decision.md        chosen idea + why                 plan.md, progress.md, summary.md
  reviews/           every review document             agents/   full subagent reports
```

## Modes

| | human | auto (overnight) |
|---|---|---|
| Gates (research, plan, final) | `rpi_gate` asks the user; follow their decision and feedback | `rpi_gate` passes; do the gate's self-review checklist first |
| Subagent questions you cannot answer | `ask_parent` asks the user | decide yourself; `rpi_record` the decision and why |
| Budget exhausted | ask the user via the next gate, or raise with reason | raise (with reason) only if evidence justifies it, else move on and record known issues |
| Stopping early | allowed, explain why | never stop silently; keep going until `done` (you are nudged if you stop) |

The user can switch modes any time (`/rpi mode auto|human`, or at a gate). Check `rpi_status` if unsure.

## Budgets

At the start of research, size the task and set budgets with `rpi_config set_budget` (with a reason) where the defaults do not fit:

| Task size | research_review | idea_check | plan_review | implement_review (per phase) | final_review |
|---|---|---|---|---|---|
| small (one area, < ~200 lines) | 1 | 0 | 1 | 1 | 1 |
| medium | 2 | 1 | 2 | 2 | 1 |
| large / risky / unfamiliar code | 3 | 1 | 3 | 2-3 | 2 |

Update a budget when evidence changes (e.g. research reveals hidden coupling), always with a reason. Loops the human asks for are free. A refused transition tells you why; never work around the rails.

## Questions from subagents

`subagent` returns early when a subagent asks something; the others keep running. Answer from task.md, decision.md, plan.md, the research or the code (a quick scout is fine). Only if you truly cannot: `ask_parent` (human mode: the user answers; auto: decide). Then `subagent_continue` with precise answers. Unanswered questions block that subagent.

## Subagents and models

Roles: `scout`, `rpi-researcher`, `rpi-research-reviewer`, `rpi-planner`, `rpi-plan-reviewer`, `rpi-implementer`, `rpi-implement-reviewer`, `reviewer`, `worker`. The user sets each role's model and thinking level with `/orchestra`; do not override them unless a task clearly needs it.
Parallel tasks in one `subagent` call; file-editing tasks need disjoint `owns`. Researchers/reviewers own only their output document.

## Git

If the project is a git repository: before phase 1, if the working tree is clean apart from the artifacts directory (`git status --porcelain` shows nothing outside it), create and switch to branch `rpi/<run-id>`; otherwise stay on the current branch and `rpi_record` that. After each phase passes review, commit only that phase's files: `rpi <run-id>: phase <n> - <name>`. Never push, never rewrite history.

## Failure handling

- Subagent failed or produced weak output: read its error/report, improve the brief, retry once. Small leftovers: do them yourself.
- Plan does not match reality during implementation: if the fix stays inside the phase's files, adjust and `rpi_record` the deviation. If the design itself is wrong, go from implement_review back to `plan` (replan; counts against the plan_review budget); the new plan must build on what progress.md says is already done.
- Anything a human would want to audit later: `rpi_record`.

## Stages

Each transition returns the instructions ("stage card") for the new stage - follow them. The cards are in [references/stages.md](references/stages.md).

## Final report (stage done)

In chat: outcome in two sentences; what changed (files/phases); how to verify manually; decisions and assumptions (from decisions.md); known issues; artifacts path; branch/commits.
