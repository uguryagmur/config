#!/usr/bin/env bash
# prereg.sh - lock preregistrations before experiments run, and verify them afterwards.
#
#   prereg.sh seal   <dir> <id>...   lock prereg-<id>.md (refused if results-<id>.md exists)
#   prereg.sh verify <dir>           every lock still matches, every results-<id>.md has a
#                                    lock, every results file has a "Verdict:" line, every
#                                    passing idea has an audit with an "Audit:" line
#
# The lock file is <dir>/prereg.lock: "<sha256>  prereg-<id>.md  <UTC time>" per line.
# Inside /rpi the rpi_config tool does the same (action preregister); this is the standalone rail.
set -euo pipefail

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
[[ $# -ge 2 ]] || usage
cmd=$1 dir=${2%/}
shift 2
[[ -d $dir ]] || { echo "prereg: no directory $dir" >&2; exit 2; }
lock="$dir/prereg.lock"

case $cmd in
seal)
    [[ $# -ge 1 ]] || usage
    for id in "$@"; do
        [[ $id =~ ^[A-Za-z0-9._-]+$ ]] || { echo "prereg: bad id '$id' (letters, digits, . _ -)" >&2; exit 2; }
        f="$dir/prereg-$id.md"
        [[ -s $f ]] || { echo "prereg: $f is missing or empty" >&2; exit 1; }
        [[ ! -e "$dir/results-$id.md" ]] || { echo "prereg: results-$id.md already exists - a preregistration written after results is not one" >&2; exit 1; }
        # -F: the id is not a regex (a.b must not match axb); "  prereg-<id>.md  " is the whole field
        if [[ -f $lock ]] && grep -qF -- "  prereg-$id.md  " "$lock"; then
            echo "prereg: $id is already sealed (preregister a new version, e.g. ${id}v2, instead of editing)" >&2
            exit 1
        fi
        printf '%s  prereg-%s.md  %s\n' "$(sha256sum "$f" | cut -d' ' -f1)" "$id" "$(date -u +%FT%TZ)" >>"$lock"
        echo "sealed $id"
    done
    ;;
verify)
    problems=0
    say() { echo "✗ $*"; problems=$((problems + 1)); }
    if [[ -f $lock ]]; then
        # -F: fixed string, the whole "  prereg-<id>.md  " field, so ids are not regexes;
        # a last line without a trailing newline counts too
        while read -r sum file _ || [[ -n ${sum:-} ]]; do
            [[ -n $sum ]] || continue
            if [[ ! -f $dir/$file ]]; then say "$file is sealed but missing"
            elif [[ $(sha256sum "$dir/$file" | cut -d' ' -f1) != "$sum" ]]; then say "$file changed after sealing"
            fi
        done <"$lock"
    fi
    shopt -s nullglob
    results=("$dir"/results-*.md)
    if [[ ! -f $lock && ${#results[@]} -eq 0 ]]; then
        echo "note: no prereg.lock and no results-*.md in $dir - nothing has been preregistered yet"
        exit 0
    fi
    for r in "${results[@]}"; do
        id=${r##*/results-}; id=${id%.md}
        sealed=false
        if [[ -f $lock ]] && grep -qF -- "  prereg-$id.md  " "$lock"; then sealed=true; fi
        $sealed || say "results-$id.md has no sealed preregistration"
        # "Verdict: pass", "**Verdict:** pass", "Verdict: **pass**" (same rule as the rpi tool)
        verdict=$(grep -oiE '^\**Verdict\**:[[:space:]*]*(pass|kill)' "$r" | head -1 | grep -oiE '(pass|kill)$' | tr 'A-Z' 'a-z') || true
        [[ -n $verdict ]] || { say "results-$id.md has no 'Verdict: pass|kill' line"; continue; }
        if [[ $verdict == pass ]]; then
            a="$dir/audit-$id.md"
            [[ -f $a ]] && grep -qiE '^\**Audit\**:[[:space:]*]*(clean|flawed)' "$a" || say "$id passed but has no audit-$id.md with an 'Audit: clean|flawed' line"
        fi
    done
    ((problems == 0)) && echo "✓ preregistrations intact, results and audits complete" || { echo "$problems problem(s)"; exit 1; }
    ;;
*) usage ;;
esac
