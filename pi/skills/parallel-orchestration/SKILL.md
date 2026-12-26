---
name: parallel-orchestration
description: Use when a task is big enough to parallelize - split it into orthogonal waves with disjoint file ownership, dispatch, integrate and verify.
---

# Parallel orchestration

Split a big task into waves of independent work, run each wave in parallel, and integrate once. Parallel work pays off only when the pieces really are independent; a task with one natural order is faster done directly.

## Split

Find out which files each change modifies and which symbols it relies on (read-only `scout`s in one call for a large area). Then:

- **Wave 0, one agent:** the hub files that many changes need (shared types, headers, schemas, build files, lockfiles, registries) and the contracts later waves write against, with stubs that compile.
- **Waves 1..n:** independent tasks in parallel. A task that needs another's output waits for a later wave.
- **Integration, one agent:** wiring, full build, full tests.

[references/work-breakdown.md](references/work-breakdown.md) is a template for bigger splits.

## Orthogonality

Check every wave:
- no path, parent folder or glob appears in two `owns` lists;
- no task reads what another task of the same wave produces;
- no shared mutable state: generated files, build directory, port, database, cache, lockfile;
- every task can be verified alone;
- the callers of a changed symbol are in the same task, or the contract stays compatible (`rg` the symbol).

If one fails, merge the tasks, move one to a later wave, or move the shared part to wave 0.

## Brief

A subagent sees only its brief, so include:

```
Goal: <sentence>
Why: <the problem it solves>
Done when: <checkable statements>
Limits: <what must not change or happen; budget>
Context: read <paths> (contracts in <file>; plan <...>)
You own: <paths/globs>; everything else is read-only
Contract: <signatures/shapes/behavior others rely on>
Verify: <commands for this part; the full suite runs after integration>
Report: done/partial/blocked, files, verification output, mismatches, assumptions
```

## Dispatch

Send one `subagent` call per wave (2-6 tasks). The tool refuses overlapping `owns`, blocks edits outside them and reports stray files. Read-only roles get `owns: []`; a `data-flow-tracer` owns its hop-table file. When the call returns early with a question, answer it with `subagent_continue`.

After each wave read the reports, build and test once, and fix integration issues. Finish with a read-only review split by area and a final full verification.

## Compiled projects: one worktree per work package

Tasks that share a tree and a build directory corrupt each other's builds and see half-finished headers. With more than one WP in a wave use `scripts/wp-worktree.sh`:

1. `create <wp> [--base REF]` prints a new worktree on branch `wp/<wp>`. Use it as the task's `cwd`, with `owns` relative to it.
2. `build-dir <wp>` prints its out-of-tree build directory. Share a compiler cache (`ccache`/`sccache`).
3. In the main checkout, `merge <wp>...` commits and merges them in plan order. On a conflict it aborts, restores main, names the WP and files, and exits 1.
4. Run the full build once, then `remove <wp>...`. `list` shows what is left.
