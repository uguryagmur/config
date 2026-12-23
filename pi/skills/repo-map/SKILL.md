---
name: repo-map
description: Use when starting research on an unfamiliar/large repo or asked where important code is - prints a compact ranked map with line numbers.
---

# Repo map

Prints the definitions the rest of the repository uses most, with line numbers. It takes under a second, so regenerate it when the code has moved on.

```bash
node scripts/repo-map.mjs                         # whole repo, 300 lines (run from the repo root)
node scripts/repo-map.mjs --max-lines 150 src/    # focus on paths; references still count repo-wide
node scripts/repo-map.mjs --per-file 5 --json     # machine-readable
node scripts/repo-map.mjs --exclude 'gen/**' src/ # drop generated code
```

`--count-scope` counts references only inside the given paths (huge repos). Vendored directories are dropped unless you pass `--no-default-excludes`. The script path is relative to this skill's directory.

In an `/rpi` run (large or brownfield) save it as `research/repo-map.md` during the baseline and name it in the scout and researcher briefs.

The map is a regex heuristic: macros, codegen and unusual formatting hide definitions, and common names inflate the counts. Use it to decide where to look, and cite the code itself. Exact C++ references need clangd with a `compile_commands.json`.
