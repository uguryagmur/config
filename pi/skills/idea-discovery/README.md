# Idea discovery

Some tasks start without an answer: *find* a trading or betting strategy, a better
algorithm, a product idea. Asking one strong model for "the best idea" gives you its first
plausible guess, and letting it research in long tool loops is expensive. Ideas are cheap;
**validated** ideas are expensive. So this flow spends money where it buys the most:

The models named below are the **design**. The shipped `orchestra.json` runs every discovery role on Qwen, so there is
no second model family and no cost per round unless you change the roles with `/orchestra`.

- **Strong models think, cheap models read and run.** Fable (the strongest, most
  expensive) never browses or runs code: it gets a short dossier written by cheap models
  and makes the three highest-leverage calls - the frame (what counts as success and how it
  is tested), the depth round of ideas, and the final decision.
- **Breadth first, cheaply; depth second.** Cheap models produce the obvious ideas
  from different angles ("lenses"); Fable sees that list and only extends, recombines and
  adds what is missing.
- **Experiments, not opinions.** Whether an idea works is decided by a test whose pass/kill
  criteria are written down - and locked - *before* any result exists. This stops the most
  common failure in strategy search: tuning until a backtest looks good.
- **One data set for all.** One worker downloads and cleans the data and writes one loader, the auditor checks it once, and
  its files are locked with checksums. Otherwise every experimenter cleans on its own: paid several times, not
  comparable, and perhaps only one of them peeks into the future.
- **The final exam stays closed.** The holdout is the part of the data kept for one last test. pi hides it from the
  experimenters (empty folder, no network) until they have written down which variant they chose. Then it opens for that idea
  only, the time is logged, and the auditor compares the code with the copy made at that moment.
- **Luck is counted.** Test 20 useless ideas and on average one looks significant at 5%. So the p-values are corrected for
  everything tried in all rounds, and "go" is refused when the winner is not significant after that.
- **Different families check each other.** Gemini audits the experiment code (leakage,
  look-ahead, bugs that fake a result); Opus attacks the survivors (why would this edge
  exist, why is nobody else taking it, how much can it make).
- **"No-go" is a valid, useful result.** Learning for ~$12 that no idea survived beats
  learning it with real money.

```mermaid
flowchart TD
    G(["goal"]) --> F["1. frame - strategist: metric, constraints, test protocol, kill criteria, lenses"]
    F --> D["2. gather - gatherers: data sources, prior art, why known ideas failed -> dossier"]
    D --> B["3. breadth - ideators, one lens each -> idea cards"]
    B --> X["4. depth - strategist sees all cards: extend, recombine, add the non-obvious"]
    X --> S["5. screen - 2 screeners score on the frame's rubric -> shortlist"]
    S --> DA["6. data - one worker builds one data set and loader, the auditor checks it once"]
    DA --> P["7. preregister + lock: exact test and kill criteria per idea, before any result"]
    P --> E["8. experiment - experimenters in parallel, on train + validation; choose a variant"]
    E -->|"release_holdout: logged"| H["one run on the holdout"]
    H --> A{"9. audit what passed - experiment auditor: leakage, look-ahead, bugs"}
    A -->|flawed| E
    A --> M["10. count every idea and variant tried, correct the p-values"]
    M --> R["red team the finalists (max 3) - red-team role"]
    R --> J{"11. decide - strategist: go (which idea) or no-go"}
    J -->|"no-go, rounds left: graveyard"| X2["next round: breadth with lenses not used yet + graveyard, then depth, screen, preregister, experiment"]
    X2 --> B
    X2 -.->|"only if the graveyard shows missing facts"| D
    J --> O(["discovery/decision.md: build it (/rpi) or stop"])
```

| Step | Role | Designed for (live choice: `/orchestra`) | Why |
|---|---|---|---|
| frame, depth, decide | `strategist` (read + write only) | Fable 5.2 | the three calls where quality decides everything; short inputs, short outputs |
| gather | `gatherer` | DeepSeek Flash | fetching and summarizing sources |
| breadth | `ideator` (3-5 of them) | DeepSeek | variety from different lenses at low cost |
| data | `worker` | (its normal model) | downloading, cleaning, one loader |
| screen, preregister | `screener` | DeepSeek | applying a rubric, filling a template |
| experiment | `experimenter` | DeepSeek | code + execution; results are objective |
| audit | `experiment-auditor` | Gemini Neon | another family, reads all the code |
| red team | `red-team` (read + write only) | Opus 5.6 | adversarial reasoning on a short dossier |
| orchestrator | the main session | Sonnet 5.6 recommended | follows the steps; the hard calls are delegated |

With the designed models one round costs roughly $11-13, about a third of it Fable. Inside `/rpi`, use task size `discovery`: the same steps with rails (locked preregistrations, required audits, a go/no-go
gate) and the chosen idea is then built by the normal research → plan → implement flow.

Agent instructions: [SKILL.md](SKILL.md).
