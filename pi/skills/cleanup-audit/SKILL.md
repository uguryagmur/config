---
name: cleanup-audit
description: "Use when asked to prune, clean up or simplify agent instructions, skills, roles, docs or a config: finds duplicated, conflicting, stale and unused parts, and changes nothing until the user approves."
---

# Cleanup audit

Every instruction and file that stays costs context, attention and upkeep, and two that disagree make an agent pick one at random. The goal is the smallest set that still does the job.

1. **Scope:** what the user named; otherwise the repository plus the instructions that reach its agents: `AGENTS.md` files (also in parent folders and `~/.pi/agent/`), skills, role prompts, prompt templates, docs.
2. **Find**, with evidence for each item:
   - **conflicting:** two places that want different things (quote both);
   - **stale:** names, paths, numbers or behaviour that no longer exist (the search that shows it);
   - **duplicated:** one rule in two homes (keep one, link to it);
   - **unused:** nothing refers to it and nobody runs it. For skills, `bash scripts/skill-usage.sh` counts the loads in pi's sessions;
   - **not earning its place:** says what a model does anyway, or guards against something that was never seen.
3. **Report** a table, biggest saving first: what, evidence, proposal (delete, merge, shorten, fix), and what would be lost. Unused is the owner's call, not proof: ask about it instead of proposing deletion as settled.
4. **Change only what was approved.** Then search for every removed name, run the project's checks, and report the size before and after.
