---
name: rpi-research
description: Research how part of a codebase works today - and optionally assess candidate approaches - using parallel read-only subagents, then write an evidence-based research document (path:line references). Use before planning a non-trivial change, or when asked to research, investigate, map or document code.
---

# RPI research

## For humans: what this does and why

Before anyone decides how to change code, someone has to find out how it works **today** -
and write it down with sources, so that a planner (human or agent) can trust it without
re-reading the code. This skill does that with several read-only subagents in parallel
(each exploring one area or one candidate idea) and merges their findings into one research
document: facts with `file:line` first, opinions about the ideas clearly separated. In a big
codebase it also maps every caller of what would change, the public API involved and the
dependency depth, because a wrong belief here ("this can be moved", "nobody calls that") is
the most expensive mistake of the whole process.

First step of research -> plan -> implement. The output is a research document a planner can trust without re-reading the code. Bad research produces thousands of bad lines of code, so verify, cite, and keep facts apart from opinions.

> Inside an active `/rpi` flow, follow the flow's stage card (`rpi_status`) instead; this skill is the standalone version.

```mermaid
flowchart TD
    A(["question / ticket"]) --> R["1. read everything given"]
    R --> Q["2. decompose: questions about today + candidate ideas"]
    Q --> F["3. fan out, one subagent call"]
    F --> S["scouts: where things live"] & RS["researchers: one area or idea each"] & DF["data-flow tracer: how data moves"]
    F -.->|large codebase| BW["worker: baseline (commands, current test result)"] & IM["impact: references, public API, dependency depth"] & PA["prior art: git log -S"]
    S & RS & DF & BW & IM & PA --> SY["4. synthesize: live code over docs"]
    SY --> V{"5. verify key claims at path:line"}
    V -->|open questions| F
    V --> W["6. write thoughts/research/date-slug.md"]
    W --> P(["7. present, next: /skill:rpi-plan"])
```

The dashed branch is for large codebases; one extra subagent pass at most for open questions (step 5).

## Steps

1. **Read what the user gave you, completely** (tickets, docs, files) before anything else.
2. **Decompose.** Write down (in the doc's "Questions" section later):
   - objective questions about how the relevant system works *today* - what exists, where, how components interact, how data flows, how it is built and tested. Do not leak the intended change into the questions ("how does X work", never "how should we do Y");
   - if the user wants approaches evaluated: 2-4 genuinely different candidate ideas, including the smallest change that could work.
3. **Fan out with `subagent`** in one call (2-6 tasks, grouped by area, all read-only `owns: []` unless they write a doc):
   - `scout` - where things live and how they connect;
   - `rpi-researcher` - deep dive on one idea or one area; give it an output file it owns, e.g. `<dir>/idea-1-<slug>.md`;
   - `data-flow-tracer` - when the question is how data moves.
   Briefs are self-contained: question, directories to focus on, what to return, "facts with path:line".
   In a large codebase, run `/skill:repo-map` first (seconds) and hand the map to every subagent, then add to the same call:
   - a `worker` that establishes the **baseline**: exact build/test/lint commands, their duration, targeted test commands per area, and which tests fail or flake *before* any change;
   - an **impact** pass when the change may touch a public API, shared type, build file or module boundary: every reference of the affected symbols (callers, implementations, tests, examples, bindings, codegen, docs, other workspace packages, string-based lookups), the public surface involved, and the transitive dependencies of anything that would move or be removed - followed to the leaves, using the build tool's dependency graph (`cargo tree`, `mvn dependency:tree`, ...);
   - **prior art**: `git log -S<symbol>` / `git log --grep` for the most similar past change.
4. **Synthesize.** Connect the reports; prefer live code over comments/docs; note contradictions.
5. **Verify.** Open the cited `path:line` for the claims your conclusions depend on most. Do at most one extra subagent pass for open questions; leave what is still unknown under Open questions.
6. **Write the document** with [references/research-template.md](references/research-template.md) to `thoughts/research/YYYY-MM-DD-<slug>.md` (the directory is `artifactsDir` from `~/.pi/agent/orchestra.json`; default `thoughts`). Get metadata with `git rev-parse --short HEAD` and `git branch --show-current`.
7. **Present** a short summary: the answer in a few lines, the key locations, the ideas' assessment (if any), open questions, and the document path. Offer the next step: `/skill:rpi-plan <document>`.

## Rules

- Document what IS. Opinions, recommendations and risks go only into the "Assessment" part, clearly separated.
- Every factual claim has a `path:line` reference.
- Do not conclude that something does not exist after one search - try synonyms, call sites, config, tests, build files.
- Record the project's **constraints** you find (supported platforms, toolchain versions, API stability policy, lint gates) with their evidence (README, CONTRIBUTING, AGENTS.md, CI config); the plan is checked against them.
- "X can be moved / removed / changed safely" is a claim like any other: it needs the reference search and the dependency graph as evidence, or it goes under Open questions.
- Keep your own context lean: subagents read and search, you synthesize.
- Follow-up questions: update the same document in place (and its `last_updated`), do not start a new one.
