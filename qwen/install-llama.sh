#!/usr/bin/env bash
# install-llama.sh - install llama (the llama.cpp app: `llama serve`, `llama cli`) for this user.
#
#   install-llama.sh            install when ~/.local/bin/llama is missing, otherwise just say so
#   install-llama.sh --update   update to the latest release (FORCE_UPDATE)
#
# Uses the official installer (https://llama.app/install.sh): it probes the machine (CUDA, ROCm,
# Vulkan, CPU features) and downloads the matching PREBUILT binary into ~/.llama-app, then copies
# it to ~/.local/bin/llama. No compiler, no root, and nothing is written to your shell rc files
# (the installer only prints a hint if ~/.local/bin is not on PATH; the bashrc here adds it).
# Pin a version with LLAMA_VERSION=b12970. Vulkan needs the Mesa driver (dnf: mesa-vulkan-drivers
# vulkan-loader; bootstrap.sh installs them). `llama update` does the same as --update.
set -euo pipefail

bin=$HOME/.local/bin/llama
case ${1:-} in
    --update) export FORCE_UPDATE=1 ;;
    -h|--help) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    '') ;;
    *) echo "usage: $0 [--update]" >&2; exit 2 ;;
esac

if [[ -z ${FORCE_UPDATE:-} && -x $bin ]]; then
    echo "llama is installed: $("$bin" version 2>/dev/null | head -1)"
    exit 0
fi
command -v curl >/dev/null || { echo "curl is required (dnf install curl)" >&2; exit 1; }
echo "installing llama with the official installer (https://llama.app/install.sh)"
installer=$(mktemp)
trap 'rm -f -- "$installer"' EXIT
curl -fsSL https://llama.app/install.sh -o "$installer"
sh "$installer"
[[ -x $bin ]] || { echo "llama was not installed (no prebuilt binary for this machine? then build llama.cpp from source)" >&2; exit 1; }
echo "installed: $("$bin" version 2>/dev/null | head -1)"
