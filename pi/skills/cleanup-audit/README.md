# Cleanup audit

Skills, rules and docs pile up. Each one costs the agent context, and two that disagree confuse it. This skill looks for
what to remove or merge, and **asks before changing anything**.

```mermaid
flowchart TD
    A(["instructions, skills, roles, docs"]) --> F["find: conflicting, stale, duplicated, unused"]
    F --> T["table: evidence, proposal, what is lost"]
    T --> Y{"you choose"}
    Y -->|approved| C["change, search for leftovers, run the checks"]
    Y -->|not approved| K(["kept"])
```

How to ask: *"Clean up this setup"*, *"which skills do I not use?"*, or `/skill:cleanup-audit docs/`.
Worth doing every month or so, and after removing a tool.

`scripts/skill-usage.sh` counts in how many of pi's saved sessions each skill was loaded. It does not see Zed or
subagents, so 0 means "not seen".

Agent instructions: [SKILL.md](SKILL.md).
