# Harness eval

## For humans: what this does and why

The harness - skills, stage cards, agent prompts, review budgets, compaction threshold,
model choices - is a set of guesses about what the model cannot do alone. Each component
is an assumption: that the model needs the Mikado probe, that a 45 % compaction threshold
is cheaper, that a cleaned-up skill still steers the run. This skill tests the assumption
instead of trusting it: run the **same small task** several times in two variants of the
setup and compare what actually happened - cost, wall time, review loops, tests passed,
findings left.

It follows the rule "every component of a harness encodes an assumption about what the
model cannot do alone; remove one component at a time and measure." One variant changes
one thing; everything else (task prompt, models, repeats) stays fixed. A result only
counts when it holds on at least two runs and two tasks, because a single `/rpi` run is
mostly noise.

Use it to compare two versions of skills or prompts (before/after a clean-up),
compaction thresholds (45 % vs 60 %), with/without the Mikado probe, or whether any part
of the flow earns its cost.

```mermaid
flowchart TD
    T["1. choose 2-4 small tasks with a known good solution; write each prompt to a file first"] --> V["2. define variants: one copy/ref of pi/ + settings per variant; change ONE thing"]
    V --> R["3. for each task x variant: run /rpi auto <task> at least twice in a scratch clone/worktree with its own PI_CODING_AGENT_DIR"]
    R --> W["before each run: say it costs money and give the expected run count"]
    W --> C["4. collect: node scripts/harness-eval.mjs label=run-dir,... for cost, time, loops, failures"]
    C --> J["5. judge by hand: tests vs baseline, findings left, steps skipped, human correction time"]
    J --> D{"result holds on >= 2 runs and >= 2 tasks?"}
    D -->|yes| Y["verdict: better or worse"]
    D -->|no| N["verdict: no evidence"]
    Y & N --> O(["thoughts/harness-eval/<date>-<slug>.md: table + verdict"])
```

Example collected table (script output; the human columns are added in the report):

| Label | Runs | Cost USD (avg [min-max]) | Wall time (avg [min-max]) | Tasks | Failed | Loops (disc/res/idea/plan/impl/final) | Changes | Refused | Decisions | Final stage | Top 3 roles |
|---|---|---|---|---|---|---|---|---|---|---|---|
| before-cleanup | 2 | $2.450 [$2.100-$2.800] | 1h05m [50m-1h20m] | 12 | 0.5 | 0/0.5/0/2/1/0 | 1 | 0 | 3.5 | done | orchestrator $0.900; rpi-researcher $0.500; rpi-implementer $0.350 |
| after-cleanup | 2 | $2.200 [$2.000-$2.400] | 58m [52m-1h04m] | 11 | 0 | 0/0/0/2/1/0 | 1 | 0 | 3 | done | orchestrator $1.100; rpi-researcher $0.450; rpi-planner $0.200 |
| old-compaction-45 | 2 | ? | 45m [40m-50m] | ? | ? | 0/0/0/1/1/0 | 1 | 0 | 2 | not done | ? |

`?` means the run directory lacks the file/field (e.g. no `costs.jsonl`); it is not an
error. Each label can take any number of run directories:
`scripts/harness-eval.mjs before=run1,run2 after=run3,run4 --json`.

Agent instructions: [SKILL.md](SKILL.md).
