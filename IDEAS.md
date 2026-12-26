# Ideas

Improvements that are worth building, with why and roughly how. Pick one, build it in its
own commit, then mark it done here (with the commit) instead of deleting it.

| # | Idea | Status |
|---|---|---|
| 1 | [Spending cap per run](#1-spending-cap-per-run) | open |
| 2 | Cost breakdown by role | **done** (947ed68: `/rpi cost`, `costs.md`) |
| 3 | Sandboxed shell for subagents | **done** (da34c76: [docs](docs/pi.md#the-sandbox)) |
| 4 | Discovery: one shared, audited data step | **done** (40a2dc1) |
| 5 | Discovery: holdout data under lock | **done** (6761fd6: `release_holdout`, hidden instead of copied) |
| 6 | Discovery: multiple-testing correction across the run | **done** (e6f543c: Holm over the ideas) |
| 7 | [Prompt templates for daily requests](#7-prompt-templates-for-daily-requests) | **partly done** (e5bb514: `/commit`; 28da412: `/handoff`) |
| 8 | A debugging skill | **done** (868cf1b: `debug`) |
| 9 | A review-my-diff skill | **done** (5cb1d68: `review-diff`) |
| 10 | Thinking levels for Claude 5.6 | **decided** (8861529): `high` everywhere, not measured |
| 11 | Reminder after slow commands | **done** (ab17a2e) |
| 12 | Fallback when a model refuses | **done** (c1b127c: Opus → Sonnet for subagents, otherwise your choice) |

## 1. Spending cap per run

**Why:** an unattended overnight run (e.g. a discovery with Fable and Opus) has no upper
limit today; a loop or a bad brief can burn money until the budgets of the review loops stop it.
**How:** `maxCostUsd` in `orchestra.json` (and `/rpi auto --max-cost 20`); the run's total
(orchestrator + `costs.jsonl`, see idea 2) is checked before every `subagent` call and every
transition; at 80% the orchestrator is warned, at 100% new batches are refused and the flow
goes to its final report with the cost table and what is left undone.

## 7. Prompt templates for daily requests

**Why:** the same short requests are typed again and again; a skill is too much for them.
**How:** files in `pi/prompts/` become `/commands`. Still open: `/explain <thing>` (answer only, change nothing) and
`/fix <symptom>` (find the cause, fix, prove it).
