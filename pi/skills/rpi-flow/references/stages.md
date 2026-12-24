# RPI stage cards

Returned by `rpi_status` / `rpi_transition` for the current stage. Paths are relative to the run directory.
Paths starting with `skills/` point into the pi package and are absolute when you read this card through the tools.

## baseline
**Goal:** size the task and record the state everything later is measured against.
1. Read `task.md` and every file it mentions.
2. `rpi_config set_size` with a reason. It sets the budgets and what research must produce:
   - small (one area, < ~200 changed lines, no shared code): no required artifact;
   - medium (several files or areas): baseline; impact map if shared code may change;
   - large (many areas, risky, unfamiliar code): baseline + impact map;
   - brownfield (public API / library with dependents, or > ~100k lines): baseline + impact map, human gates recommended;
   - discovery (the idea itself is unknown and must be found by experiment): `discovery/frame.md`, then the stages `discover` and `experiment`.
3. Large/brownfield: generate the repo map first (`node skills/repo-map/scripts/repo-map.mjs --max-lines 300 > research/repo-map.md`, limited to the relevant directories in huge repositories) and name it in every scout and researcher brief.
4. Not small: write `research/01-baseline.md`, using read-only `scout`s for the areas and one `worker` that builds and tests, in one `subagent` call. It contains:
   - the relevant code: areas, entry points, ownership boundaries, and the conventions the repo's agent instructions state. If AGENTS.md has a project-context block, check it with `skills/project-context/scripts/verify-context.sh AGENTS.md` and start from its verified commands;
   - exact build, test and lint commands with durations, and **targeted** test commands per area (implementers cannot run a one-hour suite per WP);
   - the **current** test result: which tests fail or are flaky before any change;
   - the commit (`git rev-parse HEAD`);
   - **Constraints** with their evidence (README, CONTRIBUTING, CI, build settings): platforms, toolchain versions, API stability, format and lint gates, dependency policy.
5. Append **Compatibility boundaries** to `task.md`: what this task must not change (public APIs, file/wire formats, untouched features, performance budgets). Unclear ones: ask in human mode; in auto mode decide and `rpi_record`.
6. **Discovery** (instead of 3-5, unless an existing codebase matters): one `strategist` writes `discovery/frame.md` from task.md with the frame template in `skills/idea-discovery/references/templates.md`. The sections `## Test protocol` and `## Kill criteria` are required. Read the frame completely, because every later step is judged by it. Human mode: show it with `ask_parent` and apply the corrections. Auto mode: check it against task.md and `rpi_record` its assumptions.

**Exit:** size set; baseline written unless small; boundaries in task.md. → `research`. Discovery: frame written → `discover`.

## discover
**Goal:** many candidate ideas, cheaply, then the best few chosen for testing. Directory `discovery/`; templates in `skills/idea-discovery/references/templates.md`. Give subagents paths instead of reading large files yourself.
1. **Gather** (round 1, or when the graveyard shows missing facts): 2-4 `gatherer`s in one call, one topic each (data sources; prior art and why it failed; costs, rules and constraints; the domain's known inefficiencies), each owning `discovery/dossier-<n>-<topic>.md`. One more merges them into `discovery/dossier.md` (under ~60 KB, sources kept).
2. **Breadth:** in one call, 2-3 `ideator-deepseek` and 1-2 `ideator-gemini`, each with a different lens from the frame, each owning `discovery/ideas/<role>-<lens>.md` (5-10 cards). Round 2+: unused lenses, plus `discovery/graveyard.md`.
3. **Depth:** one `strategist` (frame, dossier, all cards, the graveyard in round 2+) writes `discovery/ideas.md`: deduplicated, numbered `I-01`... (round 2 continues the numbers), sharpened, recombined, plus its own ideas.
4. **Screen:** two `screener`s in one call score `ideas.md` on the frame's rubric (`discovery/screen-a.md`, `screen-b.md`). Merge into `discovery/shortlist.md`: as many ideas as the frame's experiment budget (usually 4-8), with disagreements and one line per rejected idea.

**Exit:** `dossier.md`, `ideas.md`, `shortlist.md` written. → `experiment`.

## experiment
**Goal:** test the shortlisted ideas honestly and decide go / no-go. A result counts only if its test was locked before the result existed.
1. **Data:** all experiments load one data set, so that results are comparable and a data bug is found once. One `worker` (owns `discovery/data/**`; brief: frame, dossier, shortlist, the data card template) downloads and cleans what the shortlisted ideas need and writes one loader, `CARD.md` and `SHA256SUMS`, with every holdout row only under `data/holdout/`. Then one `experiment-auditor` audits the data (owns `discovery/audit-data.md`, line `Audit: clean|flawed`); a flaw goes back to a worker and is audited again. If no idea needs common data, write `CARD.md` with `Data: none` and why. The first lock in step 2 also locks the listed files: a later round may add files, and audits them, but does not change old ones.
2. **Preregister:** `screener`s in one call write `discovery/prereg-<id>.md` for every shortlisted idea, naming files and columns from `discovery/data/CARD.md`. Check them for gaps, then lock them: `rpi_config` action `preregister`, `ids` = the idea ids. A locked file stays as it is; a wrong test means dropping the idea or preregistering `<id>v2`.
3. **Experiment:** one `experimenter` per locked idea in one call, `owns: ["<artifacts>/rpi/<run-id>/discovery/experiments/<id>/**", "<artifacts>/rpi/<run-id>/discovery/results-<id>.md"]` (relative to the project root; `<artifacts>` defaults to `thoughts`). Brief: frame, card, preregistration, `discovery/data/CARD.md` (data only through its loader). The holdout is hidden from them until they have chosen a variant and call `release_holdout`; do not open it or quote from it yourself. If one asks for a package, install it where its scripts can use it. Results start with `Verdict: pass` or `Verdict: kill`, then `Variants tried:` and `p-value:`.
4. **Audit:** one `experiment-auditor` per `Verdict: pass` (owns `discovery/audit-<id>.md`). After `Audit: flawed` the experimenter fixes the bug and re-runs, and the audit is repeated; the holdout of a flawed run does not count.
5. **Count the tests:** `node skills/idea-discovery/scripts/multiple-testing.mjs discovery > discovery/significance.md` (from the run directory; `--alpha` if the frame sets another one than 0.05). It covers all rounds, because the more is tried, the more likely something looks good by luck. An idea that is not significant after the correction is no finalist.
6. **Red team:** one `red-team` for each of the best three audited passes at most (gets `discovery/significance.md`; owns `discovery/redteam-<id>.md`, line `Red team: survives|weakened|fatal`).
7. **Decide:** one `strategist` with frame, shortlist, `significance.md` and every results/audit/red-team file writes `discovery/decision.md`: `Decision: go` + `Chosen: <id>` + `Corrected p: <value from significance.md>`, or `Decision: no-go`. Append the killed ideas and why to `discovery/graveyard.md`.
8. **Gate:** `rpi_gate` gate `discovery` with each idea's verdict, key number and corrected p, how many ideas and variants were tried, the decision and why, the red team's top risks, capacity and limits. Auto mode, check first: every pass audited, the chosen idea's audit clean and its red team not fatal, the decision follows from the evidence.

**Exit** (the tool checks the data, locks, verdict lines, audits, decision, corrected significance and red team):
- go → `research`, to build the chosen idea. The experiment code is the starting point, the frame's metric becomes a requirement and its kill criteria become monitoring.
- no-go with `discovery` budget left → `discover`, saying what the next round does differently (needs `discovery/graveyard.md`).
- no-go → `done`.

## research
**Goal:** understand the code as it is today and explore a few candidate ideas.
1. Write `research/00-questions.md`: objective questions about how the relevant system works today, without hinting at the intended solution, and 2-4 genuinely different ideas (where the change lives, mechanism, scope), including the smallest that could work. A trivial task needs one idea.
2. **Large or unfamiliar code: facts first.** One `rpi-researcher` per *area* (facts only, owns `research/area-<n>-<slug>.md`), briefed with the questions and the baseline but **not `task.md`**: a researcher who sees the ticket writes opinions instead of facts. The idea researchers then build on these documents instead of deriving the facts again.
3. **Impact map** `research/02-impact.md` (required for large/brownfield; for medium when a public API, shared type, build file or module boundary may change):
   - every symbol or file the ideas would touch → **all** its references: callers, overrides, tests, examples, benchmarks, bindings/FFI, macros and codegen, docs, other packages, string-based lookups;
   - the public API surface affected (exported items, headers, wire/file formats, config keys) and who outside the repo may depend on it;
   - **test coverage** of each touched behavior: which test, or untested (decides whether the plan needs a phase 0);
   - **dependency depth:** for anything that moves, splits or drops a dependency, the transitive imports down to the leaves;
   - the commands used, so they can be re-run. Use the build tool's graph (`cargo tree`, `mvn dependency:tree`, `cmake --graphviz`, `bazel query 'rdeps(...)'`, `clang -H`) and a language server for references. C++ with a `compile_commands.json`: clangd (an MCP server under `/mcp`, else `clangd --check` / `clang-query`), because `rg` misses macros, templates and overloads.
4. **Mikado probe** (large/brownfield, for every idea that moves, splits, deletes or re-wires modules, dependencies or widely used signatures): one `mikado-prober` per idea in its own worktree, as described in `skills/mikado-probe/SKILL.md`. Save the report as `research/03-probe-<idea>.md` and add its surprises to the impact map.
5. **Prior art:** how was the most similar change made before (`git log -S<symbol>`, `git log --grep`)? Note it in the impact map or the idea documents.
6. **Ideas:** one `rpi-researcher` per idea in one call, each owning `research/idea-<n>-<slug>.md`. Brief: task.md, questions, baseline, area docs, impact map, probe report, the idea. Add a `data-flow-tracer` when the question is how data moves.
7. When you come back from a review or feedback, send only what closes the listed gaps.

**Exit:** every idea has a document, every question is answered, the impact map exists where required. → `research_review`.

## research_review
**Goal:** verify the research and choose the best idea.
1. Dispatch `rpi-research-reviewer` (owns `reviews/research-review-<k>.md`) with all research documents, the baseline, impact map and probe reports. High stakes: two in parallel, one verifying claims and the impact map, one comparing ideas.
2. The reviewer advises; you decide:
   - A gap that could change the choice or the plan → `rpi_transition` to `research` with the exact gaps. "X can be moved / removed / changed without affecting Y" without a reference search and the dependency graph is such a gap.
   - Good enough → write `decision.md`: the chosen idea, why it beats each alternative, risks, what would make another idea win, and the blast radius (files, public API, dependents). Then `rpi_transition` to `idea_check` with `idea_title` and `idea_reasoning`.
   - Budget used up → take the best supported idea and `rpi_record` the open gaps as risks.

## idea_check
**Goal:** a cheap, skeptical check of the chosen idea against the task before paying for a plan.
1. Re-read `task.md` and `decision.md` (large tasks: an `rpi-research-reviewer` that owns `reviews/idea-check-<k>.md`). Does the idea satisfy each requirement and constraint? Was a clearly simpler option overlooked? Does the research contradict the choice? Is the blast radius proportionate?
2. Problem with the choice → `rpi_transition` to `research_review`. The research rests on a wrong mental model → `research` with sharper questions.
3. OK → `rpi_gate` gate `research`: the task in one line, ideas considered, the chosen idea and why, blast radius, top risks, paths to decision.md and the research. Brownfield: ask the human to read the impact map and decision.md, not only the summary; no other review of the run has more leverage.
   - Auto mode, check first: every requirement mapped, risks recorded, no contradiction left.
   - `learn: on` (human mode): the research-gate check-in of `skills/learn-mode/SKILL.md` comes before you show the research.
   - Approved → `rpi_transition` to `plan`. Any other decision: make the loop the user asked for (free); the tool refuses to go forward until then or until a new `rpi_gate` approves.

## plan
**Goal:** a phased plan that other agents can implement without guessing.
1. If the transition listed stale research, have a scout re-check those claims and update the documents first; `rpi_record` what changed.
2. **Human mode, medium and larger: outline first.** `rpi-planner` (owns `plan-outline.md`) writes about two pages: change pattern, phases as vertical slices with one test checkpoint each, existing patterns to follow (and outdated ones it will not copy), open questions. Show it with `ask_parent` and apply the corrections. This is the cheapest place to correct a plan.
3. `rpi-planner` (owns `plan.md`) writes the plan from task.md, decision.md, the research, baseline, impact map, the chosen idea's probe report, the approved outline, and any review or feedback to address. Small tasks: write `plan.md` yourself with `skills/rpi-plan/references/plan-template.md`. With `learn: on`, hot-path, lock-free and risk-check WPs are marked `owner: human`.
4. Read `plan.md` completely; it is the contract you will execute.
5. `rpi_config set_phases` with every `## Phase` of plan.md in order, including a Phase 0. The flow's phase n is the n-th entry, so plan Phase 0 is flow phase 1.

**Exit:** plan written, phases recorded. → `plan_review`.

## plan_review
**Goal:** catch plan errors before they become code.
1. Dispatch `rpi-plan-reviewer` (owns `reviews/plan-review-<k>.md`). It also cross-checks the documents (`skills/rpi-analyze/SKILL.md`); any CRITICAL finding means an update.
2. Check two things yourself, because mistakes here are expensive: the WPs of each phase are orthogonal (`skills/parallel-orchestration/SKILL.md`, section Orthogonality), and every reference in `research/02-impact.md` is changed by a WP or listed as unaffected with a reason.
3. Blocking issues → `rpi_transition` to `plan` with them. The research itself is wrong → `research` (uses the plan_review budget unless the user asked for it).
4. Pass → `rpi_gate` gate `plan`: phases with goals and WP counts, success criteria, risks, what is not being done, the branch you will use.
   - Auto mode, check first: every requirement has a phase, every phase can be verified, no open questions.
   - `learn: on` (human mode): the plan-gate check-in of `skills/learn-mode/SKILL.md`.
   - Approved → create the branch (git policy of the skill), then `rpi_transition` to `implement`.

## implement
**Goal:** implement the current phase (`rpi_status` has the number).
1. Read the phase in `plan.md`, plus `progress.md` and the must-fix list if this is rework.
2. One small WP: do it yourself or with one implementer. Several WPs: one `subagent` call with one `rpi-implementer` each, `owns` = exactly the WP's files. The brief has the WP section, phase goal, contracts, verification commands, "report plan mismatches", and these two lines verbatim: "Do not special-case test inputs. Do not delete, skip or loosen tests." The report must contain `Tests changed: <files, what, why>` and `Special cases: none | <list>`.
   **Compiled project with more than one WP:** one worktree and build directory per WP (`skills/parallel-orchestration/scripts/wp-worktree.sh create <wp>`; its path is the task's `cwd`, `owns` relative to it), then `wp-worktree.sh merge <wp>...` in plan order and one build. In a shared tree parallel builds corrupt each other.
3. Phase 0 (characterization tests) must pass on the unchanged code; a test that fails there records the wrong thing. In later phases a changed recorded output is either allowed by the plan (update it and give the reason in progress.md) or a regression.
4. Integrate: run the phase's automated success criteria once and fix small integration issues. Only failures that are new against the baseline count; list the old ones. Run `skills/rpi-implement/scripts/test-integrity.sh <phase-start-commit>`, put its output in progress.md, and explain or fix every flag.
5. Tick the checkboxes in `plan.md` and append to `progress.md`: what was done, deviations, files changed, verification results.

**Exit:** phase implemented and its automated criteria run. → `implement_review`.

## implement_review
**Goal:** decide whether the phase is done.
1. Dispatch `rpi-implement-reviewer` (owns `reviews/phase-<n>-review-<k>.md`) with plan.md, the phase number and start commit, progress.md, the baseline, the impact map and the implementers' reports (in agents/). C++ changes to concurrency or a hot path are also checked with `skills/cpp-verify/SKILL.md`.
2. Changes required → `rpi_transition` to `implement` with verdict `changes` and the must-fix list grouped by file owner.
3. Pass → commit the phase (git policy). With `learn: on` (human mode) ask the after-phase questions of `skills/learn-mode/SKILL.md`. More phases → `implement` with verdict `pass`; last phase → `final_review` with verdict `pass`.
4. The design proved wrong → `rpi_transition` to `plan` (uses the plan_review budget), saying what must change and what is already done.
5. Budget used up → human mode: explain at the final gate; auto mode: `rpi_record` the known issues and continue.

## final_review
**Goal:** accept the whole task.
1. Full verification once: build, full test suite, lint and type-check, compared with the baseline (new, fixed and unchanged failures).
   - Libraries: diff the public API against the run's start commit (`cargo semver-checks`, `cargo public-api`, japicmp, API Extractor, `abidiff`, `griffe check`, or exported symbols and headers). Every change must be intended by the plan; call out breaking ones in summary.md.
   - Drift: compare the size and complexity of the changed files with the start commit (`lizard` if installed, else changed lines against the plan's estimate). A big unexplained jump is a finding.
2. `reviews/final-review-<k>.md`: each row of the plan's Traceability table → evidence (test, command, commit, file:line) → met / not met.
3. `agents-md-proposal.md`: a project-context block for the project's AGENTS.md (format in `skills/project-context/SKILL.md`) with what this run verified: commands and durations, constraints, pitfalls (plan mismatches, must-fixes, failed attempts). The human decides whether to apply it.
4. `summary.md`: what changed and why, files and phases, how to verify by hand, decisions and assumptions, known issues, branch and commits.
5. Human mode: `rpi_gate` gate `final` with that summary. Accept → `rpi_transition` to `done`. Feedback → back to `implement` / `plan` / `research` as decided (free).
6. Auto mode: a requirement is unmet and budget is left → back to `implement` or `plan`. Otherwise `rpi_transition` to `done` with an acceptance summary that lists the known issues.

## done
The flow is finished. Give the user the final report described in the skill, with the cost table this transition returned. Discovery no-go: each idea's verdict with its key number, why nothing survived (`discovery/decision.md`, `discovery/graveyard.md`), and the most promising direction for a next run.
