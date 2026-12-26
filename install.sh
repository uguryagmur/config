#!/usr/bin/env bash
# Set up this machine from the repo.
#
#   ./install.sh            EVERYTHING on a fresh Fedora (asks first; -y = no questions):
#                           dnf packages (nvim, gcc, clang, llvm, ...), Rust, pi, Nerd Font, llama, Zed,
#                           then the config links below. Same as ./bootstrap.sh.
#   ./install.sh -n         dry run: print what it would do, change nothing
#   ./install.sh --links    only the config links (bashrc, tmux, nvim, kitty, pi, zed, qwen scripts):
#                           the repo becomes the live config (edit files here, changes apply
#                           immediately). Add --copy to copy instead of linking.
#   other options           (-y, --no-packages, --no-extras, --with-mermaid, --download-model [QUANT],
#                           --copy, --force) go to bootstrap.sh: see ./bootstrap.sh --help
#
# Anything already in place is moved to ~/.config-backup/<date-time>/ first. Re-running is safe.
set -euo pipefail

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
if [[ ${1:-} != --links ]]; then
    exec "$repo/bootstrap.sh" "$@"
fi
shift
mode=link
case ${1:-} in
    --copy) mode=copy ;;
    '') ;;
    *) echo "usage: $0 --links [--copy]" >&2; exit 1 ;;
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

# Local Qwen model (qwen/, docs/qwen.md): commands on PATH, and the scripts and tools in the data
# folder (models/ and tls/ stay there, outside the repo; the weights are far too big for git)
qwen_home=${QWEN_HOME:-$HOME/Shop/qwen}
install_one qwen/qwen4-serve.sh  "$HOME/.local/bin/qwen4-serve"
install_one qwen/qwen4-lan.sh    "$HOME/.local/bin/qwen4-lan"
install_one qwen/qwen4-models.sh "$HOME/.local/bin/qwen4-models"
install_one qwen/install-llama.sh "$HOME/.local/bin/install-llama"
if [[ -d $qwen_home ]]; then
    for f in qwen4-serve.sh qwen4-lan.sh qwen4-models.sh install-llama.sh tools; do
        install_one "qwen/$f" "$qwen_home/$f"
    done
fi

# Zed (docs/zed.md): settings, keymap and personal instructions are links into the repo; the skills
# are the SAME SKILL.md folders as pi's, linked one by one into ~/.agents/skills (Zed's flat skills
# folder). Skills that need pi's own tools (zed/pi-only-skills) are not linked: pi runs them inside
# Zed through the pi-acp agent.
zed_dir=${XDG_CONFIG_HOME:-$HOME/.config}/zed
install_one zed/settings.json "$zed_dir/settings.json"
install_one zed/keymap.json   "$zed_dir/keymap.json"
install_one zed/AGENTS.md     "$zed_dir/AGENTS.md"
install_one zed/install-zed.sh "$HOME/.local/bin/install-zed"
for skill in "$repo"/pi/skills/*/; do
    name=$(basename -- "$skill")
    [[ -f $skill/SKILL.md ]] || continue
    grep -qx -- "$name" "$repo/zed/pi-only-skills" && continue
    install_one "pi/skills/$name" "$HOME/.agents/skills/$name"
done
# drop the links of skills that were removed from the repo
for link in "$HOME"/.agents/skills/*; do
    [[ -L $link && ! -e $link && $(readlink -- "$link") == "$repo"/pi/skills/* ]] && rm -- "$link"
done

# Optional extras (not required; the docs say what they add)
for c in mmdc magick latex2text llama zed; do
    command -v $c >/dev/null 2>&1 || echo "optional $c not installed (see docs/kitty.md, docs/nvim.md, docs/qwen.md, docs/zed.md; ./install.sh installs llama and zed)"
done

cat <<'EOF'

Done. To apply:
  bash   open a new terminal (or run: source ~/.bashrc)
  tmux   inside tmux press  Ctrl+/ then r   (or restart tmux)
  nvim   start nvim - missing plugins, parsers and LSP servers install on first run
  pi     restart pi (or /reload); check models per agent role with /orchestra
EOF
