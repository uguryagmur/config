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

Agent instructions: [SKILL.md](SKILL.md).
