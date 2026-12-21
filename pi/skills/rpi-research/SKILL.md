---
name: rpi-research
description: Use when asked to research, investigate or map code, or before planning: writes an evidence-based document with path:line references.
---

# RPI research

Research how the codebase works today, optionally assess approaches, and write one evidence-based document. Inside `/rpi`, follow the flow's stage card (`rpi_status`); this is the standalone version.

1. **Read what the user gave you, completely** (tickets, docs, files).
2. **Write questions** to `thoughts/research/questions.md` (`artifactsDir` from `~/.pi/agent/orchestra.json`; default `thoughts`): objective questions about how the system works *today*, never leaking the intended solution ("how does X work", not "how should we do Y"). If approaches are wanted, add 2-4 ideas incl. the smallest that could work.
3. **Fan out with `subagent`** in one call (2-6 tasks, read-only `owns: []` unless writing a doc). Briefs are self-contained: questions file, focus dirs, what to return, "facts with path:line".
   - **Fact/area researchers** get **only** the questions file and baseline - **never** the ticket or task text. Area docs `<dir>/area-<n>-<slug>.md`; `scout` maps locations, `data-flow-tracer` traces data.
   - **Idea researchers** are the only subagents that get the task text, plus questions, baseline, area docs and impact map. One `rpi-researcher` per idea writes `<dir>/idea-<n>-<slug>.md`.
   - **Large codebases:** run `/skill:repo-map`, pass it to all subagents. Fact passes: **baseline** `worker` (build/test/lint commands, durations, targeted tests per area, failing/flaky tests before change); **impact** for public API/shared type/module boundary changes (all references: callers, implementations, tests, examples, bindings, codegen, docs, other packages, string lookups; API surface; transitive deps via the build graph, e.g. `cargo tree`); **prior art** (`git log -S`, `--grep`).
4. **Synthesize** the reports; prefer live code over docs and note contradictions. Verify the `path:line` behind main conclusions. At most one extra pass for open questions; the rest remain.
5. **Write the document** with [references/research-template.md](references/research-template.md) to `thoughts/research/YYYY-MM-DD-<slug>.md`; metadata: `git rev-parse --short HEAD`, `git branch --show-current`.
6. **Present** the answer, key locations, idea assessment, open questions and document path. Next: `/skill:rpi-plan <document>`.

## Rules

- Document what IS; opinions, recommendations and risks go only in Assessment.
- Every factual claim has a `path:line` reference.
- Record project **constraints** with evidence (README, CONTRIBUTING, AGENTS.md, CI): platforms, toolchain versions, API stability, lint gates.
- "X can be moved / removed / changed safely" needs the reference search and dependency graph as evidence, or it goes under Open questions.
- Keep context lean: subagents read, you synthesize.
- Follow-up questions: update the same document in place (and `last_updated`).
