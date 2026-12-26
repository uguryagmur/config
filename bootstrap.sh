#!/usr/bin/env bash
# Fresh Fedora -> my whole setup, in one go. Normally started as ./install.sh (same options).
#
#   ./bootstrap.sh              ask, then install everything
#   ./bootstrap.sh -y           no questions (unattended)
#   ./bootstrap.sh -n           dry run: print the commands, change nothing
#   ./bootstrap.sh --no-packages   skip dnf and rustup
#   ./bootstrap.sh --no-extras  skip the font, llama, Zed and the other extras
#   ./bootstrap.sh --copy       copy the configs instead of symlinking them
#   ./bootstrap.sh --force      continue on a non-Fedora system
#   ./bootstrap.sh --repo URL   clone from another URL
#   ./bootstrap.sh --with-mermaid  also install mermaid-cli (~1.1 GB, images/Mermaid in nvim)
#   ./bootstrap.sh --download-model [QUANT]  also fetch the Qwen weights now (default QUANT unsloth,
#                               ~32 GB); without it qwen4-serve downloads them on its first run
#
# What it does, in order:
#   1. checks it is Fedora and finds sudo
#   2. installs the packages (dnf): nvim, tmux, kitty, gcc, clang, llvm, lld, lldb, gdb, rr, cmake,
#      ninja, ccache, perf, rustup, node, tree-sitter, ripgrep, fd, fzf, wl-clipboard, ImageMagick,
#      Vulkan drivers and bubblewrap (for llama), ...
#   3. installs a Rust toolchain via rustup (no PATH changes: the bashrc does it)
#   4. installs pi (https://pi.dev) when missing
#   5. clones this repo to ~/Shop/config if needed
#   6. runs install.sh --links -> symlinks bashrc, tmux.conf, nvim, kitty, pi, zed (+ the shared skills
#      in ~/.agents/skills), qwen scripts
#   7. extras: a Nerd Font for kitty (JetBrainsMono, ~7 MB), llama (llama.cpp, prebuilt binary
#      from llama.app, ~60 MB), the Zed editor (`curl -f https://zed.dev/install.sh | sh`, ~95 MB), pylatexenc (LaTeX fallback converter), mermaid-cli (--with-mermaid)
#      (the Qwen weights are fetched by qwen4-serve on its first run, or now with --download-model)
#   8. prints what was installed and what to do next
#
# Everything is idempotent: running it again only fixes what is missing.
set -euo pipefail

repo_url=${REPO_URL:-git@github.com:uguryagmur/config.git}
repo_url_https=${REPO_URL_HTTPS:-https://github.com/uguryagmur/config.git}
canonical_repo=$HOME/Shop/config
# tools installed for this user (llama, pi, qwen4-serve) live here; the bashrc puts it on PATH
export PATH="$HOME/.local/bin:$PATH"

assume_yes=false
dry_run=false
do_packages=true
do_extras=true
with_mermaid=false
download_model=false
model_quant=unsloth
copy_mode=false
force=false

usage() {
    # print the comment block at the top of this file
    awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "${BASH_SOURCE[0]:-$0}"
    exit 0
}

while (($#)); do
    case $1 in
        -y|--yes)          assume_yes=true ;;
        -n|--dry-run)      dry_run=true ;;
        --no-packages)     do_packages=false ;;
        --no-extras)       do_extras=false ;;
        --with-mermaid)    with_mermaid=true ;;
        --download-model)  download_model=true
                           if [[ ${2:-} && ${2:-} != -* ]]; then model_quant=$2; shift; fi ;;
        --copy)            copy_mode=true ;;
        --force)           force=true ;;   # continue on a non-Fedora system
        --repo)            repo_url=${2:?--repo needs a URL}; shift ;;
        -h|--help)         usage ;;
        *) echo "unknown option: $1 (try --help)" >&2; exit 2 ;;
    esac
    shift
done

# ---- helpers ----------------------------------------------------------------
step()  { printf '\n\033[1;34m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
info()  { printf '    %s\n' "$*"; }
warn()  { printf '\033[1;33mwarning:\033[0m %s\n' "$*" >&2; }
die()   { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }
have()  { command -v "$1" >/dev/null 2>&1; }

# run CMD... - execute, or only print it in --dry-run mode
run() {
    if $dry_run; then
        printf '    +'; printf ' %q' "$@"; printf '\n'
    else
        "$@"
    fi
}

ask() {
    local question=$1 answer
    if $assume_yes || $dry_run; then return 0; fi
    read -r -p "$question [Y/n] " answer </dev/tty || return 0
    case $answer in n|N|no|NO) return 1 ;; esac
}

# ---- 0. system check ---------------------------------------------------------
sudo=()
if ((EUID != 0)); then
    have sudo || die "sudo is not installed; re-run as root or install sudo"
    sudo=(sudo)
fi

. /etc/os-release 2>/dev/null || die "cannot read /etc/os-release"
if [[ ${ID:-} != fedora ]] && ! $force; then
    die "this script is for Fedora (found '${PRETTY_NAME:-unknown}'); use --force to try anyway"
fi
info "$PRETTY_NAME on $(uname -m)"

$dry_run && info "(dry run: nothing will be changed)"

# ---- 1. packages -------------------------------------------------------------
# Grouped so the reason for each package is obvious.
packages=(
    # shell + terminal
    git curl tar xz tmux kitty fzf wl-clipboard tree
    # editor (nvim 0.12 in Fedora 45), plugin/parser builds
    neovim tree-sitter-cli nodejs make gcc gcc-c++ cmake unzip ripgrep fd-find
    # compilers, debuggers and diagnostics
    clang clang-tools-extra      # clang, clangd, clang-format, ...
    llvm llvm-devel lld lldb     # LLVM tools and libraries, linker, debugger
    gdb rr valgrind             # debugging: gdb, record/replay (rr), valgrind
    ninja-build ccache          # fast builds (cmake -G Ninja, compiler cache)
    perf                         # perf record/report (kernel PMU tooling)
    rustup                       # rustup-init; the toolchain itself comes next
    # assorted runtime needs of the configs
    python3 python3-pip ImageMagick fontconfig zstd openssl
    # local LLM (qwen/): Vulkan GPU drivers + tools, sandbox, LAN sharing (firewalld, NetworkManager)
    mesa-vulkan-drivers vulkan-loader vulkan-tools bubblewrap firewalld NetworkManager
)

if $do_packages; then
    step "Packages (dnf)"
    missing=()
    for p in "${packages[@]}"; do
        have rpm && rpm -q --quiet "$p" && continue
        missing+=("$p")
    done
    if ((${#missing[@]} == 0)); then
        info "all ${#packages[@]} packages are already installed"
    else
        info "installing: ${missing[*]}"
        if ask "Install ${#missing[@]} package(s) with dnf?"; then
            # keep going if one package is unavailable: the verification table shows what is missing
            run "${sudo[@]}" dnf install -y --setopt=install_weak_deps=False "${missing[@]}" \
                || warn "dnf reported an error (see above); continuing with what is installed"
        else
            warn "skipped package installation"
        fi
    fi
else
    step "Packages (dnf)"; info "skipped (--no-packages)"
fi

# ---- 2. Rust toolchain -------------------------------------------------------
# The Fedora package ships rustup-init, not rustup: run it once. --no-modify-path
# keeps ~/.bashrc untouched (it is a symlink into the repo; the bashrc already
# sources ~/.cargo/env).
if $do_packages; then
    step "Rust toolchain (rustup)"
    if have rustc && have cargo; then
        info "already installed: $(rustc --version)"
    elif ! have rustup-init && ! have rustup; then
        warn "rustup is missing (package installation was skipped)"
    elif ask "Install the stable Rust toolchain?"; then
        if have rustup-init; then
            run rustup-init -y --default-toolchain stable --profile default --no-modify-path
        else
            run rustup toolchain install stable --profile default
            run rustup default stable
        fi
        # find the toolchain rustup just installed (the bashrc adds this to PATH)
        $dry_run || export PATH="$HOME/.cargo/bin:$PATH"
        # rust-analyzer (nvim LSP), clippy (rust-analyzer's checks), rustfmt (formatting)
        for component in rust-analyzer clippy rustfmt; do
            run rustup component add "$component" || warn "could not add rustup component $component"
        done
    fi
fi

# ---- 3. pi -------------------------------------------------------------------
step "pi (pi.dev)"
if have pi; then
    info "already installed: $(pi --version 2>/dev/null | head -1)"
else
    installer=$(mktemp)
    if $dry_run; then
        info "+ download https://pi.dev/install.sh and run it"
    elif ask "Install pi from https://pi.dev?"; then
        if curl -fsSL https://pi.dev/install.sh -o "$installer"; then
            # setsid: no controlling terminal, so its "Start pi now?" prompt is not asked
            if $assume_yes && have setsid; then setsid -w sh "$installer" </dev/null; else sh "$installer"; fi
        else
            warn "could not download the pi installer; install it later: curl -fsSL https://pi.dev/install.sh | sh"
        fi
    fi
    rm -f "$installer"
fi

# ---- 4. the repo ------------------------------------------------------------
step "Repository"
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || true)
if [[ -n $script_dir && -f $script_dir/install.sh ]]; then
    repo_dir=$script_dir
    info "using this checkout: $repo_dir"
elif [[ -f $canonical_repo/install.sh ]]; then
    repo_dir=$canonical_repo
    info "using existing checkout: $repo_dir"
else
    repo_dir=$canonical_repo
    info "cloning into $repo_dir"
    if ! $dry_run; then
        mkdir -p -- "$(dirname -- "$repo_dir")"
        if ! git clone -- "$repo_url" "$repo_dir" 2>/dev/null; then
            warn "SSH clone failed (no key?); trying HTTPS"
            git clone -- "$repo_url_https" "$repo_dir"
        fi
    fi
fi
if [[ $repo_dir != "$canonical_repo" ]]; then
    warn "pi loads its package from $canonical_repo; keep or move the repo there (pi/settings.json)"
fi

# ---- 5. configs as symlinks -------------------------------------------------
step "Configurations (install.sh)"
if [[ -f $repo_dir/install.sh ]]; then
    if $copy_mode; then
        run "$repo_dir/install.sh" --links --copy
    else
        run "$repo_dir/install.sh" --links
    fi
else
    die "install.sh not found in $repo_dir"
fi

# ---- 6. optional extras -------------------------------------------------------
if $do_extras; then
    step "Optional extras"
    # Nerd Font: kitty.conf uses "JetBrainsMono Nerd Font Mono" (icons for nvim, pi, tmux)
    # (captured first: with pipefail, grep -q closing the pipe early would make the test fail)
    fonts=$(fc-list : family 2>/dev/null || true)
    if grep -qi 'JetBrainsMono Nerd Font Mono' <<<"$fonts"; then
        info "Nerd Font (JetBrainsMono): already installed"
    elif have curl && ask "Install the JetBrainsMono Nerd Font for kitty (~7 MB)?"; then
        run "$repo_dir/kitty/scripts/install-nerd-font.sh" || warn "font install failed; retry: kitty/scripts/install-nerd-font.sh"
    fi
    # llama (llama.cpp): `llama serve` for the local Qwen model (qwen/, docs/qwen.md)
    if [[ -x $HOME/.local/bin/llama ]]; then
        info "llama: already installed"
    elif have curl && ask "Install llama (llama.cpp prebuilt binary, ~60 MB, from llama.app)?"; then
        run "$repo_dir/qwen/install-llama.sh" || warn "llama install failed; retry: qwen/install-llama.sh"
    fi
    # Zed editor (docs/zed.md): same skills and the pi agent inside the editor
    if [[ -x $HOME/.local/bin/zed ]]; then
        info "zed: already installed"
    elif have curl && ask "Install the Zed editor (~95 MB, from zed.dev)?"; then
        run "$repo_dir/zed/install-zed.sh" || warn "Zed install failed; retry: zed/install-zed.sh"
    fi
    # pylatexenc: fallback LaTeX converter for nvim (pi-latex uses pi itself first)
    if have latex2text; then
        info "latex2text: already installed"
    elif have python3; then
        if ask "Install pylatexenc (LaTeX fallback converter, ~1 MB)?"; then
            run python3 -m venv "$HOME/.local/venvs/latex"
            run "$HOME/.local/venvs/latex/bin/pip" install --quiet pylatexenc
            run ln -sfn "$HOME/.local/venvs/latex/bin/latex2text" "$HOME/.local/bin/latex2text"
        fi
    fi
    if $with_mermaid; then
        if have mmdc; then
            info "mermaid-cli: already installed"
        elif have npm; then
            info "installing mermaid-cli (~1.1 GB with headless Chrome)"
            run npm install -g --prefix "$HOME/.local" @mermaid-js/mermaid-cli
        fi
    else
        info "mermaid-cli not installed (add --with-mermaid for Mermaid pictures in nvim)"
    fi
fi

if $download_model; then # asked for by flag, so also with --no-extras
    info "fetching the Qwen weights (QUANT=$model_quant)"
    run env QWEN_HOME="${QWEN_HOME:-$HOME/Shop/qwen}" "$repo_dir/qwen/qwen4-models.sh" download "$model_quant" || warn "weights download failed; qwen4-serve retries on its first run"
else
    info "Qwen weights: not downloaded now; the first qwen4-serve run fetches them (~32 GB, or: ./install.sh --download-model)"
fi

# ---- 7. verification ---------------------------------------------------------
step "Installed"
version_of() {
    local cmd=$1 out
    if have "$cmd"; then
        # stdout only, errors ignored (tmux rejects --version), then try -V
        out=$({ "$cmd" --version 2>/dev/null || true; } | sed -n 1p)
        if [[ -z $out ]]; then out=$({ "$cmd" -V 2>/dev/null || true; } | sed -n 1p); fi
        printf '    %-8s %s\n' "$cmd" "${out:-installed}"
    else
        printf '    %-8s \033[1;31mmissing\033[0m\n' "$cmd"
    fi
}
for cmd in nvim tmux kitty gcc g++ clang clangd lld gdb cmake ninja perf rustc cargo node npm pi llama zed; do
    version_of "$cmd"
done

step "Configuration links"
for f in "$HOME/.bashrc" "$HOME/.tmux.conf" "$HOME/.config/nvim" \
         "$HOME/.config/kitty" "$HOME/.pi/agent/settings.json" \
         "$HOME/.pi/agent/keybindings.json" "$HOME/.pi/agent/orchestra.json" \
         "$HOME/.pi/agent/models.json" "$HOME/.config/zed/settings.json" "$HOME/.agents/skills/rpi-plan" \
         "$HOME/.local/bin/pi-latex" "$HOME/.local/bin/qwen4-serve"; do
    if [[ -L $f ]]; then
        printf '    %-34s -> %s\n' "${f/#$HOME/~}" "$(readlink -- "$f")"
    elif [[ -e $f ]]; then
        printf '    %-34s \033[1;33mnot a symlink\033[0m (%s)\n' "${f/#$HOME/~}" \
               "$($copy_mode && echo copied || echo unexpected)"
    else
        printf '    %-34s \033[1;31mmissing\033[0m\n' "${f/#$HOME/~}"
    fi
done

cat <<'EOF'

Next:
  1. open a new terminal (bash, tmux and kitty pick up the new configs)
  2. nvim: plugins, treesitter parsers and LSP servers install on first start
  3. pi: run it once, log in (/login), then /orchestra to check the subagent models
  4. Zed: open `zed`, then the Agent Panel: pick the llama.cpp model once, or the pi-acp agent for pi inside Zed
  5. local model: qwen4-serve  (first run downloads the weights, ~32 GB; pi uses http://127.0.0.1:8080)
  6. perf for your own user needs a lower paranoid setting (optional):
       sudo sysctl kernel.perf_event_paranoid=1
EOF
