# Mikado probe: <goal in one line>

- Repository / commit: `<repo>` @ `<git rev-parse --short HEAD>`
- Build: `<command>` · Targeted tests: `<command>`
- Limits: depth <n>, time <minutes>; reached: yes/no

## Graph

Goal at the top; an arrow means "needs first". Leaves (no outgoing arrows) can be done
today, each on its own, without breaking the build.

```mermaid
flowchart TD
    G(["GOAL: move module X out of crate A"])
    G --> P1["Config must not use hadoop.conf.Configuration"]
    G --> P2["tests in a/tests/x_test.rs must not import crate A internals"]
    P1 --> L1["introduce ConfigSource trait in crate core"]
    P1 --> O1["open: CodecFactory reads Configuration (depth limit)"]
    classDef leaf fill:#1f3d2b,stroke:#3fa66b
    classDef open fill:#3d2b1f,stroke:#c9873a
    class L1,P2 leaf
    class O1 open
```

## Leaves (start here)

| Leaf | Evidence (error / failing test, `path:line`) | Size |
|---|---|---|
| introduce `ConfigSource` trait | `error[E0433]: failed to resolve: hadoop` at `a/src/config.rs:12` when moving | S |

## Open nodes (not explored to the end)

| Node | Why it stopped | How to resolve |
|---|---|---|

## Surprises

Dependencies the research / impact map did not list (`path:line` and how they were found).

## Commands

```bash
# exactly what was run, in order, so the probe can be repeated
```
