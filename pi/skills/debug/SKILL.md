---
name: debug
description: "Use when something fails and the cause is unknown - a bug, crash, hang, flaky or newly failing test, wrong output: reproduces it, proves the cause with evidence, then fixes it and keeps the reproduction as a test."
---

# Debug

The usual failure is patching the first plausible cause: the symptom goes away and the bug stays. So the cause is proven before the code changes.

1. **Reproduce** it with one command that fails for the reported reason, and note the exact output. For a flaky failure run it in a loop and note the rate (3 of 200), because a fix can only be judged against that number. If you cannot reproduce it, say what you tried and which information is missing, and ask; do not fix by guessing.
2. **Narrow it down**, cheapest first:
   - It worked before: `git bisect run <command>` in a separate worktree (`git worktree add --detach <tmpdir>`), so the user's checkout stays as it is. The command exits 0 for good, 1 for bad, 125 for "cannot test this commit".
   - One input fails: shrink the input until every remaining part is needed.
   - Otherwise compare a good and a bad run at the halfway point of the path (log, debugger), then halve again.
   - C and C++: `../cpp-verify/scripts/sanitize.sh asan` or `tsan`; `gdb -batch -ex run -ex bt --args <cmd>`; `rr record <cmd>` for failures that come and go.
3. **State the cause** as `file:line`, what happens there, and why that gives this symptom. Then test the statement with a prediction that could turn out false: "with X changed, the failure disappears; with Y it stays". If the prediction fails, the cause was wrong: go back to 2.
4. **Fix the cause**, as small as possible. Search for the same mistake elsewhere and report what you find; fix it there only if it is part of the request.
5. **Prove it:** the reproduction passes (a flaky one over enough runs for the old rate to have shown up), it fails again without the fix, and the project's tests pass. Keep the reproduction as a regression test in the project's own test suite.

Remove your debug output and temporary worktrees. If the user asked only for the cause, stop after 3.

Report: the cause with its evidence, the fix, the commands that prove it, and anything still unexplained. An unexplained leftover ("it also printed Z once") is worth naming, because it often is the next bug.
