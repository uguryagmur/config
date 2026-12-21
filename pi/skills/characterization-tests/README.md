# Characterization tests

## For humans: what this does and why

A normal test says what code **should** do. A characterization test (Michael Feathers,
*Working Effectively with Legacy Code*) says what code **does** right now - including its
quirks - by running it on many inputs and recording the outputs as "approved". It needs no
understanding of whether the behavior is right, which makes it the fastest safety net for
code nobody fully understands.

They are written **before** the change and must pass on the unchanged code. After the change,
every difference in their output is one of two things: a behavior change the plan asked for
(the recorded output is updated, with a reason) or a regression (fixed). Nothing slips
through silently, which is exactly what makes refactoring legacy code safe.

```mermaid
flowchart TD
    A(["code to change, without (enough) tests"]) --> S["1. find the seams: entry points that cover the behavior (functions, CLI, API, file outputs)"]
    S --> I["2. collect inputs: real examples, fixtures, edge cases, logs"]
    I --> R["3. run the UNCHANGED code, record every output as approved"]
    R --> V{"4. tests pass twice on the unchanged code?"}
    V -->|flaky: time, random, ordering| N["normalize: fix seeds, scrub timestamps / ids, sort"]
    N --> R
    V --> C["5. commit them (before any change)"]
    C --> CH["6. make the actual change"]
    CH --> D{"output differs?"}
    D -->|"intended by the plan"| U["update the approved output + say why"]
    D -->|not intended| F["regression: fix the code"]
    D -->|no| OK(["behavior preserved"])
```

What you get: tests that pass today, one place per behavior where the recorded output lives,
and a short list of what is pinned (and what is not).

## When to use it

- The impact map (or your own look) shows callers or behavior the change touches that no test covers.
- A refactor must not change behavior (moves, splits, dependency cuts, renames).
- Before replacing an implementation (new algorithm, new library) that must stay compatible.
- In an `/rpi` run: the planner makes it **phase 0** ("pin current behavior") when untested behavior is touched.

## Snapshot tools by ecosystem

| Ecosystem | Tool | Approve / update |
|---|---|---|
| Rust | `insta` | `cargo insta review` |
| Python | `syrupy`, `pytest-regressions`, ApprovalTests | `pytest --snapshot-update` / `--force-regen` |
| JS / TS | Jest / Vitest snapshots | `-u` |
| Java / Kotlin | ApprovalTests | rename `.received.` to `.approved.` |
| C / C++ | golden files with GoogleTest, ApprovalTests.cpp | regenerate the golden file |
| Go | golden files with an `-update` flag | `go test ./... -update` |
| anything with a command line | `scripts/golden.sh` | `golden.sh record` |

Agent instructions: [SKILL.md](SKILL.md).
