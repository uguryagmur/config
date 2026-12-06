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
install_one kitty     "${XDG_CONFIG_HOME:-$HOME/.config}/kitty"

# pi (pi.dev). settings.json declares the packages: this repo's pi/ (loaded in
# place, never copied) as ~/Shop/config/pi, and npm:pi-vim. pi writes some
# settings itself (default model, changelog version); with a symlink they land
# in the repo. Credentials (auth.json), sessions and the npm cache stay local.
agent_dir=${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}
install_one pi/settings.json    "$agent_dir/settings.json"
install_one pi/keybindings.json "$agent_dir/keybindings.json"
install_one pi/orchestra.json   "$agent_dir/orchestra.json"
install_one pi/models.json      "$agent_dir/models.json"
if [[ $repo != "$HOME/Shop/config" ]]; then
    echo "warning pi/settings.json loads the pi package from ~/Shop/config/pi, but this repo is at $repo:"
    echo "        move the repo there, or edit \"packages\" in pi/settings.json"
fi
if command -v pi >/dev/null 2>&1; then
    # Installs/updates the npm packages declared in settings.json (pi-vim).
    pi update --extensions >/dev/null && echo "pi      packages installed: $(pi list 2>/dev/null | grep -c '^  [^ ]') (pi list)"
else
    echo "skip    pi packages: pi is not installed (https://pi.dev); pi installs them on its first start"
fi

# nvim helper scripts on PATH (pi-latex: LaTeX formulas -> Unicode, see docs/nvim.md)
for script in "$repo"/nvim/scripts/*; do
    [[ -f $script ]] || continue
    install_one "nvim/scripts/${script##*/}" "$HOME/.local/bin/${script##*/}"
done
# pi-latex-display: same script, invoked under a second name (2D formula layout)
if [[ -L $HOME/.local/bin/pi-latex ]]; then
    ln -sfn -- "$(readlink -- "$HOME/.local/bin/pi-latex")" "$HOME/.local/bin/pi-latex-display"
    echo "link    $HOME/.local/bin/pi-latex-display"
fi

# Optional extras (not required; the docs say what they add)
for c in mmdc magick latex2text; do
    command -v $c >/dev/null 2>&1 || echo "optional $c not installed (see docs/kitty.md, docs/nvim.md)"
done

cat <<'EOF'

Done. To apply:
  bash   open a new terminal (or run: source ~/.bashrc)
  tmux   inside tmux press  Ctrl+/ then r   (or restart tmux)
  nvim   start nvim - missing plugins, parsers and LSP servers install on first run
  pi     restart pi (or /reload); check models per agent role with /orchestra
EOF
