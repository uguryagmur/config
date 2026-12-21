# RPI plan

A plan turns research into steps small enough to review and safe enough to execute: phases
that each leave the build green and can be verified on their own, and inside each phase
*work packages* that different agents can do in parallel because they never touch the same
files. It follows a named change pattern (for example "expand / migrate / contract"), pins
untested behavior with tests first, and traces every requirement to the phase and the test
that delivers it. You review the plan, not the code: it is where your corrections are cheapest.

Second step of research -> plan -> implement. A bad line of plan becomes hundreds of bad lines of code, so be skeptical, verify against the code, and resolve every question before the plan is final.

> Inside an active `/rpi` flow, follow the flow's stage card (`rpi_status`) instead; this skill is the standalone, interactive version.

```mermaid
flowchart TD
    A(["task + research"]) --> R["1. read everything given"]
    R --> V["2. verify key facts in the code"]
    V --> AL{"3. align with the user: understanding, questions, options, phase outline"}
    AL -->|changes| V
    AL --> PT["pick the change pattern(s): expand/contract, branch by abstraction, flag, leaves first, ..."]
    PT --> W0{"untested behavior touched?"}
    W0 -->|yes| P0["phase 0: characterization tests that pass on today's code"]
    W0 -->|no| W
    P0 --> W["4. write the plan: phases, WPs, impact and compatibility, traceability, success criteria"]
    W --> AN{"rpi-analyze: every requirement traced, no scope creep, no contradictions?"}
    AN -->|findings| W
    AN --> O{"orthogonality + coverage: disjoint owns, every caller handled?"}
    O -->|conflict| W
    O --> RV{"5. plan review (medium / large)"}
    RV -->|blocking issues| W
    RV --> P(["6. present, iterate until approved, next: /skill:rpi-implement"])
```

Agent instructions: [SKILL.md](SKILL.md).
