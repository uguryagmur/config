# Repo map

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

Agent instructions: [SKILL.md](SKILL.md).
