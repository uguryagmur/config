# AGENTS.md - working on this repository

This repo is the **live configuration** of one Fedora machine: bash, tmux, Neovim, kitty, Zed,
a local Qwen model and pi (pi.dev). `install.sh` symlinks the files into `$HOME`, so **an edit
here changes the running setup immediately**.

## Ground rules

- **Stage, do not commit or push** (`git add`): the owner reviews every change.
- **Edit the repo file, not the installed path** (`~/.bashrc`, `~/.tmux.conf`, `~/.config/nvim`,
  `~/.config/kitty`, `~/.config/zed`, `~/.pi/agent/*.json` are symlinks to this repo).
- **Installers must not write into the configs.** Use their "no modify" flag
  (`rustup-init --no-modify-path`). Environment setup goes into `bashrc` behind a file test, or
  into `~/.bashrc.d/` (machine-local, not in the repo).
- **Test away from the real session** (see Testing) and clean up afterwards.
- **A user-visible change updates its doc** in the same change: `docs/<tool>.md`, and the cheat
  sheet in `README.md` for keys and commands.
- The owner's choices (models in `pi/orchestra.json`, colors, keys) change only when asked.
- Ideas go into [IDEAS.md](IDEAS.md). Build one only when asked, then mark it done there.

## Layout

| Path | What | Installed as |
|---|---|---|
| `bashrc` | prompt, history, `t`/`dev`, readline | `~/.bashrc` |
| `tmux.conf` | prefix `Ctrl+/`, extended keys for pi, passthrough for images | `~/.tmux.conf` |
| `nvim/` | Neovim 0.12, plugins via `vim.pack` (lockfile `nvim-pack-lock.json`); `nvim/scripts/` has helper commands (`pi-latex`) | `~/.config/nvim`, `~/.local/bin/` |
| `kitty/` | looks like Ptyxis; Nerd Font fetched by `scripts/install-nerd-font.sh`; Shift+Enter mapping | `~/.config/kitty` |
| `pi/` | pi package: `extensions/` (orchestra, slow-commands, terminal-keys, tps), `skills/`, `prompts/`, `agents/`, `scripts/`, `tests/` | listed in `pi/settings.json` |
| `pi/{settings,keybindings,orchestra,models}.json` | pi configuration. `models.json` adds the providers `anthropic-api`, `qwen-local` and `deepinfra` (managed by `pi/scripts/deepinfra-models.mjs`); keys live only in `~/.pi/agent/auth.json` | `~/.pi/agent/` |
| `zed/` | `settings.json`, `keymap.json`, personal `AGENTS.md`, `install-zed.sh`, `pi-only-skills`; the pi skills are linked into `~/.agents/skills/` | `~/.config/zed/` |
| `qwen/` | local Qwen on llama.cpp: server, downloader, LAN sharing. Weights and TLS keys live in `~/Shop/qwen` (`QWEN_HOME`) | `~/.local/bin` |
| `install.sh`, `bootstrap.sh` | everything on a fresh Fedora; `install.sh --links` = only the symlinks (backups in `~/.config-backup/<ts>/`), idempotent | - |
| `docs/` | for the owner: `getting-started.md`, then one document per tool (pi has three: `pi.md`, `rpi.md`, `pi-models.md`) | - |

## Writing for the models

Skills, stage cards and role prompts run on Claude 5.6 (orchestrator, researcher, reviewers) and
on the local Qwen (most other roles, see `pi/orchestra.json`).

- Say what to achieve, which facts the model cannot know (script usage, paths, formats the
  extension parses, non-obvious failure modes) and what "done" means. Leave the method to the model.
- Give the reason for a rule instead of more emphasis. Write full sentences: clipped notes make the
  model's own writing harder to read.
- One home per rule; link to it. Planning rules live in `rpi-plan/SKILL.md`, orthogonality in
  `parallel-orchestration/SKILL.md`, probing in `mikado-probe/SKILL.md`.
- Keep numbered steps and checklists for roles that run on the local model, and for fragile sequences.
- Do not ask for reasoning in the output (Claude 5.6 can refuse it). Control depth with the thinking level.
- Add a rule only for a behavior you have seen, and test it with `/skill:harness-eval` if it is costly.

**A skill has two files.** `SKILL.md` is for the agent and loaded on every use: at most 4 KB
(`rpi-flow` 9 KB), description at most 300 characters starting with `Use when`, quoted if it contains
`: `. `README.md` is for the owner and never loaded: what it does, why, a Mermaid diagram, background.

- A new skill also needs a row in the README's "pi skills, explained", in `docs/pi.md` "Skills" and in
  `docs/zed.md`. If it needs pi's own tools, list it in `zed/pi-only-skills`.
- Name = folder name (lowercase, hyphens). Scripts live in `scripts/` with a bash test in
  `pi/tests/*.test.sh`; every `references/*.md` is linked from `SKILL.md`; other skills are `../<name>/`.
- A new role needs `pi/agents/<role>.md`, a row in the roles table of `docs/pi.md` and an entry in
  `pi/orchestra.json`.

## The RPI flow is described in several places

The code is the truth. Change it in this order:

1. `pi/extensions/orchestra/rpi.ts` (`STAGES`, `EDGES`, guards, `SIZE_BUDGETS`, `RPI_TOOLS`);
2. the stage cards in `pi/skills/rpi-flow/references/stages.md` (found by their `## <stage>`
   heading, so add no other `## ` headings);
3. the diagram and tables in `pi/skills/rpi-flow/SKILL.md` and the size table in `docs/rpi.md`;
4. the role prompts and standalone `rpi-*` skills it affects, with the diagrams in their READMEs;
5. `node pi/scripts/check-sync.mjs --fix` (copies the diagram into `docs/rpi.md`) must print "all in sync".

Diagrams: `flowchart TD` (LR gets too wide for a terminal), quoted labels, checked with
`node pi/skills/data-flow-analysis/scripts/check-mermaid.mjs <file>`.

## Testing

| Part | How |
|---|---|
| pi package | `node pi/scripts/check-sync.mjs` and `pi/tests/run.sh` (mock `ExtensionAPI`, scratch git repos, no model calls). Add a test for every new rail or guard |
| extension types | a scratch `tsconfig.json` with `paths` → `~/.pi/agent/install/releases/<version>/node_modules/*`, `moduleResolution: bundler`, `allowImportingTsExtensions` |
| real pi behavior | `PI_CODING_AGENT_DIR=<scratch>` with a scratch `settings.json` (`packages` → the repo), `pi --no-session`, cheapest model, isolated tmux server |
| `qwen/`, `zed/` | `pi/tests/qwen.test.sh` (fake Hugging Face; never download real weights), `pi/tests/zed.test.sh` (never open Zed windows on the owner's desktop) |
| bash | `bash -n bashrc`; interactive: `bash --rcfile bashrc -i` |
| tmux | `tmux -L test -f tmux.conf new-session -d`, then `show -gv <option>`; never the default server |
| nvim | `nvim --headless -u nvim/init.lua ...`; plugin installs change the lockfile (intended, review it) |
| kitty | `kitty +runpy` with `kitty.config.load_config("kitty/kitty.conf")` |
| install scripts | `HOME=$(mktemp -d)`; `bootstrap.sh -n`, or stubbed `sudo`/`dnf`/`pi` on `PATH` |

Real model calls cost money: keep them few and tiny, and say when you made one.

## Conventions

- Docs are for the owner: how to use it first, reference after; short sentences, tables for keys and options.
- Shell: `set -euo pipefail`, `bash -n` clean, idempotent installers, `sudo` only for `dnf`.
- pi package: no new runtime dependencies (only what pi ships: `@earendil-works/*`, `typebox`);
  state that must survive a restart goes on disk.
- Prefer each program's own conventions. Explain a needed workaround in a comment next to it.
