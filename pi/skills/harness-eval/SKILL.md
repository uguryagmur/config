---
name: harness-eval
description: Use when comparing two versions of skills, stage cards, agent prompts, compaction settings or models to see whether a harness component earns its cost - runs the same small tasks in variants and reports cost, time, loops and failures.
---

# Harness eval

Each part of a harness assumes the model cannot do something alone. Change or remove one part at a time and measure.

1. **Tasks:** 2-4 small tasks with a known good solution (merged PRs of an open-source C++ project, small bug fixes; the checkouts `../catch2` and `../catch2-pr` sit next to the config repo). Write each prompt to a file before changing anything, and use the same prompt for every variant.
2. **Variants:** a git ref or copy of the `pi/` package plus its `settings.json` and `orchestra.json`. Two variants differ in ONE thing.
3. **Runs:** first tell the user the expected number of runs (tasks x variants x repeats, at least 2 repeats) and that they cost money. Each run uses a scratch clone or worktree of the target project and a scratch `PI_CODING_AGENT_DIR` whose `settings.json` `packages` points at the variant's `pi/` (see `/home/admin/Shop/config/AGENTS.md`, Testing). Then run `/rpi auto <task>`.
4. **Collect:** `node scripts/harness-eval.mjs <label>=<run-dir>[,<run-dir>...] ... [--json]` over the `thoughts/rpi/<run-id>/` directories prints cost, wall time, subagent failures, review loops, refused transitions, decisions, final stage and top role costs. `?` means missing data.
5. **Judge:** add what the script cannot see: tests against the baseline, review findings left, orchestrator steps skipped (from `log.md`), and the owner's correction time.
6. **Report** with [references/report-template.md](references/report-template.md) to `thoughts/harness-eval/<date>-<slug>.md`. A variant is **better** only when the result holds on at least 2 runs and 2 tasks. Otherwise the verdict is **no evidence**, because single `/rpi` runs are mostly noise.
