---
date: YYYY-MM-DDTHH:MM:SS+TZ
git_commit: abc1234
branch: main
repository: name
topic: "Research question / topic"
tags: [research, component-a, component-b]
status: complete
last_updated: YYYY-MM-DD
---

# Research: <topic>

## Question
The original question, verbatim, and the scope (what is in / out).

## Summary
5-10 lines that answer the question by describing what exists. If ideas were assessed: one paragraph with the recommendation and its main reason.

## Findings
Headers state the takeaway, not the topic ("Sessions are persisted before the ack", not "Sessions").

### <Takeaway 1>
- What exists and how it works (`path/file.ext:12-40`)
- How it connects to other components
- Data flow / shape changes, if relevant

### <Takeaway 2>
...

## Baseline
Build / test / lint commands (exact), duration, targeted test commands per area, and the current result (failing or flaky tests before any change). Commit: `git_commit` above.

## Impact
Only when a change may touch shared code. Symbol/file -> every reference (`path:line`, grouped: callers, implementations, tests, examples, bindings, docs, other packages); public API surface involved; transitive dependencies of anything that would move or be removed (and the commands that produced the graph, so it can be re-run).

## Prior art
The most similar past change (`git log -S...`, commit hash) and what it teaches about where and how to make this one.

## Architecture and conventions
Patterns, naming, error handling, testing and build conventions a change must follow (with examples: `path:line`).

## Assessment of ideas
Only if candidate ideas were requested. One subsection per idea:
- What it changes and where; dependencies
- Fit with the conventions above
- Risks and unknowns (each with how to resolve it)
- Verification approach; effort S/M/L

Comparison table (idea x correctness, fit, blast radius, risk, testability, effort) and the recommendation.

## Code references
- `path/to/file.ext:123` - what is there

## Open questions
What is still unknown, why it matters, where to look.
