#!/usr/bin/env bash
# golden.sh - characterization tests for anything you can run from a shell.
#
#   golden.sh record <name> -- <command...>   run it, store stdout/stderr/exit code as approved
#   golden.sh check  <name> -- <command...>   run it again, fail with a diff if anything changed
#   golden.sh check-all                       re-run every recorded case (uses the stored command)
#   golden.sh list                            recorded cases
#
# Cases live in ${GOLDEN_DIR:-tests/golden}/<name>.golden (output) and <name>.cmd (the command,
# shell-quoted, re-run from the directory it was recorded in). Set GOLDEN_SCRUB to a sed -E
# expression to normalize volatile output when recording, e.g.
# GOLDEN_SCRUB='s/[0-9]{4}-[0-9]{2}-[0-9]{2}T[^ ]*/<time>/g'; it is stored with the case.
set -euo pipefail

dir=${GOLDEN_DIR:-tests/golden}
usage() { sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

run_case() { # <cwd> <command...> -> normalized combined record on stdout
    local cwd=$1; shift
    local out err code
    out=$(mktemp) err=$(mktemp)
    set +e
    (cd "$cwd" && "$@") >"$out" 2>"$err"
    code=$?
    set -e
    {
        echo "## exit: $code"
        echo "## stdout"
        cat "$out"
        echo "## stderr"
        cat "$err"
    } | if [[ -n ${scrub:-} ]]; then sed -E "$scrub"; else cat; fi
    rm -f "$out" "$err"
}

check_one() { # <name> -> 0 same, 1 changed
    local name=$1
    local cmdfile="$dir/$name.cmd" golden="$dir/$name.golden"
    [[ -f $cmdfile && -f $golden ]] || { echo "no recorded case '$name'" >&2; return 2; }
    local cwd cmd
    scrub=
    { IFS= read -r cwd; IFS= read -r cmd; IFS= read -r scrub || true; } <"$cmdfile"
    local actual
    actual=$(mktemp)
    eval "run_case \"\$cwd\" $cmd" >"$actual"
    if diff -u --label "$name (approved)" --label "$name (now)" "$golden" "$actual"; then
        echo "ok   $name"; rm -f "$actual"; return 0
    fi
    echo "FAIL $name (approve an intended change with: golden.sh record $name -- ...)"; rm -f "$actual"; return 1
}

[[ $# -ge 1 ]] || usage
action=$1; shift
case $action in
    record)
        [[ $# -ge 3 && $2 == -- ]] || usage
        name=$1; shift 2
        [[ $name =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "name: letters, digits, . _ - /" >&2; exit 2; }
        mkdir -p "$(dirname -- "$dir/$name")"
        scrub=${GOLDEN_SCRUB:-}
        { pwd; printf '%q ' "$@"; echo; printf '%s\n' "$scrub"; } >"$dir/$name.cmd"
        run_case "$PWD" "$@" >"$dir/$name.golden"
        echo "recorded $dir/$name.golden"
        ;;
    check)
        [[ $# -ge 1 ]] || usage
        check_one "$1"
        ;;
    check-all)
        status=0
        while IFS= read -r f; do
            name=${f#"$dir/"}; name=${name%.cmd}
            check_one "$name" || status=1
        done < <(find "$dir" -name '*.cmd' | sort)
        exit $status
        ;;
    list)
        find "$dir" -name '*.golden' 2>/dev/null | sed "s|^$dir/||; s|\.golden$||" | sort
        ;;
    *) usage ;;
esac
