# Idea discovery - templates

The rails of `/rpi` check these documents by size and by a few exact lines. Every document a
rail checks must be more than 200 bytes, and its **required line** must be written exactly as
in the template (e.g. `Verdict: pass`), at the start of a line - the key may be bold
(`**Verdict:** pass`), the value must not be wrapped or split.

## frame.md (strategist)

```markdown
# Frame: <goal in one line>

## Goal
What the user wants, in their words, then made precise.

## Success metric
Primary metric, how it is computed, the baseline it must beat (and why that baseline).
Secondary metrics (risk, drawdown, capacity, cost to run).

## Constraints
Money, time, compute, data access, legal / terms of service, skills, what is out of scope.
Each with its source (user, dossier, assumption - mark assumptions).

## Test protocol
- Data: sources, period, granularity; what is known at decision time (no look-ahead).
- Split: train / validation / **holdout** (exact ranges); the holdout is used once per idea.
- Costs and frictions included in every result.
- Minimum sample size and the statistic used (with its uncertainty, e.g. bootstrap CI).
- Alpha: how small the p-value must be **after** correcting for every idea tried, as its own line
  at the start of a line, e.g. `Alpha: 0.05` (the default). Fixed when the first test is locked.
- Variant budget: how many parameter settings one idea may try.

## Kill criteria
Global rules that kill any idea (e.g. "metric CI includes the baseline on the holdout",
"needs data we cannot get", "capacity below X").

## Screening rubric
5-7 criteria with weights (testable with available data, plausible mechanism, novelty vs
the dossier's prior art, cost to test, capacity, robustness).

## Lenses
6-10 genuinely different angles for the ideators (one per ideator), e.g. "market
microstructure", "behavioral bias of the other side", "data nobody uses", "timing/latency",
"combining weak signals", "contrarian to the dossier's consensus".

## Budget
Rounds (usually 2), ideas per ideator, experiments per round (4-8), finalists (≤ 3).
```

## dossier-<n>-<topic>.md / dossier.md (gatherer)

```markdown
# Dossier: <topic>
## Facts
- <fact> - source: <URL or file>, retrieved <date>
## Data sources
| Source | What | Period | Access (free / key / paid) | Format | How to get it (command) |
## Prior art
- <approach> - who, result, **why it failed or stopped working** - source
## Open questions
- what could not be verified (and why)
```

## Idea card (ideators, strategist)

```markdown
### I-<nn>: <title>
- **Mechanism:** what exactly is done, step by step.
- **Why the edge exists:** which inefficiency / who is on the other side, and why it persists.
- **Evidence so far:** dossier references, or "none - hypothesis".
- **Test:** data + method in a few sentences; rough cost to test.
- **Kill test:** the result that would kill it.
- **Source:** <role> / <lens>   (strategist: extended from I-xx, recombined I-xx + I-yy, or new)
```

## shortlist.md (orchestrator, from screen-a/b.md)

```markdown
# Shortlist (round <r>)
| Idea | Score A | Score B | Mean | Decision | Reason |
Ideas to test: I-03, I-07, ...
Rejected: one line each.
```

## data/CARD.md (worker) - the shared data set

`data/` holds the raw files as downloaded, cleaned files if needed, one loader and this card. When it is complete, run
`sha256sum <loader> <every data file> > SHA256SUMS` inside `data/`; paths there are relative to `data/`.

Every row of the holdout period goes **only** into `data/holdout/`, also the raw files: split a download that spans both and
delete the original, also from `/tmp`. pi hides that folder from experimenters until they have chosen their variant, so
the loader must work for train and validation without it. Write no holdout statistics into the card except row counts.

```markdown
# Data card
Data: shared             <- required line: "Data: shared", or "Data: none" and why no common data is needed
Loader: loader.py        <- required line when shared: the only way experiments read the data
Holdout: separate        <- required line when shared: "Holdout: separate", or "Holdout: none" and why no unseen data is needed
## Files                 (file, source URL, retrieved when, period, rows, exact download command)
## Columns               (name, meaning, unit, type, **when it is known** relative to the decision)
## Cleaning              (each step, and how many rows it changed or dropped)
## Splits                (the frame's train / validation / holdout ranges, rows in each; the loader
                          returns one split at a time, and the holdout only when asked for by name)
## Known gaps            (missing periods, revised values, survivorship)
```

## audit-data.md (experiment auditor)

```markdown
# Audit: data
Audit: clean             <- required line: "Audit: clean" or "Audit: flawed"
## Re-run                (checksums, sample of raw rows against the source, loader output)
## Checks                (each: ok / problem + file:line)
## Must fix              (if flawed)
```

## prereg-<id>.md (screener) - locked before any result

```markdown
# Preregistration: <id> <title>
## Hypothesis
## Data and split          (files and columns from data/CARD.md, ranges; holdout range)
## Features / inputs available at decision time
## Procedure               (step by step, deterministic seed)
## Variants allowed        (list, ≤ the frame's variant budget)
## Metrics                 (primary + secondary, with uncertainty)
## Pass criteria           (on validation, then holdout)
## Kill criteria           (idea-specific + the frame's global ones)
```

## experiments/<id>/validation.md (experimenter) - before the holdout is released

```markdown
# Validation: <id>
Chosen variant: B        <- required line: the one variant that will meet the holdout
## Numbers               (every variant on train / validation, with uncertainty)
## Why this one          (by the preregistered criteria)
```

## results-<id>.md (experimenter)

```markdown
# Results: <id> <title>
Verdict: pass            <- required line: "Verdict: pass" or "Verdict: kill"
Variants tried: 4        <- required line: every variant that was run, also the bad ones
p-value: 0.012           <- required line when passed: one-sided, primary metric against the baseline on the
                            holdout, by the preregistered statistic; "n/a" and why if there is no randomness
## Summary               (3 lines)
## Numbers               (train / validation / holdout; every variant tried; uncertainty)
## Commands              (exact commands; outputs saved in experiments/<id>/)
## Deviations from the preregistration  (none, or each one with why)
```

## audit-<id>.md (experiment auditor)

```markdown
# Audit: <id>
Audit: clean             <- required line: "Audit: clean" or "Audit: flawed"
## Re-run               (command, did the numbers reproduce?)
## Checks               (look-ahead, leakage between splits, survivorship, costs included,
                         holdout touched once, variants counted, bugs) - each: ok / problem + file:line
## Must fix             (if flawed)
```

## redteam-<id>.md (red team)

```markdown
# Red team: <id>
Red team: survives       <- required line: survives | weakened | fatal
## Why would this edge exist, and why is nobody else taking it?
## How it fails in reality (costs, limits, capacity, regime change, execution)
## What would have to be true; the cheapest test of that
```

## discovery/decision.md (strategist)

```markdown
# Decision
Decision: go             <- required line: "Decision: go" or "Decision: no-go"
Chosen: I-07             <- required line when go
Corrected p: 0.036       <- required line when go: the chosen idea's value from significance.md (or n/a)
## Ranking               (every finalist, with the evidence)
## Significance          (ideas and variants tried in all rounds; if only the corrected p and not the
                          strict p is below alpha, why the holdout can be trusted)
## Why the chosen one    (and what would make another win)
## Risks and what to monitor
## Next experiments      (to raise confidence before real use)
## What to build         (when go: the task for the build phase)
```

## graveyard.md (orchestrator)

```markdown
- I-04 <title> - killed in round 1: <the result or argument that killed it>
```
