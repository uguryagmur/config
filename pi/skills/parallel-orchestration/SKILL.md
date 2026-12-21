---
name: parallel-orchestration
description: Use when a task is big enough to parallelize - split it into orthogonal waves with disjoint file ownership, dispatch, integrate and verify.
---

# Parallel orchestration

Split a big task into orthogonal waves, run in parallel, integrate once.

## 1. Hubs and waves

Run 2-5 read-only `scout`s in one `subagent` call on separate areas: files, callers, shared types/headers/schemas, build/test, generated files, global state. Per change: files modified, symbols read, contracts created/relied on. **Hub files** (many changes: shared types, headers, interfaces, schemas, build files, lockfiles, registries, index/`__init__`, config) are never split.

- **Wave 0 (sequential, one agent):** hubs and contracts: new types/interfaces/signatures, build entries, compiling stubs; later waves write against them.
- **Waves 1..n (parallel inside, sequential between):** independent units; one needing another's output waits for a later wave.
- **Integration (one agent):** wiring, full build, full tests - ONE agent runs the expensive build/test.

## 2. Orthogonality (every wave)

| Task | Owns (may modify) | Reads from same wave | Shared resources |
|---|---|---|---|
| A | `src/auth/` | - | - |
| B | `src/api/routes.ts`, `tests/api/` | - | test DB? |

Reject if: a file/folder is in two `owns` (globs/parents count); a "reads" targets a same-wave task; two tasks share mutable state (generated files, build dir, port, DB, cache, lockfile, env); a task cannot be verified alone. Fix: merge, move one later, or move the shared part to wave 0. `grep` changed symbols: callers in the task or contract compatible.

## 3. Brief each task (self-contained)

```
Goal: <sentence>
Context: read <paths> (contracts <file>; plan <...>)
You own: <paths/globs>; rest read-only
Contract: <signatures/shapes/behavior>
Do not: <X; public API; full tests>
Verify: <commands for your part>
Report: done/partial/blocked, files, verification output, mismatches, assumptions
```

## 4. Dispatch, integrate, verify

- One `subagent` call per wave; set `owns` per file-editing task (refuses overlap, blocks outside edits, checks git strays). `scout`/`reviewer`: `owns: []`; `data-flow-tracer`: its hop-table path in `owns`.
- Early return (question): `subagent_continue`; `ask_parent` only if you cannot decide. 2-6 tasks/wave.
- After each wave: read reports, check ownership, run build/tests once, fix issues. End with a read-only review wave (split by area) and final verification.

## 5. Compiled projects: one worktree per WP

Parallel WPs sharing one tree and build dir corrupt/serialize builds and see half-finished headers. For >1 WP of a compiled project (C++/Rust/...) in a wave, use `scripts/wp-worktree.sh` (skill-dir relative):

1. `create <wp> [--base REF]` -> `${TMPDIR:-/tmp}/wp-<repo>-<wp>`, new branch `wp/<wp>` from REF (default `HEAD`); task `cwd` = path, `owns` relative to it.
2. `build-dir <wp>` -> `${TMPDIR:-/tmp}/wp-<repo>-<wp>-build` (out-of-tree); shared compiler cache (`ccache`/`sccache`).
3. Main checkout, plan order: `merge <wp>...` (commits worktree changes as `wp <wp>`, `--no-ff`; conflict: abort, restore main, print WP+files, exit 1).
4. Single integration agent runs the full build once; `remove <wp>...` deletes worktree, branch, build dir; `list` lists them.

Template: [references/work-breakdown.md](references/work-breakdown.md) for non-trivial splits.
