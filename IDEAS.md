# Ideas

Improvements that are worth building, with why and roughly how. Pick one, build it in its
own commit, then mark it done here (with the commit) instead of deleting it.

| # | Idea | Status |
|---|---|---|
| 1 | [Spending cap per run](#1-spending-cap-per-run) | open |
| 2 | [Cost breakdown by role](#2-cost-breakdown-by-role) | **done** (`/rpi cost`, `costs.md`) |
| 3 | [Sandboxed shell for subagents](#3-sandboxed-shell-for-subagents) | **done** (`sandbox.ts`, [docs](docs/pi.md#the-sandbox)) |
| 4 | [Discovery: one shared, audited data step](#4-discovery-one-shared-audited-data-step) | **done** (`discovery/data/`, `audit-data.md`) |
| 5 | [Discovery: holdout data under lock](#5-discovery-holdout-data-under-lock) | **done** (`release_holdout`, `holdout.log`; hidden instead of copied) |
| 6 | [Discovery: multiple-testing correction across the run](#6-discovery-multiple-testing-correction-across-the-run) | **done** (Holm over ideas decides, ideas × variants shown) |
| 7 | [Prompt templates for daily requests](#7-prompt-templates-for-daily-requests) | **partly done** (`/commit`; the others when needed) |
| 8 | [A debugging skill](#8-a-debugging-skill) | **done** (`debug`) |
| 9 | [A review-my-diff skill](#9-a-review-my-diff-skill) | **done** (`review-diff`) |
| 10 | [Find the right thinking levels for Claude 5.6](#10-find-the-right-thinking-levels-for-claude-56) | **decided**: `high` everywhere, not measured |
| 11 | [Reminder after slow commands](#11-reminder-after-slow-commands) | **done** (`pi/extensions/slow-commands.ts`) |
| 12 | [Fallback when a model refuses](#12-fallback-when-a-model-refuses) | **done** (Opus → Sonnet for subagents, otherwise the reason and your choice) |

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

**Done**, a bit differently from the plan below: the holdout is not copied but hidden, and the experimenter opens it itself
with `release_holdout` ([docs](docs/rpi.md#what-keeps-the-result-honest)).

**Why:** "use the holdout once, at the end" is only an instruction today; nothing stops an
experimenter from tuning on it.
**How:** the data step (idea 4) writes the holdout rows to `discovery/data/holdout/` and
records its hash; experimenters get only the train/validation part; after
`results-<id>.md` has its validation numbers, `rpi_config release_holdout <id>` copies the
holdout into the experiment folder and logs the time. The auditor checks that the holdout
result was produced after the release.

## 6. Discovery: multiple-testing correction across the run

**Done**, a bit differently: Holm over the **ideas** decides, because each idea meets the holdout once. Ideas × variants is
shown next to it as the strict number.

**Why:** the more ideas and parameter variants a run tries, the more likely one of them looks
good by luck. Each experiment counts its own variants, but nobody counts across the run.
**How:** results files report their variant count; the decide step sums ideas × variants over
all rounds and applies a correction (e.g. Bonferroni / Holm on p-values, or the deflated Sharpe
ratio for strategies); `discovery/decision.md` must state the corrected significance of the
chosen idea, and the red team gets the total count.

## 7. Prompt templates for daily requests

**Why:** the same short requests are typed again and again. A skill is too much for them; pi has prompt
templates (a Markdown file that becomes a `/command`), and this repo has none yet.
**How:** `pi/prompts/` with four files, listed in `pi/package.json`: `/explain <thing>` (answer only, change
nothing), `/fix <symptom>` (find the cause, fix, prove it), `/commit-msg` (from the staged diff, does not commit),
`/handoff` (what is done, what is open, for a new session).

## 8. A debugging skill

**Why:** no skill covers "it fails and I do not know why". Agents tend to patch the first plausible cause.
**How:** `debug`: reproduce with one command, narrow it down (`git bisect`, smaller input, logs, `rr` / gdb for C++),
state the cause with evidence before changing anything, fix, keep the reproduction as a regression test.

## 9. A review-my-diff skill

**Why:** the `reviewer` role exists, but outside `/rpi` nothing says when and how to use it.
**How:** `review-diff [base]`: the `reviewer` (Sonnet) gets the diff and the intent with a fresh context, the main
session checks each finding in the code, drops the wrong ones and fixes the rest on request.

## 10. Find the right thinking levels for Claude 5.6

**Decided** without measuring: the owner prefers `high` for Opus and Sonnet 5.6. The test below stays useful if cost matters.

**Why:** Anthropic says a level means a different amount of thinking on 5.6 than on 5.5 and recommends testing. The
reviewers run on `high` and the orchestrator on `medium` by judgment, not by measurement.
**How:** `/skill:harness-eval` on two small tasks: reviewers `medium` against `high`, orchestrator `low` against
`medium`. The same setup can compare the shortened skills with the old ones (git ref before the change).

## 11. Reminder after slow commands

**Why:** Claude Opus 5.6 can spend long on tests and builds. Anthropic measured about 15% less time when the harness
sends a short reminder after a command that took more than 15 seconds.
**How:** a small extension on `tool_result` that appends Anthropic's text as a message, at most once per minute.
Only useful if Opus is used for long coding sessions.

## 12. Fallback when a model refuses

**Done**, differently from the plan below: one step, Opus 5.6 → Sonnet 5.6, for subagents that did no work yet. All
other cases show the reason and wait for you ([docs](docs/pi-models.md#fallbacks)).

**Why:** Claude 5.6 has more safety checks than 5.5 and can stop a harmless request (`stop_reason: refusal`). The
`fallbacks` in `orchestra.json` react to provider errors (401/402/403/429/5xx), so an unattended run would only see a
failed subagent.
**How:** treat a refusal before any work like a provider error, once, with 5.5 as the next step, and name it in the
batch report.
