# AGENTS.md - working on this repository

This repo is the **live configuration** of one Fedora machine: bash, tmux, Neovim,
kitty and pi (pi.dev). `install.sh` symlinks every file into `$HOME`, so **an edit here
changes the running setup immediately**. Treat it like production.

## Ground rules

- **Never commit or push.** Stage changes (`git add`) and let the owner review them.
- **Never edit the installed paths** (`~/.bashrc`, `~/.tmux.conf`, `~/.config/nvim`,
  `~/.config/kitty`, `~/.pi/agent/*.json`). They are symlinks to this repo; edit the repo file.
- **Tools must not write into the configs.** Installers that append to rc files
  (`rustup-init`, conda, nvm, sdkman, ...) get their "no modify" flag
  (`rustup-init --no-modify-path`); environment setup belongs in `bashrc`, guarded by
  a file test, or in `~/.bashrc.d/` (machine-local, not in the repo).
- **Test without touching the real session** (see "Testing" below): fake `HOME`,
  isolated tmux servers (`tmux -L <name>`), a scratch pi agent dir. Clean up afterwards.
- **Every user-visible change updates the docs** in the same change: `docs/<tool>.md`
  and, for keys/commands, the cheat sheet in `README.md`.
- Keep the owner's choices (models in `pi/orchestra.json`, colors, keys) unless asked.

## Ideas backlog

[IDEAS.md](IDEAS.md) lists improvements worth building (why and how). Build one only when
asked, in its own commit, then mark it done there with what it became. New ideas go there too.

## Layout

| Path | What | Installed as |
|---|---|---|
| `bashrc` | prompt, history, `t`/`dev`, readline | `~/.bashrc` |
| `tmux.conf` | prefix `Ctrl+/`, extended keys for pi, passthrough for images | `~/.tmux.conf` |
| `nvim/` | Neovim 0.12, plugins via `vim.pack` (lockfile `nvim-pack-lock.json`) | `~/.config/nvim` |
| `nvim/scripts/` | helper commands (`pi-latex`) | `~/.local/bin/` |
| `kitty/` | looks like Ptyxis; Nerd Font (`scripts/install-nerd-font.sh` fetches it, the files are not in the repo); Shift+Enter mapping | `~/.config/kitty` |
| `pi/` | pi package: `extensions/` (orchestra, terminal-keys, tps), `skills/`, `agents/`, `scripts/` | listed in `pi/settings.json` |
| `pi/{settings,keybindings,orchestra,models}.json` | pi configuration (`models.json`: the `anthropic-api` and `deepinfra` providers, the latter managed by `pi/scripts/deepinfra-models.mjs`; keys live only in `~/.pi/agent/auth.json`) | `~/.pi/agent/` |
| `zed/` | Zed editor: `settings.json`, `keymap.json`, personal `AGENTS.md`, `install-zed.sh` (runs `curl -f https://zed.dev/install.sh \| sh`), `pi-only-skills`; the pi skills are linked into `~/.agents/skills/` | `~/.config/zed/`, `~/.agents/skills/` |
| `qwen/` | local Qwen on llama.cpp: `qwen4-serve.sh` (downloads llama and the weights on the first run), `qwen4-models.sh` (catalogue + downloader), `qwen4-lan.sh`, `install-llama.sh`, `tools/`; data (weights, TLS keys) lives outside the repo in `~/Shop/qwen` (`QWEN_HOME`) | commands in `~/.local/bin` |
| `install.sh` | everything on a fresh Fedora (hands over to `bootstrap.sh`); `--links` = only the symlinks (or `--copy`), backups to `~/.config-backup/<ts>/`, idempotent | - |
| `bootstrap.sh` | fresh Fedora: dnf packages, Rust, pi, font, llama, then `install.sh --links` | - |
| `docs/` | one document per tool; `README.md` has the cheat sheet | - |

## The RPI flow: keep its descriptions in sync

The flow (`/rpi`, research → plan → implement) is defined once and described in several
places. **The code is the truth:**

```mermaid
flowchart LR
    T["rpi.ts: STAGES, EDGES, guards, SIZE_BUDGETS, RPI_TOOLS"] --> C["stages.md: one ## card per stage"]
    T --> S["rpi-flow/SKILL.md: diagram, size/budget table"]
    S --> D["docs/pi.md: verbatim diagram copy, size/budget table"]
    T --> A["agents/rpi-*.md: role prompts"]
    S --> K["rpi-research / rpi-plan / rpi-implement skills: own diagrams"]
```

When you change any of them:
1. change `pi/extensions/orchestra/rpi.ts` first (stages, edges, guards, sizes, tools);
2. update the stage cards in `pi/skills/rpi-flow/references/stages.md`: the extension finds a
   card by its `## <stage>` heading, so never add other `## ` headings there;
3. update the diagram and tables in `pi/skills/rpi-flow/SKILL.md`, then **copy the diagram
   verbatim** into `docs/pi.md` ("The flow");
4. update the role prompts in `pi/agents/` and the standalone skills (and their diagrams) if
   the change affects them;
5. run `node pi/scripts/check-sync.mjs` - it must print "all in sync".

## Skills are written for two readers

A skill is two files, because the agent and the owner need different things:
- `pi/skills/<name>/SKILL.md` is **only for the agent** and is loaded every time the skill runs, so it
  stays short (check-sync: <= 6 KB, `rpi-flow` <= 9 KB; description <= 300 characters, starting
  `Use when`). Keep repo-specific rules, script usage, non-obvious failure modes with their
  reason, ordering/gating rules, formats the extension parses. Cut what the model already
  knows: method history, tool catalogs, generic advice, text that another file already holds
  (one home per rule; link to it). Prefer recipes and observable conditions over prohibition
  lists. Do not cut checklists that cheap subagent models execute;
- `pi/skills/<name>/README.md` is **for the owner** and is never loaded: what it does, why it
  exists, a Mermaid diagram, what you get, background and tool tables (`rpi-flow` keeps its
  diagram in `SKILL.md`, because check-sync copies it into `docs/pi.md`);
- a row in the README's "pi skills, explained" table and in `docs/pi.md` "Skills"
  (check-sync enforces both); if it changes the `/rpi` flow, the flow diagram too;
- scripts it uses live in `pi/skills/<name>/scripts/` and have a bash test in `pi/tests/*.test.sh`
  (run by `pi/tests/run.sh`); every `references/*.md` is linked from its `SKILL.md`;
- `SKILL.md` files are shared with Zed (`~/.agents/skills`): name = folder name (lowercase, hyphens), description <= 1024 characters; a skill that needs pi's own tools goes into `zed/pi-only-skills` (and is described in `docs/zed.md`);
- a new subagent role gets `pi/agents/<role>.md`, a row in the roles table of `docs/pi.md`
  and an entry in `pi/orchestra.json`.

`node pi/scripts/check-sync.mjs --fix` copies the flow diagram into `docs/pi.md` before checking.

Diagram conventions: `flowchart TD` (LR gets too wide for a terminal), quote labels with
punctuation, keep labels short, validate with
`node pi/skills/data-flow-analysis/scripts/check-mermaid.mjs <file>` (pi's own renderer).

## Testing

| Part | How |
|---|---|
| everything in the pi package | `node pi/scripts/check-sync.mjs` and `pi/tests/run.sh` (the `.mts` tests of the extension and a `.test.sh` per helper script) |
| `qwen/` | `pi/tests/qwen.test.sh` (fake Hugging Face on localhost: downloader, first-run download, installer); never download real weights in tests |
| `zed/` | `pi/tests/zed.test.sh` (settings/keymap parse, keymap actions via `~/.local/zed.app/libexec/zed-editor --dump-all-actions`, skills, installer). Do not open Zed windows on the owner's desktop |
| pi extension (TypeScript) | type-check against pi's types: a scratch `tsconfig.json` with `paths` → `~/.pi/agent/install/releases/<current-version>/node_modules/*`, `moduleResolution: bundler`, `allowImportingTsExtensions` |
| rpi tools / event handlers | `pi/tests/run.sh` - mock `ExtensionAPI` + scratch git repo, no model calls (`pi/tests/*.test.mts`; add a test for every new rail or guard) |
| real pi behaviour | `PI_CODING_AGENT_DIR=<scratch>` with a scratch `settings.json` (`packages` pointing at the repo), `pi --no-session`, cheapest model, in an isolated tmux server; keyboard tests via a pty that answers like the target terminal |
| bash | `bash -n bashrc`; interactive: `bash --rcfile bashrc -i`; prompt timing via a pty |
| tmux | `tmux -L test -f tmux.conf new-session -d` then `show -gv <option>`; never the default server |
| nvim | `nvim --headless -u nvim/init.lua ...`; plugin installs change `nvim/nvim-pack-lock.json` (intended, review it) |
| kitty | `kitty +runpy` with `kitty.config.load_config("kitty/kitty.conf")`; invalid lines are logged |
| install.sh / bootstrap.sh | `HOME=$(mktemp -d)`; `bootstrap.sh -n` (dry run) or stubbed `sudo`/`dnf`/`pi` on `PATH` |

Real model calls cost money: keep them few, cheap and tiny, and say when you made one.

## Conventions

- Docs: short sentences, tables for keys/options, `path:line` for code facts, one doc per
  tool. Write for the owner, not about the agent.
- Shell: `set -euo pipefail` in scripts, `bash -n` clean, idempotent installers, no `sudo`
  except for `dnf`.
- pi package code: no new runtime dependencies (only what pi ships: `@earendil-works/*`,
  `typebox`); state on disk, not in memory, wherever a flow must survive a restart.
- Prefer existing tools and conventions of each program over clever workarounds; when a
  workaround is needed (e.g. tmux passthrough wrapping in `nvim/lua/plugins/images.lua`),
  explain why in a comment next to it.
