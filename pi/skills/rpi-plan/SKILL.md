---
name: rpi-plan
description: Use when asked to plan a change, or after rpi-research: turns a task and research into a phased plan with orthogonal work packages, success criteria and no open questions.
---

# RPI plan

Turn a task (and research) into a phased implementation plan other agents can execute. Inside `/rpi`, follow the flow's stage card (`rpi_status`) instead; this is the standalone, interactive version.

1. **Read and verify.** Read the task, research and related plans; check key facts in the code (`path:line`). No research yet and non-trivial? Suggest `/skill:rpi-research`.
2. **Align with the user** (skip what they decided or if they asked for a one-shot plan): understanding with `path:line`, only questions the code cannot answer, design options with trade-offs if undecided, phase outline (names + one-line goals).
3. **Write the plan** with [references/plan-template.md](references/plan-template.md) to `thoughts/plans/YYYY-MM-DD-<slug>.md` (`artifactsDir` from `~/.pi/agent/orchestra.json`; default `thoughts`).
4. **Review.** Fill the Traceability table and run `/skill:rpi-analyze`. Medium/large plans: dispatch `rpi-plan-reviewer` and fix its findings.
5. **Present** the path, phases and what needs the user's attention. Iterate until approved. Next: `/skill:rpi-implement <plan>`.

## Planning rules

- **Change pattern:** name one in the Approach from [references/change-patterns.md](references/change-patterns.md).
- **Phases are sequential.** Each depends only on earlier phases, leaves the build green and is verifiable on its own. Shared contracts (types, interfaces, headers, schemas, build/config files) come first.
- **Work packages (WPs) inside a phase are orthogonal:** disjoint `Owns`, no WP needs another WP's output, no shared mutable resource (generated file, port, database, build output, lockfile). Two changes to one file: one WP or different phases. Each WP lists owned files, the change, the **contract** it honors (signatures, data shapes) and verification commands.
- **Orthogonality check:** for every phase, prove the WPs pass the check in [../parallel-orchestration/SKILL.md](../parallel-orchestration/SKILL.md#4-prove-orthogonality-for-every-wave).
- **Success criteria per phase:** Automated (exact commands: build, tests, lint, type-check) and Manual (what a person checks).
- **No open questions** in the final plan: decide, ask or research, then write it down.
- **Phases stay reviewable:** about one human review sitting each (a few hundred lines or a dozen files). Bigger: split, unless mechanical.
- **Mechanical bulk edits** follow `/skill:large-scale-change`: codemod, expand phase, migrate phase with one WP per shard (`../large-scale-change/scripts/shards.mjs`), contract phase.
- **Bug fixes start with a failing test** that reproduces the bug, in the same phase as the fix or the one before.
- **Untested behavior is pinned first:** phase 0 adds characterization tests (`/skill:characterization-tests`) that pass on the unchanged code.
- **Every caller is accounted for:** from the impact map, each reference is changed by a WP or listed unaffected with a reason.
- **Compatibility:** unless the task asks for a break, add the new path, migrate callers, deprecate, remove later; say which public items change and how dependents are affected.
- **Targeted verification:** each WP names a fast command for its area; the full suite runs once per phase.
- Include **Not doing** to prevent scope creep.
