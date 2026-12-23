# Personal instructions for the Zed Agent

- The skills in `~/.agents/skills/` are shared with pi and written for it. In Zed:
  - `subagent` means the `spawn_agent` tool. It has no `owns` check, so give parallel subagents
    disjoint files and name those files in each brief.
  - `ask_parent` means asking me in this thread.
  - `rpi_*` tools, `/rpi`, `ralph_loop` and `/orchestra` exist only in pi. For research, plan and
    implement use the skills `rpi-research`, `rpi-plan` and `rpi-implement`.
- Research, plans and reports go to `thoughts/` in the project, as in pi.
- Stage changes with `git add` and leave commits and pushes to me, unless I ask for them.
- Tell me before you start paid model calls or large downloads.
- Run the project's own checks before you call something done, and report what you ran and what you
  did not. Make tests pass by fixing the code, not by special-casing, skipping or loosening them.
