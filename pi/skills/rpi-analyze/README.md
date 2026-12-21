# RPI analyze - is the plan consistent with everything else?

By the time a plan exists there are four or five documents: the task, research, the chosen
idea, the plan - written at different times, often by different agents. They drift: a
requirement gets lost between research and plan, the plan quietly does more than asked, a
constraint stated in the baseline ("no new dependencies", "keep the wire format") is
violated by a phase, the same thing gets two names. GitHub's Spec Kit has a step for
exactly this (`/analyze`); this skill is the same idea for our documents.

It **changes nothing**. It reads the documents and produces two things:
1. a **traceability matrix**: each requirement and constraint → the phase/work package
   that delivers it → the test or command that proves it;
2. a **findings list**, by severity, each with where it is and how to fix it.

```mermaid
flowchart TD
    A(["task, baseline (constraints), research, decision, plan"]) --> R["1. extract: requirements, constraints and compatibility boundaries, plan items"]
    R --> M["2. build the matrix: requirement -> phase / WP -> verification"]
    M --> G1{"requirement without a phase or without a check?"}
    M --> G2{"work package without a requirement? (scope creep)"}
    M --> G3{"constraint violated by a phase?"}
    M --> G4{"contradiction or drift between documents?"}
    G1 & G2 & G3 & G4 --> F["3. findings: CRITICAL / HIGH / MEDIUM / LOW, each with location and fix"]
    F --> V{"any CRITICAL?"}
    V -->|yes| X(["plan is not ready: fix before approving"])
    V -->|no| OK(["ready, with the listed risks"])
```

## When to use it

- After a plan is written and before it is approved (in `/rpi`, the plan reviewer does this as part of plan review).
- Before the final review, to check every requirement against its evidence.
- Any time you ask "does this plan actually cover the ticket?".

Agent instructions: [SKILL.md](SKILL.md).
