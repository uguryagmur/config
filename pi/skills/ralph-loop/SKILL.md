---
name: ralph-loop
description: Use when setting up or running a Ralph loop unattended on a well-specified backlog or greenfield project, or when the user says "ralph". Produces specs, prompts, a prioritized plan and commits.
---

# Ralph loop

A fresh agent gets the same prompt again and again and does one backlog item per round. Everything it knows is in files, so the setup decides the quality.

## Set up (with the user)

1. **Branch:** `git switch -c ralph/<topic>`; every round commits.
2. **Specs:** `specs/*.md`, one topic per file, agreed with the user. They are the source of truth.
3. **AGENT.md:** build and test commands the owner has verified ([template](references/AGENT.md)). Rounds append what they learn to `LEARNINGS.md`, never to `AGENT.md` or the prompts, because an instruction injected there would steer every later round. The owner merges verified lines.
4. **Fast checks that reject bad code** (tests, type checker, linter, warnings as errors), and generated files in `.gitignore`.
5. **Prompts:** copy [PROMPT_plan.md](references/PROMPT_plan.md) as `PROMPT_plan.md` and [PROMPT_build.md](references/PROMPT_build.md) as `PROMPT.md`, then fill in the paths and project rules. The build prompt is for greenfield code (it forbids adapters and migration layers); for brownfield use `/rpi`, or replace that rule.
6. **Plan:** `ralph_loop` with `prompt_file: "PROMPT_plan.md"`, `max_iterations: 2`. Review `IMPLEMENTATION_PLAN.md` with the user: prioritized, one round per bullet.

## Run

- **In pi:** `ralph_loop` (defaults: `PROMPT.md`, 25 iterations, marker `<promise>COMPLETE</promise>`). It runs on the current session's model and thinking level; set `model`/`thinking` only when the user names one. Logs: `thoughts/ralph/<run>/iter-NNN.md`.
- **In tmux, overnight:** `scripts/ralph.sh -n 40` from the project root (`-m` model, `-t` thinking). `--protect <glob>` (repeatable) stops with exit 3 when a round changes a protected file; it resets nothing.
- **Stop:** Esc in pi, Ctrl+C in the script, or `touch thoughts/ralph/STOP` to finish the current round first.
- **Small-context models:** keep `PROMPT.md` and `AGENT.md` to a few hundred tokens and plan single-file items.

## Tune

Watch the first rounds and correct them with one short line in `PROMPT.md` each.
- The plan drifts or bloats: delete it and run the planning prompt again.
- The code is broken: `git reset --hard <last good commit>` and add a line that prevents it. Ask the user first if it drops commits they have not seen.
- The wrong thing gets built: fix the specs.

## Report

Rounds, commits (`git log --oneline <start>..`), what is left in the plan, failures and their causes, cost, and the prompt changes you made.
