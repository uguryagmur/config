# Zed

[Zed](https://zed.dev) is a graphical editor with a built-in AI agent. It is set up next to nvim and pi, with the same
colors, the same Space keys and **the same skills**, so you can use whichever you like.
Config: [`zed/`](../zed), links into `~/.config/zed/` and `~/.agents/skills/`.

## Start here

```bash
qwen4-serve            # in another terminal: the local model for the agent
zed ~/Projects/myapp   # or `zed .`
```

1. **Find your way:** `Space f f` opens a file, `Space e` shows the folders, `Space t` a terminal. Press `Space` and
   wait to see the other keys. Editing works like vim: `i` types, `Esc` goes back.
2. **Open the agent:** `Space a a`, and pick the llama.cpp model once (Zed remembers it). For Claude, add an API key
   in the agent settings ([Models](#models)).
3. **Choose a profile** with `Space a p`: `scout` only looks, `implementer` may edit.
4. **Ask**, for example *"Explain how the config is loaded"* or *"Rename this option and update its callers"*.
   Type `/` to use a skill. Zed asks before it runs commands that change something.
5. **Review:** the changes appear in the editor. `] h` jumps between them, `Space a k` keeps all, `Space a x`
   rejects all, `Space a r` reviews the whole branch.
6. **For long work** (`/rpi`, Ralph) use pi: open a new thread with **pi-acp**, or run `pi` in Zed's terminal.

## Keys (Vim mode, leader = Space)

| Keys | Action |
|---|---|
| `Space f f` / `Space f s` | find file / project symbols |
| `Space e` / `Space t` / `Space g t` | project panel / terminal panel / git panel |
| `Space g d` | git diff |
| `Space w` | save |
| `Space m p` | markdown preview to the side |
| `Space r r` / `Space r l` | run a task / run the last task again |
| `Space c a` / `Space c r` / `Space c f` | code action / rename / format |
| `] h` / `[ h` | next / previous changed hunk |
| `Space a a` / `Space a n` | focus the Agent Panel / new thread |
| `Space a s` / `Space a p` | manage skills / manage profiles |
| `Space a r` | review the branch diff (a whole `/rpi` run) |
| `Space a k` / `Space a x` | keep all / reject all agent edits |
| `Ctrl+h/j/k/l` | move between panes |
| `Ctrl+,` | settings UI; `zed: open settings file` for the JSON |

All Zed keys: command palette (`Ctrl+Shift+P`), `zed: open default keymap`.

## Two ways to use an agent in Zed

| | **Zed Agent** (native) | **pi inside Zed** (`pi-acp`) |
|---|---|---|
| Start | Agent Panel → new thread (`Space a n`) | Agent Panel → new thread → **pi-acp** (needs node 22+ and `pi`; added by `settings.json`) |
| Models | Zed's providers: local Qwen via `llama.cpp` (configured), Anthropic API key, ... | pi's: `pi/orchestra.json`, `/model`, `/orchestra` |
| Skills | the shared skills (table below) | all pi skills, including `rpi-flow`, `ralph-loop`, `idea-discovery`, `harness-eval` |
| Subagents | `spawn_agent` tool (model: `agent.subagent_model`) | the orchestra extension: roles, models per role, file ownership |
| `/rpi`, Ralph, `/orchestra` | no | yes; pi's own dialogs (`rpi_gate`) may not render in an editor thread: use `/rpi auto`, or run `pi` in a **Terminal Thread** (Agent Panel → new terminal thread) for the full TUI |
| Edits | reviewed in Zed (keep / reject per hunk) | shown by `pi-acp` as diffs |
| Instructions | `~/.config/zed/AGENTS.md` + the project's `AGENTS.md` / `.rules` | pi reads the project's `AGENTS.md` itself |
| Permissions | Tool Permissions + OS sandbox (below) | the main session has none: it runs commands as you (see [docs/pi.md](pi.md)) |

Rule of thumb: the Zed Agent for quick questions and edits next to the code; pi (inside Zed or in kitty) for the
long flows: [`/rpi`](rpi.md), discovery, Ralph.

## pi concept → Zed

| In pi | In Zed |
|---|---|
| `pi/skills/*` (loaded by `/skill:name` or by the model) | `~/.agents/skills/*` (the same folders): the agent sees name + description and loads one on demand; type `/` or `@skill` to load one yourself; manage with `agent: manage skills` (`Space a s`) |
| `AGENTS.md` of a project | read by Zed too (first match of `.rules`, `.cursorrules`, ..., `AGENTS.md`, `CLAUDE.md`) |
| (pi has no personal file) | `~/.config/zed/AGENTS.md` = [`zed/AGENTS.md`](../zed/AGENTS.md) |
| roles `pi/agents/*.md` (tools per role) | **profiles** in `settings.json` (`Space a p` to switch / edit): `scout`, `researcher`, `implementer`, `thinker`; the table below maps the roles |
| model per role (`pi/orchestra.json`) | every profile has the local Qwen as `default_model`, `agent.subagent_model` is the local Qwen for `spawn_agent`; other models: the model selector of the thread (Zed has one subagent model, not one per role) |
| the local model `qwen-local` | provider `llama.cpp` (`language_models`, URL `http://127.0.0.1:8080`, context 49 152) |
| `subagent` with `owns` | `spawn_agent` (no `owns`: the brief must say which files a subagent may change) |
| `rpi_*` tools, `/rpi`, `ralph_loop`, `/orchestra` | pi only (use the pi agent in Zed); in the Zed Agent use `rpi-research` → `rpi-plan` → `rpi-implement` |
| compaction (`contextCompactPercent`, `compaction.modelOverrides`) | `agent.auto_compact` (threshold 70 % for the 49k window); `/compact` |
| nvim which-key (`<leader>` hints) | `which_key` setting: after `Space` the possible keys show up |
| nvim `:RpiReview`, `<leader>gk` / `gx` (keep / reject hunk) | `agent: review branch diff` (`Space a r`), `agent: keep all` / `reject all` (`Space a k` / `Space a x`), per-hunk buttons in the review |
| MCP servers (none configured) | `context_servers` in `settings.json`; see Zed's MCP docs |

Which pi role is which profile:

| Profile | Tools | pi roles |
|---|---|---|
| `scout` | read, search, shell | `scout`, `reviewer` |
| `researcher` | + write documents | `rpi-researcher`, `rpi-planner`, `rpi-*-reviewer`, `data-flow-tracer`, `gatherer`, `experiment-auditor` |
| `implementer` | + edit, move, delete | `rpi-implementer`, `worker`, `mikado-prober`, `ralph`, `experimenter` |
| `thinker` | read + write documents, no shell | `strategist`, `red-team`, `ideator-*`, `screener` |

## Languages

Same servers as in nvim: **C/C++** clangd (same flags, but at most 8 threads so that indexing does not slow the editor down; never formatted on save, format with `Space c f`), **Python** basedpyright for types and ruff for lint, formatting and import sorting (format on save), **Rust** rust-analyzer with rustfmt on save, **Lua** the `lua` extension (lua-language-server). Zed downloads the servers itself. Not copied: nvim's markdown rendering of formulas and Mermaid images (use `Space m p` for Zed's preview).

## Skills

| Skill | Zed Agent | Notes |
|---|---|---|
| `characterization-tests`, `cpp-verify`, `data-flow-analysis`, `debug`, `large-scale-change`, `mikado-probe`, `project-context`, `repo-map`, `rpi-analyze`, `rpi-research`, `rpi-plan`, `rpi-implement`, `learn-mode` | yes | scripts are in `~/.agents/skills/<name>/scripts/` |
| `parallel-orchestration`, `review-diff` | yes, with a caveat | use subagents: in Zed that is `spawn_agent`, without ownership checks; it runs on the local Qwen, so reviews are weaker than in pi |
| `rpi-flow`, `ralph-loop`, `idea-discovery`, `harness-eval` | no (`zed/pi-only-skills`) | need `rpi_*`, `ralph_loop`, the role agents or `/rpi` run directories: use pi (inside Zed via `pi-acp`, or in a terminal). `ralph.sh` also runs from any terminal |

Zed asks before the agent loads a skill you installed (Tool Permissions, tool `skill`); a skill you type
with `/name` does not ask again. The agent cannot edit a `SKILL.md`: change skills in the repo. Zed
reloads them live. The 50 KB catalog limit is far away (our descriptions are at most 300 characters).
Project-local skills (`<project>/.agents/skills/`) load only in trusted worktrees.

## Models

- **Local Qwen:** start `qwen4-serve` (see [qwen.md](qwen.md)), open a new thread and pick the llama.cpp model
  once; Zed saves it as `agent.default_model`. Zed finds the model on its own; `context_window` is set to
  one slot (49 152 tokens) because the server reports the total of both slots.
- **Subagents and profiles:** `agent.subagent_model` and the `default_model` of the four profiles name the provider `llama.cpp` and the model `qwen4-35b-a3b` (the server's alias). Zed's own id for the provider is not documented; if it differs, subagents fall back to the thread's model, and picking the model once in the panel always works. Pi's roles on Sonnet (reviewers) are not copied.
- **Anthropic / others:** add an API key in Agent Settings (`agent: open settings`, kept in the system
  keychain, not in `settings.json`). The subscription (OAuth) route of pi is not available to the Zed
  Agent; use the Claude agent from the ACP registry (`zed: acp registry`) for it. Pi's reviewer roles on
  Sonnet have no equivalent until you add a key: pick Sonnet in the `researcher` profile if you want it.

## Permissions and the sandbox

- `tool_permissions` in `settings.json`: read-only commands (`git status/diff/log`, `ls`, `rg`, the repo's
  check scripts, `cmake`/`ctest`/`ninja`, `cargo build/test`) run without asking; `git commit/push/reset/...`
  and `sudo` always ask; `rm -rf /` or `~` and `curl ... | sh` are denied. Everything else asks.
- Zed's **OS sandbox** (bubblewrap, installed by `install.sh`) restricts the agent's `terminal` and `fetch`
  tools: writes only inside the project, no network except the hosts in `agent.sandbox_permissions`
  (GitHub, crates.io). pi's subagents have [their own](pi.md#the-sandbox). It does not cover
  Zed itself, language servers, your terminal, or external agents such as `pi-acp`.
- `pi-acp` runs pi as you; only its subagents are sandboxed: the pi rules in [pi.md](pi.md) apply.

## Install

```bash
./install.sh            # whole machine, includes Zed (asks first)
install-zed             # only Zed (after ./install.sh --links); --update = latest release
```

`install-zed` runs Zed's own installer, `curl -f https://zed.dev/install.sh | sh` (release tarball into
`~/.local/zed.app`, command `~/.local/bin/zed`, a desktop entry; no root, no change to your shell files).
`ZED_CHANNEL=preview` or `ZED_VERSION=...` are passed through. `./install.sh --links` then links the config.

## What is configured

| Repo file | Installed as | What |
|---|---|---|
| [`zed/settings.json`](../zed/settings.json) | `~/.config/zed/settings.json` | theme **Kanagawa Dragon** (extension auto-installed), the kitty Nerd Font, Vim mode with which-key hints, relative line numbers, language servers (clangd with the nvim flags; Python: basedpyright + ruff; Rust; Lua), format on save for Python (ruff) and Rust but not C/C++, telemetry off, the local Qwen model for threads, profiles and subagents, agent profiles, tool permissions, sandbox hosts, the pi agent |
| [`zed/keymap.json`](../zed/keymap.json) | `~/.config/zed/keymap.json` | Space-leader keys like nvim, `Ctrl+h/j/k/l` between panes |
| [`zed/AGENTS.md`](../zed/AGENTS.md) | `~/.config/zed/AGENTS.md` | personal instructions for the Zed Agent (always on): how pi concepts map to Zed, working rules |
| [`pi/skills/<name>/`](../pi/skills) | `~/.agents/skills/<name>` | the **same skills as pi**, one link per skill (Zed's skills folder is flat) |
| [`zed/pi-only-skills`](../zed/pi-only-skills) | (read by `install.sh`) | skills that need pi's own tools and are therefore not linked |
| [`zed/install-zed.sh`](../zed/install-zed.sh) | `~/.local/bin/install-zed` | the installer wrapper |

On the very first start Zed installs the theme extension while it already loads the settings, so the log shows
`theme not found: Kanagawa Dragon` once; the theme applies when the extension is in (restart Zed if it stays default).

Zed rewrites `settings.json` when you change something in its settings UI. Because the file is a link,
the change lands in the repo: `git diff` shows it, commit it or `git checkout` it (same as pi's settings).
The files are JSON **with comments**, which Zed accepts.

## Maintenance

- After editing `zed/*` nothing to reload: Zed watches its files. Skills: edit in `pi/skills/` (live reload).
- New skill: it appears in Zed after `./install.sh --links` (one link per skill), unless listed in
  `zed/pi-only-skills`. Keep `SKILL.md` valid for both: lowercase-hyphen name equal to the folder, description
  at most 1024 characters (check-sync enforces 300).
- Update Zed: `install-zed --update`. Checks: `pi/tests/zed.test.sh` (settings parse, every keymap action exists
  in the installed Zed, skills valid for Zed and linked, the installer wrapper) and `check-sync`.
- Not verified without a window: the visual result and the `llama.cpp` default model id: pick the model once in
  the panel. If `pi-acp` does not start from a desktop launch, `pi` and `node` must be on the PATH that Zed sees:
  start Zed from a terminal (`zed .`).
