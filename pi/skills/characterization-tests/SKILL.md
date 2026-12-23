---
name: characterization-tests
description: Use when a change touches untested behavior - records what the code does today as golden/snapshot tests that pass on the unchanged code, so later diffs are either intended changes or caught regressions.
---

# Characterization tests

Pin what the code does today, bugs included, with tests that pass on the unchanged code. After the change, every difference is either intended or a regression. In an `/rpi` plan this is phase 0.

1. **Choose where to observe:** the highest-level entry point that is still fast and deterministic (function, CLI, HTTP handler, written file), with inputs that reach the branches the change touches: real fixtures first, then edge cases.
2. **Record** with the project's snapshot tool, or with `scripts/golden.sh` for anything that runs from a shell:
   - `golden.sh record <name> -- <command...>` saves stdout, stderr and exit code as `${GOLDEN_DIR:-tests/golden}/<name>.golden`, and the command as `<name>.cmd`.
   - `golden.sh check <name>` re-runs one case and prints a diff; `check-all` runs every case; `list` names them.
   - `GOLDEN_SCRUB` (a `sed -E` expression) normalizes volatile output and is stored with the case. Paths are stored relative to the checkout, so worktrees and CI clones test their own code.
3. **Prove they are stable:** run them twice on the unchanged base commit, and normalize seeds, timestamps, ids and ordering until both runs agree. A flaky pin is worse than none.
4. **Commit the tests on their own**, before the real change.
5. **After the change, explain every diff:** update the recording and say why, or fix the code.

Behavior that looks wrong is recorded too and reported under **Suspicious behavior**; fixing it in the same change would hide regressions. Keep one small, readable case per file. Leave out noise such as log formatting and timing unless callers depend on it.
