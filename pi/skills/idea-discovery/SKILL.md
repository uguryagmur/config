---
name: idea-discovery
description: Find a good idea when the answer is not known yet - a strategy, algorithm, product or research direction - by framing the goal and test protocol first, generating many ideas cheaply across several model families, letting the strongest model extend them, screening, preregistering kill criteria, testing the best ones by experiment, auditing and red-teaming the survivors, and deciding go / no-go. Cost-aware model routing (strong models think on short dossiers, cheap models read and run). Use for greenfield or cutting-edge tasks ("find a strategy that...", "what is the best approach to..."), or when asked for idea discovery.
---

# Idea discovery

## For humans: what this does and why

Some tasks start without an answer: *find* a trading or betting strategy, a better
algorithm, a product idea. Asking one strong model for "the best idea" gives you its first
plausible guess, and letting it research in long tool loops is expensive. Ideas are cheap;
**validated** ideas are expensive. So this flow spends money where it buys the most:

- **Strong models think, cheap models read and run.** Fable (the strongest, most
  expensive) never browses or runs code: it gets a short dossier written by cheap models
  and makes the three highest-leverage calls - the frame (what counts as success and how it
  is tested), the depth round of ideas, and the final decision.
- **Breadth first, cheaply; depth second.** DeepSeek and Gemini produce the obvious ideas
  from different angles ("lenses"); Fable sees that list and only extends, recombines and
  adds what is missing.
- **Experiments, not opinions.** Whether an idea works is decided by a test whose pass/kill
  criteria are written down - and locked - *before* any result exists. This stops the most
  common failure in strategy search: tuning until a backtest looks good.
- **Different families check each other.** Gemini audits the experiment code (leakage,
  look-ahead, bugs that fake a result); Opus attacks the survivors (why would this edge
  exist, why is nobody else taking it, how much can it make).
- **"No-go" is a valid, useful result.** Learning for ~$12 that no idea survived beats
  learning it with real money.

```mermaid
flowchart TD
    G(["goal"]) --> F["1. frame - strategist: metric, constraints, test protocol, kill criteria, lenses"]
    F --> D["2. gather - gatherers: data sources, prior art, why known ideas failed -> dossier"]
    D --> B["3. breadth - ideators (DeepSeek, Gemini), one lens each -> idea cards"]
    B --> X["4. depth - strategist sees all cards: extend, recombine, add the non-obvious"]
    X --> S["5. screen - 2 screeners score on the frame's rubric -> shortlist"]
    S --> P["6. preregister + lock: exact test and kill criteria per idea, before any result"]
    P --> E["7. experiment - experimenters, one folder each, in parallel"]
    E --> A{"8. audit what passed - experiment auditor: leakage, look-ahead, bugs"}
    A -->|flawed| E
    A --> R["9. red team the finalists (max 3) - red-team role"]
    R --> J{"10. decide - strategist: go (which idea) or no-go"}
    J -->|"no-go, rounds left: graveyard"| X2["next round: breadth with lenses not used yet + graveyard, then depth, screen, preregister, experiment"]
    X2 --> B
    X2 -.->|"only if the graveyard shows missing facts"| D
    J --> O(["discovery/decision.md: build it (/rpi) or stop"])
```

| Step | Role | Designed for (live choice: `/orchestra`) | Why |
|---|---|---|---|
| frame, depth, decide | `strategist` (read + write only) | Fable 5.2 | the three calls where quality decides everything; short inputs, short outputs |
| gather | `gatherer` | DeepSeek Flash | fetching and summarizing sources |
| breadth | `ideator-deepseek`, `ideator-gemini` | DeepSeek, Gemini Neon | variety from two families at low cost |
| screen, preregister | `screener` | DeepSeek | applying a rubric, filling a template |
| experiment | `experimenter` | DeepSeek | code + execution; results are objective |
| audit | `experiment-auditor` | Gemini Neon | another family, reads all the code |
| red team | `red-team` (read + write only) | Opus 5.5 | adversarial reasoning on a short dossier |
| orchestrator | the main session | Sonnet 5.5 recommended | follows the steps; the hard calls are delegated |

Rough cost of one round: ~$11-13 (about a third of it Fable). Inside `/rpi`, use task size
`discovery`: the same steps with rails (locked preregistrations, required audits, a go/no-go
gate) and the chosen idea is then built by the normal research → plan → implement flow.

## Directory

Standalone: `thoughts/discovery/<date>-<slug>/`. Inside `/rpi`: `<run>/discovery/`.

```
frame.md         goal, metric, constraints, test protocol, kill criteria, lenses, budget
dossier.md       facts with sources (merged from dossier-<n>-<topic>.md)
ideas/<source>.md  idea cards per ideator; ideas.md = all cards, deduplicated, numbered I-01..
shortlist.md     scores, the ideas to test, rejected ideas with one-line reasons
prereg-<id>.md   the test of one idea, written and locked before any result
experiments/<id>/  code, data pointers, outputs (one experimenter owns one folder)
results-<id>.md  "Verdict: pass|kill", numbers, deviations from the preregistration
audit-<id>.md    "Audit: clean|flawed" - for every idea whose verdict is pass
redteam-<id>.md  "Red team: survives|weakened|fatal" - for the finalists
decision.md      "Decision: go|no-go", "Chosen: <id>", ranking, what would change it
graveyard.md     killed ideas and why (the next round starts from it)
```

Inside `/rpi` the decision of the discovery run is `discovery/decision.md` - not the run root's
`decision.md`, which is the chosen idea of the research.

Templates for every file: [references/templates.md](references/templates.md).

## Steps (standalone; inside `/rpi` follow the stage cards)

1. **Frame** - one `strategist` call: goal from the user, the frame template. Read
   `frame.md` yourself; with a human present, confirm it (cheapest correction point).
2. **Gather** - 2-4 `gatherer`s in ONE call, one topic each (data sources and how to get
   them; prior art and why it failed; constraints and costs; the domain's known
   inefficiencies), each owning `dossier-<n>-<topic>.md`; then one `gatherer` merges them
   into `dossier.md` (at most ~60 KB, sources kept).
3. **Breadth** - in ONE call: 2-3 `ideator-deepseek` and 1-2 `ideator-gemini`, each with a
   different lens from the frame, each owning `ideas/<role>-<lens>.md`, 5-10 cards each.
4. **Depth** - one `strategist` call with frame, dossier and all cards: write `ideas.md`
   (deduplicated, numbered `I-01`..), extended and recombined, plus its own non-obvious
   ideas marked `Source: strategist`.
5. **Screen** - two `screener`s in parallel score `ideas.md` against the frame's rubric
   (own files `screen-a.md`, `screen-b.md`); you merge into `shortlist.md`: the top ideas
   (as many as the frame's experiment budget, usually 4-8); disagreements are kept.
6. **Preregister** - `screener`s write `prereg-<id>.md` per shortlisted idea from the
   frame's protocol. Lock them **before** any experiment: `scripts/prereg.sh seal <dir> <id>...`
   (inside `/rpi`: `rpi_config action preregister`). A locked file must not change; if a
   test was wrong, kill the idea or preregister a new version (`<id>v2`), never edit.
7. **Experiment** - one `experimenter` per idea in ONE call, `owns: ["<dir>/experiments/<id>/**", "<dir>/results-<id>.md"]`.
   Train/validation first; the holdout exactly once, at the end, as preregistered.
8. **Audit** - for every `Verdict: pass`: one `experiment-auditor` each (owns
   `audit-<id>.md`). `Audit: flawed` → the experimenter fixes and re-runs (the holdout
   result of a flawed run does not count; say so in the results).
9. **Red team** - at most 3 finalists (best clean results): one `red-team` each (owns `redteam-<id>.md`).
10. **Decide** - one `strategist` call with frame, shortlist, results, audits and red-team
    reports: `discovery/decision.md`. No survivor and rounds left: append the killed ideas to
    `graveyard.md` and go back to step 3 (breadth with lenses not used yet, plus the
    graveyard), then 4-10. Gather again (step 2) only when the graveyard shows facts that
    are missing.
11. Standalone: `scripts/prereg.sh verify <dir>` must pass before you present the decision.

## Rules

- Briefs to `strategist` and `red-team` name the files to read (frame, dossier, cards,
  results) - never paste large text, never let them search: they only have read and write.
- Every number in results comes from a command whose output is saved in
  `experiments/<id>/`; the auditor re-runs at least the final one.
- Count variants: every parameter setting tried is reported (multiple testing); the
  preregistration caps how many may be tried.
- Never tune on the holdout. Never move a kill threshold after seeing data.
- Claims about the world (prices, rules, fees, laws, limits) cite a source in the dossier.
- Domain notes, e.g. markets and betting: costs (fees, spread, bookmaker margin), prices you
  could really have had at decision time, account limits / capacity, and a market-relative
  metric (closing-line value for betting, benchmark-relative return for trading) matter more
  than raw backtest profit, which is mostly noise at realistic sample sizes.
