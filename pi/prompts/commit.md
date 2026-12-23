---
description: Commit the current changes with clean, brief messages (no push)
argument-hint: "[what to commit, or a hint for the message]"
---
Commit the current changes. ${@:-Include everything that belongs to the work in progress.}

- Read `git status` and the diff first. If some changes are already staged and no scope was given, commit only the staged ones and tell me what is left.
- Split unrelated changes into separate commits, and follow the style of the last commits in `git log`: a short subject, and a body only where the reason is not obvious.
- Leave out files that do not look intended (build output, logs, credentials, stray debug code) and name them.
- If a commit hook fails, show me why instead of skipping it. Do not push and do not amend existing commits.

Finish with the new commits (`git log --oneline`) and anything left uncommitted.
