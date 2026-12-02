---
name: parallel-orchestration
description: Plan and run parallel subagents safely - split work into orthogonal waves with disjoint file ownership, explicit interface contracts and independent verification, then dispatch, answer questions, integrate and verify. Use when a task is big enough to parallelize, or when asked to use several agents at once.
---

# Parallel orchestration

Parallel agents are only faster when their work is **orthogonal**: no two agents edit the same file, no agent needs another's output from the same wave, and each piece can be verified alone. Everything else creates merge damage that costs more than it saved. Plan the split carefully; the `subagent` tool enforces the file part.

## 1. Map before you split (parallel and read-only - always safe)

Run 2-5 `scout`s in one call on different areas (`owns: []`). Learn: the files involved, who calls what, shared types/headers/schemas, build and test setup, generated files, global state.

## 2. Build the dependency picture

List the changes the task needs, then for each: the files it modifies, the files/symbols it reads, the contracts it creates or relies on. Find the **hub files** - files many changes touch (shared types, headers, interfaces, schemas, build files, lockfiles, central registries, `__init__`/index files, configuration). Hubs are never split between agents.

## 3. Cut into waves

- **Wave 0 (sequential, usually you or one worker):** hub files and contracts - add the new types/interfaces/signatures, build-file entries, stubs that compile. After wave 0, everything later can be written against fixed contracts.
- **Waves 1..n (parallel inside, sequential between):** independent units. A unit that needs another unit's output goes into a later wave.
- **Integration (one agent):** wiring, full build, full test run - exactly ONE agent runs the expensive build/test so you get clean backpressure instead of N agents fighting over the build directory.

## 4. Prove orthogonality (for every wave)

| Task | Owns (may modify) | Reads from other tasks of this wave | Shared resources |
|---|---|---|---|
| A | `src/auth/` | - | - |
| B | `src/api/routes.ts`, `tests/api/` | - | test DB? |

Reject the split if any of these hold:
- a file or folder appears in two `owns` (also via globs or parent folders);
- a "reads" entry points to a task in the same wave;
- two tasks use the same mutable resource: generated files, a build output directory, a port, a database, a cache, a lockfile, environment state;
- a task cannot be verified without another task's result.
Fix it by merging the two tasks, moving one to the next wave, or moving the shared part to wave 0.

Also check hidden coupling: `grep` the symbols each task changes - every caller must be inside the same task, or the contract must stay compatible.

## 5. Brief each task (self-contained - the subagent knows nothing)

```
Goal: <one sentence>
Context: read <paths> (contracts in <file>; plan section <...>)
You own (may modify): <exact paths/globs>   - everything else is read-only
Contract to honor: <signatures / data shapes / behavior>
Do not: <touch X, change public API Y, run the full test suite>
Verify: <exact commands for your part>
Report: done/partial/blocked, files changed, verification output, mismatches, assumptions
```

## 6. Dispatch, answer, collect

- One `subagent` call per wave, `owns` set for every file-editing task. The tool refuses overlapping ownership, blocks edits outside a task's paths, and runs a git check for stray changes afterwards.
- Read-only tasks (`scout`, `reviewer`, `data-flow-tracer`) parallelize freely; give them `owns: []`.
- The call returns early when a subagent asks something; answer with `subagent_continue` (escalate with `ask_parent` only if you cannot decide).
- Keep fan-out moderate (2-6 per wave). More agents = more coordination, cost and review load.

## 7. Integrate and verify

After each wave: read the reports (not the code), check the ownership line of the result, run the build/tests once (one agent), fix integration issues, then start the next wave. Finish with a review wave (`reviewer`s split by area, read-only) and one final full verification.

## Template

[references/work-breakdown.md](references/work-breakdown.md) - copy it into the plan or a scratch file when the split is non-trivial.
