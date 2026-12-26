# config

My Linux (Fedora) setup for coding in the terminal: **bash + tmux + Neovim + [pi](https://pi.dev)**, with the
[Zed](https://zed.dev) editor as a graphical alternative and a local Qwen model for the bulk AI work.

**New here, or back after a while? Read [docs/getting-started.md](docs/getting-started.md)**: how the tools fit
together, a first session, and which way of working fits which task.

| I want to | Read |
|---|---|
| get through a normal day | [getting-started.md](docs/getting-started.md) |
| split the window, keep things running | [tmux.md](docs/tmux.md) |
| edit code, review changes | [nvim.md](docs/nvim.md) |
| work with the AI agent | [pi.md](docs/pi.md) |
| let it do a bigger change, or work overnight | [rpi.md](docs/rpi.md) |
| choose models, see what they cost | [pi-models.md](docs/pi-models.md) |
| use a graphical editor instead | [zed.md](docs/zed.md) |
| run the local model | [qwen.md](docs/qwen.md) |
| know the shell's prompt, history and aliases | [bash.md](docs/bash.md) |
| change the terminal's font and colors, see images | [kitty.md](docs/kitty.md) |

## What is in the repo

| Path | Installed as |
|---|---|
| [`bashrc`](bashrc), [`tmux.conf`](tmux.conf) | `~/.bashrc`, `~/.tmux.conf` |
| [`nvim/`](nvim), [`kitty/`](kitty) | `~/.config/nvim`, `~/.config/kitty` |
| [`pi/`](pi) | `~/.pi/agent/*.json`; extensions, skills and roles load from the repo |
| [`zed/`](zed) | `~/.config/zed/`; the pi skills are linked into `~/.agents/skills/` |
| [`qwen/`](qwen) | the commands `qwen4-serve`, `qwen4-lan`, `qwen4-models` in `~/.local/bin` |
| [`install.sh`](install.sh), [`bootstrap.sh`](bootstrap.sh) | everything on a fresh Fedora; `install.sh --links` = only the links |

The installed files are links, so **the repo is the live config**: an edit applies at the next start or reload, and
what the tools save themselves (pi's default model, `/orchestra` choices, the nvim plugin lockfile) shows up in
`git status`.

## Fresh Fedora (or after a reinstall)

```bash
sudo dnf install -y git                                   # the only thing it cannot install itself
git clone git@github.com:uguryagmur/config.git ~/Shop/config
~/Shop/config/install.sh                                  # asks once per part; -y = no questions
```

`install.sh` installs everything this setup needs (it hands over to [`bootstrap.sh`](bootstrap.sh), same options): the
dnf packages, Rust, pi, this repo, the config links, the Nerd Font, llama.cpp and Zed. `-n` shows every command first.
The Qwen weights (about 32 GB) are not part of it: `qwen4-serve` fetches them on its first run ([docs/qwen.md](docs/qwen.md)).

| Flag | Effect |
|---|---|
| `-y` | no questions (unattended) |
| `-n` | dry run: print the commands, change nothing |
| `--no-packages` | skip dnf + rustup, only re-apply the rest |
| `--no-extras` | skip the font, llama and the other extras |
| `--copy` | copy the configs instead of symlinking |
| `--with-mermaid` | also install mermaid-cli (~1.1 GB; Mermaid pictures in nvim) |
| `--download-model [QUANT]` | also download the Qwen weights now (default `unsloth`) |
| `--repo URL` | clone from another URL |
| `--force` | try on a non-Fedora system |
| `--links` | (only for `install.sh`) just the config links, nothing else |

It is idempotent: a second run only fills in what is missing.

## Only the config links

```bash
./install.sh --links          # symlinks: edit files in the repo, changes apply immediately
./install.sh --links --copy   # or: copy the files instead
```

`./install.sh` also installs pi itself (<https://pi.dev>); with only `--links`, install pi first:
`curl -fsSL https://pi.dev/install.sh | sh`. Keep the repo at `~/Shop/config`: pi loads its package from there.

Existing files are moved to `~/.config-backup/<date-time>/` first. On the first start nvim installs its plugins and
language servers, and pi installs `pi-vim`. Icons need a Nerd Font, which the installer fetches
([kitty.md](docs/kitty.md#nerd-font)).

**Log in once per machine** (logins never go into the repo):

| Login | How | Used by |
|---|---|---|
| Anthropic subscription | `/login` in pi | normal chats, the researcher and the reviewers |
| Anthropic API key | `pi/scripts/set-api-key.sh anthropic-api` | the `/rpi` orchestrator ([why two](docs/pi-models.md#anthropic-two-logins)) |
| local Qwen | none: start `qwen4-serve` (downloads the weights on its first run) | most subagents |
| DeepInfra (optional) | `pi/scripts/set-api-key.sh deepinfra` | models you pick from it |

## Cheat sheet

### tmux: prefix = `Ctrl+/` (press, release, then the key)

| Keys | Action | Keys | Action |
|---|---|---|---|
| `\|` or `\` / `-` | Split right / below | `h` `j` `k` `l` | Move between panes |
| `H` `J` `K` `L` | Resize pane (repeat) | `z` | Zoom pane |
| `c` | New window | `1`…`9`, `n` / `p` | Go to window |
| `<` / `>` | Move window left / right | `,` | Rename window |
| `[` | Copy mode (`v` select, `y` copy, `q` quit) | `]` | Paste |
| `s` / `Tab` | Switch session / fuzzy switch | `d` | Detach |
| `x` | Close pane | `r` | Reload config |

The session badge (top left) turns red after the prefix and yellow in copy mode.
→ [all tmux keys](docs/tmux.md)

### Neovim: leader = `Space` (press it and wait to see every key)

| Keys | Action | Keys | Action |
|---|---|---|---|
| `Space f f` | Find file | `Space f g` | Grep in project |
| `Space Space` | Open buffers | `Space f r` | Recent files |
| `Space e` | File tree | `Space f c` | Colorscheme picker |
| `gd` / `grr` | Definition / references | `K` | Hover docs |
| `Space c a` | Code action | `Space c r` | Rename symbol |
| `]d` / `[d` | Next / prev diagnostic | `Space c f` | Format |
| `]h` / `[h` | Next / prev git change | `Space g p` | Preview change |
| `Space g l` / `Space g m` | Review last commit / whole run | `Space g v` / `Space g V` | Diffview open / close |
| `Space g k` / `Space g x` | Keep / reject hunk | `Space g D` | Compare vs `HEAD~1` |
| `gcc` | Comment line | `saiw"` / `sd"` | Add / delete surround |
| `Space m i` / `Space m I` | Image under cursor / all images (kitty) | | |
| `C-h/j/k/l` | Move between splits | `Space w` / `Space q` | Save / quit |

→ [all nvim keys](docs/nvim.md) · [images and Mermaid](docs/kitty.md)

### Bash

| Keys / command | Action |
|---|---|
| `Up` / `Down` | History search for what you've typed |
| `Ctrl+R` | Search history |
| `Ctrl+X Ctrl+E` | Edit the command in nvim |
| `Alt+.` | Insert the last argument of the previous command |
| `t [name]` | Attach to / create a tmux session |
| `dev [dir]` | nvim + pi workspace in tmux |
| `mkcd dir` | Make a folder and `cd` into it |
| `ll`, `la`, `..` | Long list, list hidden files, go up |

The prompt shows the folder, git state, venv, a failed exit code, and how long
slow commands took. → [all bash details](docs/bash.md)

### pi

| Keys / command | Action |
|---|---|
| `Esc` / `i` `a` `o` | NORMAL mode / back to INSERT (vim motions in NORMAL) |
| `Enter`; `\`+`Enter` or `Shift+Enter` (kitty) | Send; new line |
| `Enter` / `Alt+Enter` while pi works | Correct it now / queue for later |
| `Esc` `Esc` | Stop the agent |
| `Ctrl+H/J/K/L` | Move the cursor (also in INSERT) |
| `Ctrl+G` | Edit the prompt in nvim |
| `Alt+U`/`Alt+D`, `Alt+Y`/`Alt+E` | Scroll half a page, a line |
| `Alt+P` / `Alt+N`, `Alt+<` / `Alt+>` | Previous / next of your prompts; top / end |
| `Alt+/` | Search the conversation |
| `Ctrl+O` | Expand / collapse tool output and subagent reports |
| `Alt+A` or `/agents` | Read any subagent's report |
| `Alt+M`, `Shift+Tab` | Choose the model, the thinking level |
| `/new`, `/resume`, `/tree` | New session, open an old one, go back to an earlier message |
| `/skill:<name> <request>` | Use a [skill](docs/pi.md#skills) |
| `/rpi <task>`, `/rpi auto <task>`, `/rpi status`, `/rpi cost` | Research → plan → implement: with your review, overnight, where it is, what it cost |
| `/commit [hint]` | Commit the current changes with clean, brief messages (no push) |
| `/cost` | What this session cost, per role, model and subagent call (every request also ends with it; after a change, goals, files and open points follow) |
| `/orchestra`, `/tps` | Model per subagent role; generation speed |

→ [all pi details](docs/pi.md)

## pi skills

What each one is for and how they fit together: [docs/pi.md](docs/pi.md#skills). Planned improvements: [IDEAS.md](IDEAS.md).
