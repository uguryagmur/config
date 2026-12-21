# RPI stage cards

Returned by `rpi_status` / `rpi_transition` for the current stage. Paths are relative to the run directory.
Paths starting with `skills/` point into the pi package and are absolute when you read this card through the tools.

## baseline
**Goal:** size the task and record the ground truth everything later is measured against.
1. Read `task.md` and every file the task mentions, completely.
2. Size the task with `rpi_config set_size` (with a reason). It sets the starting budgets and what research must produce:

   - small (one area, < ~200 changed lines, no shared code): no artifact required (baseline doc optional);
   - medium (several files or areas): baseline; impact map if shared code may change;
   - large (many areas, risky, unfamiliar code): baseline + impact map;
   - brownfield (public API / library with dependents, or > ~100k lines): baseline + impact map, human gates recommended;
   - discovery (the idea itself is unknown: find a strategy / algorithm / approach, validate by experiment, then build it): `discovery/frame.md`, then the `discover` and `experiment` stages.

   Re-size later (`set_size` again, with a reason) when research reveals more coupling; budgets never drop below what is used.
3. Large/brownfield: first generate the repo map (`node skills/repo-map/scripts/repo-map.mjs --max-lines 300 > research/repo-map.md`, focused on the task's directories in huge repositories) and name it in every scout and researcher brief.
   Not small: in ONE `subagent` call, read-only `scout`s on different areas plus one `worker` that builds and tests; write `research/01-baseline.md`:
   - map of the relevant code (areas, entry points, ownership boundaries); the repo's agent instructions (AGENTS.md / CLAUDE.md / CONTRIBUTING) and the conventions they state. If AGENTS.md has a project-context block, audit it first (`skills/project-context/scripts/verify-context.sh AGENTS.md`): its verified commands are the starting point, its failures are findings;
   - exact build, test, lint commands; how long each takes; **targeted** test commands per area (implementers cannot run a one-hour suite per WP);
   - the **current** test result: failing/flaky tests BEFORE any change (later reviews compare against this);
   - the commit (`git rev-parse HEAD`);
   - **Constraints**: project rules that are already true, each with its evidence (README, CONTRIBUTING, AGENTS.md, CI config, Cargo.toml/pyproject settings): supported platforms and toolchain versions, API stability / semver policy, formatting and lint gates, dependency policy. Do not invent rules; no evidence, no constraint.
4. Append **Compatibility boundaries** to `task.md`: what this task must NOT change (public APIs, file/wire formats, behavior of untouched features, performance budgets), from the task text and the constraints. Unclear ones: ask (human mode) or decide and `rpi_record` (auto).
5. **Discovery** (instead of 3-4, unless an existing codebase matters): one `strategist` call writes `discovery/frame.md` from task.md with the frame template (`skills/idea-discovery/references/templates.md`): goal, success metric and baseline, constraints, **test protocol** (data, split with an untouched holdout, costs, sample size, variant budget), **kill criteria**, screening rubric, 6-10 lenses, budget. Brief it with the paths, not pasted text. Read the frame completely: every later step is judged by it. Human mode: show it to the user with `ask_parent` and apply corrections (cheapest correction point of the run). Auto: check it against task.md yourself and `rpi_record` its assumptions.
**Exit:** size set; baseline written unless small; compatibility boundaries in task.md. → `research` (the tool records the commit for the stale-research check). Discovery: frame written → `discover`.

## discover
**Goal:** many good candidate ideas, cheaply, then the best few chosen for testing. Directory `discovery/`; templates in `skills/idea-discovery/references/templates.md`; roles and why in `skills/idea-discovery/SKILL.md`. Never read large files yourself; give paths.
1. **Gather** (round 1, or when the graveyard shows missing facts): 2-4 `gatherer`s in ONE call, one topic each (data sources and how to get them; prior art and why it failed; costs, rules and constraints; the domain's known inefficiencies), each owning `discovery/dossier-<n>-<topic>.md`. Then one `gatherer` merges them into `discovery/dossier.md` (under ~60 KB, sources kept).
2. **Breadth**: in ONE call, 2-3 `ideator-deepseek` and 1-2 `ideator-gemini`, each with a different lens from the frame (round 2+: lenses not used yet, plus `discovery/graveyard.md`), each owning `discovery/ideas/<role>-<lens>.md`, 5-10 cards each.
3. **Depth**: one `strategist` call (frame, dossier, all card files, graveyard in round 2+) writes `discovery/ideas.md`: deduplicated and numbered (`I-01`...; round 2 continues the numbering), sharpened, recombined, plus its own non-obvious ideas.
4. **Screen**: two `screener`s in ONE call score `ideas.md` on the frame's rubric (`discovery/screen-a.md`, `screen-b.md`); merge into `discovery/shortlist.md`: as many ideas as the frame's experiment budget (usually 4-8), disagreements kept, rejected ideas with one line each.
**Exit:** `dossier.md`, `ideas.md`, `shortlist.md` written. → `experiment`.

## experiment
**Goal:** test the shortlisted ideas honestly and decide go / no-go. Results count only if their test was locked before they existed.
1. **Preregister**: `screener`s (ONE call, one or two ideas each) write `discovery/prereg-<id>.md` for every shortlisted idea from the frame's protocol. Read them quickly for gaps, then lock them: `rpi_config` action `preregister`, `ids` = the idea ids. A locked file must never change; a test that turns out wrong means killing the idea or preregistering `<id>v2`.
2. **Experiment**: one `experimenter` per locked idea in ONE call (parallel), `owns: ["<artifacts>/rpi/<run-id>/discovery/experiments/<id>/**", "<artifacts>/rpi/<run-id>/discovery/results-<id>.md"]`, brief: frame, card, preregistration, dossier data sources. `owns` are relative to the project root; `<artifacts>` is the artifacts dir (default `thoughts`). Each writes `results-<id>.md` starting with `Verdict: pass` or `Verdict: kill`.
3. **Audit**: for every `Verdict: pass`, one `experiment-auditor` (owns `discovery/audit-<id>.md`). `Audit: flawed` → the experimenter fixes the bug and re-runs (the holdout of a flawed run does not count) → audit again. The tool refuses to leave this stage while a pass has no audit.
4. **Red team**: the best ≤ 3 ideas with a pass and a clean audit, one `red-team` each (owns `discovery/redteam-<id>.md`, line `Red team: survives|weakened|fatal`).
5. **Decide**: one `strategist` call with frame, shortlist, every results/audit/red-team file → `discovery/decision.md` with `Decision: go` + `Chosen: <id>`, or `Decision: no-go`. Append killed ideas with the reason to `discovery/graveyard.md`.
6. Gate: `rpi_gate` gate `discovery` with: ideas tested, each verdict with its key number, the decision and why (from `discovery/decision.md`), the top risks from the red team, the cost-relevant facts (capacity, limits). Auto mode self-review first: every pass audited, the chosen idea's audit clean and red team not fatal, the decision follows the evidence.
7. Then (the tool checks the locks, verdict lines, audits, decision and red team):
   - **go** → `rpi_transition` to `research`: research and build the chosen idea (greenfield: the research ideas are ways to build it; the experiment code is the starting point; the frame's metric becomes a requirement and its kill criteria monitoring).
   - **no-go, budget left** (`discovery` budget = extra rounds) → `rpi_transition` to `discover` with what the next round must do differently. Another round requires `discovery/graveyard.md` (the killed ideas and why - the tool refuses without it).
   - **no-go** → `rpi_transition` to `done`; the final report explains what was tested, why nothing survived, and the most promising direction.

## research
**Goal:** understand the code as it is today and explore several candidate ideas in parallel.
1. Write `research/00-questions.md`:
   - objective research questions about how the relevant system works today (describe what IS; do not leak the intended solution into the questions);
   - 2-4 genuinely different candidate ideas (where the change lives, mechanism, scope). Always include the smallest change that could work. Trivial tasks: 1 idea is fine.
2. **Large or unfamiliar codebases: facts by area first, ideas second.** Dispatch one `rpi-researcher` per *area* (facts only, owns `research/area-<n>-<slug>.md`). **Brief area researchers with `research/00-questions.md` and the baseline only, never `task.md`**: a researcher who sees the ticket writes opinions instead of facts. Then the idea researchers (who do get `task.md`) assess against the area documents instead of each re-deriving (and contradicting) the facts. Smaller tasks: go straight to the idea researchers.
3. **Impact map** (required for large/brownfield - the tool refuses research_review without it; medium: when a public API, shared type, build file or module boundary may change): a researcher or scouts write `research/02-impact.md`:
   - every symbol/file the candidate ideas would touch → **all** its references: callers, implementations/overrides, tests, examples, benchmarks, bindings/FFI, macros/codegen, docs, other packages of the workspace, reflection or string-based lookups;
   - public API surface affected (exported items, headers, wire/file formats, config keys) and who outside the repo may depend on it;
   - **test coverage** of each touched behavior: covered by which test, or untested (this decides whether the plan needs a phase 0 with characterization tests);
   - **dependency depth**: for anything that would move, split or drop a dependency, follow the transitive imports to the leaves and list what would come along ("X can be moved" claims fail on nested dependencies).
   - use the build tool's own graph where it exists (`cargo tree`, `mvn dependency:tree`, `cmake --graphviz`, `bazel query 'rdeps(...)'`, `clang -H`) and, for references, the language server over `rg`: **C++ with a `compile_commands.json`: use clangd** (a clangd MCP server if one is configured under `/mcp`, else `clangd --check` / `clang-query`); `rg` misses references through macros, templates and overloads, so use it only to cross-check. Record the commands so they can be re-run.
4. **Mikado probe** (large/brownfield; for every idea that moves, splits, deletes or re-wires modules, dependencies or widely used signatures): `skills/mikado-probe/scripts/probe-worktree.sh create <idea>` → one `mikado-prober` per idea with `cwd` = the printed worktree path and `owns: ["**"]` (parallel probes are fine, one worktree each). Compiled projects: tell the prober to build out of tree (`probe-worktree.sh build-dir <idea>`), see `skills/mikado-probe/SKILL.md`. Save each report to `research/03-probe-<idea>.md`; add its surprises to the impact map; `probe-worktree.sh remove <idea>`.
5. **Prior art**: how were similar changes done before? `git log -S<symbol>`, `git log --grep`, the most similar existing feature. The best template for a brownfield change is the last one that went well; note it in the impact or idea documents.
6. Dispatch one `rpi-researcher` per idea in ONE `subagent` call. Each owns `research/idea-<n>-<slug>.md`. Brief: task.md, questions, baseline, area docs, impact map, the idea's probe report (if any), the idea, its output path, "facts first (path:line), then assessment". Data-movement questions: add a `data-flow-tracer`.
7. Coming back from a review or human feedback: dispatch only what closes the listed gaps (update existing docs or add a new idea).
**Exit:** every idea has a research document; no question from the list is unanswered; the impact map exists where the size requires it. → `research_review` (the tool records the research commit).

## research_review
**Goal:** verify the research and choose the best idea.
1. Dispatch `rpi-research-reviewer` (owns `reviews/research-review-<k>.md`) with all research docs, the baseline, the impact map and the probe reports. Large or high-stakes tasks: two reviewers in parallel, one verifying claims and the impact map's completeness/dependency depth, one comparing ideas (separate output files).
2. Decide (the reviewer advises, you decide):
   - **Update needed** (a gap could change the choice or the plan) → `rpi_transition` to `research` with the exact gaps as the reason.
   - Any claim of the form "X can be moved / removed / changed without affecting Y" that is not backed by a reference search and the dependency graph is a gap, not a fact.
   - **Pass** → write `decision.md`: chosen idea; why it beats each alternative; risks; conditions under which another idea would win; the blast radius from the impact map (files, public API, dependents). Then `rpi_transition` to `idea_check` with `idea_title` and `idea_reasoning`.
   - Budget used up → go with the best supported idea and `rpi_record` the open gaps as risks.

## idea_check
**Goal:** a cheap, skeptical check of the chosen idea against the task before investing in a plan.
1. Yourself (or one `rpi-research-reviewer` for large tasks; owns `reviews/idea-check-<k>.md` - the `reviewer` role has no write tool and cannot own a review file): re-read `task.md` and `decision.md`. For each requirement: does the idea satisfy it? Any constraint violated (performance, compatibility, platforms, API stability, semver, file/wire formats, minimum toolchain)? A clearly simpler option overlooked? Anything in the research contradicting the choice? Is the blast radius proportionate to the task?
2. Problems → `rpi_transition` to `research_review` (reason: what to reconsider). The research rests on a wrong mental model → `research` (start again with sharper questions; drops the chosen idea).
   After a gate decision other than approve, follow it: the tool refuses to go forward until the requested loop is made (free) or the user approves at a new `rpi_gate`.
3. OK → `rpi_gate` gate `research` with a summary: task in one line, ideas considered, chosen idea and why, blast radius (files / public API / dependents), top risks, paths to decision.md and the research docs. Brownfield work: this is the highest-leverage review of the whole run - ask the human to read the impact map and decision.md, not only the summary.
   - Self-review first in auto mode: every requirement mapped; risks recorded; no contradiction left.
   - `learn: on` in task.md (human mode): before showing the research, ask the user for a 3-line guess of how the system works today (`skills/learn-mode/SKILL.md`).
   - Approved → `rpi_transition` to `plan`. Revise/back → transition as asked and address the feedback.

## plan
**Goal:** a phased plan that other agents can implement without guessing. WPs a human must write (`owner: human`, hot path / lock-free / risk checks) are only marked in the plan when `learn: on` (see `skills/learn-mode`).
0. **Human mode, medium and larger tasks: outline first.** Dispatch `rpi-planner` (owns `plan-outline.md`) to write a ~2-page outline: the change pattern, phases as **vertical slices** (each ends in something that runs and can be tested, not all-types-then-all-logic), one test checkpoint per phase, the existing patterns it will follow (and any outdated pattern it found and will NOT copy), open questions. Show it with `ask_parent`; apply the corrections, then continue. A wrong outline is the cheapest place to correct the plan. Auto mode and small tasks skip this step.
1. Dispatch `rpi-planner` (owns `plan.md`) with: task.md, decision.md, research docs, baseline, impact map, probe report of the chosen idea, reviews and human feedback to address. With a probe: phases follow its graph **leaves first**. the approved outline (if any); when the impact map lists touched behavior without tests: **phase 0 pins it** with characterization tests (`skills/characterization-tests`) that pass on the unchanged code. Small tasks: write `plan.md` yourself following the same template.
   The transition into `plan` runs the stale-research check: commits not from this run that changed files the research cites are listed. If there are any, a scout re-checks the affected claims and the docs are updated before planning (`rpi_record` what changed).
2. Read `plan.md` completely (it is the contract you will execute).
3. `rpi_config set_phases` with the plan's phases in order: every `## Phase` of plan.md, including a Phase 0, goes in, in plan order. The flow's phase n is the n-th entry of that list (so plan Phase 0 is flow phase 1).
**Exit:** plan written, phases recorded. → `plan_review`.

## plan_review
**Goal:** catch plan errors before they become code.
1. Dispatch `rpi-plan-reviewer` (owns `reviews/plan-review-<k>.md`).
2. The reviewer also runs the cross-document check (`skills/rpi-analyze`): every requirement and compatibility boundary → phase/WP → verification in the plan's `## Traceability` table; work without a requirement; constraint violations; contradictions. Any CRITICAL finding = update needed.
3. Check orthogonality yourself as well (`skills/parallel-orchestration/SKILL.md`, section Orthogonality): disjoint `owns`, no mutual dependencies, no shared mutable resources inside each phase; shared contracts in an earlier phase.
   Check coverage: every reference in `research/02-impact.md` is handled by some WP (changed, or explicitly unaffected with a reason). An unhandled caller is a blocking issue.
4. Update needed → `rpi_transition` to `plan` with the blocking issues. The plan cannot be fixed because the research is wrong → `research` (uses the plan_review budget unless the user asked for it).
5. Pass → `rpi_gate` gate `plan` (summary: phases with goals and WP counts, success criteria, risks, what is not being done, git branch you will use).
   - Auto mode self-review first: every requirement maps to a phase; every phase verifiable; WPs orthogonal; no open questions.
   - `learn: on` (human mode): before approving, the user explains the riskiest phase in their own words (`skills/learn-mode`).
   - Approved → apply the git policy (branch `rpi/<run-id>` if nothing outside the artifacts directory is uncommitted), then `rpi_transition` to `implement`.

## implement
**Goal:** implement the current phase (see `rpi_status` for the phase number).
1. Read the phase in `plan.md` (and `progress.md`, review must-fix lists if this is rework).
2. Several WPs → one `subagent` call with one `rpi-implementer` per WP; `owns` = the WP's files exactly; brief = WP section, phase goal, the contracts it must honor, verification commands, "report plan mismatches", and these two lines verbatim: "Do not special-case test inputs. Do not delete, skip or loosen tests." The report must contain `Tests changed: <files, what, why>` and `Special cases: none | <list>`. One small WP → do it yourself or one implementer.
   **Compiled project and a phase with more than one WP:** one git worktree and one out-of-tree build dir per WP (`skills/parallel-orchestration/scripts/wp-worktree.sh create <wp>`; pass its path as the task `cwd`, `owns` relative to it; compiler cache shared), merge them back in plan order (`wp-worktree.sh merge <wp>...`) and run the build once. Sharing one tree and one build directory makes parallel builds corrupt each other and lets one WP's half-finished header break another.
3. Answer questions with `subagent_continue`. A worker reporting a plan mismatch: decide (record it) - adjust within scope, or plan a fix.
4. Phase 0 (characterization tests): they must pass on the code as it was - run them before anything else changes; a test that fails there is recording the wrong thing. Later phases: a changed recorded output is either intended by the plan (updated, with the reason in progress.md) or a regression.
5. Integrate: run `skills/rpi-implement/scripts/test-integrity.sh <phase-start-commit>` and put its output in progress.md (a flagged line is explained or fixed); run the phase's automated success criteria once (yourself, or one `worker` if the output is verbose). Compare test results with the baseline: only failures that are NEW count against the phase; pre-existing ones are listed, not fixed (unless the plan says so). Fix small integration issues yourself.
6. Update `plan.md` checkboxes and append to `progress.md`: what was done, deviations from the plan, files changed, verification results.
**Exit:** phase implemented and its automated criteria run. → `implement_review`.

## implement_review
**Goal:** decide whether the phase is done.
1. Dispatch `rpi-implement-reviewer` (owns `reviews/phase-<n>-review-<k>.md`) with plan.md, the phase number, progress.md, the baseline (current test result, targeted commands), the impact map and the implementers' reports (paths in agents/).
   The reviewer runs `skills/rpi-implement/scripts/test-integrity.sh <phase-start-commit>` and treats an unexplained flag (skipped / disabled / loosened tests) as a must-fix. Touched concurrency or hot-path code in a C++ project: the phase's criteria include `skills/cpp-verify` (sanitizers, benchmark compare).
2. Changes required → `rpi_transition` to `implement` with verdict `changes` and the must-fix list grouped by file owner.
3. Pass → commit the phase (git policy). `learn: on` (human mode): ask the user the 3 questions about the phase's diff before moving on (`skills/learn-mode`). More phases → `rpi_transition` to `implement` with verdict `pass`. Last phase → `rpi_transition` to `final_review` with verdict `pass`.
4. The design itself proved wrong → `rpi_transition` to `plan` (replan, uses the plan_review budget); say what must change and what is already done.
5. Budget used up → in human mode explain at the final gate; in auto mode `rpi_record` known issues and continue.

## final_review
**Goal:** accept the whole task.
1. Full verification once (build, full test suite, lint/type-check) - via one `worker` if verbose. Compare with the baseline: new failures, fixed failures, unchanged pre-existing failures.
   Libraries: diff the public API against the run's start commit with the ecosystem's tool where available (`cargo semver-checks`, `cargo public-api`, japicmp, API Extractor, `abi-compliance-checker`/`abidiff`, `griffe check`), or by comparing exported symbols/headers. Every change must be intended by the plan, and breaking ones must be called out in summary.md.
   Drift: compare complexity and size of the changed files against the start commit (`lizard` when installed, else changed lines vs the plan's estimate); a big unexplained jump is a finding.
2. Write `reviews/final-review-<k>.md` from the plan's Traceability table: each requirement and compatibility boundary → evidence (test, command, commit, file:line) → met / not met.
3. **Lessons for the project:** write `agents-md-proposal.md` - a proposed project-context block for the project's AGENTS.md (format: `skills/project-context`): commands verified during this run (baseline, phase checks) with durations, constraints found, and pitfalls this run hit (plan mismatches, review must-fixes, failed attempts in log.md/decisions.md). Only verified facts. Never apply it yourself; the human decides (mention it in summary.md and at the final gate).
4. Write `summary.md`: what changed and why, files/phases, how to verify manually, decisions and assumptions (from decisions.md), known issues, branch/commits.
5. Human mode: `rpi_gate` gate `final` with that summary. Accept → `rpi_transition` to `done`. Feedback → transition back to `implement` / `plan` / `research` as decided (free) and address it.
6. Auto mode: unmet requirements and budget left → back to `implement` (or `plan`). Otherwise `rpi_transition` to `done` with an acceptance summary as the reason, listing known issues.

## done
The flow is finished. Give the user the final report described in the skill (the cost table returned by the transition, outcome, changes, manual verification steps, decisions/assumptions, known issues, artifacts, branch). Discovery no-go: what was tested, each verdict with its key number, why nothing survived (from `discovery/decision.md` and `discovery/graveyard.md`), and the most promising direction for a next run.
