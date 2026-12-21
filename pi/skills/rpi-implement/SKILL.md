---
name: rpi-implement
description: Use when asked to implement or execute an approved plan: runs its phases with parallel subagents, verifies and records progress.
---

# RPI implement

Run approved plan phase by phase. Standalone; in `/rpi` follow its stage card.

## Start

Read plan `- [x]` items and Progress; resume at first unchecked. Clean tree: offer a branch (`git switch -c <name>`); commit only if agreed.

## Each phase

1. **Dispatch.** Several WPs → one `subagent` call, one `rpi-implementer` each; `owns` = WP files exactly; brief = WP section, goal, contracts, verify commands, plan mismatches, plus: `Do not special-case test inputs.` / `Do not delete, skip or loosen tests.` Report must include `Tests changed: <files, what, why>` and `Special cases: none | <list>`. Small WP: do it yourself.
2. **Answer questions** with `subagent_continue`; `ask_parent` only for real decisions.
3. **Integrate and verify.** Run automated success criteria; only NEW failures vs baseline count. Fix integration issues; list pre-existing failures. Run `scripts/test-integrity.sh <phase-start-commit>`, put output in Progress; it reports changed test files, added skips/disables, removed assertions (exit 0 clean, 1 flags, 2 error); explain or fix every flagged line.
4. **Review.** Medium/large: `rpi-implement-reviewer`; fix must-fix findings.
5. **Record.** Check off plan items; fill Progress: done, deviations, files, verification.
6. **Pause for manual verification** unless asked to run phases in a row: report phase complete, checks passed, manual criteria; check off manual items only after user confirms.

## When the plan does not match reality

Small inside phase files: adapt and note; else present:
```
Issue in phase <n>:
Expected: <plan>   Found: <reality>   Why it matters: <impact>
Options: <a> / <b> (recommended: ...)
```

## Rules

- Full implementations only: no stubs, TODOs or placeholders.
- Parallel workers never share a file (`subagent` refuses overlapping `owns`).
