#!/usr/bin/env bash
# Run the pi package tests against the installed pi version (no network, no model calls).
#   pi/tests/run.sh
# Copies the package to a scratch dir, links pi's own modules next to it (the extension
# imports @earendil-works/* and typebox), then runs every *.test.mts with Node's TypeScript
# support. Leaves nothing behind.
set -euo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
pkg=$(dirname -- "$here")
agent=${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}
version=$(cat "$agent/install/current-version")
modules="$agent/install/releases/$version/node_modules"
[[ -d $modules/@earendil-works ]] || { echo "pi $version not found under $agent/install" >&2; exit 1; }

rt=$(mktemp -d)
trap 'rm -rf -- "$rt"' EXIT
mkdir -p "$rt/pkg" "$rt/node_modules" "$rt/home"
cp -r "$pkg/extensions" "$pkg/skills" "$pkg/agents" "$pkg/package.json" "$rt/pkg/"
ln -s "$modules/@earendil-works" "$rt/node_modules/@earendil-works"
ln -s "$modules/typebox" "$rt/node_modules/typebox"

# Run with the orchestra's environment cleared: inside a pi subagent it exports PI_ORCHESTRA_*
# (depth, role, path, mode, owns, delegate, ...) and the extension under test would pick them up.
for v in $(compgen -v PI_ORCHESTRA_ || true); do unset "$v"; done

status=0
for t in "$here"/*.test.mts; do
    echo "== ${t##*/} (pi $version)"
    cp "$t" "$rt/"
    (cd "$rt" && RT_DIR=$rt HOME=$rt/home node --experimental-transform-types --no-warnings "${t##*/}") || status=1
done
# helper scripts of the skills (golden.sh, repo-map.mjs, ralph.sh, wp-worktree.sh, ...): plain bash tests
for t in "$here"/*.test.sh; do
    echo "== ${t##*/}"
    bash "$t" || status=1
done
exit $status
