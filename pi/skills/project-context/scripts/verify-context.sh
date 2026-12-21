#!/usr/bin/env bash
# verify-context.sh - check the project-context block of an AGENTS.md.
#
#   verify-context.sh [AGENTS.md] [--timeout SECONDS] [--no-run]
#
# Inside <!-- project-context:begin --> ... <!-- project-context:end -->:
#   - runs every command of the "Commands" table (2nd column, in backticks) from the file's
#     directory, with a timeout (default 600 s), and reports ok/FAIL and the duration; the
#     section ends at the next heading of any level;
#   - checks that every other backticked path that looks like a file or directory exists
#     (absolute paths and version numbers are skipped; a bare word counts only if it exists).
# --no-run only checks the paths. Exit status 1 if anything fails.
set -uo pipefail

file=AGENTS.md timeout=600 run=true
while (($#)); do
    case $1 in
        --timeout) timeout=$2; shift ;;
        --no-run) run=false ;;
        -h|--help) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) file=$1 ;;
    esac
    shift
done
[[ -f $file ]] || { echo "no $file" >&2; exit 2; }
root=$(cd -- "$(dirname -- "$file")" && pwd)

block=$(awk '/<!-- project-context:begin -->/{on=1; next} /<!-- project-context:end -->/{on=0} on' "$file")
[[ -n $block ]] || { echo "no project-context block in $file (markers missing)"; exit 1; }

tmp=$(mktemp)
trap 'rm -f -- "$tmp"' EXIT

fail=0
echo "== commands"
# The command is the first backticked span of the table's second cell. Cells are split on
# `|` outside backticks only, and the escaped `\|` becomes a literal `|`, so a pipeline
# (`rg foo | wc -l`) does not end the cell. Rows without a backticked span (header,
# separator) are skipped; any heading ends the section.
commands=$(awk '
function split_cells(line, out,   i, c, cell, inbt, n) {
    n = 0; cell = ""; inbt = 0
    for (i = 1; i <= length(line); i++) {
        c = substr(line, i, 1)
        if (c == "\\" && substr(line, i + 1, 1) == "|") { cell = cell "|"; i++; continue }
        if (c == "`") { inbt = !inbt; cell = cell c; continue }
        if (c == "|" && !inbt) { out[++n] = cell; cell = ""; continue }
        cell = cell c
    }
    out[++n] = cell
    return n
}
/^#+ / { insec = ($0 ~ /^#+ Commands/) ? 1 : 0; next }
insec && /^\|/ {
    if (split_cells($0, cellof) < 3) next
    if (match(cellof[3], /`[^`]*`/)) print substr(cellof[3], RSTART + 1, RLENGTH - 2)
}
' <<<"$block")
if [[ -z $commands ]]; then
    echo "   (no commands table)"
elif ! $run; then
    echo "   (skipped: --no-run)"
else
    while IFS= read -r cmd; do
        [[ -n $cmd ]] || continue
        start=$(date +%s)
        if (cd "$root" && timeout "$timeout" bash -c "$cmd") >"$tmp" 2>&1; then
            printf '   ok    %4ss  %s\n' $(($(date +%s) - start)) "$cmd"
        else
            code=$?
            printf '   FAIL  %4ss  %s  (exit %s%s)\n' $(($(date +%s) - start)) "$cmd" "$code" "$([[ $code == 124 ]] && echo ", timeout")"
            tail -5 "$tmp" | sed 's/^/           /'
            fail=1
        fi
    done <<<"$commands"
fi

echo "== paths"
paths=$(awk '!/^\| *[a-z ()]+ *\| `/' <<<"$block" \
    | grep -o '`[^` ]*`' | tr -d '`' \
    | grep -vE '^(https?:|mailto:|-)' \
    | sed 's/[:#].*$//' \
    | grep -vE '^(/|~)' \
    | grep -vE '^[0-9][0-9.]*$' \
    | grep . | sort -u)
if [[ -z $paths ]]; then
    echo "   (no paths)"
else
    while IFS= read -r p; do
        [[ -n $p ]] || continue
        # compgen -G echoes a pattern with a trailing slash back even when nothing matches, so a
        # missing `dir/` passed; check `dir` and require a directory when the slash was there
        want_dir=false
        if [[ $p == */ ]]; then want_dir=true; p=${p%/}; fi
        if $want_dir && [[ -e $root/$p && ! -d $root/$p ]]; then echo "   NOT A DIR  $p/"; fail=1; continue; fi
        # a bare word (`tmux`, `cargo`) is only a path when it exists here
        $want_dir || [[ $p == */* || -e $root/$p || -n $(compgen -G "$root/$p") ]] || continue
        if [[ -e $root/$p ]] || compgen -G "$root/$p" >/dev/null; then
            echo "   ok    $p"
        else
            echo "   MISSING  $p"
            fail=1
        fi
    done <<<"$paths"
fi
exit $fail
