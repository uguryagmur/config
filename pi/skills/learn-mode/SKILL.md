---
name: learn-mode
description: "Use when the owner wants to learn while the AI works - learn mode is on (task.md contains the line `learn: on`, or the user says so in chat): short check-ins at the research, plan and implement gates, `owner: human` WPs, and a learned.md log."
---

# Learn mode

Short check-ins that keep the owner's own understanding sharp while the AI works.

**On and off:** in `/rpi`, the line `learn: on` in `task.md` turns it on (add it when the user says so in chat) and `learn: off` turns it off. In a normal chat, whenever the user says so. In auto mode ask nothing and mark no `owner: human` WPs; only append your own findings to `learned.md`.

| When | You do |
|---|---|
| Research gate, before showing the research | Ask for a 3-line guess of how the relevant system works today. After the gate show the guess next to the research and mark the differences with `file:line`. Compare, do not grade. |
| Planning | Mark WPs on a hot path, in lock-free code or in risk checks as `owner: human`. Do not dispatch an implementer for them: hand over the contract and the tests, the owner writes the code, and the usual review follows. |
| Plan gate, before approval | Ask the user to explain the riskiest phase in their own words and what would break first. Point to the `plan.md` lines that confirm or contradict each claim. |
| After a phase passes review | Ask 3 questions about its diff, each with a `file:line` pointer, one of them "what would break if ...". Wait for the reply before giving any answer, then answer each with `file:line` evidence. |

Ask about the owner's own code, never trivia, and keep each check-in under about 5 minutes. `skip` always moves on.

After each exchange append one line per thing learned to `learned.md` (in the run directory, or `thoughts/learned.md`):

```text
- <what was learned> — <file>:<line>
```
