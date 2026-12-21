#!/usr/bin/env bash
# qwen4-models.sh - the weights qwen4-serve.sh can run: what they are, where they live, and
# downloading them from Hugging Face when they are missing (qwen4-serve.sh calls this by itself).
#
#   qwen4-models.sh list                    the QUANT names, size and whether the files are here
#   qwen4-models.sh download [QUANT]        fetch what is missing (default QUANT: unsloth)
#   qwen4-models.sh path [QUANT]            path of the main GGUF file (for scripts)
#   qwen4-models.sh get REPO SUBDIR FILE... generic: files of a Hugging Face repo into models/SUBDIR
#
# Weights live in ${QWEN_HOME:-~/Shop/qwen}/models/<SUBDIR>/. Downloads resume (curl -C -), are
# checked against the size and SHA-256 Hugging Face publishes, and appear under their final
# name only when complete. A file with the same SHA-256 already on disk (e.g. the n-gram table
# shared by several quantizations) is hard-linked instead of downloaded again.
# Env: QWEN_HOME, HF_ENDPOINT (default https://huggingface.co), HF_TOKEN (private/gated repos),
#      QWEN_FREE_GB_MARGIN (extra free space required on top of the download, default 5),
#      QWEN_DRY_RUN=1 (say what would be downloaded, change nothing),
#      QWEN_REV=<commit|branch> (override the pinned repo revision; `main` = newest).
set -euo pipefail

QWEN_HOME=${QWEN_HOME:-$HOME/Shop/qwen}
HF=${HF_ENDPOINT:-https://huggingface.co}
MODELS=$QWEN_HOME/models
MARGIN_GB=${QWEN_FREE_GB_MARGIN:-5}

die() { echo "qwen4-models: $*" >&2; exit 1; }

# ---- the catalogue: QUANT -> Hugging Face repo, local folder, files (paths inside the repo) ----
# The first file is the one llama loads (a split GGUF finds its other part by itself).
# rev = the commit of the repo these files were checked at (pinned: a later push to the repo,
# or a hijacked repo, cannot change what a fresh install downloads). QWEN_REV=main takes the newest.
quant_info() { # QUANT -> sets repo subdir rev files(array)
    case $1 in
        unsloth)      repo=unsloth/Qwen4-35B-A3B-GGUF; subdir=UD-IQ4_XS; rev=3260a77d6f04ad2a5b227b1915b6a1d148140fad
                      files=(UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-0000{1,2}-of-00002.gguf) ;;
        localweights) repo=localweights/Qwen4-35B-A3B-MTP-IMAT-IQ4_XS-Q8nextn-GGUF; subdir=localweights-iq4xs; rev=aa4cf27145cac49031e877125523bce90d36a533
                      files=(Qwen4-35B-A3B-MTP-IMAT-IQ4_XS-Q8nextn-0000{1,2}-of-00002.gguf) ;;
        heretic-v3)   repo=OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF; subdir=heretic-v3; rev=a31d2884817f3a887bf3df014d9ac4106a287b18
                      files=(Qwen4-35B-A3B-Uncensored-Heretic-v3-UD-IQ4_XS-0000{1,2}-of-00002.gguf) ;;
        ora-3.5)      repo=oracomputing/Qwen4-35B-A3B-Ora-GGUF; subdir=Ora-3.5bpw; rev=9ec7eff2ded6ad0ed4b62ed43c0de63f1065e07b
                      files=(Qwen4-35B-A3B-Ora-3.5bpw-0000{1,2}-of-00002.gguf) ;;
        ora-2.6)      repo=oracomputing/Qwen4-35B-A3B-Ora-GGUF; subdir=Ora-2.6bpw; rev=9ec7eff2ded6ad0ed4b62ed43c0de63f1065e07b
                      files=(Qwen4-35B-A3B-Ora-2.6bpw-0000{1,2}-of-00002.gguf) ;;
        dealign-q4)   repo=dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF; subdir=dealign-uncensored; rev=28cd45fe7ea4330d153cb520c9ea0c1e8835ac09
                      files=(Qwen4-35B-A3B-Q4_K_M.gguf mtp-Qwen4-35B-A3B-Q4_K_M.gguf) ;;
        dealign-iq2)  repo=dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF; subdir=dealign-uncensored; rev=28cd45fe7ea4330d153cb520c9ea0c1e8835ac09
                      files=(Qwen4-35B-A3B-IQ2_XXS.gguf mtp-Qwen4-35B-A3B-Q4_K_M.gguf) ;;
        rvn-q4)       repo=0bserverx/Qwen3.8-27B-Heretic-Abliterated-Uncensored-GGUF; subdir=rvn-27b-heretic; rev=ab8d7bd81d03117501e4da60cccdff4c80f0eea0
                      files=(RVN-Q4_K_M-multilingual-mtp.gguf) ;;
        *) die "unknown QUANT=$1 (see: qwen4-models.sh list)" ;;
    esac
}
QUANTS=(unsloth localweights heretic-v3 ora-3.5 ora-2.6 dealign-q4 dealign-iq2 rvn-q4)

auth=()
[[ -n ${HF_TOKEN:-} ]] && auth=(-H "Authorization: Bearer $HF_TOKEN")

rev=main   # generic `get`: QWEN_REV picks a commit; the catalogue sets it per QUANT

# repo file info: "<path> <size> <sha256>" per requested file (from the Hugging Face API)
repo_info() { # REPO FILE...
    local repo=$1; shift
    curl -fsSL "${auth[@]}" "$HF/api/models/$repo/revision/$rev?blobs=true" | python3 -c '
import json, sys
want = sys.argv[1:]
d = json.load(sys.stdin)
by = {s["rfilename"]: s for s in d.get("siblings", [])}
for w in want:
    s = by.get(w)
    if s is None:
        sys.exit("not in the repo: " + w)
    sha = (s.get("lfs") or {}).get("sha256", "-")
    print(w, s.get("size", 0), sha)
' "$@"
}

free_bytes() { df -B1 --output=avail "$1" | tail -1 | tr -d ' '; }

cmd_get() { # REPO SUBDIR FILE...
    local repo=$1 subdir=$2; shift 2
    rev=${QWEN_REV:-$rev}
    local dest=$MODELS/$subdir info total=0 f size sha
    mkdir -p "$dest"
    info=$(repo_info "$repo" "$@") || die "cannot read $HF/api/models/$repo (no network? wrong name?)"
    # what is still missing, and how much that is
    local todo=()
    while read -r f size sha; do
        local name; name=$(basename "$f")
        if [[ -f $dest/$name && $(stat -c %s "$dest/$name") == "$size" ]]; then continue; fi
        todo+=("$f $size $sha")
        total=$((total + size - $( [[ -f $dest/$name.part ]] && stat -c %s "$dest/$name.part" || echo 0 )))
    done <<<"$info"
    if ((${#todo[@]} == 0)); then echo "qwen4-models: $subdir is complete"; return 0; fi
    if [[ ${QWEN_DRY_RUN:-0} == 1 ]]; then
        echo "qwen4-models: dry run: would download $((total / 1000000)) MB from $repo: ${todo[*]%% *}" >&2
        return 0
    fi
    local need=$((total + MARGIN_GB * 1000000000)) have
    have=$(free_bytes "$dest")
    ((have >= need)) || die "need ~$((need / 1000000000)) GB free in $dest (download + ${MARGIN_GB} GB margin), only $((have / 1000000000)) GB available"
    echo "qwen4-models: downloading $((total / 1000000000)) GB from $repo into $dest" >&2
    for entry in "${todo[@]}"; do
        read -r f size sha <<<"$entry"
        local name; name=$(basename "$f")
        # the same bytes may already be here under another quantization: link instead of downloading
        if [[ $sha != - ]]; then
            local cand
            while IFS= read -r cand; do
                [[ $cand == "$dest/$name" ]] && continue
                if [[ $(sha256sum "$cand" | cut -d' ' -f1) == "$sha" ]]; then
                    ln -f "$cand" "$dest/$name" && echo "qwen4-models: $name is identical to $cand: linked" >&2
                    continue 2
                fi
            done < <(find "$MODELS" -type f -size "${size}c" ! -name '*.part' 2>/dev/null)
        fi
        echo "qwen4-models: $name ($((size / 1000000)) MB)" >&2
        local tries=0
        until curl -fL "${auth[@]}" -C - --retry 5 --retry-delay 5 --connect-timeout 30 -# -o "$dest/$name.part" "$HF/$repo/resolve/$rev/$f"; do
            tries=$((tries + 1)); ((tries < 5)) || die "download of $name failed"
            echo "qwen4-models: retrying $name ($tries)" >&2; sleep 5
        done
        [[ $(stat -c %s "$dest/$name.part") == "$size" ]] || die "$name: size differs from the repo's (partial file kept: $dest/$name.part, run again to resume)"
        if [[ $sha != - ]]; then
            echo "qwen4-models: checking SHA-256 of $name" >&2
            [[ $(sha256sum "$dest/$name.part" | cut -d' ' -f1) == "$sha" ]] || { rm -f "$dest/$name.part"; die "$name: SHA-256 mismatch, file removed; run again"; }
        fi
        mv -f "$dest/$name.part" "$dest/$name"
    done
    echo "qwen4-models: done" >&2
}

cmd_download() {
    local repo subdir files rev
    quant_info "${1:-unsloth}"
    rev=${QWEN_REV:-$rev}
    cmd_get "$repo" "$subdir" "${files[@]}"
}

cmd_path() {
    local repo subdir files rev
    quant_info "${1:-unsloth}"
    echo "$MODELS/$subdir/$(basename "${files[0]}")"
}

cmd_list() {
    local q repo subdir files rev f have
    printf '%-13s %-8s %s\n' QUANT HERE "REPO@revision -> models/<folder>"
    for q in "${QUANTS[@]}"; do
        quant_info "$q"
        have=yes
        for f in "${files[@]}"; do [[ -f $MODELS/$subdir/$(basename "$f") ]] || have=no; done
        printf '%-13s %-8s %s@%s -> %s\n' "$q" "$have" "$repo" "${rev:0:8}" "$subdir"
    done
    echo "models folder: $MODELS"
}

case ${1:-} in
    list) cmd_list ;;
    download) cmd_download "${2:-unsloth}" ;;
    path) cmd_path "${2:-unsloth}" ;;
    get) shift; (($# >= 3)) || die "usage: get REPO SUBDIR FILE..."; cmd_get "$@" ;;
    -h|--help|'') sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown command $1 (list, download, path, get)" ;;
esac
