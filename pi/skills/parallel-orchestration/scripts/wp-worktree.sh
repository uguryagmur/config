#!/usr/bin/env bash
# wp-worktree.sh - one git worktree, branch and out-of-tree build dir per parallel work package.
#
#   wp-worktree.sh create <wp> [--base REF]  new worktree at ${TMPDIR:-/tmp}/wp-<repo>-<wp> on
#                                            branch wp/<wp> from REF (default HEAD); prints path
#   wp-worktree.sh build-dir <wp>            print ${TMPDIR:-/tmp}/wp-<repo>-<wp>-build (path only)
#   wp-worktree.sh merge <wp>...             in the main checkout: commit each worktree's changes
#                                            as "wp <wp>", merge wp/<wp> --no-ff in order; on a
#                                            conflict abort, restore main, print WP and files, exit 1
#   wp-worktree.sh remove <wp>...             delete worktree, branch and build dir
#   wp-worktree.sh list                      list this repository's WP worktrees
#
# Run inside the repository. Names must match [A-Za-z0-9._-].
set -euo pipefail

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

[[ $# -ge 1 ]] || usage
cmd=$1
shift

need_name() {
    local n=${1:-}
    [[ -n $n && $n =~ ^[A-Za-z0-9._-]+$ && $n != . && $n != .. ]] || {
        echo "bad name '$n': use letters, digits, . _ -" >&2
        exit 2
    }
}

top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "not inside a git repository" >&2; exit 1; }
# The main worktree is listed first, even when called from a linked worktree.
main=$(git -C "$top" worktree list --porcelain | sed -n 's/^worktree //p' | head -n 1)
[[ -d $main ]] || main=$top
repo=$(basename -- "$main")
base=${TMPDIR:-/tmp}
base=${base%/}
[[ -n $base ]] || base=/
path_for() { printf '%s/wp-%s-%s' "$base" "$repo" "$1"; }
build_for() { printf '%s/wp-%s-%s-build' "$base" "$repo" "$1"; }
branch_for() { printf 'wp/%s' "$1"; }

cmd_create() {
    local name="" ref="HEAD"
    while [[ $# -gt 0 ]]; do
        case $1 in
            --base)
                [[ $# -ge 2 ]] || { echo "--base needs a ref" >&2; exit 2; }
                ref=$2
                shift 2
                ;;
            --base=*) ref=${1#--base=}; shift ;;
            -*) echo "unknown option: $1" >&2; exit 2 ;;
            *)
                [[ -z $name ]] || usage
                name=$1
                shift
                ;;
        esac
    done
    need_name "$name"
    local dir branch
    dir=$(path_for "$name")
    branch=$(branch_for "$name")
    if git -C "$main" show-ref --verify --quiet "refs/heads/$branch"; then
        echo "branch $branch already exists" >&2
        exit 1
    fi
    if [[ -e $dir ]]; then
        echo "$dir already exists (remove it first)" >&2
        exit 1
    fi
    git -C "$main" rev-parse --verify --quiet "${ref}^{commit}" >/dev/null || {
        echo "base ref not found: $ref" >&2
        exit 1
    }
    git -C "$main" worktree prune # drop bookkeeping of worktrees deleted by hand, or add refuses
    git -C "$main" worktree add --quiet -b "$branch" "$dir" "$ref"
    printf '%s\n' "$dir"
}

cmd_build_dir() {
    [[ $# -eq 1 ]] || usage
    need_name "$1"
    build_for "$1"
    echo
}

cmd_merge() {
    [[ $# -ge 1 ]] || usage
    local n
    for n in "$@"; do need_name "$n"; done
    [[ $top == "$main" ]] || { echo "run merge in the main checkout ($main)" >&2; exit 1; }
    if git -C "$main" rev-parse -q --verify MERGE_HEAD >/dev/null 2>&1; then
        echo "a merge is already in progress in $main" >&2
        exit 1
    fi
    if [[ -n $(git -C "$main" status --porcelain) ]]; then
        echo "main checkout has uncommitted changes; commit or stash them first" >&2
        exit 1
    fi
    # Validate every worktree and branch before touching the main checkout.
    local dir branch cur
    for n in "$@"; do
        dir=$(path_for "$n")
        branch=$(branch_for "$n")
        if [[ ! -d $dir ]]; then
            echo "no worktree for wp $n at $dir" >&2
            exit 1
        fi
        if ! git -C "$main" show-ref --verify --quiet "refs/heads/$branch"; then
            echo "missing branch $branch" >&2
            exit 1
        fi
        cur=$(git -C "$dir" symbolic-ref --quiet --short HEAD || true)
        if [[ $cur != "$branch" ]]; then
            echo "worktree $dir is on ${cur:-detached HEAD}, expected $branch" >&2
            exit 1
        fi
    done
    local orig files
    orig=$(git -C "$main" rev-parse HEAD)
    for n in "$@"; do
        dir=$(path_for "$n")
        branch=$(branch_for "$n")
        if [[ -n $(git -C "$dir" status --porcelain) ]]; then
            git -C "$dir" add -A
            git -C "$dir" commit --quiet -m "wp $n"
        fi
        if ! git -C "$main" merge --no-ff --no-edit "$branch" >/dev/null 2>&1; then
            files=$(git -C "$main" diff --name-only --diff-filter=U || true)
            git -C "$main" merge --abort >/dev/null 2>&1 || true
            git -C "$main" reset --hard --quiet "$orig"
            if [[ -n $files ]]; then
                echo "merge conflict in wp $n (branch $branch):" >&2
            else
                echo "merge failed for wp $n (branch $branch):" >&2
            fi
            [[ -n $files ]] && printf '%s\n' "$files" | sed 's/^/  /' >&2
            exit 1
        fi
        echo "merged $branch"
    done
}

cmd_remove() {
    [[ $# -ge 1 ]] || usage
    local n dir branch
    for n in "$@"; do
        need_name "$n"
        dir=$(path_for "$n")
        branch=$(branch_for "$n")
        if [[ -d $dir ]]; then git -C "$main" worktree remove --force "$dir"; fi
        git -C "$main" worktree prune
        if git -C "$main" show-ref --verify --quiet "refs/heads/$branch"; then
            git -C "$main" branch -D --quiet "$branch"
        fi
        rm -rf -- "$(build_for "$n")"
    done
    git -C "$main" worktree prune
    echo "removed: $*"
}

cmd_list() {
    [[ $# -eq 0 ]] || usage
    git -C "$main" worktree list | grep -F "$base/wp-$repo-" || echo "no wp worktrees"
}

case $cmd in
    create) cmd_create "$@" ;;
    build-dir) cmd_build_dir "$@" ;;
    merge) cmd_merge "$@" ;;
    remove) cmd_remove "$@" ;;
    list) cmd_list "$@" ;;
    *) usage ;;
esac
