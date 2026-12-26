---
name: rpi-analyze
description: "Use when checking that a plan covers a task before approving it, or after writing a plan: cross-checks task, research, decision and plan, producing a traceability matrix and findings."
---

# RPI analyze - is the plan consistent with everything else?

Cross-check the documents of a change and report; the plan's author makes the fixes. Read whatever exists of task or ticket, baseline (constraints, compatibility boundaries), research, decision and plan (under `artifactsDir` of `~/.pi/agent/orchestra.json`, default `thoughts`).

| Check | Finding when | Severity |
|---|---|---|
| Coverage | a requirement or boundary has no phase/WP | CRITICAL |
| Constraint | a phase violates a constraint or boundary (new dependency, API break, format change, platform) | CRITICAL |
| Ordering | a phase uses something a later phase creates | CRITICAL |
| Verifiability | a requirement has a phase but no test, command or observable check | HIGH |
| Consistency | the documents disagree (numbers, names, behavior, chosen idea) | HIGH |
| Scope | a WP does something no requirement asks for | MEDIUM (HIGH if risky) |
| Ambiguity | "fast", "robust", "handle errors" without a measurable check | MEDIUM |
| Terminology | one concept with two names, or one name for two concepts | LOW |

Moving a requirement to "Not doing" needs the user's agreement, so flag it.

Write `thoughts/plans/<plan-name>-analysis.md` (or the report file your brief names), one row per requirement:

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

Status is `planned`, later `met` (with evidence: test name, commit) or `not met` (final review). "Where" is a document and section, or `path:line`.
