---
name: mikado-probe
description: Use when a risky move, removal, dependency cut or API change needs its hidden prerequisites found before planning - probes it in a throwaway git worktree and reports the prerequisite graph.
---

# Mikado probe

Try the risky change in a throwaway worktree and let the build and tests show what must be true first. The result is evidence for the plan, not an implementation: nothing is copied back.

A probe needs something that can fail at build or test time. If nothing would, write characterization tests first ([../characterization-tests/SKILL.md](../characterization-tests/SKILL.md)).

1. **State the goal** as the smallest edit that expresses it, with the build command and the fastest targeted test command.
2. **Create the worktree:** `scripts/probe-worktree.sh create <name>` prints its path (detached at `HEAD`). Parallel ideas get one each.
3. **Compiled projects build outside it:** `scripts/probe-worktree.sh build-dir <name>` prints the directory to use (`cmake -S <worktree> -B <build-dir>`). `reset` runs `git clean -fdx`, which would delete an in-tree build and turn every step into a full rebuild. Use `ccache`/`sccache` if installed.
4. **Probe** yourself, or with a `mikado-prober`: `cwd` = the worktree, `owns: ["**"]`, and a brief with the goal, commands, depth limit (default 3) and time budget (default 30 min). The prober cannot write outside its worktree: it returns the report as its final message.
   - Make the edit, build, run the targeted tests.
   - Group failures by cause: 40 uses of one missing symbol are one prerequisite. Each cause is a node with its evidence (an error or failing test, `path:line`).
   - `scripts/probe-worktree.sh reset <name>`, then try each prerequisite alone. Recurse until it builds green (a leaf) or reaches the limit (an open node, reported as a known unknown).
5. **Report:** save it (your own, or the prober's final message) with [references/probe-report-template.md](references/probe-report-template.md) to `research/03-probe-<idea>.md` in `/rpi`, else `thoughts/research/<date>-probe-<slug>.md`.
6. **Clean up:** `scripts/probe-worktree.sh remove <name>` deletes the worktree and its build directory.
7. **Use it:** add the surprises to the impact map or research. The plan implements the graph leaves first.
