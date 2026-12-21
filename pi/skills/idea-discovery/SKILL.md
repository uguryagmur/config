---
name: idea-discovery
description: Use when the answer is not known yet - finding a strategy, algorithm, product or research direction that must be validated by experiment; produces a go/no-go decision, experiments and audits.
---

# Idea discovery

Find and validate an idea by fixing success and its test first, generating many ideas cheaply, and deciding go / no-go from locked, audited experiments.

Inside `/rpi`, follow the stage cards `discover` and `experiment` instead, and use `rpi_config` action `preregister` instead of `prereg.sh`.

Directory: standalone `thoughts/discovery/<date>-<slug>/`; inside `/rpi` `<run>/discovery/`. Templates for every artifact: [references/templates.md](references/templates.md). Inside `/rpi` the discovery decision is `discovery/decision.md`, not the run root's `decision.md` (the chosen idea of the research).

## Steps (standalone)

1. **Frame** - one `strategist` call with the goal and frame template, writes `frame.md`. Read it yourself; with a human present, confirm it (cheapest correction point).
2. **Gather** - 2-4 `gatherer`s in ONE call, one topic each (data sources and how to get them; prior art and why it failed; constraints and costs; the domain's known inefficiencies), each `owns: <dir>/dossier-<n>-<topic>.md`. One `gatherer` then merges them into `dossier.md` (at most ~60 KB, sources kept).
3. **Breadth** - in ONE call: 2-3 `ideator-deepseek` and 1-2 `ideator-gemini`, each with a different lens from the frame, each `owns: <dir>/ideas/<role>-<lens>.md`, 5-10 cards each.
4. **Depth** - one `strategist` call with frame, dossier and all cards: writes `ideas.md` (deduplicated, numbered `I-01`.., extended and recombined, plus its own non-obvious ideas marked `Source: strategist`).
5. **Screen** - two `screener`s in ONE call score `ideas.md` against the frame's rubric (own files `screen-a.md`, `screen-b.md`); merge into `shortlist.md`: the top ideas (as many as the frame's experiment budget, usually 4-8), disagreements kept, rejected ideas with one-line reasons.
6. **Preregister** - `screener`s write `prereg-<id>.md` per shortlisted idea from the frame's protocol. Lock them **before** any experiment: `scripts/prereg.sh seal <dir> <id>...`. A locked file must not change; if a test was wrong, kill the idea or preregister a new version (`<id>v2`), never edit.
7. **Experiment** - one `experimenter` per idea in ONE call, `owns: ["<dir>/experiments/<id>/**", "<dir>/results-<id>.md"]`. Train/validation first; the holdout exactly once, at the end, as preregistered.
8. **Audit** - for every `Verdict: pass`: one `experiment-auditor` each (owns `audit-<id>.md`). `Audit: flawed` → the experimenter fixes and re-runs (the holdout result of a flawed run does not count; say so in the results).
9. **Red team** - at most 3 finalists (best clean results): one `red-team` each (owns `redteam-<id>.md`).
10. **Decide** - one `strategist` call with frame, shortlist, results, audits and red-team reports: `decision.md` (`Decision: go|no-go`, `Chosen: <id>`). No survivor and rounds left: append the killed ideas to `graveyard.md` and go back to step 3 (breadth with lenses not used yet, plus the graveyard), then 4-10. Gather again (step 2) only when the graveyard shows facts that are missing.
11. Standalone: `scripts/prereg.sh verify <dir>` must pass before you present the decision.

## Rules

- Briefs to `strategist` and `red-team` name the files to read (frame, dossier, cards, results) - never paste large text, never let them search: they only have read and write.
- Every number in results comes from a command whose output is saved in `experiments/<id>/`; the auditor re-runs at least the final one.
- Count variants: every parameter setting tried is reported (multiple testing); the preregistration caps how many may be tried.
- Never tune on the holdout. Never move a kill threshold after seeing data.
- Claims about the world (prices, rules, fees, laws, limits) cite a source in the dossier.
- Domain notes, e.g. markets and betting: costs (fees, spread, bookmaker margin), prices you could really have had at decision time, account limits / capacity, and a market-relative metric (closing-line value for betting, benchmark-relative return for trading) matter more than raw backtest profit, which is mostly noise at realistic sample sizes.
