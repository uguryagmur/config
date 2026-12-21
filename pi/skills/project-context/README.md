# Project context (a verified AGENTS.md block)

## For humans: what this does and why

Every new agent session starts knowing nothing about your project. It guesses the test
command, picks the wrong directory, repeats the mistake the last session already made.
`AGENTS.md` is the open, tool-neutral place for instructions agents read first (pi, Codex,
Amp, Cursor and others load it). The BMad method's advice for existing codebases is to keep
it **short and verified** rather than writing prose copies of the code: the code is already
there and agents read it well; what they lack is the knowledge that is *not* in the code -
which command really runs the fast tests, which directory is generated, which mistake
everyone makes once.

This skill maintains one block inside `AGENTS.md`, between markers, so your own text around
it is never touched:

- **Commands** - build, test (full and targeted), lint, format, run - each one actually run,
  with how long it took;
- **Layout** - only what is not obvious from the tree (generated code, vendored code, where
  the entry points are);
- **Conventions** - each with its source (linter config, CONTRIBUTING, CI);
- **Pitfalls** - concrete mistakes agents made here, and what to do instead.

```mermaid
flowchart TD
    A(["repository"]) --> E{"AGENTS.md block exists?"}
    E -->|no| C["collect: README, CONTRIBUTING, CI config, build files, existing AGENTS.md / CLAUDE.md"]
    E -->|yes| AU["audit it: scripts/verify-context.sh (runs every command, checks every path)"]
    C --> R["run each candidate command, time it; keep only what works"]
    AU --> R
    R --> P["add pitfalls: from the user, or from an /rpi run's lessons"]
    P --> W["write the block between the markers (max ~60 lines)"]
    W --> V["verify again: scripts/verify-context.sh"]
    V --> H(["show the diff to the user; they decide what goes in"])
```

What you get: an `AGENTS.md` (created, or with the block updated) where every command is
known to work at a stated commit, plus a verification report.

Agent instructions: [SKILL.md](SKILL.md).
