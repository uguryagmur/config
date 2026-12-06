---
name: characterization-tests
description: Pin down what existing code does today - characterization (golden-master / snapshot / approval) tests that pass on the unchanged code - before refactoring or changing code that has no tests. Use when a change touches untested behavior, before a large refactor, or when asked to "add safety nets", "golden tests" or "snapshot the current behavior".
---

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

## Steps

1. **Seams.** Pick entry points whose output covers the behavior at risk: public functions, a CLI command, an HTTP handler, a file the program writes. Prefer the highest level that is deterministic and fast.
2. **Inputs.** Real examples first (fixtures, sample files, logged requests), then edge cases (empty, huge, unicode, invalid, boundaries). Aim to execute the branches the change touches; a coverage run (`cargo llvm-cov`, `pytest --cov`, `gcovr`, `c8`) shows what is still missing.
3. **Record** with the project's snapshot tool, or the generic runner below:

   | Ecosystem | Tool | Approve / update |
   |---|---|---|
   | Rust | `insta` | `cargo insta review` |
   | Python | `syrupy`, `pytest-regressions`, ApprovalTests | `pytest --snapshot-update` / `--force-regen` |
   | JS / TS | Jest / Vitest snapshots | `-u` |
   | Java / Kotlin | ApprovalTests | rename `.received.` to `.approved.` |
   | C / C++ | golden files with GoogleTest, ApprovalTests.cpp | regenerate the golden file |
   | Go | golden files with an `-update` flag | `go test ./... -update` |
   | anything with a command line | `scripts/golden.sh` | `golden.sh record` |

   `scripts/golden.sh record <name> -- <command...>` stores stdout, stderr and the exit code in `tests/golden/<name>.golden`; `golden.sh check <name>` re-runs the stored command and fails with a diff when the output changed; `golden.sh check-all` re-runs every recorded case.
4. **Determinism.** Run the suite twice on the unchanged code. Anything that differs (time, random, hash order, absolute paths, ids) gets normalized: fixed seeds, scrubbed fields, sorted output. Flaky characterization tests are worse than none.
5. **Commit** them as their own change, before the real change - in a plan, as phase 0.
6. **Change, then compare.** Any diff is reviewed: intended (update the recorded output and say why in the commit or progress notes) or a regression (fix the code).

## Rules

- They must pass on the unchanged code; verify by running them at the base commit.
- Pin behavior, do not judge it: record bugs too, and list them under "suspicious behavior" for the human instead of fixing them in the same change.
- Keep recorded outputs small and readable (one case per file or snapshot) so a diff is reviewable.
- Do not pin incidental noise (log formatting, timing) unless it is part of the contract.
