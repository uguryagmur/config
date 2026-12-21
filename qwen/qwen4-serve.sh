#!/usr/bin/env bash
# Qwen4-35B-A3B (unsloth UD-IQ4_XS) on llama.cpp / Vulkan, tuned for
# Ryzen AI 7 PRO 350 + Radeon 860M iGPU + 27 GiB RAM (shared with the GPU).
# OpenAI-compatible API at http://$HOST:$PORT/v1  (model name: qwen4-35b-a3b)
#
# Override any setting via env, e.g.:  SLOTS=1 CTX_PER_SLOT=131072 ./qwen4-serve.sh
# Pick the weights with QUANT:  unsloth (default, UD-IQ4_XS) | localweights | heretic-v3 | ora-3.5 | ora-2.6 | dealign-q4 | dealign-iq2
#   (localweights = localweights/Qwen4-35B-A3B-MTP-IMAT-IQ4_XS-Q8nextn-GGUF v2, Apache-2.0, IQ4_XS with imatrix +
#    GPTQ/QEP and a Q8 MTP head embedded; same 2-file layout as Unsloth, the 2nd file being the IQ4_NL n-gram table)
#   (heretic-v3 = OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF UD-IQ4_XS, Apache-2.0: Unsloth's file with a few
#    attention/shared-expert tensors edited (2/208 refusals, MMLU 81.5 vs 81.6 original), MTP head embedded; its n-gram
#    table is byte-identical to Unsloth's, so it is a hardlink to models/UD-IQ4_XS/..00002. Served as
#    qwen4-35b-a3b-uncensored. Uncensored: qwen4-lan.sh needs ALLOW_UNCENSORED_LAN=1.)
#   (Ora = oracomputing/Qwen4-35B-A3B-Ora-GGUF; the 2nd file, the n-gram table, is Unsloth's unchanged)
#   (dealign = dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF, served as qwen4-35b-a3b-uncensored with its separate
#    MTP draft file. Its license forbids serving it to other people: local use only, qwen4-lan.sh refuses it.)
#   rvn-q4 = 0bserverx/Qwen3.8-27B-Heretic-Abliterated-Uncensored-GGUF, RVN-Q4_K_M-multilingual-mtp (dense 27B,
#    MTP head embedded), served as qwen3.8-27b-rvn-uncensored. Adults-only per its card; LAN only with opt-in.
#
#   localweights measured (2 slots, 49k ctx): no MTP 20.5 t/s; MTP=1 26-28 t/s (accept 0.85-0.92); MTP=2 27-30; MTP=3 26-30
#   -> default MTP=1 (higher depths gain <10% and use more memory). ~5 GB RAM free after load.
#
# Security: the server only listens on loopback. For the home network use ./qwen4-lan.sh, which puts a
# TLS front in front of this server. llama runs in a bwrap sandbox: no access to $HOME, read-only
# filesystem except a RAM-only /tmp, so nothing (chats, caches) can be written to disk.
# SANDBOX=0 disables the sandbox (e.g. when "$@" passes extra host file paths).
#
# First run on a new machine: llama (~/.local/bin/llama) and the weights are fetched automatically
# (qwen/install-llama.sh, qwen/qwen4-models.sh; QWEN_NO_DOWNLOAD=1 turns that off). Weights live in
# $QWEN_HOME/models (default ~/Shop/qwen/models); several GB, so the first start takes a while.
set -euo pipefail

HERE="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"   # where the scripts are (this repo's qwen/)
QWEN_HOME="${QWEN_HOME:-$HOME/Shop/qwen}"                # where the data is: models/, tls/
export QWEN_HOME
DIR="$QWEN_HOME"
LLAMA="${LLAMA:-$HOME/.local/bin/llama}"
QUANT="${QUANT:-unsloth}"
alias_name=qwen4-35b-a3b
draft_file=""     # separate MTP draft GGUF in the model's folder; empty = MTP heads are inside the model
engram_mb=0       # size of an n-gram (engram) table embedded in the model file; it stays on SSD (lazy)
def_slots=2; def_mtp=1   # per-model defaults (measured), overridable with SLOTS / MTP
kv_kb=28          # context (KV) cache per token in KB (Qwen4-35B-A3B measured: ~28)
case "$QUANT" in
  unsloth) default_model="$DIR/models/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf" ;;
  localweights) default_model="$DIR/models/localweights-iq4xs/Qwen4-35B-A3B-MTP-IMAT-IQ4_XS-Q8nextn-00001-of-00002.gguf" ;;
  heretic-v3)  default_model="$DIR/models/heretic-v3/Qwen4-35B-A3B-Uncensored-Heretic-v3-UD-IQ4_XS-00001-of-00002.gguf"
               alias_name=qwen4-35b-a3b-uncensored ;;
  ora-3.5) default_model="$DIR/models/Ora-3.5bpw/Qwen4-35B-A3B-Ora-3.5bpw-00001-of-00002.gguf" ;;
  ora-2.6) default_model="$DIR/models/Ora-2.6bpw/Qwen4-35B-A3B-Ora-2.6bpw-00001-of-00002.gguf" ;;
  dealign-q4)  default_model="$DIR/models/dealign-uncensored/Qwen4-35B-A3B-Q4_K_M.gguf"
               alias_name=qwen4-35b-a3b-uncensored; draft_file=mtp-Qwen4-35B-A3B-Q4_K_M.gguf; engram_mb=15360
               def_slots=1; def_mtp=2 ;;   # 2 slots left <2 GB free; MTP 2 measured fastest
  dealign-iq2) default_model="$DIR/models/dealign-uncensored/Qwen4-35B-A3B-IQ2_XXS.gguf"
               alias_name=qwen4-35b-a3b-uncensored; draft_file=mtp-Qwen4-35B-A3B-Q4_K_M.gguf; engram_mb=11520 ;;
  rvn-q4)      default_model="$DIR/models/rvn-27b-heretic/RVN-Q4_K_M-multilingual-mtp.gguf"
               alias_name=qwen3.8-27b-rvn-uncensored; def_slots=1; def_mtp=2; kv_kb=64 ;;
  *) echo "unknown QUANT=$QUANT (use unsloth, localweights, heretic-v3, ora-3.5, ora-2.6, dealign-q4, dealign-iq2 or rvn-q4)" >&2; exit 1 ;;
esac
MODEL="${MODEL:-$default_model}"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8080}"
SLOTS="${SLOTS:-$def_slots}"        # parallel requests (subagents). 2 = best total/per-agent balance (Qwen4)
CTX_PER_SLOT="${CTX_PER_SLOT:-49152}" # context per slot; each 1k tokens costs ~28 MB
UBATCH="${UBATCH:-1024}"            # 2048 is ~3% faster prefill but costs ~1.1 GB more memory
MTP="${MTP:-$def_mtp}"              # MTP draft depth (Qwen4 unsloth: 1 best, +25% decode, lossless); 0 = off
SANDBOX="${SANDBOX:-1}"
CORS_ORIGINS="${CORS_ORIGINS:-localhost}"  # qwen4-lan.sh adds its https://<ip>:<port> origin

if [[ ! -x "$LLAMA" ]]; then
  if [[ "${QWEN_NO_DOWNLOAD:-0}" == 1 || "$LLAMA" != "$HOME/.local/bin/llama" ]]; then echo "llama not found at $LLAMA" >&2; exit 1; fi
  echo "llama not found: installing it (prebuilt binary from llama.app)" >&2
  "$HERE/install-llama.sh" >&2 || exit 1
  [[ -x "$LLAMA" ]] || { echo "llama still not found at $LLAMA" >&2; exit 1; }
fi
# Missing weights of a QUANT (not of a MODEL=... path you chose yourself) are downloaded now.
if [[ ! -f "$MODEL" || ( -n "$draft_file" && ! -f "$(dirname "$MODEL")/$draft_file" ) ]]; then
  if [[ "$MODEL" == "$default_model" && "${QWEN_NO_DOWNLOAD:-0}" != 1 ]]; then
    echo "weights for QUANT=$QUANT are not in $(dirname "$MODEL"): downloading them (first run only)" >&2
    "$HERE/qwen4-models.sh" download "$QUANT" || exit 1
  fi
fi
[[ -f "$MODEL" ]] || { echo "model not found at $MODEL (download: qwen4-models.sh download $QUANT)" >&2; exit 1; }
[[ -z "$draft_file" || -f "$(dirname "$MODEL")/$draft_file" ]] || { echo "MTP draft not found: $(dirname "$MODEL")/$draft_file" >&2; exit 1; }
case "$HOST" in
  127.*|localhost) ;;
  *) echo "refusing HOST=$HOST: this server has no TLS and no auth; use qwen4-lan.sh for the home network" >&2; exit 1 ;;
esac

# 17500 MB was measured with the Unsloth file (20516 MB); for other weights, scale by the file-size difference
# (an embedded engram table does not count: it stays on SSD).
weights_mb=$(( 17500 - (20516 - ($(stat -c %s "$MODEL") / 1000000 - engram_mb)) ))
need_mb=$(( weights_mb + CTX_PER_SLOT * SLOTS * kv_kb / 1000 + (MTP > 0 ? 1800 : 0) ))
avail_mb=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
if (( avail_mb < need_mb + 1500 )); then
  echo "WARNING: ~${need_mb} MB needed, only ${avail_mb} MB available. Close apps or lower SLOTS/CTX_PER_SLOT." >&2
fi

spec=()
if (( MTP > 0 )); then
  spec=(--spec-type draft-mtp --spec-draft-n-max "$MTP")
  if [[ -n "$draft_file" ]]; then
    if (( SANDBOX )); then spec+=(-md "/models/$draft_file"); else spec+=(-md "$(dirname "$MODEL")/$draft_file"); fi
  fi
fi

if (( SANDBOX )); then
  command -v bwrap >/dev/null || { echo "bwrap not found (or run with SANDBOX=0)" >&2; exit 1; }
  run=(bwrap --unshare-all --share-net --die-with-parent --new-session
    --ro-bind /usr /usr --symlink usr/lib64 /lib64 --symlink usr/lib /lib --symlink usr/bin /bin --symlink usr/sbin /sbin
    --ro-bind /etc /etc --ro-bind /sys /sys --proc /proc --dev /dev --dev-bind /dev/dri /dev/dri
    --tmpfs /tmp --dir /run --ro-bind "$LLAMA" /opt/llama --ro-bind "$(dirname "$MODEL")" /models
    --setenv HOME /tmp --chdir /tmp --remount-ro /
    /opt/llama)
  model_arg="/models/$(basename "$MODEL")"
else
  run=("$LLAMA")
  model_arg="$MODEL"
fi

# --no-slots: /slots would show what other users are doing. --cors-origins localhost: only same-origin
# browser requests (the built-in UI), so web pages someone visits cannot use or read this server.
exec "${run[@]}" serve \
  -m "$model_arg" --alias "$alias_name" \
  --host "$HOST" --port "$PORT" \
  -ngl 99 -fa on \
  -ot per_layer_token_embd=CPU --load-mode mmap --lazy-mode on \
  -c $(( CTX_PER_SLOT * SLOTS )) -np "$SLOTS" \
  -b 2048 -ub "$UBATCH" \
  --cache-ram 1024 -ctxcp 8 \
  "${spec[@]}" \
  --jinja \
  --temp 1.0 --top-p 0.95 --top-k 20 --min-p 0.0 \
  --no-slots --cors-origins "$CORS_ORIGINS" \
  "$@"
# Notes (measured on this PC):
#  - All layers on the iGPU; the 11.5 GB engram table stays on SSD (--lazy-mode on).
#    --lazy-mode off loads it into RAM and gets OOM-killed.
#  - Moving MoE layers to CPU (--n-cpu-moe) or CPU-only is slower; thread count does not matter.
#  - KV cache left at f16 (it is tiny for this model, quantizing it would only cost accuracy).
