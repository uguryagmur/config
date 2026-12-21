# Idea discovery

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

Rough cost of one round with the designed models: ~$11-13 (about a third of it Fable); with the shipped `orchestra.json` these roles run on the local model, which costs nothing. Inside `/rpi`, use task size
`discovery`: the same steps with rails (locked preregistrations, required audits, a go/no-go
gate) and the chosen idea is then built by the normal research → plan → implement flow.

Agent instructions: [SKILL.md](SKILL.md).
