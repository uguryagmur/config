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

## The change patterns in pictures

Phases and checks of each: [change-patterns.md](references/change-patterns.md).

**Expand / migrate / contract**

```mermaid
flowchart TD
    E["expand: add new API / column / field; old keeps working"] --> M["migrate: move callers (in shards when many)"]
    M --> V{"old form still used?"}
    V -->|yes| M
    V -->|no| C["contract: delete the old form"]
```

**Branch by abstraction**

```mermaid
flowchart TD
    A["introduce an interface over the old component"] --> B["callers use the interface"]
    B --> N["build the new implementation behind it (tested on its own)"]
    N --> S["switch (config / flag), compare"]
    S --> R["remove the old implementation (and maybe the interface)"]
```

**Strangler fig**

```mermaid
flowchart TD
    R["router / facade in front of the old system"] --> S1["slice 1 served by the new code"]
    S1 --> S2["slice 2 ..."]
    S2 --> X["old system serves nothing -> remove"]
```

**Feature flag**

```mermaid
flowchart TD
    F["new path behind a flag, default off"] --> T["tests for both flag states"]
    T --> O["turn on"]
    O --> C["remove flag + old path"]
```

**Characterization first**

```mermaid
flowchart TD
    P["phase 0: characterization tests pass on today's code"] --> C["change"]
    C --> D{"recorded output changed?"}
    D -->|"intended by the plan"| U["update it, with the reason"]
    D -->|not intended| F["fix the regression"]
```

**Leaves first (Mikado)**

```mermaid
flowchart TD
    L1["leaf 1"] --> P1["prerequisite"]
    L2["leaf 2"] --> P1
    P1 --> G(["goal"])
    L3["leaf 3"] --> G
```

**Sharded large-scale change**

```mermaid
flowchart TD
    C["codemod + dry run"] --> E["expand"]
    E --> S1["shard 1"] & S2["shard 2"] & S3["shard n"]
    S1 & S2 & S3 --> K["contract when zero matches remain"]
```

Agent instructions: [SKILL.md](SKILL.md).
