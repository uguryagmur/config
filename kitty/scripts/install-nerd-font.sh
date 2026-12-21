#!/usr/bin/env bash
# install-nerd-font.sh - install a Nerd Font (a coding font with the icons patched in)
# for the current user, so kitty (and nvim/pi inside it) can draw icons with the same font.
#
#   install-nerd-font.sh [FontName] [--force] [--list]
#
# FontName is a release name of https://github.com/ryanoasis/nerd-fonts (default JetBrainsMono;
# others: FiraCode, Hack, CascadiaCode, Meslo, Iosevka, SourceCodePro, ...). --list prints the
# names installed by this script. Only the "Mono" files are kept (icons exactly one cell wide,
# what terminals need). Installs to ~/.local/share/fonts/NerdFonts/<FontName>/, refreshes the
# font cache, and prints the family name to put into kitty.conf. Idempotent: skips when the
# family is already known to fontconfig (--force downloads again).
set -euo pipefail

name=JetBrainsMono force=false
for arg in "$@"; do
    case $arg in
        --force) force=true ;;
        --list) ls -1 "$HOME/.local/share/fonts/NerdFonts" 2>/dev/null || true; exit 0 ;;
        -h|--help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        -*) echo "unknown option: $arg (try --help)" >&2; exit 2 ;;
        *) name=$arg ;;
    esac
done
[[ $name =~ ^[A-Za-z0-9]+$ ]] || { echo "font name: letters and digits only (e.g. JetBrainsMono)" >&2; exit 2; }
for tool in curl tar fc-cache fc-list; do
    command -v "$tool" >/dev/null || { echo "$tool is required (dnf install curl tar fontconfig xz)" >&2; exit 1; }
done

dest=$HOME/.local/share/fonts/NerdFonts/$name
if ! $force && [[ -d $dest ]] && compgen -G "$dest/*.ttf" >/dev/null; then
    echo "already installed: $dest"
else
    tmp=$(mktemp -d)
    trap 'rm -rf -- "$tmp"' EXIT
    url=https://github.com/ryanoasis/nerd-fonts/releases/latest/download/$name.tar.xz
    echo "downloading $url"
    curl -fL --progress-bar -o "$tmp/font.tar.xz" "$url" || { echo "download failed: is '$name' a Nerd Fonts release name?" >&2; exit 1; }
    mkdir -p "$tmp/x"
    tar -xf "$tmp/font.tar.xz" -C "$tmp/x"
    mkdir -p "$dest"
    # the Mono variant: icons are one cell wide (the other variants are for proportional UIs)
    find "$tmp/x" \( -name '*NerdFontMono-*.ttf' -o -name '*NerdFontMono-*.otf' \) -exec cp -- {} "$dest/" \;
    compgen -G "$dest/*" >/dev/null || { echo "no Mono files found in the archive" >&2; rmdir "$dest"; exit 1; }
    cp -- "$tmp/x"/LICENSE* "$tmp/x"/OFL* "$dest/" 2>/dev/null || true
    echo "installed $(find "$dest" -name '*.ttf' -o -name '*.otf' | wc -l) font files in $dest"
fi
fc-cache -f "$dest" >/dev/null
family=$(fc-list : family | grep -i "nerd font mono" | grep -i "^${name%%Mono*}" | sed 's/,.*//' | sort -u | head -1 || true)
echo "family for kitty.conf: ${family:-'<see: fc-list | grep -i nerd>'}"
