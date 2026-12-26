---
name: large-scale-change
description: Use when the same mechanical edit (rename, API migration, signature change, import move) touches dozens or hundreds of call sites - applies a codemod, splits the files into shards built, tested and committed separately, then removes the old form.
---

# Large-scale change

One reviewed codemod script makes the edit; it lands as expand, sharded migrate and contract commits. In an `/rpi` plan these are three phases, with one parallel WP per shard in the middle one; there the shards are not committed one by one, because the orchestrator commits each phase.

1. **Define the edit** with 3-5 before/after examples and the cases that must not match (strings, comments, other symbols of the same name, generated code).
2. **Write the codemod**, structure-aware where possible (`ast-grep`, `comby`, LSP rename, the language's fixer). `rg -l` + `sed -i` is fine only when the pattern cannot mean anything else. Commit the script (e.g. `scripts/lsc/<name>.sh`), dry-run it, count matches, and spot-check matches and non-matches.
3. **Expand:** add the new form next to the old one (new function, re-export, adapter, deprecated alias); build, test, commit. Pure renames that the build can check per shard may skip this.
4. **Shard:** `rg -l '<pattern>' | node scripts/shards.mjs --max-files 40 --exact`. It groups by CODEOWNERS, else by directory (`--depth`, default 2). `--exact` lists only the matching files as `owns`; a directory grant would allow edits to other files. Every shard must build and test on its own.
5. **Migrate each shard** (one `worker` per shard when delegated, `owns` = its files): run the codemod on those files only, build, run the targeted tests, review the diff (a sample plus counts for huge shards), commit `lsc <name>: shard <k>/<n> <paths>`.
6. **Stragglers:** dry-run again. What is left (new code, generated files, macros) gets its own shard or a labelled manual-fix commit.
7. **Contract:** when the dry run finds zero matches, remove the old form, build, run the full suite, commit.

When the output is wrong, fix the codemod and re-run it, so the script stays the thing that is reviewed. Edits that need judgment go in separate, labelled commits.
