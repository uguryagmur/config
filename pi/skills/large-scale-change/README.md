# Large-scale change (LSC)

## For humans: what this does and why

Some changes are the same small edit repeated hundreds of times: rename a function, move
an import, switch callers from an old API to a new one. Doing that by hand (or with dozens
of agents editing by hand) is slow and error-prone, and one giant commit is impossible to
review and painful to revert.

Google's answer (*Software Engineering at Google*, chapter 22 "Large-Scale Changes", the
Rosie tool) works in any codebase:
1. a **tool** does the edit (a codemod: structural search-and-replace, a language-server
   rename) - the script is what gets reviewed, plus samples of its output;
2. the old and new form **coexist** for a while ("expand" first), so the change can land
   in pieces;
3. the edited files are split into **shards** (by directory or owner) that build and test on
   their own and are committed separately - small reviews, small reverts, and shards can be
   done in parallel by different agents because they own different files;
4. when no caller of the old form is left, it is removed ("contract").

```mermaid
flowchart TD
    A(["one mechanical change, many call sites"]) --> D["1. define it: before/after examples, what must NOT match"]
    D --> T["2. write the codemod (ast-grep, LSP rename, comby, sed...) in the repo; dry run: count matches"]
    T --> E["3. expand: add the new API next to the old one (one small commit)"]
    E --> S["4. shard the matching files: by CODEOWNERS or directory (scripts/shards.mjs)"]
    S --> P1["shard 1: apply, build, test, commit"] & P2["shard 2: apply, build, test, commit"] & P3["shard n: ..."]
    P1 & P2 & P3 --> V{"5. old form left anywhere? (rg / the codemod's dry run)"}
    V -->|yes: stragglers| S
    V -->|no| C["6. contract: delete the old API (one small commit)"]
    C --> Z(["done: every commit built, tested and reviewable on its own"])
```

What you get: the codemod script (re-runnable), one commit for the expand step, one commit
per shard, one commit for the contract step, and a final "nothing left" check.

## When to use it

- The same edit at many call sites (as a rule of thumb, more than ~20 files).
- API migrations inside a library and its dependents; renames of widely used symbols;
  moving imports after a module move; dependency upgrades with mechanical fixes.
- In an `/rpi` plan: a mechanical work package becomes an expand phase, a sharded migrate
  phase (one WP per shard, run in parallel) and a contract phase.

Not for changes that need judgment at each site: those are normal work packages.

## Codemod tools by language

| Language | Tools |
|---|---|
| any (structural) | `ast-grep` (`sg`), `comby` |
| Rust | rust-analyzer rename / structural search-replace, `cargo fix` |
| C / C++ | `clang-rename`, `clang-tidy -fix` checks, `clang-apply-replacements` |
| Python | LibCST codemods, `rope`, `bowler` |
| JS / TS | `jscodeshift`, `ts-morph`, editor rename |
| Java / Kotlin | OpenRewrite recipes, IntelliJ structural replace |
| literal text only | `rg -l` + `sed -i` (only when the pattern cannot occur in other meanings) |

Agent instructions: [SKILL.md](SKILL.md).
