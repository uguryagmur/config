---
name: mikado-probe
description: Use when a risky move, removal, dependency cut or API change needs its hidden prerequisites found before planning - probes it in a throwaway git worktree and reports the prerequisite graph.
---

# Mikado probe

Find what a risky change depends on by trying it in a throwaway worktree and letting the build and tests reveal each prerequisite.

Use for moves, splits, renames, deletions, dependency cuts or widely used signature changes; if nothing fails at build/test time, write characterization tests first ([../characterization-tests/SKILL.md](../characterization-tests/SKILL.md)).

## Steps

1. **State the goal** as one minimal edit; note build and fastest targeted test command.
2. **Create the worktree:** `scripts/probe-worktree.sh create <name>` prints its path (`/tmp/mikado-<repo>-<name>`), detached at `HEAD`, nothing committed. One worktree per parallel idea.
3. **Build outside the worktree (compiled projects):** `scripts/probe-worktree.sh build-dir <name>` prints `${TMPDIR:-/tmp}/mikado-<repo>-<name>-build`; the build creates it (`cmake -S <worktree> -B <build-dir>`). Never build in-tree: `reset` runs `git clean -fdx`, deleting an in-tree `build/`, and a fresh worktree has no cache, so every node would be a full rebuild. The build dir survives `reset`; use `ccache`/`sccache` if installed. Before compiling, size the blast radius cheaply: `clang -H`/`-MM`, `cmake --graphviz`, `bazel query 'rdeps(...)'`, `rg`.
4. **Probe** yourself, or delegate with `subagent`: role `mikado-prober`, `cwd` = worktree path, `owns: ["**"]`, brief = goal, build/test commands, depth limit (default 3), time budget (default 30 min), report path.
   - Smallest edit expressing the goal; build; run targeted tests.
   - Group failures by cause (40 uses of one missing symbol = one prerequisite); each cause is a node ("what must be true first") with evidence: an error or failing test + `path:line`.
   - `scripts/probe-worktree.sh reset <name>`, try each prerequisite alone, recurse until it builds green (leaf) or hits the depth/time limit (open node).
5. **Write the report** with [references/probe-report-template.md](references/probe-report-template.md): graph, leaves with evidence, open nodes, surprises vs the impact map, commands. Inside `/rpi`: `research/03-probe-<idea>.md`; standalone: `thoughts/research/<date>-probe-<slug>.md`.
6. **Remove:** `scripts/probe-worktree.sh remove <name>` (deletes worktree and build dir).
7. **Use the result:** add surprises to the impact map/research; the planner orders phases **leaves first**.

## Rules

- Never edit the real working tree; all attempts happen in the worktree, deleted afterwards.
- Probing gathers evidence, not implementation: every node needs an error message or failing test as evidence; never copy probe edits into the real tree.
- Stop at the depth/time limit; report open nodes as known unknowns, not failures.
