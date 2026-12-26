# The `/rpi` flow, and Ralph loops

`/rpi` takes a bigger change through **research → plan → implement**. The main pi session is the
*orchestrator*: it sends subagents to read, write and test, keeps every result in files, and stops at gates
where you decide. The method follows [ACE-FCA](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/ace-fca.md).
A [Ralph loop](#ralph-loop) is the simple alternative for a long list of small items.

**Use it** for changes across several files, risky changes and unfamiliar code. **Skip it** for a fix or a small
feature: just ask pi, that is faster and cheaper ([which way of working?](getting-started.md#which-way-of-working)).

## A run, step by step

1. **Prepare:** commit or stash your work, and check that the Qwen server is reachable (most subagents run on it).
2. **Start:** `/rpi human Add CSV export to the report page. Keep the JSON API unchanged. Done when ...`
   The more precise the task and the way to verify it, the better the run.
3. **Watch or leave.** The widget above the editor shows the stage. `/rpi status` explains it, `Alt+A` opens the
   subagents' reports.
4. **Decide at the gates.** A dialog shows a summary and asks you to approve, revise with feedback, send it back,
   switch to auto, or stop. Read the files, not only the summary: `:RpiRun` in nvim opens the run's folder.
5. **Review each phase:** every phase is one commit on the branch `rpi/<run-id>`. In nvim, `Space g l` shows the
   last one and `Space g m` the whole branch ([recipe](nvim.md#after-an-rpi-run)).
6. **Finish:** read `summary.md`, try the manual checks, then merge the branch yourself. pi never pushes.

### What to look for at each gate

| Gate | Open | Ask yourself |
|---|---|---|
| research | `decision.md`, `research/02-impact.md` | Is this really how the code works? Is a caller or user missing? Is there a simpler idea? |
| plan | `plan.md` (before it, medium and larger runs show you a two-page outline) | Would I build it in this order? Can I check each phase? Is "Not doing" right? |
| final | `summary.md`, `reviews/final-review-*.md`, the diff | Is every requirement met, with evidence? Which known issues do I accept? |
| discovery (only discovery tasks) | `discovery/decision.md` | Do I believe the winning result? What are the red team's risks? |

The research and plan gates are where you have the most influence. A good mix: human mode until the plan is
approved, then `/rpi mode auto` for the implementation.

## Commands

| Command | Does |
|---|---|
| `/rpi <task>` | start; asks for the mode |
| `/rpi human <task>` / `/rpi auto <task>` | start in that mode |
| `/rpi status` / `/rpi cost` | stage, budgets and next steps / cost per role |
| `/rpi mode auto` / `/rpi mode human` | switch in the middle of a run |
| `/rpi resume [id]` | continue after a restart, a crash or `/new` |
| `/rpi list` | the runs of this project |
| `/rpi abort` / `/rpi detach` | stop the run / hide it (you can resume it) |

## Modes

| | human | auto |
|---|---|---|
| Gates | a dialog asks you | the orchestrator checks itself against a list and goes on |
| Questions nobody below can answer | come to you | the orchestrator decides and records it in `decisions.md` |
| The model stops early | it waits for you | it is told to continue (up to 3 times) |

Loops you ask for at a gate do not count against the review budgets.

## Overnight

```bash
dev ~/Projects/app
# in pi:  /orchestra show     which models, what will it cost?
# in pi:  /rpi auto <detailed task, including how to verify it>
# Ctrl+/ then d               detach; it keeps running
```

In the morning: `dev ~/Projects/app`, read `summary.md` and `decisions.md`, then the diff
(`git diff main...rpi/<run-id>`, or `:RpiReview run` in nvim). Not what you wanted? `/rpi mode human` and give
feedback, or delete the branch.

---

The rest of this page explains how it works inside.

## The flow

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

The `rpi_*` tools only allow these moves, and each move hands the orchestrator the instructions of the next stage
([stage cards](../pi/skills/rpi-flow/references/stages.md)). The diagram is a copy of the one in
[`rpi-flow/SKILL.md`](../pi/skills/rpi-flow/SKILL.md); `check-sync.mjs` keeps them equal.

## Task size and review budgets

The orchestrator sizes the task first. The size decides which documents are required (the tools refuse to skip
them) and how many review loops each gate may take:

| Size | Required before moving on | Budgets: extra discovery rounds / research review / idea check / plan review / implement review (per phase) / final |
|---|---|---|
| small | nothing (baseline optional) | 0 / 1 / 0 / 1 / 1 / 1 |
| medium | `research/01-baseline.md` (impact map recommended) | 0 / 2 / 1 / 2 / 2 / 1 |
| large | `research/01-baseline.md`, `research/02-impact.md` | 0 / 3 / 1 / 3 / 3 / 2 |
| brownfield | `research/01-baseline.md`, `research/02-impact.md` | 0 / 4 / 2 / 4 / 3 / 2 |
| discovery | `discovery/frame.md`; dossier, ideas, shortlist; locked preregistrations, audits, red team, `decision.md` (see below) | 1 / 2 / 1 / 2 / 2 / 1 |

It can change the size or a budget later with a reason, up to `budgetCeiling` (6). When a budget is used up it has
to decide instead of looping.

## Large existing codebases

Big refactorings usually fail because of a wrong belief ("this can move", "nobody calls that"), not because of the
code. So larger tasks must produce, before an idea is chosen:

| Document | Contents |
|---|---|
| `research/01-baseline.md` | commands and durations, fast tests per area, **which tests already fail** (later only new failures count), project constraints |
| `research/area-<n>-*.md` | facts per area, gathered once. These researchers see the questions but not the ticket, so they report facts instead of opinions |
| `research/02-impact.md` | every reference of what would change, the public API, dependencies down to the leaves |
| `research/03-probe-<idea>.md` | a [Mikado probe](../pi/skills/mikado-probe/README.md): the risky change tried in a throwaway copy, and what broke |

The plan then handles every reference, names a [change pattern](../pi/skills/rpi-plan/references/change-patterns.md),
keeps public APIs compatible unless you ask for a break, and pins untested behavior with tests first.

## Discovery

For tasks where the idea itself is unknown ("find a faster algorithm for ...", "find a strategy that beats ...").
Say in the task that it is a discovery task. It runs the [idea-discovery](../pi/skills/idea-discovery/README.md)
steps first and then builds the winner.

### Your part, step by step

1. **Start** with the goal, how success is measured, and your limits:

   ```text
   /rpi human Discovery task: find a faster way to deduplicate our 50 GB log files. Success: at least 30% less
   wall time than `sort -u` on the sample in data/logs, same output. Limits: 16 GB RAM, no new services.
   ```
2. **Correct the frame.** pi shows `discovery/frame.md` and asks. This is your most important moment, because every idea
   is judged by it. Is the metric what you really want? Are all costs included? When is an idea dead?
3. **Wait.** pi collects ideas, builds the data, runs the tests and audits what passed. `/rpi status` shows how many ideas
   were tried and the best corrected p so far.
4. **Decide at the gate.** Read `discovery/decision.md` first, then `significance.md` and the red team's risks of the
   chosen idea. Approve it, or ask for another round and say what should be different.
5. **Go** continues with research, plan and implementation of the winner. **No-go** ends the run; `graveyard.md` keeps what
   did not work and why.

### What happens in each stage

| Stage | What happens | Who |
|---|---|---|
| baseline | `discovery/frame.md`: metric and baseline, test protocol (holdout, costs, sample size, variant budget), kill criteria, rubric, lenses | strategist |
| discover | dossier (sourced facts, data, prior art) → idea cards from 3-5 lenses → depth round → two screeners → shortlist | gatherers, ideators, strategist, screeners |
| experiment | one shared data set, audited once and locked (`discovery/data/`) → preregistrations locked (`rpi_config preregister`) → experiments in parallel, each with one run on the locked holdout → audits of every pass → significance after counting every test → red team of ≤ 3 finalists → `discovery/decision.md` → gate `discovery` | worker, screeners, experimenters, experiment auditor, red team, strategist |
| then | **go** → research / plan / implement build the chosen idea; **no-go** with budget → another round from `discovery/graveyard.md`; **no-go** → done | |

### What keeps the result honest

A result counts only if its test was locked before the experiment ran, the data did not change in between, and every
pass is audited. The tools check all three.

**The holdout is locked.** The holdout is the part of the data kept for one final test, for example the last year. It
only proves something if nobody looked at it before, so pi enforces that:

1. The data worker puts it into `discovery/data/holdout/`. For experimenters that folder is empty and their network is off.
2. An experimenter tries its variants on the other data and writes the numbers and its choice to `validation.md`.
3. It calls `release_holdout`. pi logs the time in `discovery/holdout.log`, copies the experiment's code to
   `discovery/releases/<id>/` and opens the holdout for this idea only.
4. The auditor compares the code with that copy. "Go" is refused for a pass without a release or with a changed choice.

An idea that already used the holdout gets no second look under a new name (`I-03v2`). Limits: your main session can still
read the folder, and without a working [sandbox](pi.md#the-sandbox) only the file tools are blocked (the log then says
`no-sandbox`). Later rounds use the same holdout for new ideas, which is why the ideas are counted:

**Luck is counted too.** The more ideas are tried, the more likely one looks good by accident, so `/rpi` corrects the
p-values over all rounds (`discovery/significance.md`):

| Column | Meaning |
|---|---|
| Corrected p | corrected for the number of **ideas** (Holm). "Go" is refused above alpha (`Alpha:` in the frame, default 0.05) |
| Strict p | corrected for every **variant** of every idea. This is the honest number if the holdout was looked at too early |

If only the corrected p passes, the result depends on the holdout having stayed untouched: `holdout.log` and the audit show it.
`/rpi status` shows how much was tried so far. "No-go" is a useful result too.

## Files of a run

Everything is in `thoughts/rpi/<run-id>/`:

| File | Contents |
|---|---|
| `task.md` | the task |
| `research/01-baseline.md` | code map, build/test commands and durations, current test result |
| `discovery/` | discovery runs: `frame.md`, `dossier-<n>-<topic>.md` → `dossier.md`, `ideas/<role>-<lens>.md` → `ideas.md`, `screen-a.md` / `screen-b.md` → `shortlist.md`, `data/` (`CARD.md`, loader, files, `SHA256SUMS`) + `audit-data.md`, `prereg-<id>.md` + `prereg.lock`, `experiments/<id>/`, `holdout.log` + `releases/<id>/`, `results-`, `audit-`, `redteam-<id>.md`, `significance.md`, `graveyard.md`, and `discovery/decision.md` (go / no-go) |
| `research/repo-map.md` | ranked definitions of a large repository (scouts start from it) |
| `research/02-impact.md` | every reference of the touched symbols, public API, dependency depth |
| `research/03-probe-<idea>.md` | Mikado probe: prerequisite graph, leaves to start with, surprises |
| `research/00-questions.md`, `area-<n>-*.md`, `idea-<n>-*.md` | research questions, facts per area, one doc per idea |
| `decision.md` | chosen idea and why it beats the others (the discovery run's own go / no-go decision is `discovery/decision.md`) |
| `plan-outline.md`, `plan.md`, `progress.md` | the two-page outline (human mode, medium and larger), the plan (phases, work packages, criteria), what was done |
| `reviews/` | every review (research, idea check, plan, each phase, final) |
| `summary.md` | the final summary |
| `decisions.md` | every decision, assumption, risk and your gate feedback |
| `log.md` | timeline of transitions, budgets, gates, compactions |
| `handoff.md` | the orchestrator's notes at the last intentional compaction |
| `agents/` | every subagent's report: status, model, cost, the brief, the report (`/agents` to browse) |
| `costs.jsonl` / `costs.md` | cost per subagent task (written as tasks finish) / the table per role at the end (`/rpi cost` any time) |
| `agents-md-proposal.md` | lessons of the run for the project's AGENTS.md (verified commands, constraints, pitfalls); you decide whether to apply it |
| `state.json` | the flow state (resume uses it) |

The code is on the branch `rpi/<run-id>` with one commit per phase (if nothing outside `thoughts/` was
uncommitted at the start).

## What keeps a run on track

- **File ownership:** parallel implementers own different files; edits elsewhere are blocked and stray changes
  reported. Compiled projects get one worktree and build directory per work package.
- **Honest tests:** implementers may not skip, loosen or special-case tests; `test-integrity.sh` flags it for the
  reviewer.
- **Stale research:** if commits from outside the run changed files that the research cites, the claims are
  checked again before planning and implementing.
- **Context:** when the orchestrator's context passes 60% or 150k tokens, it writes `handoff.md`, is compacted and
  continues by itself. Limits: `contextCompactPercent` and `contextCompactTokens` in
  [`orchestra.json`](pi-models.md#orchestrajson-reference).
- **Restarts:** the state is on disk, so `/rpi resume` continues after a crash or reboot.

---

## Ralph loop

The same prompt, a fresh agent, one item per round, until the list is done. Good for new code, ports, migrations
and long lists of well-described items with fast tests. For existing complex code use `/rpi`.

1. Say *"set up a ralph loop for ..."*. pi writes `specs/`, `AGENT.md`, the prompts and `IMPLEMENTATION_PLAN.md`
   with you. Take your time here: the files are all the agent knows.
2. Pick the model. `ralph_loop` in pi uses the session's model and thinking level (choose with `/model`). `ralph.sh`
   starts a new pi for every round, which uses your default model (`pi/settings.json`, now Claude Sonnet 5.6, paid)
   unless you pass `-m` and `-t`.
3. Start it on its own branch:

| Where | How |
|---|---|
| in pi | *"run the loop"* (progress shows live, `Esc` stops) |
| in tmux, overnight | `~/Shop/config/pi/skills/ralph-loop/scripts/ralph.sh -n 40` in the project (`-m` model, `-t` thinking, `--protect 'tests/**'` stops when a protected file changes) |
| stop after the current round | `touch thoughts/ralph/STOP` |

Every round commits. Logs are in `thoughts/ralph/<run>/`, and what the agent learned is in `LEARNINGS.md` for you to
review. Watch the first rounds: one short line added to `PROMPT.md` usually fixes a bad habit.
[More](../pi/skills/ralph-loop/README.md).
