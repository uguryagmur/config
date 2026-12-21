---
name: large-scale-change
description: Use when the same mechanical edit (rename, API migration, signature change, import move) touches dozens or hundreds of call sites - applies a codemod, splits the files into shards built, tested and committed separately, then removes the old form.
---

# Large-scale change

Apply one mechanical edit across many files with a reviewed codemod script, in expand, sharded migrate and contract commits.

In an `/rpi` plan this becomes an expand phase, a migrate phase with one WP per shard (parallel), and a contract phase.

## Steps

1. **Define the transformation** with 3-5 before/after examples and the cases that must not change (strings, comments, other same-named symbols, generated code).
2. **Write the codemod:** structure-aware where possible (`ast-grep`/`sg`, `comby`, LSP rename, language fixers; `rg -l` + `sed -i` only when the pattern cannot mean anything else). Commit the script (e.g. `scripts/lsc/<name>.sh`). Dry run: count matches and files; spot-check matches and non-matches.
3. **Expand.** Make the new form available next to the old one (new function, re-export, adapter, deprecated alias). Build, test, commit. Skip only for pure renames the build can check atomically per shard.
4. **Shard.** List the files the codemod will touch and group them:
   `rg -l '<pattern>' | node scripts/shards.mjs --max-files 40 --exact`
   `--exact` makes `owns` list only the matching files, never a whole directory (a directory grant would allow edits to non-matching files). Groups are by CODEOWNERS when present, else by directory depth (`--depth`, default 2). Every shard must build and test on its own.
5. **Per shard** (parallel when delegated: one `worker` per shard, `owns` = its paths): run the codemod on the shard's paths only, build, run targeted tests, review the diff (all, or a sample plus counts for huge shards), commit `lsc <name>: shard <k>/<n> <paths>`.
6. **Stragglers.** Re-run the dry run; anything left (new code, generated files, macros) gets its own shard or a labelled manual-fix commit.
7. **Contract.** Remove the old form; build; run the full suite; commit. Exit criterion: the dry run finds zero matches.

## Rules

- The script is the source of truth: fix the codemod and re-run it rather than hand-patching its output (hand fixes go in a separate, labelled commit).
- Never mix mechanical and judgment edits in one commit.
- Each shard commit must build and pass its tests by itself.
- Re-run the dry run before contracting; the commit is incomplete while any old-form match remains.
