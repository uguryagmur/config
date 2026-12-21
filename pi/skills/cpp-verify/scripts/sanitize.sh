#!/usr/bin/env bash
# sanitize.sh - build a CMake project out-of-tree with one sanitizer and run its tests.
#
#   sanitize.sh <asan|tsan> [--src DIR] [--build-dir DIR] [--target T] [-- extra cmake args]
#
#   asan  -fsanitize=address,undefined  (ASan + UBSan, one build)
#   tsan  -fsanitize=thread             (TSan, separate build: ASan and TSan cannot combine)
#
# Defaults: --src = git top level (or cwd), --build-dir = ${TMPDIR:-/tmp}/<repo>-<kind>-build.
# Builds with CMAKE_BUILD_TYPE=RelWithDebInfo, project flags kept, sanitizer flags added via
# CMAKE_{C,CXX}_FLAGS and the linker flags. The build dir must be outside the source tree.
# Runs `ctest --output-on-failure`, logs to BUILD/sanitize.log, prints the log path and the
# number of sanitizer findings. Exit 0 clean, 1 findings or test/build failure, 2 usage/tool error.
set -euo pipefail

usage() {
    cat <<'EOF'
usage: sanitize.sh <asan|tsan> [--src DIR] [--build-dir DIR] [--target T] [-- extra cmake args]

Build and test a CMake project in a separate out-of-tree build dir with a sanitizer.
  asan   -fsanitize=address,undefined  (ASan + UBSan; one build)
  tsan   -fsanitize=thread             (TSan; its own build, cannot combine with ASan)

  --src DIR        source tree (default: git top level, else cwd)
  --build-dir DIR  build dir (default: ${TMPDIR:-/tmp}/<repo>-<kind>-build; must be outside DIR)
  --target T       build only CMake target T (ctest still runs the suite)
  --               remaining arguments go to `cmake -S/-B` (e.g. -- -DCMAKE_CXX_COMPILER=clang++)

Log: BUILD/sanitize.log. Exit 0 = no findings and tests pass, 1 = findings/test/build failure,
2 = usage error or missing cmake.
EOF
    exit 2
}

[[ $# -ge 1 ]] || usage
kind=$1
case $kind in
    -h|--help) usage ;;
    asan|tsan) shift ;;
    *) echo "sanitize.sh: first argument must be asan or tsan" >&2; usage ;;
esac

src="" build="" target="" extra=()
while [[ $# -gt 0 ]]; do
    case $1 in
        --src) [[ $# -ge 2 ]] || usage; src=$2; shift 2 ;;
        --build-dir) [[ $# -ge 2 ]] || usage; build=$2; shift 2 ;;
        --target) [[ $# -ge 2 ]] || usage; target=$2; shift 2 ;;
        --) shift; extra=("$@"); break ;;
        -h|--help) usage ;;
        *) echo "sanitize.sh: unknown argument: $1" >&2; usage ;;
    esac
done

command -v cmake >/dev/null 2>&1 || {
    echo "sanitize.sh: cmake not found; install cmake to run sanitizer builds" >&2
    exit 2
}

if [[ -z $src ]]; then
    src=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
else
    [[ -d $src ]] || { echo "sanitize.sh: source dir not found: $src" >&2; exit 2; }
    src=$(cd -- "$src" && pwd)
fi
[[ -f $src/CMakeLists.txt ]] || { echo "sanitize.sh: no CMakeLists.txt in $src" >&2; exit 2; }

repo=$(basename -- "$src")
base=${TMPDIR:-/tmp}
[[ -n $build ]] || build="$base/$repo-$kind-build"
mkdir -p -- "$build"
build=$(cd -- "$build" && pwd)
if [[ $build == "$src" || $build == "$src"/* ]]; then
    echo "sanitize.sh: build dir must be outside the source tree: $build" >&2
    exit 2
fi

case $kind in
    asan)
        sanitize_flags="-fsanitize=address,undefined -fno-omit-frame-pointer"
        ;;
    tsan)
        sanitize_flags="-fsanitize=thread -fno-omit-frame-pointer"
        ;;
esac

# Keep project/environment flags; add only the sanitizer and frame pointers.
cxx_flags="$sanitize_flags${CXXFLAGS:+ $CXXFLAGS}"
c_flags="$sanitize_flags${CFLAGS:+ $CFLAGS}"
ld_flags="$sanitize_flags${LDFLAGS:+ $LDFLAGS}"

# Make findings fail the test even when the sanitizer would normally recover, so
# `ctest --output-on-failure` prints the report and the log contains it.
export ASAN_OPTIONS="${ASAN_OPTIONS:-detect_leaks=1}"
export UBSAN_OPTIONS="${UBSAN_OPTIONS:-halt_on_error=1:print_stacktrace=1}"
export TSAN_OPTIONS="${TSAN_OPTIONS:-halt_on_error=1}"

echo "sanitize.sh: $kind, src=$src, build=$build"
cmake -S "$src" -B "$build" \
    -DCMAKE_BUILD_TYPE=RelWithDebInfo \
    -DCMAKE_CXX_FLAGS="$cxx_flags" \
    -DCMAKE_C_FLAGS="$c_flags" \
    -DCMAKE_EXE_LINKER_FLAGS="$ld_flags" \
    -DCMAKE_SHARED_LINKER_FLAGS="$ld_flags" \
    -DCMAKE_MODULE_LINKER_FLAGS="$ld_flags" \
    ${extra[@]+"${extra[@]}"}

log="$build/sanitize.log"
: >"$log"

build_cmd=(cmake --build "$build" --parallel)
[[ -n $target ]] && build_cmd+=(--target "$target")

set +e
"${build_cmd[@]}" 2>&1 | tee -a "$log"
build_rc=${PIPESTATUS[0]}

test_rc=0
if [[ $build_rc -eq 0 ]]; then
    (cd "$build" && ctest --output-on-failure) 2>&1 | tee -a "$log"
    test_rc=${PIPESTATUS[0]}
fi
set -e

pattern='ERROR: AddressSanitizer|runtime error:|WARNING: ThreadSanitizer|ERROR: LeakSanitizer'
findings=$(grep -E -c "$pattern" "$log" || true)

echo "log: $log"
echo "sanitizer findings: $findings"
if [[ $build_rc -ne 0 ]]; then
    echo "build failed (see $log)" >&2
    exit 1
fi
if [[ $test_rc -ne 0 ]]; then
    echo "tests failed (see $log)" >&2
    exit 1
fi
if [[ ${findings:-0} -gt 0 ]]; then
    echo "sanitizer findings present (see $log)" >&2
    exit 1
fi
exit 0
