---
name: rpi-plan
description: Turn a task (and research) into a phased implementation plan - sequential phases, orthogonal parallel work packages with file ownership, automated and manual success criteria, no open questions. Use when asked to plan a change, or after rpi-research.
---

# RPI plan

## For humans: what this does and why

A plan turns research into steps small enough to review and safe enough to execute: phases
that each leave the build green and can be verified on their own, and inside each phase
*work packages* that different agents can do in parallel because they never touch the same
files. It follows a named change pattern (for example "expand / migrate / contract"), pins
untested behavior with tests first, and traces every requirement to the phase and the test
that delivers it. You review the plan, not the code: it is where your corrections are cheapest.

Second step of research -> plan -> implement. A bad line of plan becomes hundreds of bad lines of code, so be skeptical, verify against the code, and resolve every question before the plan is final.

> Inside an active `/rpi` flow, follow the flow's stage card (`rpi_status`) instead; this skill is the standalone, interactive version.

```mermaid
flowchart TD
    A(["task + research"]) --> R["1. read everything given"]
    R --> V["2. verify key facts in the code"]
    V --> AL{"3. align with the user: understanding, questions, options, phase outline"}
    AL -->|changes| V
    AL --> PT["pick the change pattern(s): expand/contract, branch by abstraction, flag, leaves first, ..."]
    PT --> W0{"untested behavior touched?"}
    W0 -->|yes| P0["phase 0: characterization tests that pass on today's code"]
    W0 -->|no| W
    P0 --> W["4. write the plan: phases, WPs, impact and compatibility, traceability, success criteria"]
    W --> AN{"rpi-analyze: every requirement traced, no scope creep, no contradictions?"}
    AN -->|findings| W
    AN --> O{"orthogonality + coverage: disjoint owns, every caller handled?"}
    O -->|conflict| W
    O --> RV{"5. plan review (medium / large)"}
    RV -->|blocking issues| W
    RV --> P(["6. present, iterate until approved, next: /skill:rpi-implement"])
```

## Steps

1. **Read everything given, completely**: task/ticket, research documents, related plans. No research yet and the change is non-trivial? Suggest `/skill:rpi-research` first, or gather context with a few parallel `scout`s.
2. **Verify.** Check the key facts the plan will rely on in the code (signatures, call sites, build/test commands). Use scouts for broad checks; read the central files yourself.
3. **Align with the user** (skip what they already decided; skip entirely if they asked for a one-shot plan):
   - your understanding in a few lines, with what you found (`path:line`);
   - only the questions the code cannot answer;
   - design options with trade-offs, if the approach is not decided;
   - a phase outline (names + one-line goals) for buy-in.
4. **Write the plan** with [references/plan-template.md](references/plan-template.md) to `thoughts/plans/YYYY-MM-DD-<slug>.md` (`artifactsDir` from `~/.pi/agent/orchestra.json`; default `thoughts`).
5. **Review it.** Fill the Traceability table and run the cross-document check (`/skill:rpi-analyze`). Medium/large plans: run an `rpi-plan-reviewer` subagent (owns its review file; it includes those checks) and fix what it finds. Always do the orthogonality check below yourself.
6. **Present** the path, the phases, and what needs the user's attention. Iterate until approved. Next step: `/skill:rpi-implement <plan>`.

## Planning rules

- **Pick a change pattern** and name it in the plan's Approach: expand / migrate / contract, branch by abstraction, strangler fig, feature flag, characterization first, leaves first, sharded large-scale change - see [references/change-patterns.md](references/change-patterns.md) (each with its diagram and phase shape). Most library changes combine two or three.

- **Phases are sequential.** Each depends only on earlier phases, leaves the build green, and is verifiable on its own. Shared contracts (types, interfaces, headers, schemas, build/config files) come first so later work can run in parallel.
- **Work packages (WPs) inside a phase are orthogonal**, so they can run as parallel subagents:
  - disjoint `Owns` (the exact files/globs each WP may modify);
  - no WP needs another WP's output from the same phase;
  - no shared mutable resource (same generated file, port, database, build output, lockfile).
  Two changes to one file belong in one WP, or in different phases.
- Each WP: owned files, the change, the **contract** it must honor (signatures, data shapes), and verification commands.
- **Success criteria per phase**: Automated (exact commands: build, tests, lint, type-check) and Manual (what a person checks).
- **No open questions** in the final plan. Decide, ask, or research - then write it down.
- **Phases stay reviewable**: roughly one sitting of human review each (as a guide, a few hundred changed lines or a dozen files). Bigger means split, unless the change is mechanical.
- **Mechanical bulk edits** (renames, signature changes across many call sites, import moves) follow `/skill:large-scale-change`: a codemod script instead of hand edits; an *expand* phase (new form next to the old), a *migrate* phase with one WP per shard (`../large-scale-change/scripts/shards.mjs` gives disjoint `owns`, so shards run in parallel, each built, tested and committed alone), and a *contract* phase that removes the old form once the dry run finds nothing left.
- **Bug fixes start with a failing test** that reproduces the bug, in the same phase as the fix or the one before.
- **Untested behavior is pinned first.** When the change touches behavior no test covers, phase 0 adds characterization tests (`/skill:characterization-tests`) that pass on the unchanged code; later phases may change their recorded output only where the plan says the behavior changes.
- **Every caller is accounted for.** With an impact map: each reference is either changed by a WP or listed as unaffected with a reason.
- **Compatibility**: unless the task asks for a break, keep public APIs, formats and behavior: add the new path, migrate callers, deprecate, remove later (later phase or a follow-up). Say which public items change and how dependents are affected.
- **Targeted verification**: each WP names a fast command for its area (from the baseline); the full suite runs once per phase.
- Include **Not doing** to prevent scope creep; follow existing conventions; prefer incremental, testable changes; consider migration and rollback.

## Orthogonality check (do it for every phase)

| WP | Owns | Reads (from other WPs) | Shared resources |
|---|---|---|---|

Any file in two WPs, any "reads" entry pointing at a WP of the same phase, or any shared resource → merge the WPs or move one to a later phase.
