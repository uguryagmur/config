---
name: rpi-implement
description: "Use when asked to implement or execute an approved plan: runs its phases with parallel subagents, verifies and records progress."
---

# RPI implement

Carry out an approved plan phase by phase. Inside `/rpi` follow the stage card (`rpi_status`); this is the standalone version.

**Start** at the first unchecked item of the plan. With a clean tree, offer a branch (`git switch -c <name>`), and commit only if the user agreed to it.

## Each phase

1. **Implement.** Do a small WP yourself. For several WPs send one `subagent` call with one `rpi-implementer` each, `owns` = exactly the WP's files, and a brief with the WP section, the phase goal, the contracts, the verify commands and these two lines: `Do not special-case test inputs. Do not delete, skip or loosen tests.` The report must contain `Tests changed: <files, what, why>` and `Special cases: none | <list>`.
2. **Integrate and verify.** Run the phase's automated criteria and fix integration issues. Only failures that are new against the baseline count; list the old ones. Then run `scripts/test-integrity.sh <phase-start-commit>`, which reports changed test files, new skips and removed assertions (exit 0 clean, 1 flags, 2 error). Explain or fix every flag.
3. **Review** medium and large phases with an `rpi-implement-reviewer`, and fix the must-fix findings.
4. **Record** in the plan: checkboxes, and under Progress what was done, deviations, files, verification and the test-integrity output.
5. **Pause** for the manual checks, unless the user asked to run phases in a row. Report what passed and what is left to check by hand; tick manual items when the user confirms them.

The code of a phase is complete when the phase ends: no stubs, placeholders or TODOs.

## When the plan does not match reality

Adapt small things inside the phase's files and note them. If the design itself is affected, stop and present:

```
Issue in phase <n>:
Expected: <plan>   Found: <reality>   Why it matters: <impact>
Options: <a> / <b> (recommended: ...)
```
