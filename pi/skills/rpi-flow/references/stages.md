# RPI stage cards

Returned by `rpi_status` / `rpi_transition` for the current stage. Paths are relative to the run directory.

## research
**Goal:** understand the code as it is today and explore several candidate ideas in parallel.
1. Read `task.md` and every file the task mentions, completely. Size the task; set budgets with `rpi_config set_budget` if the defaults do not fit (see the skill's budget table).
2. Write `research/00-questions.md`:
   - objective research questions about how the relevant system works today (describe what IS; do not leak the intended solution into the questions);
   - 2-4 genuinely different candidate ideas (where the change lives, mechanism, scope). Always include the smallest change that could work. Trivial tasks: 1 idea is fine.
3. Unfamiliar codebase: first run 1-3 `scout`s in parallel (read-only, `owns: []`) on different areas and write `research/01-baseline.md` (map of the relevant code) from their reports.
4. Dispatch one `rpi-researcher` per idea in ONE `subagent` call. Each owns `research/idea-<n>-<slug>.md`. Brief: task.md path, questions path, baseline path, the idea, its output path, "facts first (path:line), then assessment".
5. Coming back from a review or human feedback: dispatch only what closes the listed gaps (update existing idea docs or add a new idea).
**Exit:** every idea has a research document; no question from the list is unanswered. → `research_review`.

## research_review
**Goal:** verify the research and choose the best idea.
1. Dispatch `rpi-research-reviewer` (owns `reviews/research-review-<k>.md`) with all idea docs. Large or high-stakes tasks: two reviewers in parallel, one verifying claims, one comparing ideas (separate output files).
2. Decide (the reviewer advises, you decide):
   - **Update needed** (a gap could change the choice or the plan) → `rpi_transition` to `research` with the exact gaps as the reason.
   - **Pass** → write `decision.md`: chosen idea; why it beats each alternative; risks; conditions under which another idea would win. Then `rpi_transition` to `idea_check` with `idea_title` and `idea_reasoning`.
   - Budget used up → go with the best supported idea and `rpi_record` the open gaps as risks.

## idea_check
**Goal:** a cheap, skeptical check of the chosen idea against the task before investing in a plan.
1. Yourself (or one `reviewer` for large tasks; owns `reviews/idea-check-<k>.md`): re-read `task.md` and `decision.md`. For each requirement: does the idea satisfy it? Any constraint violated (performance, compatibility, platforms, API stability)? A clearly simpler option overlooked? Anything in the research contradicting the choice?
2. Problems → `rpi_transition` to `research_review` (reason: what to reconsider).
3. OK → `rpi_gate` gate `research` with a summary: task in one line, ideas considered, chosen idea and why, top risks, paths to decision.md and the research docs.
   - Self-review first in auto mode: every requirement mapped; risks recorded; no contradiction left.
   - Approved → `rpi_transition` to `plan`. Revise/back → transition as asked and address the feedback.

## plan
**Goal:** a phased plan that other agents can implement without guessing.
1. Dispatch `rpi-planner` (owns `plan.md`) with: task.md, decision.md, research docs, reviews and human feedback to address. Small tasks: write `plan.md` yourself following the same template.
2. Read `plan.md` completely (it is the contract you will execute).
3. `rpi_config set_phases` with the plan's phases in order.
**Exit:** plan written, phases recorded. → `plan_review`.

## plan_review
**Goal:** catch plan errors before they become code.
1. Dispatch `rpi-plan-reviewer` (owns `reviews/plan-review-<k>.md`).
2. Check orthogonality yourself as well: inside each phase, are the WPs' `owns` disjoint, free of mutual dependencies and shared mutable resources? Are shared contracts in an earlier phase?
3. Update needed → `rpi_transition` to `plan` with the blocking issues.
4. Pass → `rpi_gate` gate `plan` (summary: phases with goals and WP counts, success criteria, risks, what is not being done, git branch you will use).
   - Auto mode self-review first: every requirement maps to a phase; every phase verifiable; WPs orthogonal; no open questions.
   - Approved → apply the git policy (branch `rpi/<run-id>` if nothing outside the artifacts directory is uncommitted), then `rpi_transition` to `implement`.

## implement
**Goal:** implement the current phase (see `rpi_status` for the phase number).
1. Read the phase in `plan.md` (and `progress.md`, review must-fix lists if this is rework).
2. Several WPs → one `subagent` call with one `rpi-implementer` per WP; `owns` = the WP's files exactly; brief = WP section, phase goal, the contracts it must honor, verification commands, and "report plan mismatches". One small WP → do it yourself or one implementer.
3. Answer questions with `subagent_continue`. A worker reporting a plan mismatch: decide (record it) - adjust within scope, or plan a fix.
4. Integrate: run the phase's automated success criteria once (yourself, or one `worker` if the output is verbose). Fix small integration issues yourself.
5. Update `plan.md` checkboxes and append to `progress.md`: what was done, deviations from the plan, files changed, verification results.
**Exit:** phase implemented and its automated criteria run. → `implement_review`.

## implement_review
**Goal:** decide whether the phase is done.
1. Dispatch `rpi-implement-reviewer` (owns `reviews/phase-<n>-review-<k>.md`) with plan.md, the phase number, progress.md and the implementers' reports (paths in agents/).
2. Changes required → `rpi_transition` to `implement` with verdict `changes` and the must-fix list grouped by file owner.
3. Pass → commit the phase (git policy). More phases → `rpi_transition` to `implement` with verdict `pass`. Last phase → `rpi_transition` to `final_review` with verdict `pass`.
4. The design itself proved wrong → `rpi_transition` to `plan` (replan, uses the plan_review budget); say what must change and what is already done.
5. Budget used up → in human mode explain at the final gate; in auto mode `rpi_record` known issues and continue.

## final_review
**Goal:** accept the whole task.
1. Full verification once (build, full test suite, lint/type-check) - via one `worker` if verbose.
2. Write `reviews/final-review-<k>.md`: each requirement of task.md → evidence (test, command, file:line) → met / not met.
3. Write `summary.md`: what changed and why, files/phases, how to verify manually, decisions and assumptions (from decisions.md), known issues, branch/commits.
4. Human mode: `rpi_gate` gate `final` with that summary. Accept → `rpi_transition` to `done`. Feedback → transition back to `implement` / `plan` / `research` as decided (free) and address it.
5. Auto mode: unmet requirements and budget left → back to `implement` (or `plan`). Otherwise `rpi_transition` to `done` with an acceptance summary as the reason, listing known issues.

## done
The flow is finished. Give the user the final report described in the skill (outcome, changes, manual verification steps, decisions/assumptions, known issues, artifacts, branch).
