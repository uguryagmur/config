---
name: harness-eval
description: Use when comparing two versions of skills, stage cards, agent prompts, compaction settings or models to see whether a harness component earns its cost - runs the same small tasks in variants and reports cost, time, loops and failures.
---

# Harness eval

Every component of a harness encodes an assumption about what the model cannot do alone; remove one component at a time and measure.

## Steps

1. **Tasks:** pick 2-4 small tasks with a known good solution (merged PRs of an open-source C++ project, or small bug fixes; checkouts `../catch2` and `../catch2-pr` sit next to the config repo). Write each task prompt to a file **before** changing anything; every variant gets the same prompt.
2. **Variants:** a variant is one setup: a git ref or copy of the `pi/` package plus the `settings.json`/`orchestra.json` it uses. Change ONE thing between variants; keep models and cheap-model settings as configured; do not tune a task to a variant.
3. **Runs:** before each run say that it costs money and give the total expected runs (tasks x variants x repeats). Run every (task, variant) pair at least twice: scratch clone/worktree of the target project, `PI_CODING_AGENT_DIR` = scratch agent dir whose `settings.json` `packages` points at the variant's `pi/` (see `/home/admin/Shop/config/AGENTS.md`, Testing: "real pi behaviour"), then `/rpi auto <task>`.
4. **Collect:** `node scripts/harness-eval.mjs <label>=<run-dir>[,<run-dir>...] ... [--json]` over the `thoughts/rpi/<run-id>/` directories. It prints total cost, wall time, subagent tasks/failures, review loops per gate, `changes` verdicts and refused transitions, `rpi_record` decisions, final stage and top role costs; `?` means missing data.
5. **Judge:** complete the table by hand with tests passed vs baseline (run them or a script), review findings left and human correction time (owner fills in); also record orchestrator steps skipped and rails that refused transitions (count from `log.md`).
6. **Report:** write the table and verdict to `thoughts/harness-eval/<date>-<slug>.md` using [references/report-template.md](references/report-template.md). A variant is **better** only when the result holds on at least 2 runs and 2 tasks; otherwise write **no evidence**. Never conclude from one run.
