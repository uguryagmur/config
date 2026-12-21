---
name: rpi-analyze
description: Use when checking that a plan covers a task before approving it, or after writing a plan: cross-checks task, research, decision and plan, producing a traceability matrix and findings.
---

# RPI analyze - is the plan consistent with everything else?

Read-only cross-check of the change's documents. Standalone version; in `/rpi` the plan reviewer runs it (`rpi_status`).

## Inputs

Whatever exists: task/ticket; baseline **Constraints** and **compatibility boundaries**; research; decision; plan. Files live under `artifactsDir` (`~/.pi/agent/orchestra.json`; default `thoughts`).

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

Write `thoughts/plans/<plan-name>-analysis.md`:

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
