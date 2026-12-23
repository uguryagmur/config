---
name: cpp-verify
description: Use when a C++ change touches concurrency, memory/lifetimes or a hot path, or an /rpi phase lists sanitizer or benchmark criteria - verifies against the start-commit baseline.
---

# C++ verification

Compare sanitizer findings and benchmarks with a baseline from the start commit. Only new findings, new test failures and over-budget slowdowns count against the change.

## Sanitizers

1. At the start commit, run `scripts/sanitize.sh asan` and `scripts/sanitize.sh tsan`. Copy each `BUILD/sanitize.log` aside, because the build directory is reused.
2. After the change, run both again and compare: `scripts/new-findings.sh <baseline.log> <now.log>` prints the findings that are not in the baseline and exits 1 if there are any. It matches on kind and top three frames, so moved lines and addresses do not count as new.

`sanitize.sh <asan|tsan> [--src DIR] [--build-dir DIR] [--target T] [-- extra cmake args]` builds out of tree (default `${TMPDIR:-/tmp}/<repo>-<kind>-build`) and runs `ctest`. `asan` includes UBSan. TSan needs its own build because the two cannot be combined.

For concurrent code one clean TSan run proves little, so repeat and shuffle the targeted tests: GoogleTest `--gtest_repeat=1000 --gtest_shuffle`, Catch2 `--order rand --rng-seed <seed>` in a loop. When a failure shows up once, capture it with `rr record <cmd>` if `rr` is installed.

## Performance (only on the real hot path)

1. Use a Release build with production flags. Run base and new on the same machine with the same flags, pinned to one CPU: `taskset -c <cpu> <bench> --benchmark_repetitions=20 --benchmark_out=<base|new>.json --benchmark_out_format=json`.
2. `scripts/bench-compare.sh base.json new.json [--compare-py PATH]` runs google/benchmark's `compare.py` with a Mann-Whitney U test. It exits 2 and says how to get `compare.py` when it is missing.
3. A phase fails when the slowdown is statistically significant **and** above the budget in `task.md`. For latency compare p50/p99/p99.9 rather than means, and use `perf stat` counters to explain a move.

## Report

| check | base | now | verdict |
|---|---|---|---|
| ASan+UBSan | N findings | N new | pass/fail |
| TSan | N findings | N new | pass/fail |
| bench (metric) | base | new | within/over budget |

Add the CPU model, governor and kernel. Performance claims need numbers from this comparison. Name every check you could not run and the missing tool.
