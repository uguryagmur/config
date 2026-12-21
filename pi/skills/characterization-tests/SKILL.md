---
name: characterization-tests
description: Use when a change touches untested behavior - records what the code does today as golden/snapshot tests that pass on the unchanged code, so later diffs are either intended changes or caught regressions.
---

# Characterization tests

Pin what existing code does today with tests that pass on the unchanged code, before changing it.

In an `/rpi` plan this is **phase 0** ("pin current behavior"); later phases may change a recorded output only where the plan says behavior changes.

## Steps

1. **Pick seams:** entry points covering the behavior at risk (functions, CLI, HTTP handler, written files), the highest deterministic and fast level.
2. **Collect inputs:** real fixtures first, then edge cases (empty, huge, unicode, invalid, boundaries) covering the branches the change touches.
3. **Record** with the project's snapshot tool or `scripts/golden.sh` for anything runnable from a shell:
   - `scripts/golden.sh record <name> -- <command...>` saves stdout, stderr and exit code in `${GOLDEN_DIR:-tests/golden}/<name>.golden` and the command in `<name>.cmd`;
   - `scripts/golden.sh check <name>` re-runs it and fails with a diff; `check-all` re-runs every case; `list` prints the cases.
   - Cases store `git:<dir>`, relative to the checkout top, so worktrees and CI clones check their own code. `GOLDEN_DIR` overrides the case dir; `GOLDEN_SCRUB` (`sed -E`) normalizes volatile output into the record, stored with the case.
4. **Determinism:** run the suite twice on the unchanged code; normalize any difference (seeds, timestamps/ids/paths, ordering). Flaky tests are worse than none.
5. **Commit** the tests as their own change before the real change.
6. **Change, then compare:** each diff is intended (update the recorded output and say why in commit/progress notes) or a regression (fix the code).

## Rules

- Must pass on the unchanged base commit; verify by running them there.
- Pin behavior, do not judge it: record bugs too and list them under **suspicious behavior** for the human instead of fixing them in the same change.
- Keep recorded outputs small and readable (one case per file/snapshot) so diffs are reviewable.
- Do not pin incidental noise (log formatting, timing) unless it is part of the contract.
