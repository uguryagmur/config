---
name: handoff
description: "Use when work goes on in a new session or on another model, or the user stops for now: the conversation is long, they switch models, or ask for a handoff. Writes a short document a fresh agent can continue from."
---

# Handoff

The next agent has this file and the repository, nothing else. Whatever you leave out is lost, and whatever you only believe will be taken as fact. Inside an active `/rpi` run use `rpi_compact` instead.

1. **Check before you write:** `git status`, `git log --oneline -5`, and the verification command of the task if it is quick. Report what you did not run as not run.
2. **Write** `thoughts/handoffs/YYYY-MM-DD-HHMM-<slug>.md` (no `task_brief` needed for this file). About one page: paths and commands, not file contents, and no secrets.

```markdown
# Handoff: <task in one line>

## Task
Goal, reason, limits, and each item of the definition of done with ✅ or ❌.
Keep the user's own words in quotes: the next agent records its brief from them.

## State
Branch and commit, uncommitted files, what works (command → result), what was not checked.

## Decisions
<decision> — why, and what was rejected.

## Dead ends
<what was tried> → why it failed. This saves the next agent the most time.

## Next steps
1-3 concrete steps, the first one with its command.

## Needed from the user
Open questions and pending approvals, or "nothing".
```

3. **Tell the user** the path and how to go on: `/new` (then `/model` if they want another one), then *"Continue from <path>"*. A new session is cheaper than switching the model in a long one, which makes the new model read everything again.

**Continuing from a handoff:** read it, then compare its State with `git status` and `git log`, because work may have happened since. Say what differs before you act on it.
