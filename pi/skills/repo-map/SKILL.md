---
name: repo-map
description: Produce a compact, ranked map of a repository - the most-used definitions (types, functions, classes, macros, constants) per file with line numbers, ranked by how many other files use them, within a line budget - as a starting point for agents exploring an unfamiliar or large codebase. Use at the start of research on a big repo, or when asked for an overview of where the important code is.
---

# Repo map

## For humans: what this does and why

An agent starting in a large codebase sees file names and nothing else, so it spends its
first minutes (and a lot of context) grepping around. Aider solved this with a **repo map**:
a short list of the most important definitions in the repository, with their signatures,
ranked by how much the rest of the code depends on them. It gives a sense of the whole
codebase in a few hundred lines.

This is a dependency-free version (`scripts/repo-map.mjs`, plain Node, no parser libraries):
it finds definitions with per-language patterns (Rust, Python, C/C++, JS/TS, Go,
Java/Kotlin, Lua, shell, Ruby), counts in how many *other* files each name appears, and prints
the top definitions of the top files until the line budget is used up. It is a heuristic -
good for orientation, never evidence; claims still need `path:line` from the code itself.

```mermaid
flowchart TD
    A(["repository"]) --> F["git ls-files (optionally only some paths)"]
    F --> D["find definitions per language: top level + class/impl members, no local helpers"]
    D --> C["count, per name, how many OTHER files mention it (common short words weigh less)"]
    C --> R["rank files by their most-used definitions"]
    R --> O["print file -> line: signature [used by N files], until the line budget is reached"]
    O --> U(["give it to scouts / researchers as the first map of the code"])
```

What you get:

```text
src/parser/mod.rs  (8 of 31 definitions)
     40: pub struct Parser  [57]
    112: pub fn parse_expression(&mut self, prec: u8) -> Result<Expr>  [23]
src/ast.rs
     12: pub enum Expr  [88]
```

## Usage

```bash
node scripts/repo-map.mjs                       # whole repo, 300 lines
node scripts/repo-map.mjs --max-lines 150 src/  # focus on paths
node scripts/repo-map.mjs --per-file 5 --json   # machine-readable
```

The paths are relative to this skill's directory (pi resolves them there). From a project,
run the same file inside the package: `<package>/skills/repo-map/scripts/repo-map.mjs`.

## Steps

1. Run it from the repository root; for very large repositories, pass the directories the
   task is about (and `--max-lines 200-400`).
2. Inside an `/rpi` run (large/brownfield): save it as `research/repo-map.md` in the
   baseline and name it in scout and researcher briefs ("start from the repo map").
3. Treat it as a map, not as facts: open the file at the line before relying on anything.

## Rules

- Never cite the map as evidence; cite the code.
- Regenerate it when the code moved on (it is cheap: well under a second for this repo).
- Limits: definitions behind macros, code generation or unusual formatting are missed;
  names shared by unrelated symbols inflate counts.
