#!/usr/bin/env bash
# install-zed.sh - install the Zed editor for this user (no root).
#
#   install-zed.sh            install when ~/.local/bin/zed is missing, otherwise just say so
#   install-zed.sh --update   run the installer again (latest release)
#
# Runs Zed's own installer, `curl -f https://zed.dev/install.sh | sh`: it downloads the release
# tarball to ~/.local/zed.app, links ~/.local/bin/zed and adds a desktop entry. Nothing is written
# to your shell files (the installer only prints a hint if ~/.local/bin is not on PATH; the bashrc
# here adds it). Env passed through to the installer: ZED_CHANNEL (stable|preview|nightly),
# ZED_VERSION. Missing system libraries are reported by the installer itself.
set -euo pipefail

bin=$HOME/.local/bin/zed
case ${1:-} in
    --update) ;;
    -h|--help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    '') if [[ -x $bin ]]; then echo "zed is installed: $("$bin" --version 2>/dev/null | head -1)"; exit 0; fi ;;
    *) echo "usage: $0 [--update]" >&2; exit 2 ;;
esac
command -v curl >/dev/null || { echo "curl is required (dnf install curl)" >&2; exit 1; }
echo "installing Zed: curl -f https://zed.dev/install.sh | sh"
curl -f https://zed.dev/install.sh | sh
[[ -x $bin ]] || { echo "zed was not installed" >&2; exit 1; }
echo "installed: $("$bin" --version 2>/dev/null | head -1)"
