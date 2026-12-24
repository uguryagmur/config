#!/usr/bin/env bash
# Tests for the helper scripts of the skills (no network, no model calls). Every case here is
# a bug that once produced a FALSE PASS or silently truncated output, so each test checks that
# the script fails / reports where it must.
#   pi/tests/scripts.test.sh        (also run by pi/tests/run.sh)
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
skills=$(cd -- "$here/../skills" && pwd)
fail=0
ok() { # <name> <condition exit code> [detail]
    if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi
}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME=$tmp/home GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p "$HOME"
newrepo() { rm -rf -- "$1"; mkdir -p "$1"; git -C "$1" init -q -b main; }

# ---- golden.sh: a case recorded in one checkout must check the checkout it runs in ----------
golden=$skills/characterization-tests/scripts/golden.sh
newrepo "$tmp/a"
mkdir -p "$tmp/a/sub"
printf 'hello\n' >"$tmp/a/sub/data.txt"
git -C "$tmp/a" add -A && git -C "$tmp/a" commit -qm init
(cd "$tmp/a/sub" && "$golden" record cat-data -- cat data.txt >/dev/null)
(cd "$tmp/a/sub" && "$golden" check cat-data >/dev/null 2>&1); ok "golden: check passes on the unchanged checkout" $?
git -C "$tmp/a" add -A && git -C "$tmp/a" commit -qm golden
cp -r "$tmp/a" "$tmp/b"
printf 'changed\n' >"$tmp/b/sub/data.txt"
out=$(cd "$tmp/b/sub" && "$golden" check cat-data 2>&1); code=$?
ok "golden: the copy with changed code FAILS (was a false pass: it re-ran in the original checkout)" $((code == 0 ? 1 : 0)) "$out"
(cd "$tmp/a/sub" && "$golden" check cat-data >/dev/null 2>&1); ok "golden: the original still passes" $?
mkdir -p "$tmp/a/sub/tests/golden"; printf '%s\nprintf hello\\n \n\n' "$tmp/a/sub" >"$tmp/a/sub/tests/golden/old.cmd"; printf '## exit: 0\n## stdout\nhello\n## stderr\n' >"$tmp/a/sub/tests/golden/old.golden"
out=$(cd "$tmp/a/sub" && "$golden" check old 2>&1)
ok "golden: an old absolute-path case still runs (with a warning only for other checkouts)" $([[ $out != *malformed* ]] && echo 0 || echo 1) "$out"

# ---- verify-context.sh: a missing `dir/` is MISSING, not ok --------------------------------------
vc=$skills/project-context/scripts/verify-context.sh
newrepo "$tmp/c"
mkdir -p "$tmp/c/src/present_dir"
touch "$tmp/c/src/file.txt"
cat >"$tmp/c/AGENTS.md" <<'EOT'
<!-- project-context:begin -->
## Project context

### Layout
- `src/present_dir/` exists, `src/missing_dir/` does not, `src/file.txt/` is a file used as a dir.
<!-- project-context:end -->
EOT
out=$("$vc" "$tmp/c/AGENTS.md" --no-run 2>&1); code=$?
ok "verify-context: a missing directory with a trailing slash fails" $((code == 1 ? 0 : 1)) "$out"
ok "verify-context: reports MISSING for src/missing_dir/" $([[ $out == *MISSING*src/missing_dir* ]] && echo 0 || echo 1) "$out"
ok "verify-context: reports NOT A DIR for a file with a slash" $([[ $out == *"NOT A DIR"*src/file.txt* ]] && echo 0 || echo 1) "$out"
ok "verify-context: an existing directory is ok" $([[ $out == *"ok"*src/present_dir* ]] && echo 0 || echo 1) "$out"

# ---- repo-map.mjs: --json through a pipe is complete; C++ headers are mapped --------------------------
rm_mjs=$skills/repo-map/scripts/repo-map.mjs
newrepo "$tmp/d"
for i in $(seq 1 400); do printf 'int function_number_%s(int a, int b);\nclass ExportedClassNumber%s {};\n' "$i" "$i" >"$tmp/d/h$i.h"; done
# a definition only counts when some other file uses it, so one file mentions every name
for i in $(seq 1 400); do printf 'void use%s() { function_number_%s(1, 2); ExportedClassNumber%s x; }\n' "$i" "$i" "$i"; done >"$tmp/d/main.cc"
git -C "$tmp/d" add -A && git -C "$tmp/d" commit -qm init
(cd "$tmp/d" && node "$rm_mjs" --json --max-lines 100000 >"$tmp/d.json")
(cd "$tmp/d" && node "$rm_mjs" --json --max-lines 100000 | wc -c >"$tmp/d.piped")
ok "repo-map: --json through a pipe has the same size as through a file (was cut at 64 KB)" $([[ $(wc -c <"$tmp/d.json") -eq $(cat "$tmp/d.piped") && $(wc -c <"$tmp/d.json") -gt 70000 ]] && echo 0 || echo 1) "file $(wc -c <"$tmp/d.json") pipe $(cat "$tmp/d.piped")"
ok "repo-map: the piped JSON parses" $(node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$tmp/d.json" >/dev/null 2>&1 && echo 0 || echo 1)
newrepo "$tmp/e"
mkdir -p "$tmp/e/include" "$tmp/e/third_party/boost"
cat >"$tmp/e/include/ob.h" <<'EOT'
namespace trading {
class ORDERBOOK_API OrderBook {
 public:
  void add_order(int id, double px);
  bool cancel_order(int id);
};
double mid_price(const OrderBook& book);
}
EOT
printf '#include "include/ob.h"\ndouble f(trading::OrderBook& b){ return trading::mid_price(b); }\n' >"$tmp/e/a.cc"
printf 'class VendoredThing {};\n' >"$tmp/e/third_party/boost/v.hpp"
git -C "$tmp/e" add -A && git -C "$tmp/e" commit -qm init
map=$(cd "$tmp/e" && node "$rm_mjs" --max-lines 50)
for sym in "class ORDERBOOK_API OrderBook" add_order cancel_order mid_price; do
    ok "repo-map: header declaration listed: $sym" $([[ $map == *"$sym"* ]] && echo 0 || echo 1) "$map"
done
ok "repo-map: the export macro is not taken as the class name" $([[ $map != *"namespace trading"* ]] && echo 0 || echo 1) "$map"
ok "repo-map: vendored code is excluded by default" $([[ $map != *VendoredThing* ]] && echo 0 || echo 1) "$map"
map2=$(cd "$tmp/e" && node "$rm_mjs" --no-default-excludes --max-lines 50)
ok "repo-map: --no-default-excludes brings vendored code back" $([[ $map2 == *VendoredThing* ]] && echo 0 || echo 1)
focus=$(cd "$tmp/e" && node "$rm_mjs" include/ | grep -c 'mid_price.*\[1\]')
ok "repo-map: with a path filter, references are still counted repo-wide (a.cc is outside include/)" $((focus == 1 ? 0 : 1))

# ---- shards.mjs: --exact never grants a whole directory ---------------------------------------------
sh_mjs=$skills/large-scale-change/scripts/shards.mjs
out=$(printf 'src/a.c\nsrc/b.c\n' | node "$sh_mjs" --json --exact)
ok "shards: --exact lists the files, not the directory" $([[ $out == *'"src/a.c"'* && $out != *'"src/"'* ]] && echo 0 || echo 1) "$out"
out=$(printf 'src/a.c\nsrc/b.c\n' | node "$sh_mjs" --json)
ok "shards: without --exact an exclusive directory is granted whole" $([[ $out == *'"src/"'* ]] && echo 0 || echo 1) "$out"

# ---- prereg.sh: the shared data must be complete, unchanged and audited ----------------------------------
pr=$skills/idea-discovery/scripts/prereg.sh d=$tmp/disc
mkdir -p "$d/data"; echo "# prereg" >"$d/prereg-A.md"
out=$("$pr" seal "$d" A 2>&1); ok "prereg: no lock without the data card" $(($? == 1 ? 0 : 1)) "$out"
printf 'Data: shared\nHoldout: separate\nLoader: l.py\n' >"$d/data/CARD.md"; echo 1 >"$d/data/l.py"; (cd "$d/data" && sha256sum l.py >SHA256SUMS)
out=$("$pr" seal "$d" A 2>&1); ok "prereg: no lock while the holdout is not separate" $([[ $out == *"no file under holdout/"* ]] && echo 0 || echo 1) "$out"
mkdir -p "$d/data/holdout"; echo h >"$d/data/holdout/h.csv"; (cd "$d/data" && sha256sum l.py holdout/h.csv >SHA256SUMS)
out=$("$pr" seal "$d" A 2>&1); ok "prereg: no lock without a data audit" $([[ $out == *audit-data.md* ]] && echo 0 || echo 1) "$out"
echo "Audit: clean" >"$d/audit-data.md"
"$pr" seal "$d" A >/dev/null 2>&1; ok "prereg: locks with audited data" $?
printf 'Verdict: pass\n' >"$d/results-A.md"; echo "Audit: clean" >"$d/audit-A.md"
out=$("$pr" verify "$d" 2>&1); ok "prereg: a pass needs a released holdout" $([[ $? -ne 0 && $out == *"without a logged release"* ]] && echo 0 || echo 1) "$out"
mkdir -p "$d/experiments/A"; echo v >"$d/experiments/A/validation.md"
echo "A  2026-01-01T00:00:00Z  $(sha256sum "$d/experiments/A/validation.md" | cut -d' ' -f1)  sandbox" >"$d/holdout.log"
out=$("$pr" verify "$d" 2>&1); ok "prereg: ... and is fine with one" $? "$out"
echo v2 >"$d/experiments/A/validation.md"
out=$("$pr" verify "$d" 2>&1); ok "prereg: a choice changed after the release is found" $([[ $? -ne 0 && $out == *validation.md* ]] && echo 0 || echo 1) "$out"
echo 2 >"$d/data/l.py"
out=$("$pr" verify "$d" 2>&1); ok "prereg: verify notices changed data" $([[ $? -ne 0 && $out == *l.py* ]] && echo 0 || echo 1) "$out"

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
