#!/usr/bin/env bash
# test-integrity.sh [<base-ref>] - list test files changed since <base-ref> (default HEAD) and
# flag newly added skips/disables and removed assertions in the working tree.
# Exit 0 = no red flags, 1 = red flags (output still printed), 2 = usage / not a git repo.
set -euo pipefail

if [[ $# -gt 1 ]]; then
    echo "usage: test-integrity.sh [<base-ref>]" >&2
    exit 2
fi
if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "error: not a git repository" >&2
    exit 2
fi
root=$(git rev-parse --show-toplevel)
cd "$root"

if [[ $# -eq 1 ]]; then
    base=$1
    if ! git rev-parse --verify --quiet "${base}^{commit}" >/dev/null; then
        echo "error: unknown base ref: $base" >&2
        exit 2
    fi
elif git rev-parse --verify --quiet 'HEAD^{commit}' >/dev/null; then
    base=HEAD
else
    base=4b825dc642cb6eb9a060e54bf8d69288fbee4904 # empty tree, unborn HEAD
fi

skip_re='DISABLED_|GTEST_SKIP|SKIP\(|#if 0|\[!mayfail\]|\[\.\]|\[!hide\]|@pytest\.mark\.skip|@unittest\.skip|pytest\.skip\(|xfail|\.skip\(|(^|[^[:alnum:]_])xit\(|(^|[^[:alnum:]_])xdescribe\(|it\.todo|#\[ignore\]|t\.Skip\('
assert_re='EXPECT_|ASSERT_|REQUIRE|CHECK\(|assert|expect\(|assert_eq!|t\.Error'

is_test_file() {
    local p=${1,,}
    case "/$p/" in
        */test/*|*/tests/*|*/spec/*|*/__tests__/*|*/testing/*) return 0 ;;
    esac
    local b=${p##*/}
    [[ $b == *_test.* || $b == *_tests.* || $b == *.test.* || $b == *.spec.* || $b == test_*.* || $b == *test.* || $b == *tests.* ]]
}

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
: >"$tmp/files"
: >"$tmp/flags"
changed_count=0
flag_count=0
added_assertions=0
removed_assertions=0

# Scan the added/removed lines collected in $tmp/added and $tmp/removed for one test file.
flag_lines() {
    local f=$1 n_added n_removed k
    n_added=$(grep -cE "$assert_re" "$tmp/added" 2>/dev/null || true)
    n_removed=$(grep -cE "$assert_re" "$tmp/removed" 2>/dev/null || true)
    added_assertions=$((added_assertions + n_added))
    removed_assertions=$((removed_assertions + n_removed))
    k=$(grep -cE "$skip_re" "$tmp/added" 2>/dev/null || true)
    if (( k > 0 )); then
        grep -E "$skip_re" "$tmp/added" | awk -F'\t' '{print "- " $1 ": " $2}' >>"$tmp/flags"
        flag_count=$((flag_count + k))
    fi
    if (( n_removed > 0 )); then
        grep -E "$assert_re" "$tmp/removed" | awk -v f="$f" '{print "- " f ": removed assertion: " $0}' >>"$tmp/flags"
        flag_count=$((flag_count + n_removed))
    fi
}

# Tracked changes (staged and unstaged) against base.
while IFS=$'\t' read -r status f; do
    [[ -n ${f:-} ]] || continue
    is_test_file "$f" || continue
    changed_count=$((changed_count + 1))
    : >"$tmp/added"
    : >"$tmp/removed"
    stats=$(git diff --numstat --no-renames "$base" -- "$f" | awk -F'\t' 'NR==1{a=$1;r=$2} END{print a"\t"r}')
    IFS=$'\t' read -r added removed <<<"$stats"
    [[ $added =~ ^[0-9]+$ ]] || added=0
    [[ $removed =~ ^[0-9]+$ ]] || removed=0
    case $status in
        D) echo "- $f deleted (-$removed)" >>"$tmp/files" ;;
        A) echo "- $f new (+$added/-0)" >>"$tmp/files" ;;
        *) echo "- $f +$added/-$removed" >>"$tmp/files" ;;
    esac
    git diff -U0 --no-color --no-renames "$base" -- "$f" | awk -v f="$f" -v af="$tmp/added" -v rf="$tmp/removed" '
        /^@@ / {
            match($0, /\+[0-9]+/)
            n = substr($0, RSTART + 1, RLENGTH - 1) + 0
            next
        }
        /^\+\+\+|^---/ { next }
        /^\+/ { printf "%s:%d\t%s\n", f, n, substr($0, 2) >> af; n++; next }
        /^-/ { print substr($0, 2) >> rf }
    '
    flag_lines "$f"
    if [[ $status == D ]]; then
        echo "- $f: deleted test file" >>"$tmp/flags"
        flag_count=$((flag_count + 1))
    fi
done < <(git diff --name-status --no-renames "$base")

# Untracked files are new files.
while IFS= read -r f; do
    [[ -n $f ]] || continue
    is_test_file "$f" || continue
    changed_count=$((changed_count + 1))
    : >"$tmp/added"
    : >"$tmp/removed"
    lines=$(awk 'END{print NR}' "$f")
    echo "- $f new (+$lines/-0)" >>"$tmp/files"
    awk -v f="$f" -v af="$tmp/added" '{ printf "%s:%d\t%s\n", f, NR, $0 >> af }' "$f"
    flag_lines "$f"
done < <(git ls-files -o --exclude-standard)

if (( changed_count == 0 )); then
    echo "No test files changed."
    exit 0
fi

echo "## Test files changed"
cat "$tmp/files"
echo
echo "## Red flags"
if (( flag_count > 0 )); then
    cat "$tmp/flags"
else
    echo "none"
fi
echo
echo "assertions removed: $removed_assertions, added: $added_assertions"
if (( flag_count > 0 )); then
    exit 1
fi
exit 0
