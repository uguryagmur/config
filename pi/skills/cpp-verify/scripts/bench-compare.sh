#!/usr/bin/env bash
# bench-compare.sh - compare two google/benchmark JSON results with google/benchmark's compare.py.
#
#   bench-compare.sh <base.json> <new.json> [--compare-py PATH]
#
# Locates compare.py from --compare-py, $BENCHMARK_COMPARE_PY, common install/tree paths,
# compile_commands.json or a local _deps/tools tree, then runs:
#   python3 <compare.py> benchmarks <base.json> <new.json>
# If compare.py cannot be found, prints how to get it and exits 2 (never passes silently).
# Exit status: compare.py's status (0 = printed comparison), or 2 for usage/missing tool/input.
set -euo pipefail

usage() {
    cat <<'EOF'
usage: bench-compare.sh <base.json> <new.json> [--compare-py PATH]

Compare two google/benchmark JSON files with google/benchmark's tools/compare.py
(Mann-Whitney U test). Locates compare.py via --compare-py, $BENCHMARK_COMPARE_PY,
common paths, compile_commands.json or a local benchmark/_deps tree.
If compare.py is missing, prints how to get it and exits 2.
EOF
    exit 2
}

missing_help() {
    cat >&2 <<'EOF'
bench-compare.sh: google/benchmark tools/compare.py not found.

compare.py is not part of this repo. Get it with:
  git clone https://github.com/google/benchmark
Then run it directly:
  python3 ./benchmark/tools/compare.py benchmarks <base.json> <new.json>
or point this script at it:
  scripts/bench-compare.sh <base.json> <new.json> --compare-py ./benchmark/tools/compare.py
  BENCHMARK_COMPARE_PY=./benchmark/tools/compare.py scripts/bench-compare.sh <base.json> <new.json>
EOF
}

explicit=""
args=()
while [[ $# -gt 0 ]]; do
    case $1 in
        --compare-py) [[ $# -ge 2 ]] || usage; explicit=$2; shift 2 ;;
        -h|--help) usage ;;
        -*) echo "bench-compare.sh: unknown option: $1" >&2; usage ;;
        *) args+=("$1"); shift ;;
    esac
done
[[ ${#args[@]} -eq 2 ]] || usage
base=${args[0]}
new=${args[1]}

compare_py=""
if [[ -n $explicit ]]; then
    if [[ -f $explicit ]]; then
        compare_py=$explicit
    else
        echo "bench-compare.sh: --compare-py not found: $explicit" >&2
        missing_help
        exit 2
    fi
elif [[ -n ${BENCHMARK_COMPARE_PY:-} ]]; then
    if [[ -f $BENCHMARK_COMPARE_PY ]]; then
        compare_py=$BENCHMARK_COMPARE_PY
    else
        echo "bench-compare.sh: BENCHMARK_COMPARE_PY not found: $BENCHMARK_COMPARE_PY" >&2
        missing_help
        exit 2
    fi
fi

if [[ -z $compare_py ]]; then
    for c in \
        ./tools/compare.py \
        ./tools/google-benchmark/tools/compare.py \
        ./third_party/benchmark/tools/compare.py \
        /usr/share/google-benchmark/tools/compare.py \
        /usr/local/share/google-benchmark/tools/compare.py \
        /usr/share/benchmark/tools/compare.py \
        /usr/local/share/benchmark/tools/compare.py; do
        if [[ -f $c ]]; then compare_py=$c; break; fi
    done
fi

if [[ -z $compare_py ]]; then
    found=$(find . -maxdepth 7 -type f -path '*/tools/compare.py' \
        \( -path '*benchmark*' -o -path '*_deps*' \) -print -quit 2>/dev/null || true)
    [[ -n $found ]] && compare_py=$found
fi

# A build tree's compile_commands.json points at the benchmark source checkout
# (e.g. .../build/_deps/benchmark-src/include); walk up from those paths to tools/compare.py.
if [[ -z $compare_py ]]; then
    for cc in compile_commands.json build/compile_commands.json cmake-build-*/compile_commands.json; do
        [[ -f $cc ]] || continue
        while IFS= read -r p; do
            [[ -n $p ]] || continue
            d=$p
            for _ in 1 2 3 4 5 6; do
                if [[ -f $d/tools/compare.py ]]; then
                    compare_py=$d/tools/compare.py
                    break 2
                fi
                nd=$(dirname -- "$d")
                [[ $nd == "$d" ]] && break
                d=$nd
            done
        done < <(grep -oE '/[^"[:space:]]*benchmark[^"[:space:]]*' "$cc" 2>/dev/null | sort -u)
    done
fi

if [[ -z $compare_py ]]; then
    missing_help
    exit 2
fi

[[ -r $base ]] || { echo "bench-compare.sh: cannot read base JSON: $base" >&2; exit 2; }
[[ -r $new ]] || { echo "bench-compare.sh: cannot read new JSON: $new" >&2; exit 2; }

echo "bench-compare.sh: using $compare_py" >&2
if command -v python3 >/dev/null 2>&1; then
    exec python3 "$compare_py" benchmarks "$base" "$new"
elif [[ -x $compare_py ]]; then
    exec "$compare_py" benchmarks "$base" "$new"
else
    echo "bench-compare.sh: python3 not found (needed to run $compare_py)" >&2
    exit 2
fi
