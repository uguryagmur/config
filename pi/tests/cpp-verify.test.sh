#!/usr/bin/env bash
# Tests for pi/skills/cpp-verify/scripts/*.sh (no network, no model calls).
#   pi/tests/cpp-verify.test.sh
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
scripts=$here/../skills/cpp-verify/scripts
san=$scripts/sanitize.sh
nf=$scripts/new-findings.sh
bc=$scripts/bench-compare.sh
fail=0
skipped() { echo "SKIP $1"; }
ok() { # <name> <condition exit code> [detail]
    if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi
}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$tmp/tmp" "$tmp/home"
export TMPDIR=$tmp/tmp HOME=$tmp/home
export BENCHMARK_COMPARE_PY=

# ---- new-findings.sh: identical finding with new addresses/lines is not new; a new stack is ----
base_log=$tmp/base.log
now_same=$tmp/now-same.log
now_new=$tmp/now-new.log
cat >"$base_log" <<'EOT'
=================================================================
==111==ERROR: AddressSanitizer: heap-use-after-free on address 0x602000000014 at pc 0x000000401234 bp 0x7ffd00000010 sp 0x7ffd00000008
READ of size 4 at 0x602000000014 thread T0
    #0 0x401234 in Worker::read() /src/worker.cpp:12:5
    #1 0x401555 in main /src/main.cpp:30:1
    #2 0x7f1234 in __libc_start_main /build/glibc.c:0
SUMMARY: AddressSanitizer: heap-use-after-free /src/worker.cpp:12:5 in Worker::read()
EOT
cat >"$now_same" <<'EOT'
=================================================================
==222==ERROR: AddressSanitizer: heap-use-after-free on address 0x603000000088 at pc 0x000000402999 bp 0x7ffc11111111 sp 0x7ffc11111108
READ of size 4 at 0x603000000088 thread T0
    #0 0x402999 in Worker::read() /src/worker.cpp:41:9
    #1 0x409111 in main /usr/src/main.cpp:67:1
    #2 0x7f9999 in __libc_start_main /build/glibc.c:0
SUMMARY: AddressSanitizer: heap-use-after-free /src/worker.cpp:41:9 in Worker::read()
EOT
{
    cat "$now_same"
    cat <<'EOT'
=================================================================
==222==WARNING: ThreadSanitizer: data race (pid=222)
  Write of size 4 at 0x7b0400000000 by thread T2:
    #0 Other::write() /src/other.cpp:7 (app+0x1234)
    #1 ThreadBody::run() /src/thread.cpp:50 (app+0x5678)
    #2 start_thread /build/glibc.c:0 (libc.so.6+0x999)
  Previous read of size 4 at 0x7b0400000000 by thread T1:
    #0 Other::read() /src/other.cpp:3 (app+0x1111)
EOT
} >"$now_new"

out=$("$nf" "$base_log" "$now_same" 2>&1); code=$?
ok "new-findings: same finding at new addresses/lines is not reported" $((code == 0 ? 0 : 1)) "$out"
ok "new-findings: same-finding output does not report Worker::read as new" $([[ $out != *"Worker::read"* ]] && echo 0 || echo 1) "$out"
out=$("$nf" "$base_log" "$now_new" 2>&1); code=$?
ok "new-findings: a new finding exits 1" $((code == 1 ? 0 : 1)) "$out"
ok "new-findings: reports the new finding (Other::write)" $([[ $out == *"Other::write"* ]] && echo 0 || echo 1) "$out"
ok "new-findings: does not report the baseline finding again" $([[ $out != *"Worker::read"* ]] && echo 0 || echo 1) "$out"
out=$("$nf" "$now_same" "$now_new" 2>&1); code=$?
ok "new-findings: a ThreadSanitizer finding absent from baseline exits 1" $((code == 1 ? 0 : 1)) "$out"

# ---- bench-compare.sh: missing compare.py must print guidance and exit 2, never pass ------------
printf '{}' >"$tmp/base.json"
printf '{}' >"$tmp/new.json"
out=$(cd "$tmp" && env -u BENCHMARK_COMPARE_PY "$bc" "$tmp/base.json" "$tmp/new.json" --compare-py "$tmp/no-such-compare.py" 2>&1); code=$?
ok "bench-compare: missing compare.py exits 2" $((code == 2 ? 0 : 1)) "$out"
ok "bench-compare: prints how to get compare.py (git clone)" $([[ $out == *"git clone https://github.com/google/benchmark"* && $out == *"tools/compare.py"* ]] && echo 0 || echo 1) "$out"

# ---- sanitize.sh: real CMake projects under ASan and TSan --------------------------------------
cxx=${CXX:-c++}
have_cmake=0
command -v cmake >/dev/null 2>&1 && have_cmake=1
have_cxx=0
command -v "$cxx" >/dev/null 2>&1 && have_cxx=1
compiler_note=""
if [[ $have_cmake -eq 0 ]]; then compiler_note="cmake not installed"
elif [[ $have_cxx -eq 0 ]]; then compiler_note="C++ compiler ($cxx) not installed"; fi

sanitizer_lib() { # <asan|tsan> [extra compile flags...]
    local kind=$1; shift
    local flags
    case $kind in
        asan) flags="-fsanitize=address,undefined -fno-omit-frame-pointer" ;;
        tsan) flags="-fsanitize=thread -fno-omit-frame-pointer" ;;
    esac
    printf 'int main(){return 0;}\n' >"$tmp/probe.cpp"
    "$cxx" $flags "$tmp/probe.cpp" -o "$tmp/probe-$kind" "$@" >/dev/null 2>&1
}

if [[ $have_cmake -eq 0 || $have_cxx -eq 0 ]]; then
    skipped "sanitize.sh asan: $compiler_note"
    skipped "sanitize.sh tsan: $compiler_note"
    have_asan=0
    have_tsan=0
else
    have_asan=0 have_tsan=0
    sanitizer_lib asan && have_asan=1
    sanitizer_lib tsan -pthread && have_tsan=1
    [[ $have_asan -eq 1 ]] || skipped "sanitize.sh asan: toolchain lacks libasan/ubsan"
    [[ $have_tsan -eq 1 ]] || skipped "sanitize.sh tsan: toolchain lacks libtsan"
fi

make_project() { # <dir> <source-body> [extra cmake lines]
    mkdir -p "$1"
    printf '%s\n' "$2" >"$1/main.cpp"
    cat >"$1/CMakeLists.txt" <<EOT
cmake_minimum_required(VERSION 3.10)
project($(basename "$1") CXX)
set(CMAKE_CXX_STANDARD 17)
enable_testing()
add_executable(test_bin main.cpp)
add_test(NAME test_bin COMMAND test_bin)
$3
EOT
}

if [[ ${have_asan:-0} -eq 1 ]]; then
    uaf=$tmp/uaf
    make_project "$uaf" '
#include <cstdio>
int main() {
    int* p = new int(42);
    delete p;
    volatile int x = *p;
    return x == 42 ? 0 : 1;
}' ""
    out=$(cd "$uaf" && "$san" asan 2>&1); code=$?
    ok "sanitize: asan exits 1 on heap-use-after-free" $((code == 1 ? 0 : 1)) "$out"
    ok "sanitize: asan reports at least 1 finding" $([[ $out == *"sanitizer findings:"* && ! $out =~ "sanitizer findings: 0" ]] && echo 0 || echo 1) "$out"
    ok "sanitize: asan log saved in the default out-of-tree build dir" $([[ -s $TMPDIR/uaf-asan-build/sanitize.log ]] && echo 0 || echo 1) "$out"

    clean=$tmp/clean
    make_project "$clean" '
int main() { return 0; }' ""
    out=$(cd "$clean" && "$san" asan 2>&1); code=$?
    ok "sanitize: asan exits 0 on a clean project" $((code == 0 ? 0 : 1)) "$out"
    ok "sanitize: asan clean project has 0 findings" $([[ $out == *"sanitizer findings: 0"* ]] && echo 0 || echo 1) "$out"
fi

if [[ ${have_tsan:-0} -eq 1 ]]; then
    race=$tmp/race
    make_project "$race" '
#include <thread>
int x = 0;
int main() {
    std::thread a([] { for (int i = 0; i < 10000; ++i) x++; });
    std::thread b([] { for (int i = 0; i < 10000; ++i) x++; });
    a.join();
    b.join();
    return 0;
}' "find_package(Threads REQUIRED)
target_link_libraries(test_bin PRIVATE Threads::Threads)"
    out=$(cd "$race" && "$san" tsan 2>&1); code=$?
    ok "sanitize: tsan exits 1 on a data race" $((code == 1 ? 0 : 1)) "$out"
    ok "sanitize: tsan reports at least 1 finding" $([[ $out == *"sanitizer findings:"* && ! $out =~ "sanitizer findings: 0" ]] && echo 0 || echo 1) "$out"
    ok "sanitize: tsan log saved in the default out-of-tree build dir" $([[ -s $TMPDIR/race-tsan-build/sanitize.log ]] && echo 0 || echo 1) "$out"
fi

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
