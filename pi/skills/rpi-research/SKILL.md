---
name: rpi-research
description: "Use when asked to research, investigate or map code, or before planning: writes an evidence-based document with path:line references."
---

# RPI research

Find out how the code works today and write it down so that a planner can rely on it without re-reading the code. Inside `/rpi` follow the stage card (`rpi_status`); this is the standalone version.

1. **Read** what the user gave you, then write the research questions to `thoughts/research/questions.md` (`thoughts` is `artifactsDir` in `~/.pi/agent/orchestra.json`). Ask how the system works today ("how does X work", not "how should we do Y"). If approaches are wanted, add 2-4 ideas, including the smallest that could work.
2. **Investigate.** Answer a narrow question yourself. For a broad one send subagents in one call:
   - `scout` finds where things live; `rpi-researcher` covers one area (facts, `thoughts/research/area-<n>-<slug>.md`) or one idea (`thoughts/research/idea-<n>-<slug>.md`); `data-flow-tracer` follows data.
   - Give area researchers the questions and the baseline, **not the ticket**: a researcher who knows the intended change writes opinions instead of facts. Idea researchers get the task and the area documents.
   - Large codebase: start from `/skill:repo-map`, and add a **baseline** (build/test/lint commands, durations, targeted tests per area, tests that already fail), an **impact map** when a public API, shared type or module boundary may change (every reference, API surface, transitive dependencies from the build graph, e.g. `cargo tree`), and **prior art** (`git log -S`, `--grep`).
3. **Synthesize.** Trust live code over docs and note contradictions. Open the `path:line` behind each main conclusion. Close gaps with one extra pass at most; the rest are open questions.
4. **Write** `thoughts/research/YYYY-MM-DD-<slug>.md` with [references/research-template.md](references/research-template.md). A follow-up question updates the same document.
5. **Present** the answer, key locations, idea assessment, open questions and the path. Next step: `/skill:rpi-plan <document>`.

## What makes it reliable

- Facts and opinions stay apart: findings describe what is, with a `path:line` each; recommendations and risks go under Assessment.
- "X can be moved, removed or changed safely" needs the reference search and dependency graph as evidence. Without them it is an open question; this wrong belief is the most expensive mistake of the whole process.
- Project constraints (platforms, toolchain versions, API stability, lint gates) are recorded with their source.
