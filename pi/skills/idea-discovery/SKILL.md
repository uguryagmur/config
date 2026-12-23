---
name: idea-discovery
description: Use when the answer is not known yet - finding a strategy, algorithm, product or research direction that must be validated by experiment; produces a go/no-go decision, experiments and audits.
---

# Idea discovery

Fix what success means and how it is tested, generate many ideas cheaply, then decide go or no-go from locked and audited experiments.

Inside `/rpi`, follow the stage cards `discover` and `experiment` and lock with `rpi_config` action `preregister`; the steps below are the standalone version. Work in `thoughts/discovery/<date>-<slug>/` (`<dir>`). [references/templates.md](references/templates.md) has the template of every document; its required lines are parsed, so copy them exactly.

## Steps

1. **Frame:** one `strategist` writes `frame.md` from the goal. Read it, and confirm it with the user if present: corrections are cheapest here.
2. **Gather:** 2-4 `gatherer`s in one call, one topic each (data sources; prior art and why it failed; constraints and costs; known inefficiencies), each owning `dossier-<n>-<topic>.md`. One more merges them into `dossier.md` (at most ~60 KB, sources kept).
3. **Breadth:** in one call, 2-3 `ideator-deepseek` and 1-2 `ideator-gemini`, each with a different lens from the frame, each owning `ideas/<role>-<lens>.md` (5-10 cards).
4. **Depth:** one `strategist` reads frame, dossier and all cards and writes `ideas.md`: deduplicated, numbered `I-01`.., sharpened, recombined, plus its own ideas.
5. **Screen:** two `screener`s in one call score `ideas.md` on the frame's rubric (`screen-a.md`, `screen-b.md`). Merge into `shortlist.md`: as many ideas as the frame's experiment budget (usually 4-8), with disagreements and a one-line reason per rejected idea.
6. **Data:** one `worker` (owns `<dir>/data/**`) builds the one data set all experiments use: raw files, one loader, `CARD.md`, `SHA256SUMS`. One `experiment-auditor` audits it (owns `audit-data.md`). Without common data, `CARD.md` says `Data: none` and why.
7. **Preregister:** `screener`s write `prereg-<id>.md` per shortlisted idea, naming files and columns from the data card. Lock them before any experiment runs (refused until the data is audited): `scripts/prereg.sh seal <dir> <id>...`. A wrong test is replaced by a new version (`<id>v2`) or the idea is dropped; a locked file is not edited.
8. **Experiment:** one `experimenter` per idea in one call, `owns: ["<dir>/experiments/<id>/**", "<dir>/results-<id>.md"]`.
9. **Audit:** one `experiment-auditor` per `Verdict: pass` (owns `audit-<id>.md`). After `Audit: flawed` the experimenter fixes and re-runs; the holdout result of the flawed run does not count, and the results say so.
10. **Count and red team:** `scripts/multiple-testing.mjs <dir> > <dir>/significance.md` corrects the p-values for everything tried in all rounds; what is not significant is no finalist. One `red-team` for each of the best three at most (owns `redteam-<id>.md`).
11. **Decide:** one `strategist` with frame, shortlist, `significance.md`, results, audits and red-team reports writes `decision.md`. Run `scripts/prereg.sh verify <dir>` before presenting it.

No survivor and rounds left: append the killed ideas and the reasons to `graveyard.md`, then repeat from step 3 with unused lenses and the graveyard. Gather again only if the graveyard shows missing facts.

## What keeps the result honest

- The holdout is used once per idea, at the end; kill thresholds stay where they were before the data was seen.
- Every variant tried is reported and counted, because many tries produce a lucky winner.
- Every number comes from a command whose output is saved in `experiments/<id>/`. Claims about the world cite a source in the dossier.
- `strategist` and `red-team` can only read and write files: give them paths, not pasted text or search tasks.
- Markets and betting: costs, prices really available at decision time, account limits and capacity, and a market-relative metric (closing-line value, benchmark-relative return) say more than raw backtest profit, which is mostly noise.
