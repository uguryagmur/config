---
name: cpp-verify
description: Use when a C++ change touches concurrency, memory/lifetimes or a hot path, or an /rpi phase lists sanitizer or benchmark criteria - verifies against the start-commit baseline.
---

# C++ verification

Verify C++ changes with sanitizers and benchmarks against the start-commit baseline.

## Baseline (start commit)

- `scripts/sanitize.sh asan` and `scripts/sanitize.sh tsan`; copy each `BUILD/sanitize.log` aside as `baseline-<kind>.log` (build dir reused). Save the hot-path benchmark JSON too (Performance).
- Existing findings and failing tests are the baseline: only NEW findings and new failing tests count against a phase.

## Sanitizer matrix

- Separate out-of-tree build dirs, never in the source tree; ASan+UBSan one build, TSan another (cannot combine).
- `scripts/sanitize.sh <asan|tsan> [--src DIR] [--build-dir DIR] [--target T] [-- extra cmake args]`: RelWithDebInfo, `-fsanitize=address,undefined -fno-omit-frame-pointer` (asan) or `-fsanitize=thread` (tsan) in `CMAKE_CXX_FLAGS`+linker flags, same compiler/flags otherwise; default `${TMPDIR:-/tmp}/<repo>-<kind>-build`; `ctest --output-on-failure`; log `BUILD/sanitize.log`; prints log path + finding count; exit 1 on findings/test failures.
- Rerun both after the change: `scripts/new-findings.sh <baseline.log> <now.log>` prints findings not in baseline (kind + top 3 frame functions, addresses/lines/thread ids stripped), exits 1 if any.

## Concurrency (TSan)

Repeat and shuffle targeted tests: GoogleTest `--gtest_repeat=1000 --gtest_shuffle`; Catch2 `--order rand --rng-seed <seed>` in a loop. A failure seen once must be recorded with `rr record <cmd>` when `rr` is installed, so `rr replay` can replay it.

## Performance, only on the real hot path

- Release build, production flags; baseline and after on the SAME machine, same flags, CPU pinning (`taskset -c <cpu>`).
- `<bench> --benchmark_repetitions=20 --benchmark_out=<base|new>.json --benchmark_out_format=json` at start and after the change.
- `scripts/bench-compare.sh base.json new.json [--compare-py PATH]` runs google/benchmark `tools/compare.py benchmarks` (Mann-Whitney U); missing compare.py prints how to get it, exits 2.
- Phase fails only when the difference is statistically significant AND above the budget in `task.md`.
- Latency: compare p50/p99/p99.9, not means; explain a move with `perf stat` counters (instructions, cache-misses, branch-misses).
- Never compare across machines; record CPU model, governor, kernel with the result. Never write "should be faster" without numbers.

## Report

Results are evidence:

| check | base | now | verdict |
|---|---|---|---|
| ASan+UBSan | N findings | N new | pass/fail |
| TSan | N findings | N new | pass/fail |
| bench (metric) | base | new | within/over budget |

Tool not installed (cmake, sanitizer libs, rr, perf, compare.py): say so, do not skip silently.
