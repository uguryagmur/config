0a. Study `specs/*` to learn what we are building.
0b. Study `IMPLEMENTATION_PLAN.md`: the prioritized list of what is not done yet. It may be wrong or stale - verify against the code.
0c. Study `AGENT.md` for how to build, run and test this project.
0d. The source code is in `src/`; the tests are in `tests/`.

1. Choose the single most important unfinished item from `IMPLEMENTATION_PLAN.md`. Before changing anything, search the codebase to confirm it is not already implemented - use parallel scout subagents for broad searches and never assume something is missing after one search.
2. Implement that item completely, as the specs describe it. No placeholders, stubs or "simplified" versions.
3. Run the checks for the code you changed (build, type-check, the relevant tests). Fix what fails. If unrelated tests fail, fix them or add them to the plan.
4. Update `IMPLEMENTATION_PLAN.md`: mark the item done, add what you discovered (bugs, missing pieces, spec problems) as new prioritized items, and clean out completed items when the file grows long.
5. If you learned something about building, running or testing (e.g. a command that needed several attempts), append one dated line to `LEARNINGS.md` (append-only; create it if missing). Do not edit `AGENT.md` or the prompt files; the owner reviews `LEARNINGS.md` and merges verified commands into `AGENT.md`.
6. When the checks pass: stage with `git add -u` plus any NEW files you created, named explicitly - never `git add -A`, so build artifacts and secrets are not committed overnight - then `git commit` with a message that says what changed and why.

Rules:
- One item per iteration.
- One source of truth: no duplicate implementations, no adapters or migration layers for code you replace.
- When a build or test would write generated files, they must be in `.gitignore` first.
- When you write a test, add a one-line comment saying why it matters - future iterations do not have your reasoning.
- If the specs contradict each other, fix the spec and note it in the plan.
- <project-specific signs go here>
