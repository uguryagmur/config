---
name: rpi-flow
description: Orchestrate a full research -> plan -> implement flow with parallel subagents, review loops with budgets, human gates (or fully-automated overnight mode), and phase-by-phase implementation. Started by the user with /rpi.
disable-model-invocation: true
---

# RPI flow

## For humans: what this does and why

`/rpi <task>` runs a whole change the way [ACE-FCA](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/ace-fca.md)
recommends: **research** how the code works today, **plan** the change in small verifiable
phases, **implement** phase by phase - with reviews after each step and, in human mode, your
approval at three gates (after research, after the plan, at the end). When the idea itself is
unknown (find a strategy, an algorithm), task size `discovery` first finds and tests candidate
ideas by experiment and decides go / no-go at a fourth gate, then builds the winner. The main pi session is
the *orchestrator*: it reads little itself, sends subagents to read, write and test, and keeps
every result on disk in `thoughts/rpi/<run>/`, so a crash, a restart or a context compaction
loses nothing (`/rpi resume`). The `rpi_*` tools are rails: they only allow the moves in the
diagram, count review loops against budgets, refuse to skip artifacts the task size requires,
and run the gates. Where you have the most leverage: reading the research (impact map,
decision) and the plan - a wrong line there becomes hundreds of wrong lines of code.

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
    ST1 --> H["plan: change pattern, phase 0 pins untested behavior"]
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

Small tasks skip the optional boxes (area researchers, impact map, Mikado probe); the tools refuse to skip what the task size requires. At any point the orchestrator's context can be compacted (below).

Watch it: the widget above the editor shows the stage; `/rpi status` explains it; every document is in the run directory (open it in nvim in another pane).

## Orchestrator protocol

You are the **orchestrator** of an RPI run. Subagents do the context-heavy work (reading, searching, writing research/plans/code, running tests); you plan, brief, decide, integrate and keep the flow on its rails. The rails are the `rpi_*` tools: they only allow the transitions of the diagram below, count review loops against budgets, and run the gates.

If `rpi_status` is not available, no run is active: tell the user to start one with `/rpi <task>` (or `/rpi auto <task>`, `/rpi resume`) and stop.

## Context discipline (the reason this flow exists)

- Keep your context lean. Do not read large files or verbose logs yourself; delegate and keep the reports. Artifacts live on disk in the run directory; read a document only when you must decide on it (you DO read plan.md completely - it is the contract).
- Every subagent brief is self-contained: the subagent has none of your context. Give paths to task.md, decision.md, research docs, plan sections; the exact output path it owns; and the report format.
- **Intentional compaction.** When your context passes the threshold (`contextCompactPercent`, default 60%, or `contextCompactTokens`, default 150k tokens, in orchestra.json) you are told so once. Finish the current step, put decisions into decisions.md / progress.md, then call `rpi_compact` with handoff notes (stage, work in flight with batch and question ids, what you learned that is not on disk, next 3 steps) and end your turn. The session is compacted and you continue automatically from `rpi_status` + `handoff.md`. You may also call it yourself before a large stage. Ignoring the request: past threshold + 15% (or 1.25 × the token limit) the session is compacted anyway, without your notes.
- If you lose track (e.g. after compaction or `/rpi resume`): `rpi_status`, then `handoff.md`.

## Run directory

```
<artifacts>/rpi/<run-id>/
  task.md            the task (read first)            state.json / log.md     managed by the rpi tools
  decisions.md       rpi_record + human feedback       handoff.md              your notes at the last compaction
  discovery/                frame, dossier-<n>-<topic>.md, dossier, ideas/<role>-<lens>.md, ideas,
                            shortlist, screen-a.md / screen-b.md, prereg-<id>.md + prereg.lock,
                            experiments/<id>/, results-/audit-/redteam-<id>.md,
                            discovery/decision.md (go / no-go), graveyard.md   (size discovery)
  research/01-baseline.md   code map, commands, current test result
  research/repo-map.md      ranked definitions (large/brownfield), the scouts' starting map
  research/02-impact.md     references, public API, dependency depth
  research/03-probe-<idea>.md   Mikado graph: what really breaks, leaves first
  research/00-questions.md, area-<n>-<slug>.md, idea-<n>-<slug>.md
  decision.md        chosen idea of the research (the discovery run's is discovery/decision.md)
  plan.md, progress.md, summary.md
  agents-md-proposal.md     verified commands, constraints, pitfalls for the project's AGENTS.md
  costs.jsonl / costs.md    cost per subagent task / per role at the end (rpi_status shows the total)
  reviews/           every review document             agents/   full subagent reports
```

## Modes

| | human | auto (overnight) |
|---|---|---|
| Gates (discovery, research, plan, final) | `rpi_gate` asks the user; follow their decision and feedback | `rpi_gate` passes; do the gate's self-review checklist first |
| Subagent questions you cannot answer | `ask_parent` asks the user | decide yourself; `rpi_record` the decision and why |
| Budget exhausted | ask the user via the next gate, or raise with reason | raise (with reason) only if evidence justifies it, else move on and record known issues |
| Stopping early | allowed, explain why | never stop silently; keep going until `done` (you are nudged if you stop) |

The user can switch modes any time (`/rpi mode auto|human`, or at a gate). Check `rpi_status` if unsure.

## Size and budgets

In the baseline stage, `rpi_config set_size` (small | medium | large | brownfield | discovery, with a reason) sets these starting budgets and decides which research artifacts are required. Adjust single budgets with `rpi_config set_budget` (with a reason):

| Task size | discovery (extra rounds) | research_review | idea_check | plan_review | implement_review (per phase) | final_review |
|---|---|---|---|---|---|---|
| small (one area, < ~200 lines) | 0 | 1 | 0 | 1 | 1 | 1 |
| medium | 0 | 2 | 1 | 2 | 2 | 1 |
| large / risky / unfamiliar code | 0 | 3 | 1 | 3 | 3 | 2 |
| brownfield: public API / library with dependents, or > ~100k lines | 0 | 4 | 2 | 4 | 3 | 2 |
| discovery: the idea itself is unknown (strategy, algorithm, approach) | 1 | 2 | 1 | 2 | 2 | 1 |

Update the size or a budget when evidence changes (e.g. research reveals hidden coupling), always with a reason; budgets never drop below what is used. Loops the human asks for are free. A refused transition tells you why; never work around the rails.

## Discovery (the idea is unknown)

Size `discovery` adds two stages after the baseline: **discover** (gather a sourced dossier, cheap breadth from several lenses and two model families, a Fable depth round, two screeners, a shortlist) and **experiment** (preregister and lock each test, run them in parallel, audit every pass, red-team ≤ 3 finalists, decide go / no-go at the `discovery` gate). Go continues into research → plan → implement to build the chosen idea; no-go either runs another round (budget `discovery`, needs `discovery/graveyard.md`: the killed ideas and why) or ends the run. Money goes where it buys the most: Fable and Opus only read short documents and write short ones; DeepSeek reads, fetches and runs; Gemini cross-checks. The details and the reasons are in [../idea-discovery/SKILL.md](../idea-discovery/SKILL.md).

## Brownfield (large existing codebases, libraries)

What goes wrong in big codebases is almost never the code a worker writes; it is a wrong belief in the research ("this class can move", "nobody else calls this") or a plan step too big to review. So:

- **Research depth beats research breadth.** The baseline (build, tests and their current state), the impact map (every reference, public API, dependency depth) and prior art are not optional for medium and larger tasks - the tools enforce the baseline and, for large/brownfield, the impact map. Facts are gathered once per area, then the ideas are assessed against them.
- **Research goes stale.** The stale-research check runs on `rpi_status`, on `/rpi resume`, when entering `plan` and when implementation starts after the plan review (not on every entry into `implement`): commits that are not this run's own and changed files the research cites. Re-check those claims before relying on them.
- **Human gates are where the leverage is.** Prefer human mode for at least the research and plan gates; a person who knows the codebase reading `decision.md` and the impact map is worth more than another review loop. Auto mode is best after the plan is approved (switch with `/rpi mode auto` at the plan gate).
- **Small, reviewable phases.** A phase is a diff a human can review in one sitting, unless it is mechanical: then it is a large-scale change ([../large-scale-change/SKILL.md](../large-scale-change/SKILL.md): codemod, expand, sharded migrate in parallel, contract), reviewed as a script plus its output.
- **Compatibility is a requirement**, even if the task does not say so: keep public APIs, formats and behavior unless the task asks to break them; prefer add → migrate → deprecate → remove across phases.
- **Throwing research away is normal.** If the research gate shows a wrong mental model, restart research with sharper questions instead of patching it.

## Questions from subagents

`subagent` returns early when a subagent asks something; the others keep running. Answer from task.md, decision.md, plan.md, the research or the code (a quick scout is fine). Only if you truly cannot: `ask_parent` (human mode: the user answers; auto: decide). Then `subagent_continue` with precise answers. Unanswered questions block that subagent.

## Subagents and models

Discovery roles (size discovery, see the stage cards): `strategist` (Fable: frame, depth, decision - brief it with file paths, never with pasted text, never ask it to search), `gatherer`, `ideator-deepseek`, `ideator-gemini`, `screener`, `experimenter`, `experiment-auditor`, `red-team`.
Roles: `scout`, `mikado-prober`, `rpi-researcher`, `rpi-research-reviewer`, `rpi-planner`, `rpi-plan-reviewer`, `rpi-implementer`, `rpi-implement-reviewer`, `reviewer`, `worker`. The user sets each role's model and thinking level with `/orchestra`; do not override them unless a task clearly needs it.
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

In chat: the cost table from the `done` transition (who spent what, which model); outcome in two sentences (discovery no-go: what was tested, why nothing survived, the most promising direction); what changed (files/phases); how to verify manually; decisions and assumptions (from decisions.md); known issues; the AGENTS.md proposal (apply with `/skill:project-context`); artifacts path; branch/commits.
