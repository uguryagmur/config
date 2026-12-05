---
name: rpi-analyze
description: Cross-check the documents of a change against each other before implementing - every requirement and constraint traced to a phase and a test, every planned work package traced back to a requirement, no contradictions between task, research, decision and plan. Read-only; produces a traceability matrix and a findings list. Use after writing a plan, before approving it, or when asked whether a plan covers the task.
---

# RPI analyze - is the plan consistent with everything else?

## For humans: what this does and why

By the time a plan exists there are four or five documents: the task, research, the chosen
idea, the plan - written at different times, often by different agents. They drift: a
requirement gets lost between research and plan, the plan quietly does more than asked, a
constraint stated in the baseline ("no new dependencies", "keep the wire format") is
violated by a phase, the same thing gets two names. GitHub's Spec Kit has a step for
exactly this (`/analyze`); this skill is the same idea for our documents.

It **changes nothing**. It reads the documents and produces two things:
1. a **traceability matrix**: each requirement and constraint → the phase/work package
   that delivers it → the test or command that proves it;
2. a **findings list**, by severity, each with where it is and how to fix it.

```mermaid
flowchart TD
    A(["task, baseline (constraints), research, decision, plan"]) --> R["1. extract: requirements, constraints and compatibility boundaries, plan items"]
    R --> M["2. build the matrix: requirement -> phase / WP -> verification"]
    M --> G1{"requirement without a phase or without a check?"}
    M --> G2{"work package without a requirement? (scope creep)"}
    M --> G3{"constraint violated by a phase?"}
    M --> G4{"contradiction or drift between documents?"}
    G1 & G2 & G3 & G4 --> F["3. findings: CRITICAL / HIGH / MEDIUM / LOW, each with location and fix"]
    F --> V{"any CRITICAL?"}
    V -->|yes| X(["plan is not ready: fix before approving"])
    V -->|no| OK(["ready, with the listed risks"])
```

## When to use it

- After a plan is written and before it is approved (in `/rpi`, the plan reviewer does this as part of plan review).
- Before the final review, to check every requirement against its evidence.
- Any time you ask "does this plan actually cover the ticket?".

## Inputs

Whatever exists: the task/ticket; the baseline's **Constraints** (project rules with evidence)
and **compatibility boundaries** (what this task must not change); research documents;
decision; plan. Inside an `/rpi` run they are in the run directory.

## Checks

| Check | Finding when | Default severity |
|---|---|---|
| Coverage | a requirement or boundary has no phase/WP | CRITICAL |
| Verifiability | a requirement has a phase but no test/command/observable check | HIGH |
| Constraint | a phase violates a constraint or boundary (new dependency, API break, format change, platform) | CRITICAL |
| Scope | a WP does something no requirement asks for | MEDIUM (HIGH if risky) |
| Consistency | task, research, decision and plan disagree (numbers, names, behavior, chosen idea) | HIGH |
| Terminology | one concept, two names (or one name, two concepts) | LOW |
| Ambiguity | vague words in requirements or criteria ("fast", "robust", "handle errors") without a measurable check | MEDIUM |
| Ordering | a phase uses something a later phase creates | CRITICAL |

## Output

Write (standalone) `thoughts/plans/<plan-name>-analysis.md`, or (in `/rpi`) the
`## Traceability` section of the plan plus the findings in the plan review:

```markdown
## Traceability
| # | Requirement / constraint (source) | Phase / WP | Verification | Status |
|---|---|---|---|---|
| R1 | export rows as CSV (task.md) | 2 / WP 2.1 | `cargo test csv_export` | planned |
| C1 | JSON API response unchanged (baseline: boundary) | all | snapshot test api_orders.json (phase 0) | planned |

## Findings
| Severity | Check | Where | Problem | Fix |
|---|---|---|---|---|
| CRITICAL | Coverage | task.md "pagination" | no phase handles pagination | add WP 2.2 or move to Not doing with the user's OK |
```

Status values: planned → done (with evidence: test name, commit) or not met (final review).

## Rules

- Read-only: report, do not edit the documents (the plan's author fixes them).
- Every finding names its location (document + section or `path:line`) and a concrete fix.
- A requirement moved to "Not doing" needs the user's agreement; flag it, don't accept it silently.
- Keep the matrix short: one row per requirement, not per sentence.
