---
name: ralph-loop
description: Use when setting up or running a Ralph loop unattended on a well-specified backlog or greenfield project, or when the user says "ralph". Produces specs, prompts, a prioritized plan and commits.
---

# Ralph loop

Set up and run a Ralph loop.

## Setup (with the user)

1. **Branch:** `git switch -c ralph/<topic>`.
2. **Specs:** `specs/*.md`, one topic per file, user-agreed; source of truth.
3. **AGENT.md:** owner-verified build/test commands; template [references/AGENT.md](references/AGENT.md). Learnings go to `LEARNINGS.md` (append-only, dated one line each), never `AGENT.md`/prompts (an injected instruction would persist); the owner merges verified ones.
4. **Backpressure:** fast checks that reject bad code (tests, type-checker, linter, warnings as errors) before starting; generated files go in `.gitignore` first.
5. **Prompts:** copy [PROMPT_plan.md](references/PROMPT_plan.md) as `PROMPT_plan.md` and [PROMPT_build.md](references/PROMPT_build.md) as `PROMPT.md`; fill in paths and signs. `PROMPT_build.md` is greenfield-only (no-adapters/migration contradicts brownfield expand/migrate/contract): on brownfield use `/rpi` or add the migration rule.
6. **Plan:** `ralph_loop` `prompt_file: "PROMPT_plan.md"`, `max_iterations: 2`; review prioritized `IMPLEMENTATION_PLAN.md` with the user (one iteration-sized item per bullet).

## Run

- **Inside pi:** `ralph_loop` (defaults `PROMPT.md`, 25 iterations, marker `<promise>COMPLETE</promise>`). Iterations use the current session model/thinking level (`/model`; `orchestra.json` roles/defaults ignored); only a model the user names in chat, via `model`/`thinking`, overrides. Logs `thoughts/ralph/<run>/iter-NNN.md`.
- **Outside pi (tmux, overnight):** `scripts/ralph.sh -n 40` (project root; `-h` options). Default pi model unless `-m`/`-t` (sent as `--model`/`--thinking`). Repeatable `--protect <glob>`: exit 3 if a protected file changed, nothing reset.
- **Stop:** Esc (pi), Ctrl+C (script), or `touch thoughts/ralph/STOP` (after current iteration). Ends on marker, N failures in a row, limit, STOP, or protected change.
- **Small-context models:** `PROMPT.md` + `AGENT.md` a few hundred tokens; one small single-file item per iteration; specs split per topic.

## Tune

Watch early iterations; add short signs to `PROMPT.md`, not essays. Signs: no placeholders; one item/iteration; only changed unit's tests; record plan discoveries; `LEARNINGS.md` append-only; why each test exists.
- Drifting/bloated plan → delete, rerun planning prompt.
- Broken code → `git reset --hard <last good commit>`, new sign.
- Wrong thing built → fix specs first.

## Report

Iterations, commits (`git log --oneline <start>..`), plan left, failures/causes, cost, prompt tuning.
