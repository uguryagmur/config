---
name: rpi-implement
description: Implement an approved plan phase by phase - parallel subagents for the orthogonal work packages of each phase, verification and review after every phase, plan checkboxes and progress kept up to date. Use when asked to implement or execute a plan.
---

# RPI implement

## For humans: what this does and why

Executes an approved plan one phase at a time: one implementer subagent per work package
(in parallel, each limited to its own files - edits outside them are blocked), then the
phase's checks, a review, a record of what was done in the plan, and a pause for you to
check what only a human can. When reality differs from the plan, small differences are
fixed and noted; big ones stop the run and come back to you with options.

Third step of research -> plan -> implement. The plan is your guide; your judgment matters when reality differs.

> Inside an active `/rpi` flow, follow the flow's stage card (`rpi_status`) instead; this skill is the standalone version.

```mermaid
flowchart TD
    A(["approved plan"]) --> S["start: read the plan, resume at the first unchecked item"]
    S --> D["1. dispatch: one implementer per WP, disjoint owns"]
    D --> Q["2. answer questions"]
    Q --> I{"3. integrate: phase checks, only NEW failures vs baseline"}
    I -->|plan does not match reality| X{"small and inside the phase?"}
    X -->|yes| D
    X -->|no| U(["stop: present the issue and options to the user"])
    I --> RV{"4. review (medium / large phases)"}
    RV -->|must fix| D
    RV --> RC["5. record: checkboxes, Progress section"]
    RC --> M["6. pause for manual verification"]
    M -->|next phase| D
    M --> E(["done"])
```

## Start

- Read the plan completely, including existing checkmarks (`- [x]`) and Progress sections. Resuming? Trust completed items; start at the first unchecked one.
- Read the task/research the plan links to, and the files of the current phase.
- Git: if the working tree is clean, offer a branch (`git switch -c <name>`). Commit per phase only if the user agrees.

## Each phase

1. **Dispatch.** Several WPs → one `subagent` call with one `rpi-implementer` per WP. `owns` = the WP's files, exactly as in the plan. Brief: the WP section, the phase goal, contracts, verification commands, "report plan mismatches". A single small WP → implement it yourself.
2. **Answer questions** that come back with `subagent_continue`; ask the user (`ask_parent`) only for real decisions.
3. **Integrate and verify.** Run the phase's automated success criteria once (yourself, or a `worker` if the output is long). If the research or plan recorded a baseline test result, only NEW failures count against the phase; list pre-existing ones. Fix integration problems; small ones yourself.
4. **Review.** Medium/large phases: `rpi-implement-reviewer` (read-only, owns its review file). Fix must-fix findings (back to step 1 for the affected WPs).
5. **Record (intentional compaction).** Check off the plan items, fill the phase's Progress section: what was done, deviations, files, results. This is what a fresh context would need to continue.
6. **Pause for manual verification** unless the user asked you to run several phases in a row:

```
Phase <n> complete - ready for manual verification
Automated checks passed: <list>
Please check: <manual criteria from the plan>
```

Do not check off manual items until the user confirms.

## When the plan does not match reality

Stop and think about why. Small and inside the phase's files: adapt and note it in Progress. Otherwise present:

```
Issue in phase <n>:
Expected: <plan>   Found: <reality>   Why it matters: <impact>
Options: <a> / <b> (recommended: ...)
```

## Rules

- Full implementations only: no stubs, TODOs or placeholders.
- Never let two parallel workers own the same file (the subagent tool refuses overlapping `owns`).
- Keep your own context lean: workers produce reports, you keep the plan and decisions.
