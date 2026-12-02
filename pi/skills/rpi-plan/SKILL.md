---
name: rpi-plan
description: Turn a task (and research) into a phased implementation plan - sequential phases, orthogonal parallel work packages with file ownership, automated and manual success criteria, no open questions. Use when asked to plan a change, or after rpi-research.
---

# RPI plan

Second step of research -> plan -> implement. A bad line of plan becomes hundreds of bad lines of code, so be skeptical, verify against the code, and resolve every question before the plan is final.

> Inside an active `/rpi` flow, follow the flow's stage card (`rpi_status`) instead; this skill is the standalone, interactive version.

## Steps

1. **Read everything given, completely**: task/ticket, research documents, related plans. No research yet and the change is non-trivial? Suggest `/skill:rpi-research` first, or gather context with a few parallel `scout`s.
2. **Verify.** Check the key facts the plan will rely on in the code (signatures, call sites, build/test commands). Use scouts for broad checks; read the central files yourself.
3. **Align with the user** (skip what they already decided; skip entirely if they asked for a one-shot plan):
   - your understanding in a few lines, with what you found (`path:line`);
   - only the questions the code cannot answer;
   - design options with trade-offs, if the approach is not decided;
   - a phase outline (names + one-line goals) for buy-in.
4. **Write the plan** with [references/plan-template.md](references/plan-template.md) to `thoughts/plans/YYYY-MM-DD-<slug>.md` (`artifactsDir` from `~/.pi/agent/orchestra.json`; default `thoughts`).
5. **Review it.** Medium/large plans: run an `rpi-plan-reviewer` subagent (owns its review file) and fix what it finds. Always do the orthogonality check below yourself.
6. **Present** the path, the phases, and what needs the user's attention. Iterate until approved. Next step: `/skill:rpi-implement <plan>`.

## Planning rules

- **Phases are sequential.** Each depends only on earlier phases, leaves the build green, and is verifiable on its own. Shared contracts (types, interfaces, headers, schemas, build/config files) come first so later work can run in parallel.
- **Work packages (WPs) inside a phase are orthogonal**, so they can run as parallel subagents:
  - disjoint `Owns` (the exact files/globs each WP may modify);
  - no WP needs another WP's output from the same phase;
  - no shared mutable resource (same generated file, port, database, build output, lockfile).
  Two changes to one file belong in one WP, or in different phases.
- Each WP: owned files, the change, the **contract** it must honor (signatures, data shapes), and verification commands.
- **Success criteria per phase**: Automated (exact commands: build, tests, lint, type-check) and Manual (what a person checks).
- **No open questions** in the final plan. Decide, ask, or research - then write it down.
- Include **Not doing** to prevent scope creep; follow existing conventions; prefer incremental, testable changes; consider migration and rollback.

## Orthogonality check (do it for every phase)

| WP | Owns | Reads (from other WPs) | Shared resources |
|---|---|---|---|

Any file in two WPs, any "reads" entry pointing at a WP of the same phase, or any shared resource → merge the WPs or move one to a later phase.
