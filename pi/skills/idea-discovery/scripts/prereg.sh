#!/usr/bin/env bash
# prereg.sh - lock preregistrations before experiments run, and verify them afterwards.
#
#   prereg.sh seal   <dir> <id>...   lock prereg-<id>.md (refused if results-<id>.md exists,
#                                    and until the shared data in <dir>/data is ready: CARD.md,
#                                    SHA256SUMS and an audit-data.md with "Audit: clean")
#   prereg.sh verify <dir>           the data is unchanged, every lock still matches, every results-<id>.md has a
#                                    lock, every results file has a "Verdict:" line, every
#                                    passing idea has an audit with an "Audit:" line, and the holdout
#                                    was released (holdout.log) before it was used
#
# The lock file is <dir>/prereg.lock: "<sha256>  prereg-<id>.md  <UTC time>" per line.
# Inside /rpi the rpi_config tool does the same (action preregister); this is the standalone rail.
set -euo pipefail

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
[[ $# -ge 2 ]] || usage
cmd=$1 dir=${2%/}
shift 2
[[ -d $dir ]] || { echo "prereg: no directory $dir" >&2; exit 2; }
lock="$dir/prereg.lock"

# The shared data set: prints what is wrong with it, nothing when it is fine.
data_problems() {
    local card="$dir/data/CARD.md" kind
    kind=$(grep -oiE '^\**Data\**:[[:space:]*]*(shared|none)' "$card" 2>/dev/null | head -1 | grep -oiE '(shared|none)$' | tr 'A-Z' 'a-z') || true
    [[ $kind != none ]] || return 0
    [[ $kind == shared ]] || { echo "data/CARD.md with a 'Data: shared' line (or 'Data: none' and why) is missing"; return 0; }
    if [[ ! -s $dir/data/SHA256SUMS ]]; then echo "data/SHA256SUMS is missing"
    else (cd "$dir/data" && sha256sum --check --quiet SHA256SUMS 2>&1) || true
    fi
    # (data sealed before the holdout rule existed goes on without it)
    if [[ ! -f $lock ]]; then
        if grep -qiE '^\**Holdout\**:[[:space:]*]*separate' "$card"; then
            grep -qE '^[0-9a-f]{64} [ *](\./)?holdout/' "$dir/data/SHA256SUMS" 2>/dev/null || echo "SHA256SUMS lists no file under holdout/"
        elif ! grep -qiE '^\**Holdout\**:[[:space:]*]*none' "$card"; then
            echo "data/CARD.md needs 'Holdout: separate' (all holdout rows only under data/holdout/) or 'Holdout: none' and why"
        fi
    fi
    grep -qiE '^\**Audit\**:[[:space:]*]*clean' "$dir/audit-data.md" 2>/dev/null || echo "audit-data.md with an 'Audit: clean' line is missing"
}

case $cmd in
seal)
    [[ $# -ge 1 ]] || usage
    bad=$(data_problems)
    [[ -z $bad ]] || { echo "prereg: the shared data is not ready: $bad" >&2; exit 1; }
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
    # runs from before the data step have no data/ folder
    if [[ -d $dir/data ]]; then
        bad=$(data_problems)
        [[ -z $bad ]] || say "shared data: $bad"
    fi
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
        if [[ -d $dir/data/holdout ]]; then # same rules as holdoutProblems() in orchestra/holdout.ts
            sum=$(awk -v id="$id" '$1 == id { print $3; exit }' "$dir/holdout.log" 2>/dev/null) || true
            v="$dir/experiments/$id/validation.md"
            if [[ -n $sum ]]; then
                [[ -f $v && $(sha256sum "$v" | cut -d' ' -f1) == "$sum" ]] || say "experiments/$id/validation.md changed after the holdout was released"
            elif [[ $verdict == pass ]]; then say "$id passed without a logged release of the holdout (release_holdout)"
            elif grep -qiE '^\**p-value\**:[[:space:]*]*[0-9.]' "$r"; then say "results-$id.md has a p-value, but the holdout was never released for it (use n/a)"
            fi
        fi
        if [[ $verdict == pass ]]; then
            a="$dir/audit-$id.md"
            [[ -f $a ]] && grep -qiE '^\**Audit\**:[[:space:]*]*(clean|flawed)' "$a" || say "$id passed but has no audit-$id.md with an 'Audit: clean|flawed' line"
        fi
    done
    ((problems == 0)) && echo "✓ preregistrations intact, results and audits complete" || { echo "$problems problem(s)"; exit 1; }
    ;;
*) usage ;;
esac
