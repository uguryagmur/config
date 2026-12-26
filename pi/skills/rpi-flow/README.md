# RPI flow

`/rpi <task>` runs a whole change the way [ACE-FCA](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/ace-fca.md)
recommends: **research** how the code works today, **plan** the change in small verifiable
phases, **implement** phase by phase - with reviews after each step and, in human mode, your
approval at three gates (after research, after the plan, at the end). When the idea itself is
unknown (find a strategy, an algorithm), task size `discovery` first finds and tests candidate
ideas by experiment and decides go / no-go at a fourth gate, then builds the winner. The main pi session is
the *orchestrator*: it reads little itself, sends subagents to read, write and test, and keeps
every result on disk in `thoughts/rpi/<run>/`, so a crash, a restart or a context compaction
loses nothing (`/rpi resume`). The `rpi_*` tools are rails: they only allow the moves in the
diagram, count review loops against budgets, refuse to skip artifacts the task size requires,
and run the gates. Where you have the most leverage: reading the research (impact map,
decision) and the plan - a wrong line there becomes hundreds of wrong lines of code.


The flow diagram is in [SKILL.md](SKILL.md) (and copied into `docs/rpi.md`; `node pi/scripts/check-sync.mjs --fix` keeps the copy in step).

Small tasks skip the optional steps (area researchers, impact map, Mikado probe); the tools refuse to skip what the task size requires. When the orchestrator's context fills up, it is compacted and continues by itself; after a crash or restart, `/rpi resume` continues from the files. Watch it: the widget above the editor shows the stage; `/rpi status` explains it; every document is in the run directory (open it in nvim in another pane: `:RpiRun`).

**Discovery.** Size `discovery` adds two stages after the baseline: *discover* (a sourced dossier, ideas from several lenses, a depth round, two screeners, a shortlist) and *experiment* (locked preregistrations, parallel tests, audits, a red team, go / no-go at the `discovery` gate). The shipped `orchestra.json` runs all discovery roles on Qwen; the designed model mix is in [../idea-discovery/README.md](../idea-discovery/README.md).

Agent instructions: [SKILL.md](SKILL.md). Run directory layout: [references/run-dir.md](references/run-dir.md).
