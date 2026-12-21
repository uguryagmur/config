#!/usr/bin/env bash
# Tests for pi/skills/parallel-orchestration/scripts/wp-worktree.sh (no network, no model calls).
#   pi/tests/wp-worktree.test.sh
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
script=$(cd -- "$here/../skills/parallel-orchestration/scripts" && pwd)/wp-worktree.sh
fail=0
ok() { # <name> <condition exit code> [detail]
    if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi
}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME=$tmp/home GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
export TMPDIR=$tmp/tmp
mkdir -p "$HOME" "$TMPDIR"
newrepo() { rm -rf -- "$1"; mkdir -p "$1"; git -C "$1" init -q -b main; }

# ---- clean merge in the given order, uncommitted worktree changes committed as "wp <wp>" --------
repo=$tmp/repo
newrepo "$repo"
printf 'base\n' >"$repo/a.txt"
printf 'base\n' >"$repo/b.txt"
git -C "$repo" add -A && git -C "$repo" commit -qm init
dir_a=$(cd "$repo" && "$script" create wpA)
dir_b=$(cd "$repo" && "$script" create wpB)
ok "create prints the new worktree path" $([[ $dir_a == "$TMPDIR/wp-repo-wpA" && -d $dir_a ]] && echo 0 || echo 1) "$dir_a"
ok "create checks out a new branch wp/<wp>" $([[ $(git -C "$dir_a" rev-parse --abbrev-ref HEAD) == "wp/wpA" && $(git -C "$dir_b" rev-parse --abbrev-ref HEAD) == "wp/wpB" ]] && echo 0 || echo 1)
listing=$(cd "$repo" && "$script" list)
ok "list shows the WP worktrees and branches" $([[ $listing == *wp-repo-wpA* && $listing == *wp/wpA* && $listing == *wp-repo-wpB* ]] && echo 0 || echo 1) "$listing"
printf 'A\n' >"$dir_a/a.txt"
printf 'B\n' >"$dir_b/b.txt"
out=$(cd "$repo" && "$script" merge wpA wpB 2>&1); code=$?
ok "merge of different files exits 0" $((code == 0 ? 0 : 1)) "$out"
ok "merge commits uncommitted changes in the worktree as 'wp <wp>'" $([[ $(git -C "$dir_a" log -1 --pretty=%s) == "wp wpA" && $(git -C "$dir_b" log -1 --pretty=%s) == "wp wpB" ]] && echo 0 || echo 1)
ok "both WPs' changes land in the main checkout" $([[ $(cat "$repo/a.txt") == A && $(cat "$repo/b.txt") == B ]] && echo 0 || echo 1)
merges=$(git -C "$repo" log --first-parent --merges --reverse --pretty=%s)
ok "merges happen in the order given" $([[ $merges == *"Merge branch 'wp/wpA'"*"Merge branch 'wp/wpB'"* ]] && echo 0 || echo 1) "$merges"

# ---- conflict: exit 1, main checkout unchanged and clean, no merge in progress ------------------
crepo=$tmp/conflict
newrepo "$crepo"
printf 'line one\nline two\n' >"$crepo/same.txt"
git -C "$crepo" add -A && git -C "$crepo" commit -qm init
before=$(git -C "$crepo" rev-parse HEAD)
c1=$(cd "$crepo" && "$script" create one)
c2=$(cd "$crepo" && "$script" create two)
printf 'line one\nONE\n' >"$c1/same.txt"
printf 'line one\nTWO\n' >"$c2/same.txt"
out=$(cd "$crepo" && "$script" merge one two 2>&1); code=$?
ok "merge with a conflicting line exits 1" $((code == 1 ? 0 : 1)) "$out"
ok "conflict names the WP and the conflicted file" $([[ $out == *"wp two"* && $out == *same.txt* ]] && echo 0 || echo 1) "$out"
ok "main checkout HEAD is unchanged after the conflict" $([[ $(git -C "$crepo" rev-parse HEAD) == "$before" ]] && echo 0 || echo 1) "before $before after $(git -C "$crepo" rev-parse HEAD)"
ok "main checkout is clean after the conflict" $([[ -z $(git -C "$crepo" status --porcelain) ]] && echo 0 || echo 1) "$(git -C "$crepo" status --porcelain)"
ok "no merge is in progress after the conflict" $(! git -C "$crepo" rev-parse -q --verify MERGE_HEAD >/dev/null 2>&1 && [[ ! -e $(git -C "$crepo" rev-parse --git-path MERGE_HEAD) ]] && echo 0 || echo 1)

# ---- build-dir path (path only) and remove cleans everything ------------------------------------
bd=$(cd "$repo" && "$script" build-dir wpA)
ok "build-dir prints the out-of-tree path only" $([[ $bd == "$TMPDIR/wp-repo-wpA-build" && ! -e $bd ]] && echo 0 || echo 1) "$bd"
mkdir -p "$bd"
rm_out=$(cd "$repo" && "$script" remove wpA wpB 2>&1); code=$?
ok "remove exits 0" $((code == 0 ? 0 : 1)) "$rm_out"
ok "remove deletes the worktrees, branches and build dir" $([[ ! -e $dir_a && ! -e $dir_b && ! -e $bd ]] && ! git -C "$repo" show-ref --verify --quiet refs/heads/wp/wpA && ! git -C "$repo" show-ref --verify --quiet refs/heads/wp/wpB && echo 0 || echo 1)
remaining=$(cd "$repo" && "$script" list)
ok "list has no WP worktrees left" $([[ $remaining == *"no wp worktrees"* ]] && echo 0 || echo 1) "$remaining"

# ---- bad names rejected -------------------------------------------------------------------------
bad_ok=0
for bad in '../evil' 'a/b' 'a b' ''; do
    for cmd in create build-dir remove merge; do
        if (cd "$crepo" && "$script" "$cmd" "$bad" >/dev/null 2>&1); then bad_ok=1; echo "      accepted by $cmd: '$bad'"; fi
    done
done
ok "bad names are rejected by create/build-dir/remove/merge" $bad_ok

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
