#!/usr/bin/env bash
# Tests for qwen/ (model downloader, serve wiring, llama installer) against a FAKE Hugging Face
# on localhost: no network, no real weights, no llama. Resume, checksum, hard-link dedupe, free
# space, and "qwen4-serve.sh downloads what is missing on the first run".
#   pi/tests/qwen.test.sh        (also run by pi/tests/run.sh)
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
qwen=$(cd -- "$here/../../qwen" && pwd)
fail=0
ok() { if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi; }
command -v python3 >/dev/null || { echo "SKIP qwen tests: python3 missing"; exit 0; }
tmp=$(mktemp -d)
server_pid=""
cleanup() { [[ -n $server_pid ]] && kill "$server_pid" 2>/dev/null; rm -rf -- "$tmp"; }
trap cleanup EXIT

# ---- the fake hub: repos/<owner>/<name>/<file>; /api/models/<repo>?blobs=true; Range supported ----
mkdir -p "$tmp/hub/unsloth/Qwen4-35B-A3B-GGUF/UD-IQ4_XS" "$tmp/hub/test/repo"
head -c 300000 /dev/urandom >"$tmp/hub/test/repo/a.gguf"
cp "$tmp/hub/test/repo/a.gguf" "$tmp/hub/test/repo/same-as-a.gguf"
echo "small file" >"$tmp/hub/test/repo/b.gguf"
head -c 2000 /dev/urandom >"$tmp/hub/unsloth/Qwen4-35B-A3B-GGUF/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
head -c 1000 /dev/urandom >"$tmp/hub/unsloth/Qwen4-35B-A3B-GGUF/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf"
cat >"$tmp/hub.py" <<'PY'
import hashlib, json, os, re, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
root, logf, bad = sys.argv[1], sys.argv[2], sys.argv[3]   # bad = a file name whose published sha256 is wrong
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        m = re.match(r"^/api/models/(.+?)/revision/([^?/]+)\?blobs=true$", self.path)
        if m:
            repo = m.group(1); base = os.path.join(root, repo); sib = []
            for d, _, fs in os.walk(base):
                for f in fs:
                    p = os.path.join(d, f); data = open(p, "rb").read()
                    sha = hashlib.sha256(data).hexdigest()
                    if f == bad: sha = "0" * 64
                    sib.append({"rfilename": os.path.relpath(p, base), "size": len(data), "lfs": {"sha256": sha}})
            body = json.dumps({"siblings": sib}).encode()
            self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body); return
        m = re.match(r"^/(.+?/.+?)/resolve/([^/]+)/(.+)$", self.path)
        p = os.path.join(root, m.group(1), m.group(3)) if m else ""
        if m: open(logf + ".rev", "w").write(m.group(2))
        if not m or not os.path.isfile(p): self.send_response(404); self.end_headers(); return
        data = open(p, "rb").read(); start = 0; code = 200
        r = self.headers.get("Range")
        if r:
            start = int(re.match(r"bytes=(\d+)-", r).group(1)); code = 206
        open(logf, "a").write("%s from=%d\n" % (m.group(3), start))
        body = data[start:]
        self.send_response(code); self.send_header("Content-Length", str(len(body)))
        if code == 206: self.send_header("Content-Range", "bytes %d-%d/%d" % (start, len(data) - 1, len(data)))
        self.end_headers(); self.wfile.write(body)
HTTPServer(("127.0.0.1", int(sys.argv[4])), H).serve_forever()
PY
port=$((20000 + RANDOM % 20000))
: >"$tmp/hub.log"
python3 "$tmp/hub.py" "$tmp/hub" "$tmp/hub.log" "bad.gguf" "$port" & server_pid=$!
for _ in $(seq 1 50); do curl -sf "http://127.0.0.1:$port/api/models/test/repo/revision/main?blobs=true" >/dev/null && break; sleep 0.1; done
export HF_ENDPOINT=http://127.0.0.1:$port QWEN_HOME=$tmp/home QWEN_FREE_GB_MARGIN=0
mkdir -p "$QWEN_HOME"
models=$qwen/qwen4-models.sh

# ---- get: download, skip, resume ---------------------------------------------------------------
"$models" get test/repo sub a.gguf b.gguf >/dev/null 2>&1; ok "get: downloads the files" $?
cmp -s "$tmp/hub/test/repo/a.gguf" "$QWEN_HOME/models/sub/a.gguf" && cmp -s "$tmp/hub/test/repo/b.gguf" "$QWEN_HOME/models/sub/b.gguf"; ok "get: contents are identical" $?
ok "get: no .part file is left" $([[ -z $(ls "$QWEN_HOME"/models/sub/*.part 2>/dev/null) ]] && echo 0 || echo 1)
: >"$tmp/hub.log"
out=$("$models" get test/repo sub a.gguf b.gguf 2>&1)
ok "get: a complete folder is not downloaded again" $([[ $out == *complete* && ! -s $tmp/hub.log ]] && echo 0 || echo 1) "$out"
rm "$QWEN_HOME/models/sub/a.gguf"; head -c 100000 "$tmp/hub/test/repo/a.gguf" >"$QWEN_HOME/models/sub/a.gguf.part"
: >"$tmp/hub.log"
"$models" get test/repo sub a.gguf >/dev/null 2>&1; ok "get: resumes a partial file" $?
cmp -s "$tmp/hub/test/repo/a.gguf" "$QWEN_HOME/models/sub/a.gguf"; ok "get: the resumed file is identical" $?
ok "get: only the missing bytes were requested (Range from 100000)" $([[ $(cat "$tmp/hub.log") == "a.gguf from=100000" ]] && echo 0 || echo 1) "$(cat "$tmp/hub.log")"

# ---- dedupe, checksum, free space, unknown file ------------------------------------------------
: >"$tmp/hub.log"
"$models" get test/repo other same-as-a.gguf >/dev/null 2>&1; ok "get: identical content under another name works" $?
ok "get: ... without downloading it again (hard link)" $([[ ! -s $tmp/hub.log && $(stat -c %i "$QWEN_HOME/models/other/same-as-a.gguf") == "$(stat -c %i "$QWEN_HOME/models/sub/a.gguf")" ]] && echo 0 || echo 1) "$(cat "$tmp/hub.log")"
echo "tampered" >"$tmp/hub/test/repo/bad.gguf"
"$models" get test/repo third bad.gguf >/dev/null 2>&1; code=$?
ok "get: a SHA-256 mismatch fails" $((code == 0 ? 1 : 0))
ok "get: ... and leaves neither the file nor a .part" $([[ ! -e $QWEN_HOME/models/third/bad.gguf && ! -e $QWEN_HOME/models/third/bad.gguf.part ]] && echo 0 || echo 1)
QWEN_FREE_GB_MARGIN=99999999 "$models" get test/repo fourth b.gguf >/dev/null 2>&1; code=$?
ok "get: refuses when the disk is too small" $((code == 0 ? 1 : 0))
"$models" get test/repo fifth nothing.gguf >/dev/null 2>&1; code=$?
ok "get: a file that is not in the repo fails" $((code == 0 ? 1 : 0))
out=$(QWEN_DRY_RUN=1 "$models" get test/repo sixth b.gguf 2>&1)
ok "get: QWEN_DRY_RUN changes nothing" $([[ $out == *"dry run"* && ! -e $QWEN_HOME/models/sixth/b.gguf ]] && echo 0 || echo 1) "$out"

QWEN_REV=main "$models" get test/repo seventh b.gguf >/dev/null 2>&1
ok "get: QWEN_REV overrides the revision" $([[ $(cat "$tmp/hub.log.rev") == main ]] && echo 0 || echo 1) "$(cat "$tmp/hub.log.rev")"

# ---- qwen4-lan.sh has no built-in network name -------------------------------------------------------
out=$(env -u HOME_CONN QWEN_HOME=$tmp/home "$qwen/qwen4-lan.sh" 2>&1); code=$?
ok "lan: without HOME_CONN it refuses and says how to set it" $([[ $code -ne 0 && $out == *HOME_CONN* && $out == *lan.conf* ]] && echo 0 || echo 1) "$out"

# ---- the catalogue and qwen4-serve.sh agree on every path ----------------------------------------
for q in unsloth localweights heretic-v3 ora-3.5 ora-2.6 dealign-q4 dealign-iq2 rvn-q4; do
    want=$("$models" path "$q")
    got=$(grep -A2 -E "^ +${q//./\\.}\)" "$qwen/qwen4-serve.sh" | grep -o 'default_model="[^"]*"' | head -1 | sed 's/default_model="//; s/"$//; s#\$DIR#'"$QWEN_HOME"'#')
    ok "catalogue: QUANT=$q has the same file in qwen4-serve.sh" $([[ $want == "$got" ]] && echo 0 || echo 1) "models.sh: $want / serve.sh: $got"
done

# ---- qwen4-serve.sh: the first run downloads the weights, then starts llama --------------------------
cat >"$tmp/fake-llama" <<'EOS'
#!/usr/bin/env bash
echo "$@" >"$FAKE_LLAMA_ARGS"
EOS
chmod +x "$tmp/fake-llama"
export FAKE_LLAMA_ARGS=$tmp/llama.args
rm -rf "$QWEN_HOME/models"
mkdir -p "$tmp/bin"; ln -s "$qwen/qwen4-serve.sh" "$tmp/bin/qwen4-serve"   # as install.sh links it into ~/.local/bin
out=$(LLAMA=$tmp/fake-llama SANDBOX=0 MTP=0 "$tmp/bin/qwen4-serve" 2>&1); code=$?
ok "serve (through the symlink): first run with no weights downloads them and starts llama" $code "$out"
ok "serve: the download used the PINNED revision of the repo, not main" $([[ $(cat "$tmp/hub.log.rev") == 3260a77d6f04ad2a5b227b1915b6a1d148140fad ]] && echo 0 || echo 1) "$(cat "$tmp/hub.log.rev")"
ok "serve: llama got the downloaded model" $([[ -f $QWEN_HOME/models/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf && $(cat "$FAKE_LLAMA_ARGS") == *"-m $QWEN_HOME/models/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"* ]] && echo 0 || echo 1) "$(cat "$FAKE_LLAMA_ARGS" 2>/dev/null)"
rm -rf "$QWEN_HOME/models"
out=$(QWEN_NO_DOWNLOAD=1 LLAMA=$tmp/fake-llama SANDBOX=0 MTP=0 "$qwen/qwen4-serve.sh" 2>&1); code=$?
ok "serve: QWEN_NO_DOWNLOAD=1 does not download" $([[ $code -ne 0 && $out == *"model not found"* && ! -d $QWEN_HOME/models/UD-IQ4_XS ]] && echo 0 || echo 1) "$out"
out=$(MODEL=$tmp/nothing.gguf LLAMA=$tmp/fake-llama SANDBOX=0 MTP=0 "$qwen/qwen4-serve.sh" 2>&1); code=$?
ok "serve: a MODEL= path of your own is never replaced by a download" $([[ $code -ne 0 && $out == *"model not found"* ]] && echo 0 || echo 1) "$out"
out=$(HOST=0.0.0.0 LLAMA=$tmp/fake-llama SANDBOX=0 "$qwen/qwen4-serve.sh" 2>&1); code=$?
ok "serve: still refuses a non-loopback HOST" $([[ $code -ne 0 && $out == *refusing* ]] && echo 0 || echo 1) "$out"

# ---- install-llama.sh: nothing to do when llama is there ---------------------------------------------
mkdir -p "$tmp/hm/.local/bin"
printf '#!/bin/sh\necho "version: 1 (fake)"\n' >"$tmp/hm/.local/bin/llama"; chmod +x "$tmp/hm/.local/bin/llama"
out=$(HOME=$tmp/hm "$qwen/install-llama.sh" 2>&1); code=$?
ok "install-llama: an existing llama is left alone" $([[ $code -eq 0 && $out == *"is installed"* ]] && echo 0 || echo 1) "$out"

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
