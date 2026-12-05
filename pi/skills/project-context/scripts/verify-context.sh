#!/usr/bin/env bash
# verify-context.sh - check the project-context block of an AGENTS.md.
#
#   verify-context.sh [AGENTS.md] [--timeout SECONDS] [--no-run]
#
# Inside <!-- project-context:begin --> ... <!-- project-context:end -->:
#   - runs every command of the "### Commands" table (2nd column, in backticks) from the
#     file's directory, with a timeout (default 600 s), and reports ok/FAIL and the duration;
#   - checks that every other backticked path that looks like a file or directory exists.
# --no-run only checks the paths. Exit status 1 if anything fails.
set -uo pipefail

file=AGENTS.md timeout=600 run=true
while (($#)); do
    case $1 in
        --timeout) timeout=$2; shift ;;
        --no-run) run=false ;;
        -h|--help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) file=$1 ;;
    esac
    shift
done
[[ -f $file ]] || { echo "no $file" >&2; exit 2; }
root=$(cd -- "$(dirname -- "$file")" && pwd)

block=$(awk '/<!-- project-context:begin -->/{on=1; next} /<!-- project-context:end -->/{on=0} on' "$file")
[[ -n $block ]] || { echo "no project-context block in $file (markers missing)"; exit 1; }

fail=0
echo "== commands"
commands=$(awk '/^### Commands/{on=1; next} /^### /{on=0} on && /^\|/' <<<"$block" | awk -F'|' 'NR>2 {print $3}' | sed -n 's/.*`\(.*\)`.*/\1/p')
if [[ -z $commands ]]; then
    echo "   (no commands table)"
elif ! $run; then
    echo "   (skipped: --no-run)"
else
    while IFS= read -r cmd; do
        [[ -n $cmd ]] || continue
        start=$(date +%s)
        if (cd "$root" && timeout "$timeout" bash -c "$cmd") >/tmp/verify-context.$$ 2>&1; then
            printf '   ok    %4ss  %s\n' $(($(date +%s) - start)) "$cmd"
        else
            code=$?
            printf '   FAIL  %4ss  %s  (exit %s%s)\n' $(($(date +%s) - start)) "$cmd" "$code" "$([[ $code == 124 ]] && echo ", timeout")"
            tail -5 /tmp/verify-context.$$ | sed 's/^/           /'
            fail=1
        fi
    done <<<"$commands"
    rm -f /tmp/verify-context.$$
fi

echo "== paths"
paths=$(awk '!/^\| *[a-z ()]+ *\| `/' <<<"$block" | grep -o '`[^` ]*`' | tr -d '`' | grep -E '/|\.[A-Za-z0-9]+$' | grep -vE '^(https?:|-)' | sed 's/[:#].*$//' | sort -u)
if [[ -z $paths ]]; then
    echo "   (no paths)"
else
    while IFS= read -r p; do
        if compgen -G "$root/$p" >/dev/null || [[ -e $root/$p ]]; then
            echo "   ok    $p"
        else
            echo "   MISSING  $p"
            fail=1
        fi
    done <<<"$paths"
fi
exit $fail
