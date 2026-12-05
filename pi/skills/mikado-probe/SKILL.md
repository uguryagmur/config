---
name: mikado-probe
description: Find the hidden prerequisites of a risky change empirically (Mikado method) - try the naive change in a throwaway git worktree, let the compiler and tests reveal what breaks, recurse on each breakage, draw the prerequisite graph, then throw the attempt away. Use before planning moves, removals, dependency cuts, API changes or refactors in a large codebase, or when asked "what would break if...".
---

# Mikado probe

## For humans: what this does and why

Reading code tells you what *should* depend on what. Building it tells you what *does*.
The [Mikado method](https://mikadomethod.info/) (Ellnestam & Brolund) turns that into a
procedure: **try the change naively, see what breaks, write each breakage down as a
prerequisite, undo, and repeat for the prerequisites.** The result is a graph whose leaves
are changes that can be made safely today; implementing leaves first, then their parents,
reaches the goal without ever leaving the code broken.

This skill runs the *discovery* half of Mikado only: every attempt happens in a
**throwaway git worktree** (a second checkout of the same repository in `/tmp`), so your
working tree is never touched, and everything is deleted at the end. What survives is a
report with the graph. It exists because of the failure ACE-FCA reports on parquet-java:
the research said some classes could move, and nested dependencies only surfaced during
implementation. A probe finds those in minutes, before anybody plans around them.

```mermaid
flowchart TD
    G(["goal: the change you want, e.g. move module X out of crate A"]) --> W["create a throwaway worktree at HEAD"]
    W --> T["try the goal naively (smallest edit that expresses it)"]
    T --> B{"build + targeted tests"}
    B -->|green| L(["goal is a leaf: it can be done directly"])
    B -->|errors| E["group errors by cause; each cause = one prerequisite"]
    E --> N["add the prerequisites to the graph under the goal"]
    N --> R{"depth / time budget left?"}
    R -->|yes| P["for each prerequisite: reset the worktree, try it alone"]
    P --> B
    R -->|no| U["mark unexplored prerequisites as open"]
    L & U --> D["write the report: Mikado graph, leaves, surprises vs the impact map"]
    D --> X(["remove the worktree - nothing is kept in the code"])
```

What you get (`references/probe-report-template.md`):
- the **Mikado graph** (Mermaid): goal at the top, prerequisites below, leaves at the bottom;
- the **leaves**: where implementation can start, each with the evidence (error, file:line);
- **surprises**: dependencies the research or impact map did not list;
- the exact commands used, so anyone can repeat the probe.

## When to use it

- Moving, splitting, renaming or deleting modules, classes, crates, packages, headers.
- Cutting or replacing a dependency (the parquet-java case).
- Changing a widely used signature, type or trait/interface.
- In an `/rpi` run: research stage, for every idea of that kind, on large/brownfield tasks.

Not useful when nothing fails at build or test time (pure behavior changes in dynamic
languages without tests: write characterization tests first, `/skill:characterization-tests`).

## Steps

1. **State the goal** as one concrete, minimal edit ("delete `hadoop` from `parquet-column/pom.xml`", "move `src/store/` into crate `store-core`"). Note the build command and the fastest test command that covers the area (from the baseline if one exists).
2. **Create the worktree:** `scripts/probe-worktree.sh create <name>` prints its path (`/tmp/mikado-<repo>-<name>`), checked out at `HEAD` (detached; nothing is committed anywhere).
3. **Probe** - yourself, or delegate with `subagent`: role `mikado-prober`, `cwd` = the worktree path, `owns: ["**"]` (it owns the whole throwaway copy), brief = goal, build/test commands, depth limit (default 3), time budget (default 30 min), and where the report goes. Several ideas can be probed in parallel, one worktree each.
   - try the goal with the smallest edit; build; run the targeted tests;
   - group the failures by cause (one missing symbol used in 40 files is one prerequisite, not 40);
   - each cause becomes a node: "what has to be true first" (e.g. "`Config` must not depend on `hadoop.conf.Configuration`");
   - `git -C <worktree> reset --hard && git -C <worktree> clean -fdx`, then try each prerequisite alone and recurse, until it builds (a leaf) or the depth/time limit is reached (open node).
4. **Write the report** from the template: graph, leaves with evidence, open nodes, surprises compared with the impact map (if there is one), commands.
5. **Remove the worktree:** `scripts/probe-worktree.sh remove <name>`.
6. **Use the result:** add the surprises to the impact map / research; the planner orders phases **leaves first** (each leaf is a candidate phase or WP, then its parents).

## Rules

- Never edit the real working tree. All attempts happen in the worktree, and it is deleted afterwards.
- Probing is evidence gathering, not implementation: never copy probe edits into the real tree; the plan decides how each leaf is done properly.
- Prefer the compiler and tests over reading: a node needs an error message or failing test as evidence.
- Stop at the depth/time limit and say so; an open node is a known unknown, not a failure.
- Inside an `/rpi` run, the report goes to `research/03-probe-<idea>.md`; standalone, to `thoughts/research/YYYY-MM-DD-probe-<slug>.md`.
