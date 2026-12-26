#!/usr/bin/env bash
# new-findings.sh - report sanitizer findings in now.log that are not in baseline.log.
#
#   new-findings.sh <baseline.log> <now.log>
#
# Each finding is normalized to a stable key: sanitizer kind + the top 3 frame function
# names. Addresses, file paths, line numbers, thread ids and pids are stripped, so the same
# bug in a later run matches the baseline; a different bug prints as NEW.
# Exit 0 = no new findings, 1 = new findings printed, 2 = usage/IO error.
set -euo pipefail
export LC_ALL=C # sort and comm must agree on the order

usage() {
    cat <<'EOF'
usage: new-findings.sh <baseline.log> <now.log>

Compare two sanitize.sh logs and print the sanitizer findings that are new in now.log.
Key = sanitizer kind + top 3 frame function names (addresses, lines, thread ids stripped).
Exit 0 = no new findings, 1 = new findings, 2 = usage or unreadable log.
EOF
    exit 2
}

case ${1:-} in -h|--help) usage ;; esac
[[ $# -eq 2 ]] || usage
[[ -r $1 ]] || { echo "new-findings.sh: cannot read baseline log: $1" >&2; exit 2; }
[[ -r $2 ]] || { echo "new-findings.sh: cannot read current log: $2" >&2; exit 2; }

keys() { # <log> -> one normalized key per finding
    awk '
    function flush() {
        if (kind == "") return
        if (nf > 0) {
            k = kind
            for (i = 1; i <= nf && i <= 3; i++) k = k "|" frames[i]
        } else {
            h = header
            gsub(/0x[0-9a-fA-F]+/, "0xADDR", h)
            gsub(/thread T[0-9]+/, "thread T", h)
            gsub(/pid=[0-9]+/, "pid=N", h)
            gsub(/tid=[0-9]+/, "tid=N", h)
            gsub(/:[0-9]+:[0-9]+/, ":LINE", h)
            k = kind "|" h
        }
        if (!(k in seen)) { seen[k] = 1; print k }
        kind = ""; nf = 0; header = ""
    }
    function addframe(line) {
        if (nf >= 3) return
        sub(/^[ \t]*#[0-9]+[ \t]+/, "", line)
        sub(/^0x[0-9a-fA-F]+[ \t]+in[ \t]+/, "", line)
        sub(/[ \t]+\([^()]*\+0x[0-9a-fA-F]+\)[ \t]*$/, "", line)
        sub(/[ \t]+[^ \t]+:[0-9]+(:[0-9]+)?[ \t]*$/, "", line)
        gsub(/[ \t]+$/, "", line)
        if (line == "") return
        nf++
        frames[nf] = line
    }
    /ERROR: AddressSanitizer/      { flush(); kind = "AddressSanitizer"; header = $0; next }
    /WARNING: ThreadSanitizer/     { flush(); kind = "ThreadSanitizer";  header = $0; next }
    /ERROR: LeakSanitizer/         { flush(); kind = "LeakSanitizer";    header = $0; next }
    /runtime error:/               { flush(); kind = "UBSan";            header = $0; next }
    /^[ \t]*#[0-9]+[ \t]/         { if (kind != "") addframe($0); next }
    END { flush() }
    ' "$1"
}

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
LC_ALL=C

keys "$1" | LC_ALL=C sort -u >"$tmp/base.keys"
keys "$2" | LC_ALL=C sort -u >"$tmp/now.keys"
comm -13 "$tmp/base.keys" "$tmp/now.keys" >"$tmp/new.keys"

if [[ -s $tmp/new.keys ]]; then
    echo "new sanitizer findings (not in baseline):"
    sed 's/^/  NEW  /' "$tmp/new.keys"
    exit 1
fi
echo "no new sanitizer findings"
exit 0
