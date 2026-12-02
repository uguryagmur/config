# AGENT.md

How to build, run and test this project. Keep it short and correct - every Ralph iteration reads it.

## Build
```bash
cmake -B build -DCMAKE_EXPORT_COMPILE_COMMANDS=ON && cmake --build build -j
```

## Test
```bash
ctest --test-dir build --output-on-failure          # all
ctest --test-dir build -R <name> --output-on-failure # one unit
```

## Run
```bash
./build/app --help
```

## Checks that must pass before committing
- build without warnings (`-Werror`)
- tests of the changed unit
- formatting: `clang-format --dry-run -Werror $(git diff --name-only -- '*.cpp' '*.h')`

## Learnings
- (add short notes when a command needed several attempts, or something non-obvious about the project)
