# config

My Linux (Fedora) setup for coding in the terminal: **bash + tmux + Neovim + [pi](https://pi.dev)**.

| File | Installed as | Docs |
|---|---|---|
| [`bashrc`](bashrc) | `~/.bashrc` | [docs/bash.md](docs/bash.md): prompt, history, keys, aliases, `t` / `dev` |
| [`tmux.conf`](tmux.conf) | `~/.tmux.conf` | [docs/tmux.md](docs/tmux.md): sessions, windows, panes, copy mode, pi in tmux |
| [`nvim/`](nvim) | `~/.config/nvim` | [docs/nvim.md](docs/nvim.md): every keymap, plugins, LSP, maintenance |
| [`kitty/`](kitty) | `~/.config/kitty` | [docs/kitty.md](docs/kitty.md): look of the Fedora terminal, images, Mermaid in nvim |
| [`pi/`](pi) | `~/.pi/agent/{settings,keybindings,orchestra}.json`; the package loads from the repo | [docs/pi.md](docs/pi.md): vim keys, subagents, skills, `/rpi` flow, Ralph |
| [`install.sh`](install.sh) | | Puts the files above in place (with backups) |

bash, tmux and nvim share the same **kanagawa-dragon** colors; kitty ships two themes:
the Ptyxis palette (default, looks like the Fedora terminal) and kanagawa-dragon.

`pi/` contains:
- **orchestra** extension: parallel subagents with their own model and thinking level, questions that climb up to you, enforced file ownership for parallel work, the `/rpi` research → plan → implement flow (human-reviewed or fully automated overnight), and Ralph loops;
- **skills**: `rpi-research`, `rpi-plan`, `rpi-implement`, `rpi-flow`, `parallel-orchestration`, `data-flow-analysis`, `ralph-loop`;
- vim-style prompt editing ([pi-vim](https://github.com/lajarre/pi-vim)) plus Ctrl+h/j/k/l cursor movement (the **terminal-keys** extension makes Ctrl+H/J work in the Fedora terminal too);
- subagent models: Opus for research review and planning, DeepSeek Flash for scouting and implementation.

## Install

```bash
sudo dnf install neovim tmux kitty git gcc make ripgrep fd-find tree-sitter-cli nodejs wl-clipboard
git clone git@github.com:uguryagmur/config.git ~/Shop/config && cd ~/Shop/config
./install.sh          # symlinks: edit files in the repo, changes apply immediately
./install.sh --copy   # or: copy the files instead
```

pi itself: `curl -fsSL https://pi.dev/install.sh | sh` (before `./install.sh`, which then installs
the pi packages). Keep the repo at `~/Shop/config`: pi loads its package from there.

With symlinks the repo **is** the config: edit a file here (or in nvim via `~/.config/nvim`) and
it applies on the next start or reload. Changes the tools save themselves also land here: the
nvim plugin lockfile, pi's default model, `/orchestra` choices. `git status` shows them.

Existing files are moved to `~/.config-backup/<date-time>/` first. Icons need a
[Nerd Font](https://www.nerdfonts.com/) (the *Symbols Nerd Font* is enough). On the
first start, nvim installs its plugins, treesitter parsers and language servers
by itself.

## Daily workflow

```bash
cd ~/Projects/myapp
dev        # tmux session "myapp": nvim on the left, pi on the right
```

- `Ctrl+/` then `h` / `l` moves between nvim and pi. `Ctrl+/` then `z` zooms a pane.
- pi edits files; nvim reloads them when you come back to it.
- `Ctrl+/` then `d` detaches. Everything keeps running, and `dev` (or `t`) in that
  folder brings it back.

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
| `gcc` | Comment line | `saiw"` / `sd"` | Add / delete surround |
| `C-h/j/k/l` | Move between splits | `Space w` / `Space q` | Save / quit |

→ [all nvim keys](docs/nvim.md)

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
| `Esc` / `i` `a` `o` | NORMAL mode / back to INSERT (vim motions, operators, `u`, `.` in NORMAL) |
| `Ctrl+H/J/K/L` | Move the cursor (also in INSERT) |
| `\`+`Enter` (or `Shift+Enter` in kitty) | New line (`Enter` sends) |
| `Esc` `Esc` | Stop the agent |
| `Ctrl+G` | Edit the prompt in nvim |
| `/rpi <task>`, `/rpi auto <task>` | Research → plan → implement flow, human-reviewed or overnight |
| `/orchestra` | Model + thinking level per subagent role |
| `/skill:rpi-research` `rpi-plan` `rpi-implement` | Each step on its own |
| `/skill:data-flow-analysis`, `/skill:ralph-loop`, `/skill:parallel-orchestration` | The other skills |

→ [all pi details](docs/pi.md)

### nvim: images and Mermaid (kitty only)

| Keys | Action |
|---|---|
| markdown with `![..](x.png)` or ```` ```mermaid ```` | drawn inline in the buffer |
| `Space m i` | Image under the cursor in a float |
| `Space m I` | Picker with every image in the project |
| `$x^2$`, `$$...$$`, ```` ```math ```` | LaTeX formulas rendered as Unicode maths (also in pi) |

Mermaid needs `npm install -g --prefix ~/.local @mermaid-js/mermaid-cli` once.
→ [kitty, images, terminals](docs/kitty.md)
