# Learn mode

It is easy to let AI do the work and keep none of the understanding. The people who stay
good at their craft are the ones who use the AI to **understand their own code**: they
still form a guess before seeing the answer, explain the risky part in their own words,
and get asked what a diff really does. Learn mode puts those moments at the gates `/rpi`
already has (and in a normal chat) - a few minutes each, no grading, the agent compares
your answer with the code and points to the exact lines. The result is a short `learned.md`
of what you actually took away.

```mermaid
flowchart TD
    A(["learn: on in task.md, or the user says so"]) --> R["research: impact map, facts"]
    R --> G1{"before the research gate: 3-line guess of how it works today"}
    G1 --> C1["research shown next to the guess, differences marked with file:line"]
    C1 --> P["plan: phases and work packages"]
    P --> T["plan triage: hot path, lock-free, risk checks -> owner: human WP"]
    T --> G2{"at the plan gate: explain the riskiest phase and what breaks first"}
    G2 --> C2["agent points to the plan lines that confirm or contradict"]
    C2 --> I["implement phase"]
    I --> V{"implement review passed: exactly 3 questions about the diff"}
    V --> C3["no answers until you reply, then answers with file:line evidence"]
    C3 --> L["append lines to learned.md"]
    L -->|more phases| I
    L -->|last phase| D(["final review or done"])
```

## Switch it on and off

- **Inside `/rpi`:** put `learn: on` on its own line in the run's `task.md`
  (`thoughts/rpi/<run-id>/task.md`), or just say `learn: on` in chat and the orchestrator
  adds it. Say `learn: off` to stop.
- **Standalone chat:** say `learn mode on` / `learn mode off`.
- **Auto mode:** never pauses. Learn mode applies in human mode only; in auto mode the
  agent just appends what it found itself to `learned.md`.
- At any question you can say **`skip`** and it moves on.

`learned.md` lives in the run directory (`thoughts/rpi/<run-id>/learned.md`), or
`thoughts/learned.md` standalone. One line per thing you learned:

```text
- the release store on write_idx_ publishes the slot before the consumer sees it — src/ring_buffer.h:57
```

## Work packages you write

In the plan, work packages on a hot path, in lock-free code, or in risk checks are marked
`owner: human`. The agent does not dispatch an implementer for those: you get the work
package with its contract and its tests ready, you write the code, and the normal review
and test run follow.

## Example exchange (after a phase)

```text
Agent: Phase 2 touched the ring buffer (src/ring_buffer.h:42-88) and its reader
(net/io_loop.cpp:120). Three questions, answers after you reply:
1. What does the store at src/ring_buffer.h:57 guarantee to the consumer?
2. What would break if write_idx_ (src/ring_buffer.h:31) were a plain size_t?
3. Which test covers the full-buffer case (tests/ring_buffer_test.cpp:88)?

You: 1. The slot is written before the index is updated.
     2. The consumer could read a half-written slot if the index update is reordered.
     3. The overflow test, I think.

Agent (then answers with file:line, not before):
1. Confirmed: store(release) at src/ring_buffer.h:57 pairs with load(acquire) at
   net/io_loop.cpp:131, so the data write happens before the consumer sees the new index.
2. Confirmed: a plain size_t lets the compiler/CPU reorder the index write before the
   slot write; data race as soon as the reader polls between them (src/ring_buffer.h:31).
3. Yes: tests/ring_buffer_test.cpp:88 fills the ring, then expects the oldest slot back.
```

Agent instructions: [SKILL.md](SKILL.md).
