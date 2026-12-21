---
name: repo-map
description: Use when starting research on an unfamiliar/large repo or asked where important code is - prints a compact ranked map with line numbers.
---

# Repo map

Print a compact, ranked map of a repository's most-used definitions.

## Usage

```bash
node scripts/repo-map.mjs                       # whole repo, 300 lines
node scripts/repo-map.mjs --max-lines 150 src/  # focus on paths
node scripts/repo-map.mjs --per-file 5 --json   # machine-readable
node scripts/repo-map.mjs --exclude 'gen/**' src/ # drop generated code; vendored dirs are dropped by default
```

With path filters, definitions come from those paths but references count repo-wide (`--count-scope`: only inside the paths, for huge repos). C++: header declarations and class members; regex heuristic - exact references need clangd + `compile_commands.json`. `--no-default-excludes` keeps vendored code.

Paths are relative to this skill's dir; from a project run `<package>/skills/repo-map/scripts/repo-map.mjs`.

## Steps

1. Run from the repo root; for huge repos pass the relevant dirs and `--max-lines 200-400`.
2. In an `/rpi` run (large/brownfield): save as `research/repo-map.md` in the baseline; name it in scout/researcher briefs ("start from the repo map").
3. Treat it as a map, not facts: open the file at the line before relying on it.

## Rules

- Never cite the map as evidence; cite the code.
- Regenerate when the code moved on (well under a second here).
- Limits: macros, codegen and odd formatting hide definitions; shared names inflate counts.
