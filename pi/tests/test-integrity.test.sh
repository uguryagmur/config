#!/usr/bin/env bash
# Tests for pi/skills/rpi-implement/scripts/test-integrity.sh (no network, no model calls):
# a scratch repo per case, git identity via env, ok/FAIL lines, exit 1 on failure.
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
script=$(cd -- "$here/../skills/rpi-implement/scripts" && pwd)/test-integrity.sh
fail=0
ok() { # <name> <condition exit code> [detail]
    if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi
}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME=$tmp/home GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p "$HOME"

# scratch repo with one C++ test file and one non-test source file, committed
newrepo() {
    rm -rf -- "$1"; mkdir -p "$1/tests" "$1/src"
    git -C "$1" init -q -b main
    cat >"$1/tests/foo_test.cc" <<'EOT'
#include <gtest/gtest.h>
TEST(Foo, Works) {
    EXPECT_EQ(1, 1);
}
EOT
    printf 'def feature():\n    return 1\n' >"$1/src/app.py"
    git -C "$1" add -A && git -C "$1" commit -qm init
}
run() { # <repo> [args...] -> sets out, code
    local repo=$1; shift
    out=$(cd "$repo" && "$script" "$@" 2>&1); code=$?
}

# 1. clean change to a test file = exit 0
newrepo "$tmp/a"
cat >>"$tmp/a/tests/foo_test.cc" <<'EOT'
TEST(Foo, More) {
    EXPECT_EQ(2, 2);
}
EOT
run "$tmp/a"
ok "clean test change exits 0" $((code == 0 ? 0 : 1)) "$out"
ok "clean test change counts added assertions" $([[ $out == *"tests/foo_test.cc"* && $out == *"assertions removed: 0, added: 1"* ]] && echo 0 || echo 1) "$out"

# 2. added GTEST_SKIP() = exit 1 and names the line
newrepo "$tmp/b"
printf 'GTEST_SKIP();\n' >>"$tmp/b/tests/foo_test.cc"
run "$tmp/b"
line=$(grep -n 'GTEST_SKIP' "$tmp/b/tests/foo_test.cc" | awk -F: '{print $1}')
ok "added GTEST_SKIP exits 1" $((code == 1 ? 0 : 1)) "$out"
ok "GTEST_SKIP is flagged with file:line and text" $([[ $out == *"tests/foo_test.cc:$line"*GTEST_SKIP* ]] && echo 0 || echo 1) "$out"

# 3. renamed test to DISABLED_x is flagged
newrepo "$tmp/c"
awk 'sub(/TEST\(Foo, Works\)/, "TEST(Foo, DISABLED_x)") { print; next } { print }' \
    "$tmp/c/tests/foo_test.cc" >"$tmp/c/new" && mv "$tmp/c/new" "$tmp/c/tests/foo_test.cc"
run "$tmp/c"
ok "renamed test DISABLED_x exits 1" $((code == 1 ? 0 : 1)) "$out"
ok "DISABLED_x is flagged" $([[ $out == *DISABLED_x* ]] && echo 0 || echo 1) "$out"

# 4. removed EXPECT_EQ line is flagged with the count
newrepo "$tmp/d"
awk '!/EXPECT_EQ\(1, 1\);/ { print }' "$tmp/d/tests/foo_test.cc" >"$tmp/d/new" && mv "$tmp/d/new" "$tmp/d/tests/foo_test.cc"
run "$tmp/d"
ok "removed EXPECT_EQ exits 1" $((code == 1 ? 0 : 1)) "$out"
ok "removed assertion is flagged" $([[ $out == *"removed assertion"*EXPECT_EQ* ]] && echo 0 || echo 1) "$out"
ok "removed assertion count is reported" $([[ $out == *"assertions removed: 1, added: 0"* ]] && echo 0 || echo 1) "$out"

# 5. deleted test file is flagged
newrepo "$tmp/e"
rm "$tmp/e/tests/foo_test.cc"
run "$tmp/e"
ok "deleted test file exits 1" $((code == 1 ? 0 : 1)) "$out"
ok "deleted test file is flagged" $([[ $out == *"deleted test file"* && $out == *"tests/foo_test.cc"* ]] && echo 0 || echo 1) "$out"

# 6. untracked new test file with pytest.mark.skip is flagged
newrepo "$tmp/f"
cat >"$tmp/f/tests/test_new.py" <<'EOT'
import pytest

@pytest.mark.skip
def test_x():
    assert True
EOT
run "$tmp/f"
ok "untracked skipped pytest file exits 1" $((code == 1 ? 0 : 1)) "$out"
ok "untracked file is listed as new and flagged" $([[ $out == *"tests/test_new.py new"* && $out == *"@pytest.mark.skip"* ]] && echo 0 || echo 1) "$out"

# 7. non-test file with the word SKIP is ignored
newrepo "$tmp/g"
printf '# SKIP me\n' >>"$tmp/g/src/app.py"
run "$tmp/g"
ok "non-test file change exits 0" $((code == 0 ? 0 : 1)) "$out"
ok "non-test file change reports no test files" $([[ $out == *"No test files changed."* ]] && echo 0 || echo 1) "$out"

# 8. no change = 'No test files changed.'
newrepo "$tmp/h"
run "$tmp/h"
ok "no change exits 0" $((code == 0 ? 0 : 1)) "$out"
ok "no change prints the message" $([[ $out == *"No test files changed."* ]] && echo 0 || echo 1) "$out"

# 9. usage / not a git repo = exit 2
cd "$tmp"
out=$("$script" a b 2>&1); code=$?
ok "too many arguments exits 2" $((code == 2 ? 0 : 1)) "$out"
mkdir -p "$tmp/nogit"
out=$(cd "$tmp/nogit" && "$script" 2>&1); code=$?
ok "not a git repo exits 2" $((code == 2 ? 0 : 1)) "$out"

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
