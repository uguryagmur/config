# Personal instructions for the Zed Agent

(`~/.config/zed/AGENTS.md`, a link into `~/Shop/config/zed/AGENTS.md`; Zed adds it to every thread.)

## How this machine is set up
- The skills in `~/.agents/skills/` are shared with pi (`~/Shop/config/pi/skills/`): the same SKILL.md files.
  Use a skill when its description matches the task; their scripts are in `<skill>/scripts/`.
- Always-on repository rules come from the project's own `AGENTS.md` / `.rules`; follow them.

## Skills written for pi: how they map to Zed
- `subagent` (several tasks in parallel) -> the `spawn_agent` tool. Zed has no `owns` check, so keep
  the tasks on disjoint files yourself and say in each brief which files it may change.
- `ask_parent` -> ask the user in the thread.
- `rpi_*` tools, `/rpi`, `ralph_loop`, `/orchestra` exist only in pi. For research -> plan -> implement
  use the `rpi-research`, `rpi-plan`, `rpi-implement` skills (they work without the rails). Do not
  claim a flow is running when no tool enforces it.
- Artifacts go to `thoughts/` in the project (research, plans, dataflow reports), as in pi.

## Working rules
- Never commit or push unless asked. Stage with `git add` and let the owner review.
- Real model calls and downloads cost money or disk: say so before doing them.
- Run the project's own checks (build, tests) before saying something is done, and report what you ran.
- Do not special-case test inputs; do not delete, skip or loosen tests.
