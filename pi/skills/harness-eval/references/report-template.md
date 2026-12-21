# Harness eval: <date> - <slug>

Question / hypothesis: <one line: which component, which assumption, what would disprove it>

- Tasks (prompt files): <path> ...
- Variants: <label> = <git ref / copy + settings change> ...
- Runs: <tasks x variants x repeats> expected, <actual> done; models unchanged (<orchestra.json ref>)

## Collected table

Paste the output of `node scripts/harness-eval.mjs ...` here, then add the human columns.

| Label | Runs | Cost USD (avg [min-max]) | Wall time (avg [min-max]) | Tasks | Failed | Loops (disc/res/idea/plan/impl/final) | Changes | Refused | Decisions | Final stage | Top 3 roles | Tests vs baseline | Findings left | Human correction |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|---|---|
| A | 2 | | | | | | | | | | | pass / fail (n/m) | must-fix: n, should-fix: n | minutes |

`Tests vs baseline`: run the project's tests (or the task's check script) on each run's final
tree; record passed/failed against the baseline recorded in the task prompt.
`Findings left`: unreviewed or known issues in the final tree / review reports.
`Human correction`: owner's time fixing or re-asking after the run.
`Steps skipped` / `Refused transitions`: count from `log.md` (e.g. no implementation-review
transition between two `implement` lines = a skipped review or a missed transition).

## Verdict

<label> is **better / worse / no evidence** than <baseline>: one paragraph naming the
metrics that held on at least 2 runs and 2 tasks, and the one component changed. If the
result appeared in only one run or one task, write **no evidence**.
