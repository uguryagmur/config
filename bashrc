# ~/.bashrc
# Source of truth: ~/Shop/config/bashrc  -  docs: docs/bash.md
# Machine-specific settings and secrets (API keys, ...) go in ~/.bashrc.d/*.sh,
# which is loaded below but is not part of the repo.

# ── System defaults ──────────────────────────────────────────────────────────
# Fedora: tab completion, ls/grep colors, Ptyxis integration (tab title,
# "open new tab in same folder", prompt marks).
if [ -f /etc/bashrc ]; then
    . /etc/bashrc
fi

# ── Environment (every shell) ────────────────────────────────────────────────
if ! [[ "$PATH" =~ "$HOME/.local/bin:$HOME/bin:" ]]; then
    PATH="$HOME/.local/bin:$HOME/bin:$PATH"
fi
export PATH

# Rust toolchain (rustup; bootstrap.sh installs it with --no-modify-path)
if [ -f "$HOME/.cargo/env" ]; then
    . "$HOME/.cargo/env"
fi

if command -v nvim >/dev/null 2>&1; then
    export EDITOR=nvim
    export VISUAL=nvim
    export MANPAGER='nvim +Man!'      # man pages open in nvim (colors, gO = outline, q = quit)
fi

if [ -d ~/.bashrc.d ]; then
    for rc in ~/.bashrc.d/*; do
        if [ -f "$rc" ]; then
            . "$rc"
        fi
    done
fi
unset rc

# Everything below is only for interactive shells.
[[ $- == *i* ]] || return

# ── History ──────────────────────────────────────────────────────────────────
HISTSIZE=100000
HISTFILESIZE=200000
HISTCONTROL=ignoreboth:erasedups   # no duplicates; a leading space hides a command
HISTIGNORE='clear:exit'
HISTTIMEFORMAT='%F %T  '           # `history` shows when each command ran
shopt -s histappend cmdhist        # (saved after every command, see the prompt below)

# ── Shell behaviour ──────────────────────────────────────────────────────────
shopt -s autocd                    # type a folder name to cd into it
shopt -s cdspell dirspell          # fix small typos in folder names
shopt -s globstar                  # ** matches files in all subfolders
shopt -s checkwinsize

# ── Readline (line editing & completion) ─────────────────────────────────────
bind 'set completion-ignore-case on'      # Tab: case-insensitive
bind 'set completion-map-case on'         # Tab: - and _ are the same
bind 'set show-all-if-ambiguous on'       # Tab: list matches on the first press
bind 'set colored-stats on'               # Tab: color matches like ls
bind 'set colored-completion-prefix on'   # Tab: highlight the part already typed
bind 'set mark-symlinked-directories on'
bind '"\e[A": history-search-backward'    # Up/Down: search history for what is
bind '"\e[B": history-search-forward'     # already typed (empty line = normal)
bind '"\eOA": history-search-backward'
bind '"\eOB": history-search-forward'
bind '"\e[13;2u": accept-line'          # Shift+Enter from kitty (kitty.conf) = Enter

# ── Aliases ──────────────────────────────────────────────────────────────────
# (Fedora already provides: ls/grep with colors, ll, l.)
alias vim=nvim
alias vi=nvim
alias ll='ls -lh --group-directories-first'
alias la='ls -lAh --group-directories-first'
alias ..='cd ..'
alias ...='cd ../..'
alias df='df -h'
alias du='du -h'
alias free='free -h'
alias diff='diff --color=auto'
alias ip='ip -color=auto'

# mkcd DIR: create a folder (and parents) and cd into it
mkcd() { mkdir -p -- "$1" && cd -- "$1"; }

# ── tmux helpers ─────────────────────────────────────────────────────────────
# t [name]: attach to tmux session "name" (default: current folder name),
# creating it if needed. Works from inside tmux too (switches session).
t() {
    local name=${1:-${PWD##*/}}
    name=${name//[.:]/_}           # tmux does not allow . or : in session names
    [[ -n $name ]] || name=root
    if [[ -n $TMUX ]]; then
        tmux has-session -t "=$name" 2>/dev/null || tmux new-session -d -s "$name" -c "$PWD"
        tmux switch-client -t "=$name"
    else
        tmux new-session -A -s "$name" -c "$PWD"
    fi
}
_t_complete() {
    local IFS=$'\n'
    COMPREPLY=($(compgen -W "$(tmux list-sessions -F '#S' 2>/dev/null)" -- "${COMP_WORDS[COMP_CWORD]}"))
}
complete -F _t_complete t

# dev [dir]: coding workspace for a project - a tmux session named after the
# folder with nvim on the left and pi on the right. Reattaches if it exists.
dev() {
    local dir name left right w h
    dir=$(cd -- "${1:-.}" && pwd) || return
    name=${dir##*/}; name=${name//[.:]/_}; [[ -n $name ]] || name=root
    if ! tmux has-session -t "=$name" 2>/dev/null; then
        if [[ -n $TMUX ]]; then          # create it at the real size so the split is 60/40
            w=$(tmux display -p '#{client_width}') h=$(tmux display -p '#{client_height}')
        else
            w=$COLUMNS h=$LINES
        fi
        left=$(tmux new-session -d -s "$name" -c "$dir" -x "${w:-200}" -y "${h:-50}" -P -F '#{pane_id}')
        right=$(tmux split-window -h -l 40% -t "$left" -c "$dir" -P -F '#{pane_id}')
        tmux send-keys -t "$left" 'nvim' Enter
        tmux send-keys -t "$right" 'pi' Enter
        tmux select-pane -t "$left"
    fi
    if [[ -n $TMUX ]]; then
        tmux switch-client -t "=$name"
    else
        tmux attach-session -t "=$name"
    fi
}
complete -d dev

# ── Optional tools (used only if installed) ──────────────────────────────────
# fzf: Ctrl+R fuzzy history, Ctrl+T insert file path, Alt+C cd into folder
if command -v fzf >/dev/null 2>&1; then
    eval "$(fzf --bash 2>/dev/null)"
fi

# ── Prompt ───────────────────────────────────────────────────────────────────
#   admin ~/Shop/config [main *%] (venv) ✗ 1 took 12s
#   ❯
# user (green; red for root, @host over SSH) · folder (blue) · git branch and
# state (yellow) · python venv/conda env (cyan) · exit code of the last command
# if it failed (red) · duration if it took 5s or more (magenta).
# The ❯ turns red when the last command failed.
#
# Git marks: * unstaged  + staged  % untracked  $ stash
#            < behind  > ahead  <> diverged  = up to date with upstream
if [ -f /usr/share/git-core/contrib/completion/git-prompt.sh ]; then
    . /usr/share/git-core/contrib/completion/git-prompt.sh
fi
GIT_PS1_SHOWDIRTYSTATE=1
GIT_PS1_SHOWSTASHSTATE=1
GIT_PS1_SHOWUNTRACKEDFILES=1
GIT_PS1_SHOWUPSTREAM=auto
export VIRTUAL_ENV_DISABLE_PROMPT=1        # the venv name is shown by this prompt
PROMPT_DIRTRIM=4                           # long paths: ~/.../a/b/c/d

# Keep the prompt marks that Fedora's vte.sh adds for Ptyxis; they also let
# tmux jump between prompts in copy mode ([ and ]).
if [[ $PS1 == *'133;'* || -n $TMUX ]]; then
    __prompt_pre='\[\e]133;D;$?\e\\\e]133;A\e\\\]'
    __prompt_post='\[\e]133;B\e\\\]'
fi

__prompt_command() {
    local status=$?
    history -a                             # save history now (shared by tmux panes)

    local reset='\[\e[0m\]' bold='\[\e[1m\]' red='\[\e[31m\]' green='\[\e[32m\]'
    local yellow='\[\e[33m\]' blue='\[\e[34m\]' magenta='\[\e[35m\]' cyan='\[\e[36m\]'
    local line char='❯' color=$green

    if (( EUID == 0 )); then line="${bold}${red}\u"; char='#'; else line="${bold}${green}\u"; fi
    [[ -n $SSH_CONNECTION ]] && line+='@\h'
    line+="${reset} ${bold}${blue}\w${reset}"

    # Text from git/env goes through variables, so branch names are never executed.
    if declare -F __git_ps1 >/dev/null; then
        __prompt_git=$(__git_ps1 '%s')
    else
        __prompt_git=$(git symbolic-ref --short HEAD 2>/dev/null)
    fi
    [[ -n $__prompt_git ]] && line+=" ${yellow}[\${__prompt_git}]${reset}"

    __prompt_env=${VIRTUAL_ENV:+${VIRTUAL_ENV##*/}}
    __prompt_env=${__prompt_env:-$CONDA_DEFAULT_ENV}
    [[ -n $__prompt_env ]] && line+=" ${cyan}(\${__prompt_env})${reset}"

    if (( status != 0 )); then
        line+=" ${red}✗ ${status}${reset}"
        color=$red
    fi

    if [[ -n $__prompt_start ]]; then
        local s=$(( EPOCHSECONDS - __prompt_start ))
        if (( s >= 3600 )); then line+=" ${magenta}took $((s / 3600))h$((s % 3600 / 60))m${reset}"
        elif (( s >= 60 )); then line+=" ${magenta}took $((s / 60))m$((s % 60))s${reset}"
        elif (( s >= 5 )); then line+=" ${magenta}took ${s}s${reset}"
        fi
        unset __prompt_start
    fi

    PS1="${__prompt_pre}${line}\n${color}${char}${reset} ${__prompt_post}"
}

# Run __prompt_command first (it needs the exit code), keeping Fedora's hooks.
if [[ " ${PROMPT_COMMAND[*]} " != *' __prompt_command '* ]]; then
    PROMPT_COMMAND=(__prompt_command "${PROMPT_COMMAND[@]}")
fi
# Remember when each command starts, for "took 12s". PS0 is expanded right
# before a command runs; this expands to nothing but sets __prompt_start.
if [[ $PS0 != *__prompt_start* ]]; then
    PS0+='${__prompt_nil[$((__prompt_start = EPOCHSECONDS))]}'
fi
