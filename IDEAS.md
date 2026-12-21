# Ideas

Improvements that are worth building, with why and roughly how. Pick one, build it in its
own commit, then mark it done here (with the commit) instead of deleting it.

| # | Idea | Status |
|---|---|---|
| 1 | [Spending cap per run](#1-spending-cap-per-run) | open |
| 2 | [Cost breakdown by role](#2-cost-breakdown-by-role) | **done** (`/rpi cost`, `costs.md`) |
| 3 | [Sandboxed shell for subagents](#3-sandboxed-shell-for-subagents) | open |
| 4 | [Discovery: one shared, audited data step](#4-discovery-one-shared-audited-data-step) | open |
| 5 | [Discovery: holdout data under lock](#5-discovery-holdout-data-under-lock) | open |
| 6 | [Discovery: multiple-testing correction across the run](#6-discovery-multiple-testing-correction-across-the-run) | open |

## 1. Spending cap per run

**Why:** an unattended overnight run (e.g. a discovery with Fable and Opus) has no upper
limit today; a loop or a bad brief can burn money until the budgets of the review loops stop it.
**How:** `maxCostUsd` in `orchestra.json` (and `/rpi auto --max-cost 20`); the run's total
(orchestrator + `costs.jsonl`, see idea 2) is checked before every `subagent` call and every
transition; at 80% the orchestrator is warned, at 100% new batches are refused and the flow
goes to its final report with the cost table and what is left undone.

## 2. Cost breakdown by role

**Done.** Every finished subagent task is a line in `<run>/costs.jsonl` (role, model, status,
cost, tokens); the orchestrator's own cost is summed from its session messages across
sessions (`state.json` → `costs`). `rpi_status` shows the total and the top three, `/rpi cost`
the table (who, models, tasks with failures, cost, share), and the `done` transition writes
`costs.md` and puts the table in the final report.

## 3. Sandboxed shell for subagents

**Why:** `edit`/`write` outside a task's `owns` are blocked, but `bash` is not; a write
through the shell outside its paths is only found by the git check afterwards - and not at
all in gitignored directories such as `thoughts/`.
**Note:** Zed's own agent already has an OS sandbox for its terminal and fetch tools (docs/zed.md); this idea is the same for pi.
**How:** run a child's bash tool through `bwrap` (bubblewrap, in Fedora): the project
read-only, the owned paths and `/tmp` writable, network as configured per role (on for
gatherers and experimenters, off otherwise). Needs a pi bash-tool wrapper in the orchestra
extension; fall back to today's behavior when `bwrap` is missing.

## 4. Discovery: one shared, audited data step

**Why:** every experimenter downloads and cleans the same data (e.g. historical odds) on its
own: duplicated cost, and different cleaning makes results incomparable - or one has a
look-ahead bug the others do not.
**How:** a "data" step in the experiment stage before the experimenters: one worker builds
`discovery/data/` (raw files with checksums, one loader module, a data card with columns,
periods, known gaps), the experiment auditor audits it once, and every experiment imports
that loader. Rail: experiments need `discovery/data/CARD.md`.

## 5. Discovery: holdout data under lock

**Why:** "use the holdout once, at the end" is only an instruction today; nothing stops an
experimenter from tuning on it.
**How:** the data step (idea 4) writes the holdout rows to `discovery/data/holdout/` and
records its hash; experimenters get only the train/validation part; after
`results-<id>.md` has its validation numbers, `rpi_config release_holdout <id>` copies the
holdout into the experiment folder and logs the time. The auditor checks that the holdout
result was produced after the release.

## 6. Discovery: multiple-testing correction across the run

**Why:** the more ideas and parameter variants a run tries, the more likely one of them looks
good by luck. Each experiment counts its own variants, but nobody counts across the run.
**How:** results files report their variant count; the decide step sums ideas × variants over
all rounds and applies a correction (e.g. Bonferroni / Holm on p-values, or the deflated Sharpe
ratio for strategies); `discovery/decision.md` must state the corrected significance of the
chosen idea, and the red team gets the total count.
