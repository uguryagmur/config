# Bash

Config: [`bashrc`](../bashrc) → `~/.bashrc` (Fedora; bash 5.1+).

Fedora's default `~/.bashrc` plus a prompt, history, completion, aliases and tmux helpers.

**The five things worth learning first:**

| Do | Result |
|---|---|
| `dev` in a project folder | nvim and pi side by side in tmux; the same command brings them back later |
| type `git`, then `Up` | the last commands that start with `git` |
| `Ctrl+R`, then part of a command | search the whole history |
| `Tab` | complete commands, files, branches, options |
| `Ctrl+X` `Ctrl+E` | edit a long command in nvim, save and quit to run it |

## The prompt

```
admin ~/Shop/config [main *+%=] (venv) ✗ 1 took 12s
❯ 
```

| Part | Meaning |
|---|---|
| `admin` (green) | User. Red for root; becomes `admin@host` over SSH |
| `~/Shop/config` (blue) | Current folder; long paths are shortened to the last 4 folders |
| `[main *+%=]` (yellow) | Git branch and state (only inside a repo) |
| `(venv)` (cyan) | Active Python virtualenv or conda environment |
| `✗ 1` (red) | Exit code of the last command, shown only if it failed |
| `took 12s` (magenta) | How long the last command took, shown only if 5 s or more |
| `❯` | Where you type. **Red** if the last command failed. `#` for root |

The command goes on its own line, so it always starts in the same column, however
long the path or branch name is.

**Git marks:**

| Mark | Meaning |
|---|---|
| `*` | Modified files, not staged |
| `+` | Staged changes |
| `%` | Untracked files |
| `$` | Something is stashed |
| `<` / `>` / `<>` | Behind / ahead of / diverged from upstream |
| `=` | Same as upstream |

In a very large repo where the prompt feels slow, run
`git config bash.showDirtyState false` inside that repo.

**Terminal integration is kept.** Fedora's Ptyxis hooks still work: the tab title,
new tabs opening in the same folder, and prompt marks. The prompt marks also let
tmux jump between prompts in copy mode (`[` / `]`).

## Keys (readline)

These work at any bash prompt. Most come from Emacs: `C-` = `Ctrl`, `A-` = `Alt`.

### Moving and editing

| Keys | Action |
|---|---|
| `C-a` / `C-e` | Start / end of line |
| `A-b` / `A-f` (or `C-Left` / `C-Right`) | Back / forward one word |
| `C-w` | Delete the word before the cursor |
| `A-d` | Delete the word after the cursor |
| `C-u` / `C-k` | Delete to start / end of line |
| `C-y` | Paste what you just deleted |
| `C-x C-u` | Undo (`C-/` is the tmux prefix; outside tmux `C-/` works too) |
| `C-x C-e` | **Edit the command in nvim**; save and quit to run it |
| `C-l` | Clear the screen (keeps the current line) |
| `C-c` | Cancel the line / stop the running program |
| `C-d` | Exit the shell (on an empty line) |
| `C-z` then `fg` | Pause a program and get the prompt back / resume it |

### History

| Keys | Action |
|---|---|
| `Up` / `Down` | Previous / next command **that starts with what you've typed** (type `git`, press `Up`; on an empty line Up/Down work as usual) |
| `C-r` | Search history backwards (type part of a command; `C-r` again for older matches; `Enter` runs, `C-e`/arrows edit, `C-g` cancels) |
| `A-.` | Insert the last argument of the previous command (press again for older ones) |
| `!!` | The previous command (`sudo !!`) |
| `!$` | Last argument of the previous command |
| `history` | Show history with date and time (`history \| grep docker`) |

History is saved **after every command**, so a new tmux pane already knows what you
ran in another pane, and nothing is lost if a terminal is killed. It keeps 100,000
commands, removes older copies of a repeated command from the running shell's list (the history file can still
contain repeats), and skips any command typed with a **leading space**,
which is useful for secrets.

### Tab completion

| Keys | Action |
|---|---|
| `Tab` | Complete. Lists all choices on the first press when there are several |

Completion ignores case (`cd doc<Tab>` → `Documents/`) and treats `-` and `_` as
the same. Matches are colored like `ls`, with the part already typed highlighted.
Fedora's `bash-completion` completes options and arguments for git, dnf,
systemctl, tmux and more.

## Shell options

| Option | Effect |
|---|---|
| `autocd` | Type a folder name to `cd` into it: `..`, `~/Shop`, `Documents` |
| `cdspell`, `dirspell` | Fixes small typos in folder names: `cd Dcouments` works |
| `globstar` | `**` matches all subfolders: `ls **/*.cpp`, `grep -n TODO **/*.py` |

## Aliases and functions

| Command | Runs |
|---|---|
| `vim`, `vi` | `nvim` |
| `ll` | `ls -lh` (folders first, human-readable sizes) |
| `la` | `ls -lAh` (also hidden files) |
| `..` / `...` | `cd ..` / `cd ../..` |
| `mkcd dir` | Create `dir` (with parent folders) and `cd` into it |
| `df`, `du`, `free` | With human-readable sizes (`-h`) |
| `diff`, `ip` | With colors |
| `cd -` | (built-in) Go back to the previous folder |

From Fedora: `ls` and `grep` with colors, `l.` = list hidden files.

### tmux helpers

| Command | What it does |
|---|---|
| `t` | Attach to the tmux session named after the current folder, creating it if needed |
| `t name` | Attach to / create session `name`. `Tab` completes existing session names |
| `dev` | Open a **coding workspace** for the current folder: a tmux session with nvim on the left (60%) and pi on the right (40%). If the session already exists, it reattaches |
| `dev ~/Projects/app` | Same for another folder |

Both work inside tmux too, where they switch to the session. Session names use
the folder name; `.` and `:` become `_` because tmux doesn't allow them.

## Environment

| Variable | Value | Effect |
|---|---|---|
| `EDITOR`, `VISUAL` | `nvim` | Used by git commit messages, `C-x C-e`, `crontab -e`, and pi's `Ctrl+G` |
| `MANPAGER` | `nvim +Man!` | `man ls` opens in nvim: colors, `gO` outline, `K` opens the page of the word under the cursor, `/` search, `q` quit |
| `PATH` | `~/.local/bin:~/bin:…` | Where `pi` is installed |

## Machine-specific settings

Put anything that should **not** be in this repo (API keys, work-only aliases,
extra `PATH` entries) in a file in `~/.bashrc.d/`. Every file there is run, whatever its name, so keep no backups or
notes in it. For example:

```bash
mkdir -p ~/.bashrc.d
echo 'export SOME_API_KEY=...' > ~/.bashrc.d/secrets.sh
chmod 600 ~/.bashrc.d/secrets.sh
```

These files are loaded automatically. They are loaded before the interactive part
of the bashrc, so they also apply to non-interactive shells.

## Optional extras

- **fzf** (`bootstrap.sh` installs it; by hand: `sudo dnf install fzf`): enabled automatically when present. `C-r`
  then opens a fuzzy history list where `Enter` puts the command on the line (`Enter` again runs it, `Esc` cancels).
  `C-t` inserts a file path, and `A-c` cds into a folder.
- **conda:** to stop conda from adding its own prefix to the prompt (this prompt
  already shows the env), run `conda config --set changeps1 False`.

## Applying changes

After editing the bashrc, open a new terminal or run `source ~/.bashrc`.
