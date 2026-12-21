# RPI implement

Executes an approved plan one phase at a time: one implementer subagent per work package
(in parallel, each limited to its own files - edits outside them are blocked), then the
phase's checks, a review, a record of what was done in the plan, and a pause for you to
check what only a human can. When reality differs from the plan, small differences are
fixed and noted; big ones stop the run and come back to you with options.

Third step of research -> plan -> implement. The plan is your guide; your judgment matters when reality differs.

> Inside an active `/rpi` flow, follow the flow's stage card (`rpi_status`) instead; this skill is the standalone version.

```mermaid
flowchart TD
    A(["approved plan"]) --> S["start: read the plan, resume at the first unchecked item"]
    S --> D["1. dispatch: one implementer per WP, disjoint owns"]
    D --> Q["2. answer questions"]
    Q --> I{"3. integrate: phase checks, only NEW failures vs baseline"}
    I -->|plan does not match reality| X{"small and inside the phase?"}
    X -->|yes| D
    X -->|no| U(["stop: present the issue and options to the user"])
    I --> RV{"4. review (medium / large phases)"}
    RV -->|must fix| D
    RV --> RC["5. record: checkboxes, Progress section"]
    RC --> M["6. pause for manual verification"]
    M -->|next phase| D
    M --> E(["done"])
```

Agent instructions: [SKILL.md](SKILL.md).
