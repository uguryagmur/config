#!/usr/bin/env bash
# Tests for pi/skills/mikado-probe/scripts/probe-worktree.sh (no network, no model calls).
#   pi/tests/probe-worktree.test.sh
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
script=$here/../skills/mikado-probe/scripts/probe-worktree.sh
fail=0
ok() { # <name> <condition exit code> [detail]
    if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi
}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME=$tmp/home GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p "$HOME" "$tmp/tmp"
export TMPDIR=$tmp/tmp
repo=$tmp/repo
mkdir -p "$repo"
git -C "$repo" init -q -b main
printf 'tracked\n' >"$repo/tracked.txt"
git -C "$repo" add -A && git -C "$repo" commit -qm init

worktree=$TMPDIR/mikado-repo-p1
builddir=$TMPDIR/mikado-repo-p1-build

out=$(cd "$repo" && "$script" create p1); code=$?
ok "create prints the worktree path" $([[ $code -eq 0 && $out == "$worktree" ]] && echo 0 || echo 1) "$out"
ok "create checks out the worktree at detached HEAD" $([[ -d $worktree && $(git -C "$worktree" rev-parse --abbrev-ref HEAD) == HEAD ]] && echo 0 || echo 1)
out=$(cd "$repo" && "$script" list)
ok "list shows the probe worktree" $([[ $out == *"$worktree"* ]] && echo 0 || echo 1) "$out"

out=$(cd "$repo" && "$script" build-dir p1); code=$?
ok "build-dir prints the out-of-tree build path" $([[ $code -eq 0 && $out == "$builddir" ]] && echo 0 || echo 1) "$out"
ok "build-dir does not create the directory" $([[ ! -e $builddir ]] && echo 0 || echo 1)

mkdir -p "$builddir"
printf 'cache\n' >"$builddir/artifact"
printf 'modified\n' >"$worktree/tracked.txt"
printf 'untracked\n' >"$worktree/untracked.txt"
(cd "$repo" && "$script" reset p1 >/dev/null 2>&1); code=$?
ok "reset succeeds" $((code == 0 ? 0 : 1))
ok "reset restores a modified tracked file" $([[ $(cat "$worktree/tracked.txt") == tracked ]] && echo 0 || echo 1)
ok "reset removes an untracked file in the worktree" $([[ ! -e $worktree/untracked.txt ]] && echo 0 || echo 1)
ok "the build dir and its files survive reset" $([[ $(cat "$builddir/artifact" 2>/dev/null) == cache ]] && echo 0 || echo 1)

(cd "$repo" && "$script" remove p1 >/dev/null 2>&1); code=$?
ok "remove succeeds" $((code == 0 ? 0 : 1))
ok "remove deletes the worktree" $([[ ! -e $worktree ]] && echo 0 || echo 1)
ok "remove deletes the build dir" $([[ ! -e $builddir ]] && echo 0 || echo 1)

for sub in create build-dir reset remove; do
    out=$(cd "$repo" && "$script" "$sub" '../escape' 2>&1); code=$?
    ok "$sub rejects a bad name" $((code == 2 ? 0 : 1)) "$out"
done

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
