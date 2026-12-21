#!/usr/bin/env bash
# Tests for pi/skills/ralph-loop/scripts/ralph.sh with a stub `pi` on PATH (no network,
# no model calls). Each run uses a scratch git repo and a stub that counts calls, can edit
# or commit a file, and prints the completion marker on its 3rd call.
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ralph=$(cd -- "$here/../skills/ralph-loop/scripts" && pwd)/ralph.sh
fail=0
ok() { # <name> <condition exit code> [detail]
    if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi
}
calls() { wc -l <"$1" | tr -d " "; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME=$tmp/home GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p "$HOME" "$tmp/bin"
export PATH=$tmp/bin:$PATH

cat >"$tmp/bin/pi" <<'EOT'
#!/usr/bin/env bash
set -uo pipefail
countfile=${STUB_COUNT:?}
n=1
[[ -f $countfile ]] && n=$(( $(wc -l <"$countfile") + 1 ))
printf 'call %d\n' "$n" >>"$countfile"
if [[ -n ${STUB_ARGS:-} ]]; then
    printf 'call %d: %s\n' "$n" "$*" >>"$STUB_ARGS"
fi
if [[ -n ${STUB_EDIT:-} && $n -le ${STUB_EDIT_FOR:-1} ]]; then
    mkdir -p "$(dirname -- "$STUB_EDIT")"
    printf 'stub edit %s\n' "$n" >>"$STUB_EDIT"
    if [[ ${STUB_COMMIT:-0} == 1 ]]; then
        git add -- "$STUB_EDIT"
        git commit -qm "stub edit $STUB_EDIT"
    fi
fi
if [[ -n ${STUB_STOP_ON:-} && $n -eq ${STUB_STOP_ON} ]]; then
    touch "${STUB_STOP_FILE:?}"
fi
if [[ ${STUB_MARKER_ON:-3} != 0 && $n -ge ${STUB_MARKER_ON:-3} ]]; then
    echo '<promise>COMPLETE</promise>'
fi
exit 0
EOT
chmod +x "$tmp/bin/pi"

newrepo() {
    rm -rf -- "$1"
    mkdir -p "$1"
    git -C "$1" init -q -b main
    printf 'x\n' >"$1/PROMPT.md"
    git -C "$1" add PROMPT.md
    git -C "$1" commit -qm init
}

# ---- loop stops at the completion marker (3rd call) ----------------------------------------
newrepo "$tmp/r1"
cnt=$tmp/r1.cnt args=$tmp/r1.args out=$tmp/r1.out
(cd "$tmp/r1" && STUB_COUNT=$cnt STUB_ARGS=$args "$ralph" -n 5 -d "$tmp/o1/logs" >"$out" 2>&1); code=$?
ok "ralph.sh: stops at the completion marker" $((code == 0 && $(calls "$cnt") == 3 ? 0 : 1)) "exit $code calls $(calls "$cnt")"
ok "ralph.sh: reports the iteration it stopped at" $([[ $(cat "$out") == *"done after 3 iteration(s)"* ]] && echo 0 || echo 1) "$(cat "$out")"
ok "ralph.sh: without -m/-t it does not pass --model/--thinking" $([[ $(head -1 "$args") != *"--model"* && $(head -1 "$args") != *"--thinking"* ]] && echo 0 || echo 1) "$(head -1 "$args")"

# ---- -n limit -----------------------------------------------------------------------------
newrepo "$tmp/r2"
cnt=$tmp/r2.cnt out=$tmp/r2.out
(cd "$tmp/r2" && STUB_COUNT=$cnt "$ralph" -n 2 -d "$tmp/o2/logs" >"$out" 2>&1); code=$?
ok "ralph.sh: -n limit stops after N iterations with exit 3" $((code == 3 && $(calls "$cnt") == 2 ? 0 : 1)) "exit $code calls $(calls "$cnt")"
ok "ralph.sh: reports the iteration limit" $([[ $(cat "$out") == *"iteration limit (2) reached"* ]] && echo 0 || echo 1) "$(cat "$out")"

# ---- STOP file ----------------------------------------------------------------------------
newrepo "$tmp/r3"
cnt=$tmp/r3.cnt out=$tmp/r3.out stop=$tmp/o3/STOP
(cd "$tmp/r3" && STUB_COUNT=$cnt STUB_STOP_ON=1 STUB_STOP_FILE=$stop "$ralph" -n 5 -d "$tmp/o3/logs" >"$out" 2>&1); code=$?
ok "ralph.sh: a STOP file stops the loop and is removed" $([[ $code == 0 && $(calls "$cnt") == 1 && ! -e $stop ]] && echo 0 || echo 1) "exit $code calls $(calls "$cnt")"
ok "ralph.sh: reports the STOP file" $([[ $(cat "$out") == *"STOP file found"* ]] && echo 0 || echo 1) "$(cat "$out")"

# ---- --protect ----------------------------------------------------------------------------
newrepo "$tmp/r4"
mkdir -p "$tmp/r4/tests" "$tmp/r4/src"
printf 'orig test\n' >"$tmp/r4/tests/x.txt"
printf 'orig src\n' >"$tmp/r4/src/y.txt"
git -C "$tmp/r4" add tests src && git -C "$tmp/r4" commit -qm files
cnt=$tmp/r4.cnt out=$tmp/r4.out
(cd "$tmp/r4" && STUB_COUNT=$cnt STUB_EDIT=tests/x.txt STUB_COMMIT=1 STUB_MARKER_ON=1 "$ralph" -n 5 --protect 'tests/*' -d "$tmp/o4/logs" >"$out" 2>&1); code=$?
ok "ralph.sh: --protect stops with exit 3 when a committed test file changes" $((code == 3 && $(calls "$cnt") == 1 ? 0 : 1)) "exit $code calls $(calls "$cnt") output: $(cat "$out")"
ok "ralph.sh: --protect prints the changed file" $([[ $(cat "$out") == *"tests/x.txt"* ]] && echo 0 || echo 1) "$(cat "$out")"
ok "ralph.sh: --protect resets nothing (the edit is still there)" $(grep -q 'stub edit 1' "$tmp/r4/tests/x.txt" && echo 0 || echo 1) "$(cat "$tmp/r4/tests/x.txt")"

newrepo "$tmp/r4b"
mkdir -p "$tmp/r4b/tests"
printf 'orig test\n' >"$tmp/r4b/tests/x.txt"
git -C "$tmp/r4b" add tests && git -C "$tmp/r4b" commit -qm files
cnt=$tmp/r4b.cnt out=$tmp/r4b.out
(cd "$tmp/r4b" && STUB_COUNT=$cnt STUB_EDIT=tests/x.txt STUB_COMMIT=0 "$ralph" -n 5 --protect 'tests/*' -d "$tmp/o4b/logs" >"$out" 2>&1); code=$?
ok "ralph.sh: --protect stops with exit 3 on an uncommitted working-tree edit" $((code == 3 && $(calls "$cnt") == 1 ? 0 : 1)) "exit $code calls $(calls "$cnt") output: $(cat "$out")"

newrepo "$tmp/r5"
mkdir -p "$tmp/r5/tests" "$tmp/r5/src"
printf 'orig test\n' >"$tmp/r5/tests/x.txt"
printf 'orig src\n' >"$tmp/r5/src/y.txt"
git -C "$tmp/r5" add tests src && git -C "$tmp/r5" commit -qm files
cnt=$tmp/r5.cnt out=$tmp/r5.out
(cd "$tmp/r5" && STUB_COUNT=$cnt STUB_EDIT=src/y.txt STUB_COMMIT=1 "$ralph" -n 5 --protect 'tests/*' -d "$tmp/o5/logs" >"$out" 2>&1); code=$?
ok "ralph.sh: --protect does not stop when only unprotected files change" $((code == 0 && $(calls "$cnt") == 3 ? 0 : 1)) "exit $code calls $(calls "$cnt") output: $(cat "$out")"
ok "ralph.sh: nothing was reported as protected" $([[ $(cat "$out") != *"Protected files changed"* ]] && echo 0 || echo 1) "$(cat "$out")"

# ---- flags passed to pi --------------------------------------------------------------------
newrepo "$tmp/r6"
printf 'CUSTOM PROMPT\n' >"$tmp/r6/PROMPT_custom.md"
cnt=$tmp/r6.cnt args=$tmp/r6.args out=$tmp/r6.out
sessions="$HOME/.pi/agent/orchestra/sessions/ralph-logs"
(cd "$tmp/r6" && STUB_COUNT=$cnt STUB_ARGS=$args "$ralph" -n 3 -p PROMPT_custom.md -m stub/model -t high -d "$tmp/o6/logs" >"$out" 2>&1); code=$?
line=$(head -1 "$args")
ok "ralph.sh: passes -p and --session-dir to pi" $([[ $line == *"-p --session-dir $sessions"* ]] && echo 0 || echo 1) "$line"
ok "ralph.sh: passes --model and --thinking to pi" $([[ $line == *"--model stub/model --thinking high"* ]] && echo 0 || echo 1) "$line"
ok "ralph.sh: -p selects the prompt file given" $([[ $(grep -c 'CUSTOM PROMPT' "$args") -ge 1 ]] && echo 0 || echo 1) "$(head -2 "$args")"

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
