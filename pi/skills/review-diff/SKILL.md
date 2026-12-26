---
name: review-diff
description: "Use when the user wants the current changes, a branch or a commit reviewed before committing or merging - a reviewer with fresh context reads the diff, every finding is checked in the code, and only confirmed ones are reported."
---

# Review a diff

The agent that wrote a change is a poor judge of it, so a fresh reviewer reads it. Reviewers also raise false alarms, so nothing reaches the user unchecked.

1. **Choose the diff.** What the user named. Otherwise the uncommitted changes, or in a clean tree the branch against its base (`git merge-base HEAD <default branch>`). Ask which one is meant when the user named nothing and there are both uncommitted changes and branch commits, or neither. `git diff HEAD` leaves out untracked files: take them from `git status --short` and name them in the brief.
2. **Write down the intent** in two or three sentences: what the change is for and what it must not break. Take it from the conversation, the ticket or the commit messages. Mark it as your guess if you had to infer it.
3. **Start one `reviewer` subagent** with the exact diff command, the untracked files, the intent, and the test command if there is one. Do not pass on your own opinion of the code, because it steers the reviewer. For more than about 800 changed lines use two or three reviewers with separate directories, plus the instruction to check callers outside their part. Without subagents, review the diff yourself and say that the review was not independent.
4. **Check every finding** by reading the code, or by running it when that is quick. Sort it into confirmed, wrong (with the reason) or a matter of taste.
5. **Report** the confirmed findings, most serious first: `file:line`, what goes wrong and when, the suggested fix. Then one line with the number of findings you dropped and why. If nothing is left, say so plainly and name what was not covered.

Change no code until the user says which findings to fix. After the fixes run the tests, and have only the fixes reviewed again if they were more than small.
