# tmux

Config: [`tmux.conf`](../tmux.conf) → `~/.tmux.conf` (tmux 3.5+, tested on 3.8).

tmux keeps terminals running inside a background **server**. You can close the
terminal window and come back later with everything still running (nvim, pi,
builds...).

```
server
 └─ session   "config"            one per project   (t / dev create them)
     ├─ window 1  "nvim"           like browser tabs  (shown in the status bar)
     │   ├─ pane 1  nvim           splits inside a window
     │   └─ pane 2  pi
     └─ window 2  "config"
```

## The prefix: `Ctrl+/`

Almost every tmux key is pressed **after the prefix**: press `Ctrl+/`, let go,
then press the key. In this document `prefix c` means `Ctrl+/` then `c`.

- The session name (top left) turns **red** and a `PREFIX` badge appears while tmux
  waits for the key.
- Press `Ctrl+/` **twice** to send a real `Ctrl+/` to the program in the pane
  (e.g. undo in bash, or telescope's help in nvim).
- `prefix ?` lists every key binding (`q` to close).

## Starting and attaching

| Command | What it does |
|---|---|
| `t` | Attach to the session named after the current folder (create it if needed) |
| `t name` | Attach to / create session `name` (Tab completes existing session names) |
| `dev [dir]` | Project workspace: nvim on the left, pi on the right (60/40). Reattaches if it exists |
| `tmux ls` | List sessions |
| `tmux kill-session -t name` | Close a session |
| `tmux kill-server` | Close **everything** (needed after changing `extended-keys` settings) |

`t` and `dev` are defined in the [bashrc](bash.md#tmux-helpers). They also work
inside tmux, where they switch to the session instead of nesting tmux.

## Status bar (top)

```
 config   1 nvim  2 config                      PREFIX COPY ZOOM  Wed 02 Dec  14:30
 ^^^^^^   ^^^^^^  ^^^^^^^^                      ^^^^^^^^^^^^^^^^  ^^^^^^^^^^  ^^^^^
 session  current other window                  state badges      date        time
```

- **Session badge** color: green = normal, red = prefix pressed, yellow = copy mode.
- **Window names** are automatic: the folder name while a shell is idle,
  otherwise the running program (`nvim`, `pi`, `make`...). Rename with `prefix ,`.
- `[Z]` after a window name means a pane in it is zoomed.
- A window name turns **red** when a program in a background window rings the
  terminal bell. Handy for long jobs: `make; printf '\a'`.
- The bar sits at the top so it does not stack with nvim's statusline at the bottom.
- Colors are kanagawa-dragon, the same palette as the nvim colorscheme.

## Keys

★ = custom (added by this config), the rest are tmux defaults.

### Sessions

| Keys | Action |
|---|---|
| `prefix s` | Pick a session from a list (with preview), `Enter` to switch |
| `prefix Tab` | Fuzzy-find any window or session by typing part of its name (tmux 3.8) |
| `prefix w` | Pick a window from a tree of all sessions |
| `prefix (` / `prefix )` | Previous / next session |
| `prefix $` | Rename session |
| `prefix d` | **Detach**: leave tmux, everything keeps running (`t` to come back) |

### Windows (tabs)

| Keys | Action |
|---|---|
| `prefix c` ★ | New window, in the current pane's folder |
| `prefix 1` … `prefix 9` | Go to window N |
| `prefix n` / `prefix p` | Next / previous window |
| `prefix ,` | Rename window |
| `prefix <` / `prefix >` ★ | Move window left / right (repeatable: keep pressing `<` or `>`) |
| `prefix &` | Close window (asks first) |
| `prefix f` | Search text in all windows |

Windows are renumbered automatically when one is closed, and start at 1.

### Panes (splits)

| Keys | Action |
|---|---|
| `prefix \|` or `prefix \` ★ | Split left \| right (new pane opens in the same folder) |
| `prefix -` ★ | Split top / bottom (same folder) |
| `prefix h` `j` `k` `l` ★ | Move to the pane left / down / up / right |
| `prefix` + arrow keys | Same, with arrows |
| `prefix H` `J` `K` `L` ★ | Resize by 5 cells (repeatable: `prefix H H H`) |
| `prefix z` | **Zoom**: toggle full-window for the current pane |
| `prefix x` | Close pane (asks first). Or just `exit` / `Ctrl+D` in the shell |
| `prefix q` | Show pane numbers (press a number to jump to that pane) |
| `prefix o` / `prefix ;` | Next pane / previously active pane |
| `prefix {` / `prefix }` | Swap pane with the previous / next one |
| `prefix Space` | Cycle through preset layouts |
| `prefix !` | Move the pane into its own window |
| `prefix *` | New **floating** pane (tmux 3.8). `prefix g` + `1`-`4` / arrows moves it |

The active pane is outlined in blue. With the mouse you can click a pane to focus
it and drag borders to resize.

### Copy mode (scroll, search, copy)

Copy mode freezes the pane so you can scroll back and copy text with vim keys.
Copied text goes to the desktop clipboard (via `wl-copy`).

| Keys | Action |
|---|---|
| `prefix [` | Enter copy mode (or scroll up with the mouse wheel / `prefix PageUp`) |
| `h` `j` `k` `l`, `w` `b`, `0` `$` | Move like in vim |
| `Ctrl+U` / `Ctrl+D` | Half page up / down |
| `g` / `G` | Top of history / bottom |
| `[` / `]` ★ | Jump to the previous / next **shell prompt** (find the start of a command's output) |
| `/` / `?` | Search down / up; then `n` / `N` for next / previous match |
| `v` ★ | Start selection (`V` selects whole lines) |
| `Ctrl+V` | Toggle block (rectangle) selection |
| `y` ★ | Copy selection to the clipboard and exit |
| `Esc` | Clear the selection (stay in copy mode) |
| `q` | Exit copy mode |
| `prefix ]` | Paste the last copied text into the pane |

**Mouse:** drag to select, which copies when you release. Double-click copies a
word and triple-click copies a line. Hold `Shift` while dragging to use the
terminal's own selection instead of tmux's.

### Other

| Keys | Action |
|---|---|
| `prefix r` ★ | Reload `~/.tmux.conf` |
| `prefix :` | tmux command prompt (e.g. `:setw synchronize-panes` to type in all panes at once) |
| `prefix ~` | Show previous tmux messages |
| `prefix t` | Big clock (any key to exit) |
| `prefix ?` | List all key bindings |

## Using pi inside tmux

pi needs to tell `Enter`, `Shift+Enter` and `Alt+Enter` apart, which tmux does not
do by default. This also lets nvim draw images through tmux ([kitty.md](kitty.md#images-and-mermaid-in-nvim)). This config turns on `extended-keys` (CSI-u format), following the
pi docs. Check that it works:

| In pi | Should |
|---|---|
| `Enter` | Send the message |
| `Shift+Enter` (kitty) or `\` then `Enter` (any terminal) | Insert a new line |
| `Alt+Enter` | Queue a follow-up message while pi is working |
| `Esc` `Esc` | Stop the current task: the first `Esc` leaves INSERT mode (pi-vim), the second interrupts. It reacts instantly because `escape-time` is 10 ms |
| `Ctrl+G` | Edit the message in nvim (uses `$VISUAL` from the bashrc) |

`Ctrl+H/J/K/L` move the cursor in pi's editor; tmux does not bind them. All pi keys,
subagents and the `/rpi` flow: [pi.md](pi.md).

If `Shift+Enter` sends the message instead, restart the tmux server
(`tmux kill-server`, which closes all sessions). Extended-key settings only
apply to a new server. In Ptyxis / GNOME Terminal, Shift+Enter can never work:
the terminal sends the same byte for Shift+Enter and Enter, so tmux can't tell
them apart either ([details](pi.md#terminals-kitty-vs-the-fedora-terminal-ptyxis)).

Other things set up for pi and nvim:

- `focus-events on`: when you switch back to an nvim pane, it reloads files pi has changed.
- True color, curly underlines (nvim diagnostics) and clickable links work through tmux.
- `history-limit 50000`: long pi or build output stays scrollable in copy mode.

## Typical workflow

```bash
cd ~/Projects/myapp
dev                 # nvim left, pi right
# prefix l / prefix h     jump between nvim and pi
# prefix z                zoom the pane you are reading
# prefix c                new window for builds/tests, prefix 1 to go back
# prefix d                detach and go home; tomorrow: `dev` in the same folder
```

## Changing things

- **Colors:** edit the `%hidden` palette at the top of section 8 in `tmux.conf`, then `prefix r`.
- **Status bar at the bottom:** `set -g status-position bottom`.
- **Different prefix**, e.g. `Ctrl+Space`: change `prefix`/`prefix2` and the `send-prefix` binding.
- Some changes (e.g. `extended-keys`, `default-terminal`) need `tmux kill-server`.
