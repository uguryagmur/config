---
name: rpi-plan
description: "Use when asked to plan a change, or after rpi-research: turns a task and research into a phased plan with orthogonal work packages, success criteria and no open questions."
---

# RPI plan

Turn a task and its research into a phased plan that other agents can execute without guessing. Inside `/rpi` follow the stage card (`rpi_status`); the steps below are the standalone version, the planning rules apply to both.

1. **Read** the task, research and related plans, and check the key facts in the code. If the change is not trivial and there is no research, suggest `/skill:rpi-research`.
2. **Align with the user** unless they asked for a one-shot plan: your understanding, the questions the code cannot answer, design options with trade-offs, and a phase outline.
3. **Write** `thoughts/plans/YYYY-MM-DD-<slug>.md` (`artifactsDir` in `~/.pi/agent/orchestra.json`) with [references/plan-template.md](references/plan-template.md).
4. **Review:** run `/skill:rpi-analyze`; for medium and large plans also an `rpi-plan-reviewer`. Fix the findings.
5. **Present** the path, the phases and what needs the user's attention. Iterate until approved. Next step: `/skill:rpi-implement <plan>`.

## Planning rules

**Phases**
- Name the change pattern in the Approach ([references/change-patterns.md](references/change-patterns.md)) and let the phases follow it.
- Each phase depends only on earlier ones, leaves the build green and can be verified on its own. Shared contracts (types, headers, schemas, build files) come first. Where the code allows it, a phase is a vertical slice that ends in something that runs and is tested.
- A phase is about one sitting of human review (a few hundred lines or a dozen files). Only mechanical edits may be bigger, and those follow `/skill:large-scale-change`: codemod, expand, one WP per shard, contract.
- Touched behavior without tests is pinned first: phase 0 adds characterization tests (`/skill:characterization-tests`) that pass on the unchanged code, and later phases name the recorded outputs they may change.
- A bug fix starts with a failing test that reproduces the bug.
- A Mikado probe report is the dependency order: leaves first, then their parents. Its open nodes are risks to settle early.

**Work packages (WPs)**
- The WPs of one phase run in parallel, so they must pass the checks in [../parallel-orchestration/SKILL.md](../parallel-orchestration/SKILL.md), section Orthogonality. Two changes to one file belong to one WP or to different phases.
- Each WP lists the files it owns, the change, the contract others rely on (signatures, data shapes) and a fast command that verifies it. The full suite runs once per phase.

**Coverage**
- Every requirement, compatibility boundary and constraint has a row in the Traceability table with its phase and proof. Every WP serves a row.
- Every reference in the impact map is changed by a WP or listed as unaffected, with the reason.
- Public APIs, formats and behavior stay compatible unless the task asks for a break: add, migrate, deprecate, remove later.
- Success criteria are exact commands (Automated) and things a person checks (Manual).
- The final plan has a **Not doing** section and no open questions: decide, ask, or research.
