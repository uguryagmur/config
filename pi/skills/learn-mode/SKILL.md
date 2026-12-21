---
name: learn-mode
description: Use when the owner wants to learn while the AI works - learn mode is on (task.md contains the line `learn: on`, or the user says so in chat): short check-ins at the research, plan and implement gates, `owner: human` WPs, and a learned.md log.
---

# Learn mode

Optional layer that keeps the owner's own skills sharp while the AI works: check-ins at the existing RPI gates, work packages he writes himself, and a `learned.md` log.

## On / off

- `/rpi`: on when `task.md` has the line `learn: on` (user says `learn: on` in chat: add it there); off with `learn: off`.
- Standalone chat: on or off when the user says so.
- Human mode only; auto mode never pauses: no questions, no `owner: human`; only append `learned.md` from your own findings.

## Hooks

| Where | What the agent does | What the user does |
|---|---|---|
| Research gate, before showing the research | Ask for a 3-line guess of how the relevant system works today. After the gate, show the guess next to the research and mark each difference with `file:line`; compare, do not grade. | Writes the 3 lines, or `skip`. |
| Plan gate, before approval | Ask the user to explain in his own words the riskiest phase and what would break first. Point to the `plan.md` lines that confirm or contradict each claim. | Explains, then approves, asks for changes, or `skip`. |
| After each implement phase: review passed, before the next phase | Ask exactly 3 questions about the phase's diff, each with a `file:line` pointer, one of them `what would break if ...`. Give NO answers until the user replies; then answer each with `file:line` evidence. | Answers, or `skip`. |
| Plan triage | Mark WPs on a hot path, in lock-free code, or in risk checks `owner: human`. Do not dispatch an implementer: list the WP with its contract and tests ready for the owner. | Writes the code; the usual review follows. |
| After each exchange | Append one line per thing the user learned to `learned.md`. | - |

## Rules

- Ask about facts of the owner's own code base; questions short, never trivia.
- `skip` at any time: drop the question and move on.
- Keep each gate under ~5 minutes.

## learned.md

Run directory `learned.md` (`thoughts/learned.md` standalone). Append after each exchange, one line per fact learned:

```text
- <what was learned> — <file>:<line>
```
