# Review a diff

A second pair of eyes before you commit or merge. The `reviewer` subagent (Sonnet) sees only the diff and what the change
is for, not the conversation that produced it, so it does not repeat the author's assumptions. Your main session
then checks each finding in the code and drops the wrong ones, so you only read real problems.

```mermaid
flowchart TD
    A(["uncommitted changes, a branch or a commit"]) --> Q{"clear what to review?"}
    Q -->|"no"| K["ask you"]
    K --> I
    Q -->|"yes"| I["the diff and the intent in 2-3 sentences"]
    I --> R["reviewer subagent, fresh context"]
    R --> C{"check each finding in the code"}
    C -->|"wrong"| D["dropped, counted in one line"]
    C -->|"confirmed"| L["report: file, line, problem, fix"]
    L --> Y{"you choose what to fix"}
    Y --> F(["fixes and tests"])
```

How to ask: *"Review my changes"*, *"review this branch against main"*, or `/skill:review-diff HEAD~3`. It changes
nothing until you say which findings to fix. If it is not clear what you mean (uncommitted changes *and* new commits, or
neither), it asks. `/rpi` has its own reviews after each phase, so it is not needed there.

The cost is one Sonnet session, shown in the `reviewer` line of the cost report.

Agent instructions: [SKILL.md](SKILL.md).
