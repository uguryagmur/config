#!/usr/bin/env bash
# Install the configs from this repo into $HOME.
#
#   ./install.sh          symlink: the repo becomes the live config
#                         (edit files here, changes apply immediately)
#   ./install.sh --copy   copy the files instead of linking them
#
# Anything already in place is moved to ~/.config-backup/<date-time>/ first.
set -euo pipefail

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
mode=link
case ${1:-} in
    --copy) mode=copy ;;
    '') ;;
    *) echo "usage: $0 [--copy]" >&2; exit 1 ;;
esac
backup="$HOME/.config-backup/$(date +%Y%m%d-%H%M%S)"

install_one() {
    local src=$repo/$1 dst=$2
    if [[ -L $dst && $(readlink -- "$dst") == "$src" ]]; then
        echo "ok      $dst (already linked)"
        return
    fi
    if [[ -e $dst || -L $dst ]]; then
        mkdir -p -- "$backup"
        mv -- "$dst" "$backup/"
        echo "backup  $dst -> $backup/"
    fi
    mkdir -p -- "$(dirname -- "$dst")"
    if [[ $mode == link ]]; then
        ln -s -- "$src" "$dst"
        echo "link    $dst -> $src"
    else
        cp -a -- "$src" "$dst"
        echo "copy    $src -> $dst"
    fi
}

install_one bashrc    "$HOME/.bashrc"
install_one tmux.conf "$HOME/.tmux.conf"
install_one nvim      "$HOME/.config/nvim"

cat <<'EOF'

Done. To apply:
  bash   open a new terminal (or run: source ~/.bashrc)
  tmux   inside tmux press  Ctrl+/ then r   (or restart tmux)
  nvim   start nvim - missing plugins, parsers and LSP servers install on first run
EOF
