# C++ verification

## For humans: what this does and why

A change can compile, pass every unit test, and still be a regression: a "correct" refactor
that adds an allocation or a lock on the hot path costs latency in production, and a race or
a lifetime bug usually never shows up in a single test run. Tests check what you thought to
assert; sanitizers check what actually happens, and benchmarks check what it costs.

This skill runs both for a C++ change, always against a **baseline recorded at the start
commit**: sanitizer findings that already existed are not blamed on the change, and benchmark
numbers are compared on the same machine, with the same flags and CPU pinning. Only new
sanitizer findings and statistically significant, over-budget slowdowns fail a phase. The
result is evidence - a short table of baseline, now and verdict - not a claim.

```mermaid
flowchart TD
    S(["start commit: baseline"]) --> SA["sanitize.sh asan (ASan+UBSan) and tsan (TSan), separate out-of-tree build dirs"]
    S --> BB["Release bench at start: base.json, 20 reps, taskset"]
    SA --> B["save baseline sanitizer logs"]
    BB --> BJ["save baseline benchmark JSON"]
    B --> C["make the change"]
    BJ --> C
    C --> NA["sanitize.sh asan + tsan again"]
    C --> NB["Release bench, same flags and CPU pinning: new.json"]
    NA --> NF{"new-findings.sh: new findings?"}
    NB --> BC{"bench-compare.sh: significant AND over budget?"}
    NF -->|yes| F["phase fails: evidence in the report"]
    NF -->|no| R["report table: check, baseline, now, verdict"]
    BC -->|yes| F
    BC -->|no| R
    R --> OK(["verdict backed by numbers"])
```

What you get:

- sanitizer logs for ASan+UBSan and TSan in out-of-tree build dirs, plus the count of **new**
  findings versus the start-commit baseline;
- a benchmark comparison with repetitions and a significance test, with the CPU model,
  governor and kernel recorded;
- a short table: check, baseline, now, verdict.

## Tool background

- **ASan + UBSan vs TSan.** AddressSanitizer catches use-after-free, buffer overflows,
  leaks (LeakSanitizer) and UndefinedBehaviorSanitizer catches UB. ThreadSanitizer catches
  data races. ASan and TSan both need their own runtime/shadow memory and cannot be combined
  in one build; they get one out-of-tree build dir each. Building out of tree keeps the
  source tree clean and the sanitizer flags out of the production build.
- **Baseline of existing findings.** On a real code base the sanitizers are rarely silent at
  the start commit. A phase owns only the findings it introduces, so the baseline log is
  recorded first and compared by normalized key (sanitizer kind + top 3 frame function names,
  with addresses, line numbers and thread ids stripped): the same bug with a different address
  or line matches the baseline; a different call stack is new.
- **Why repeat and shuffle.** A data race needs a particular interleaving; one run proves
  nothing. GoogleTest can repeat and shuffle its tests (`--gtest_repeat`, `--gtest_shuffle`),
  Catch2 randomizes order (`--order rand --rng-seed`) in a loop. When a race does show up
  once, `rr record` saves the execution so `rr replay` can reproduce it deterministically
  instead of guessing (needs rr installed and supported CPU permissions).
- **Benchmarks with google/benchmark.** The baseline JSON is saved with 20 repetitions
  (`--benchmark_out`, `--benchmark_out_format=json`). `tools/compare.py benchmarks base.json
  new.json` compares them and supports a Mann-Whitney U test, a non-parametric significance
  test that does not assume normally distributed timings. A difference only fails a phase when
  it is statistically significant **and** above the budget stated in `task.md`. For latency
  code compare percentiles (p50/p99/p99.9), because means hide tail latency. When a number
  moves, `perf stat` counters (instructions, cache-misses, branch-misses) say why.
- **Same machine only.** CPU model, frequency governor and kernel change timings by more than
  most changes do; the skill records them and never compares across machines. `taskset -c`
  pins the benchmark to one CPU for both runs.

## Commands

| What | Command |
|---|---|
| ASan + UBSan build and tests | `scripts/sanitize.sh asan` |
| TSan build and tests | `scripts/sanitize.sh tsan` |
| own source/build dir, target, extra flags | `scripts/sanitize.sh tsan --src . --build-dir /tmp/x-tsan-build --target unit_tests -- -DCMAKE_CXX_COMPILER=clang++` |
| new findings vs baseline | `scripts/new-findings.sh baseline-asan.log /tmp/x-asan-build/sanitize.log` |
| baseline benchmark | `taskset -c 2 ./build/bench --benchmark_repetitions=20 --benchmark_out=base.json --benchmark_out_format=json` |
| after the change | `taskset -c 2 ./build/bench --benchmark_repetitions=20 --benchmark_out=new.json --benchmark_out_format=json` |
| compare | `scripts/bench-compare.sh base.json new.json [--compare-py PATH]` |
| repeat/shuffle GoogleTest under TSan | `./build/race_tests --gtest_repeat=1000 --gtest_shuffle` |
| record a flaky failure | `rr record ./build/race_tests --gtest_filter=...` then `rr replay` |

If a tool is missing (cmake, sanitizer runtime, `rr`, `perf`, `compare.py`), the scripts say so
and exit non-zero or print how to get the tool; the report states it too. `bench-compare.sh`
prints the exact `git clone https://github.com/google/benchmark` command and expected path
when `compare.py` is not found, and exits 2.

Agent instructions: [SKILL.md](SKILL.md).
