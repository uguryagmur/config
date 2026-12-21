#!/usr/bin/env bash
# probe-worktree.sh - throwaway git worktrees for Mikado probes.
#
#   probe-worktree.sh create    <name>   new detached worktree at HEAD, prints its path
#   probe-worktree.sh build-dir <name>   print the out-of-tree build dir (not created; survives reset)
#   probe-worktree.sh reset     <name>   discard every change in it (back to HEAD)
#   probe-worktree.sh remove    <name>   delete it, its build dir and its git bookkeeping
#   probe-worktree.sh list               probe worktrees of this repository
#
# Run inside the repository. Worktrees live in ${TMPDIR:-/tmp}/mikado-<repo>-<name>, share
# the repository's object store (cheap to create) and never touch the real working tree.
# Builds go outside the worktree (${TMPDIR:-/tmp}/mikado-<repo>-<name>-build) so
# `git clean -fdx` cannot delete them.
set -euo pipefail

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
[[ $# -ge 1 ]] || usage
cmd=$1 name=${2:-}

# names end up in a path and in git's worktree list: keep them boring
need_name() { [[ -n $name && $name =~ ^[A-Za-z0-9._-]+$ ]] || { echo "name: letters, digits, . _ -" >&2; exit 2; }; }

top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "not inside a git repository" >&2; exit 1; }
repo=$(basename -- "$top")
base=${TMPDIR:-/tmp}
path_for() { printf '%s/mikado-%s-%s' "$base" "$repo" "$1"; }
build_for() { printf '%s/mikado-%s-%s-build' "$base" "$repo" "$1"; }

case $cmd in
    create)
        need_name
        dir=$(path_for "$name")
        [[ -e $dir ]] && { echo "$dir already exists (remove it first)" >&2; exit 1; }
        git -C "$top" worktree prune # drop bookkeeping of worktrees deleted by hand, or add refuses
        git -C "$top" worktree add --quiet --detach "$dir" HEAD
        echo "$dir"
        ;;
    build-dir)
        need_name
        echo "$(build_for "$name")"
        ;;
    reset)
        need_name
        dir=$(path_for "$name")
        git -C "$dir" reset --quiet --hard HEAD
        git -C "$dir" clean --quiet -fdx
        echo "reset $dir"
        ;;
    remove)
        need_name
        dir=$(path_for "$name")
        bdir=$(build_for "$name")
        if [[ -d $dir ]]; then git -C "$top" worktree remove --force "$dir"; fi
        rm -rf -- "$bdir"
        git -C "$top" worktree prune
        echo "removed $dir"
        ;;
    list)
        git -C "$top" worktree list | grep -F "$base/mikado-$repo-" || echo "no probe worktrees"
        ;;
    *) usage ;;
esac
