#!/usr/bin/env bash
# Tests for pi/skills/harness-eval/scripts/harness-eval.mjs (no network, no model calls):
# fixture run dirs in the real /rpi on-disk format, ok/FAIL lines, exit 1 on failure.
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
script=$(cd -- "$here/../skills/harness-eval/scripts" && pwd)/harness-eval.mjs
fail=0
ok() { # <name> <condition exit code> [detail]
    if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi
}
has() { printf '%s\n' "$1" | grep -Fq -- "$2"; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

# ---- fixture A run 1: done, 20m, $0.80 total, 2 tasks (0 failed), plan 1 + impl 1 loops, 2 records ----
a1=$tmp/a1; mkdir -p "$a1"
cat >"$a1/state.json" <<'EOT'
{
  "version": 1,
  "id": "20261220-1000-a1",
  "task": "Fix bug A",
  "mode": "auto",
  "status": "done",
  "stage": "done",
  "runDir": "/tmp/a1",
  "cwd": "/tmp/project",
  "createdAt": "2026-12-20T10:00:00.000Z",
  "updatedAt": "2026-12-20T10:20:00.000Z",
  "budgets": {"discovery": 0, "research_review": 2, "idea_check": 1, "plan_review": 2, "implement_review": 2, "final_review": 1},
  "used": {"discovery": 0, "research_review": 0, "idea_check": 0, "plan_review": 1, "implement_review": 0, "final_review": 0},
  "phaseReworks": {"1": 1},
  "phases": [{"name": "p1", "goal": "g"}],
  "phase": 1,
  "approvals": {},
  "history": [
    {"at": "2026-12-20T10:05:00.000Z", "from": "baseline", "to": "research", "reason": "baseline done"},
    {"at": "2026-12-20T10:20:00.000Z", "from": "final_review", "to": "done", "reason": "accepted"}
  ],
  "nudges": 0,
  "size": "small",
  "costs": {"orchestrator": 0.5, "models": ["anthropic-api/claude-sonnet-5-5"], "checkpoint": 1}
}
EOT
cat >"$a1/log.md" <<'EOT'
# RPI flow log: 20261220-1000-a1

- 2026-12-20 10:00 started in **auto** mode
- 2026-12-20 10:20 **final_review → done**: accepted
EOT
cat >"$a1/costs.jsonl" <<'EOT'
{"at":"2026-12-20T10:05:00.000Z","batch":"b1","label":"rpi-researcher#1: idea","role":"rpi-researcher","model":"deepseek/deepseek-flash","status":"completed","cost":0.2,"input":1000,"output":100,"cacheRead":0,"cacheWrite":0}
{"at":"2026-12-20T10:05:00.000Z","batch":"b1","label":"scout#1: map","role":"scout","model":"deepseek/deepseek-flash","status":"completed","cost":0.1,"input":1000,"output":100,"cacheRead":0,"cacheWrite":0}
EOT
cat >"$a1/decisions.md" <<'EOT'
# Decisions, assumptions and risks: 20261220-1000-a1

- [decision, research] Chose idea 1.
- [assumption, baseline] The build works.
- [human feedback, research gate] Please also check foo.
EOT

# ---- fixture A run 2: done, 30m, $1.10 total, 2 tasks (1 failed), research 1 + plan 1 + impl 1, 4 records ----
a2=$tmp/a2; mkdir -p "$a2"
cat >"$a2/state.json" <<'EOT'
{
  "version": 1,
  "id": "20261220-1001-a2",
  "task": "Fix bug A",
  "mode": "auto",
  "status": "done",
  "stage": "done",
  "runDir": "/tmp/a2",
  "cwd": "/tmp/project",
  "createdAt": "2026-12-20T10:00:00.000Z",
  "updatedAt": "2026-12-20T10:30:00.000Z",
  "budgets": {"discovery": 0, "research_review": 2, "idea_check": 1, "plan_review": 2, "implement_review": 2, "final_review": 1},
  "used": {"discovery": 0, "research_review": 1, "idea_check": 0, "plan_review": 1, "implement_review": 0, "final_review": 0},
  "phaseReworks": {"1": 1},
  "phases": [{"name": "p1", "goal": "g"}],
  "phase": 1,
  "approvals": {},
  "history": [
    {"at": "2026-12-20T10:10:00.000Z", "from": "research_review", "to": "research", "reason": "gap"},
    {"at": "2026-12-20T10:30:00.000Z", "from": "final_review", "to": "done", "reason": "accepted"}
  ],
  "nudges": 0,
  "size": "small",
  "costs": {"orchestrator": 0.7, "models": ["anthropic-api/claude-sonnet-5-5"], "checkpoint": 2}
}
EOT
cat >"$a2/log.md" <<'EOT'
# RPI flow log: 20261220-1001-a2

- 2026-12-20 10:00 started in **auto** mode
- 2026-12-20 10:30 **final_review → done**: accepted
EOT
cat >"$a2/costs.jsonl" <<'EOT'
{"at":"2026-12-20T10:05:00.000Z","batch":"b1","label":"rpi-researcher#1: idea","role":"rpi-researcher","model":"deepseek/deepseek-flash","status":"completed","cost":0.25,"input":1000,"output":100,"cacheRead":0,"cacheWrite":0}
{"at":"2026-12-20T10:05:00.000Z","batch":"b1","label":"scout#1: map","role":"scout","model":"deepseek/deepseek-flash","status":"failed","cost":0.15,"input":1000,"output":100,"cacheRead":0,"cacheWrite":0}
EOT
cat >"$a2/decisions.md" <<'EOT'
# Decisions, assumptions and risks: 20261220-1001-a2

- [decision, research] Chose idea 2.
- [assumption, baseline] Build time is 2m.
- [risk, plan] Shared header changes.
- [note, implement] Retried the failed scout.
EOT

# ---- fixture B run 1: active, 10m, $0.60 total, 1 task, plan 1 loop, 0 records ----
b1=$tmp/b1; mkdir -p "$b1"
cat >"$b1/state.json" <<'EOT'
{
  "version": 1,
  "id": "20261220-1100-b1",
  "task": "Fix bug B",
  "mode": "auto",
  "status": "active",
  "stage": "implement",
  "runDir": "/tmp/b1",
  "cwd": "/tmp/project",
  "createdAt": "2026-12-20T11:00:00.000Z",
  "updatedAt": "2026-12-20T11:10:00.000Z",
  "budgets": {"discovery": 0, "research_review": 2, "idea_check": 1, "plan_review": 2, "implement_review": 2, "final_review": 1},
  "used": {"discovery": 0, "research_review": 0, "idea_check": 0, "plan_review": 1, "implement_review": 0, "final_review": 0},
  "phaseReworks": {},
  "phases": [{"name": "p1", "goal": "g"}],
  "phase": 1,
  "approvals": {},
  "history": [
    {"at": "2026-12-20T11:05:00.000Z", "from": "plan_review", "to": "implement", "reason": "approved"}
  ],
  "nudges": 0,
  "size": "small",
  "costs": {"orchestrator": 0.4, "models": ["anthropic-api/claude-sonnet-5-5"], "checkpoint": 3}
}
EOT
cat >"$b1/log.md" <<'EOT'
# RPI flow log: 20261220-1100-b1

- 2026-12-20 11:00 started in **auto** mode
- 2026-12-20 11:10 **plan_review → implement** (phase 1): approved
EOT
cat >"$b1/costs.jsonl" <<'EOT'
{"at":"2026-12-20T11:05:00.000Z","batch":"b1","label":"rpi-implementer#1: wp1","role":"rpi-implementer","model":"deepseek/deepseek-flash","status":"completed","cost":0.2,"input":1000,"output":100,"cacheRead":0,"cacheWrite":0}
EOT
cat >"$b1/decisions.md" <<'EOT'
# Decisions, assumptions and risks: 20261220-1100-b1

EOT

# ---- fixture B run 2: active, 20m, $1.10 total, 2 tasks (1 failed), plan 1 + impl 2 loops, 1 record ----
b2=$tmp/b2; mkdir -p "$b2"
cat >"$b2/state.json" <<'EOT'
{
  "version": 1,
  "id": "20261220-1101-b2",
  "task": "Fix bug B",
  "mode": "auto",
  "status": "active",
  "stage": "implement",
  "runDir": "/tmp/b2",
  "cwd": "/tmp/project",
  "createdAt": "2026-12-20T11:00:00.000Z",
  "updatedAt": "2026-12-20T11:20:00.000Z",
  "budgets": {"discovery": 0, "research_review": 2, "idea_check": 1, "plan_review": 2, "implement_review": 2, "final_review": 1},
  "used": {"discovery": 0, "research_review": 0, "idea_check": 0, "plan_review": 1, "implement_review": 0, "final_review": 0},
  "phaseReworks": {"1": 2},
  "phases": [{"name": "p1", "goal": "g"}],
  "phase": 1,
  "approvals": {},
  "history": [
    {"at": "2026-12-20T11:05:00.000Z", "from": "plan_review", "to": "implement", "reason": "approved"},
    {"at": "2026-12-20T11:20:00.000Z", "from": "implement_review", "to": "implement", "reason": "changes"}
  ],
  "nudges": 0,
  "size": "small",
  "costs": {"orchestrator": 0.8, "models": ["anthropic-api/claude-sonnet-5-5"], "checkpoint": 4}
}
EOT
cat >"$b2/log.md" <<'EOT'
# RPI flow log: 20261220-1101-b2

- 2026-12-20 11:00 started in **auto** mode
- 2026-12-20 11:15 ✗ Cannot go implement → done: not an edge of the flow diagram.
- 2026-12-20 11:16 decision: Rejected the alternative idea.
- 2026-12-20 11:20 **implement_review → implement** (phase 1): changes
EOT
cat >"$b2/costs.jsonl" <<'EOT'
{"at":"2026-12-20T11:10:00.000Z","batch":"b1","label":"rpi-implementer#1: wp1","role":"rpi-implementer","model":"deepseek/deepseek-flash","status":"completed","cost":0.1,"input":1000,"output":100,"cacheRead":0,"cacheWrite":0}
{"at":"2026-12-20T11:20:00.000Z","batch":"b2","label":"rpi-implement-reviewer#1: rev","role":"rpi-implement-reviewer","model":"deepseek/deepseek-flash","status":"failed","cost":0.2,"input":1000,"output":100,"cacheRead":0,"cacheWrite":0}
EOT
cat >"$b2/decisions.md" <<'EOT'
# Decisions, assumptions and risks: 20261220-1101-b2

- [decision, implement] Split the rework into two commits.
EOT

# ---- fixture C: state/log/decisions but NO costs.jsonl -> '?' for costs and tasks ----
c1=$tmp/c1; mkdir -p "$c1"
cat >"$c1/state.json" <<'EOT'
{
  "version": 1,
  "id": "20261220-1200-c1",
  "task": "Fix bug C",
  "mode": "auto",
  "status": "done",
  "stage": "done",
  "runDir": "/tmp/c1",
  "cwd": "/tmp/project",
  "createdAt": "2026-12-20T12:00:00.000Z",
  "updatedAt": "2026-12-20T12:05:00.000Z",
  "budgets": {"discovery": 0, "research_review": 2, "idea_check": 1, "plan_review": 2, "implement_review": 2, "final_review": 1},
  "used": {"discovery": 0, "research_review": 0, "idea_check": 0, "plan_review": 0, "implement_review": 0, "final_review": 0},
  "phaseReworks": {},
  "phases": [],
  "phase": 0,
  "approvals": {},
  "history": [
    {"at": "2026-12-20T12:05:00.000Z", "from": "final_review", "to": "done", "reason": "accepted"}
  ],
  "nudges": 0,
  "size": "small",
  "costs": {"orchestrator": 0.2, "models": ["anthropic-api/claude-sonnet-5-5"], "checkpoint": 5}
}
EOT
cat >"$c1/log.md" <<'EOT'
# RPI flow log: 20261220-1200-c1

- 2026-12-20 12:00 started in **auto** mode
- 2026-12-20 12:05 **final_review → done**: accepted
EOT
cat >"$c1/decisions.md" <<'EOT'
# Decisions, assumptions and risks: 20261220-1200-c1

EOT

# ---- markdown table: averages and min-max for two labels, 2 runs each ----
md=$(node "$script" A="$a1,$a2" B="$b1,$b2" 2>&1); code=$?
ok "markdown run exits 0" $((code == 0 ? 0 : 1)) "$md"
ok "markdown header has the columns" $(has "$md" '| Label | Runs | Cost USD (avg [min-max]) | Wall time (avg [min-max]) |' && echo 0 || echo 1) "$md"
ok "A: averaged cost and min-max" $(has "$md" '| A | 2 | $0.950 [$0.800-$1.100] |' && echo 0 || echo 1) "$md"
ok "A: averaged wall time and min-max" $(has "$md" '| 25m [20m-30m] |' && echo 0 || echo 1) "$md"
ok "A: tasks, failed, loops, changes, decisions, stage" $(has "$md" '| 2 | 0.5 | 0/0.5/0/1/1/0 | 1 | 0 | 3 | done |' && echo 0 || echo 1) "$md"
ok "A: top 3 roles with average cost" $(has "$md" 'orchestrator $0.600; rpi-researcher $0.225; scout $0.125' && echo 0 || echo 1) "$md"
ok "B: averaged cost and min-max" $(has "$md" '| B | 2 | $0.850 [$0.600-$1.100] |' && echo 0 || echo 1) "$md"
ok "B: averaged wall time and min-max" $(has "$md" '| 15m [10m-20m] |' && echo 0 || echo 1) "$md"
ok "B: tasks, failed, loops, changes, refused, decisions, stage" $(has "$md" '| 1.5 | 0.5 | 0/0/0/1/1/0 | 1 | 0.5 | 0.5 | not done |' && echo 0 || echo 1) "$md"
ok "B: top 3 roles with average cost" $(has "$md" 'orchestrator $0.600; rpi-implementer $0.150; rpi-implement-reviewer $0.100' && echo 0 || echo 1) "$md"

# ---- --json: same numbers in structured form ----
js=$(node "$script" A="$a1,$a2" B="$b1,$b2" --json); code=$?
ok "json run exits 0" $((code == 0 ? 0 : 1)) "$js"
node -e '
const j = JSON.parse(process.argv[1]);
const near = (a, b) => typeof a === "number" && Math.abs(a - b) < 1e-9;
const a = j.labels.find((x) => x.label === "A"), b = j.labels.find((x) => x.label === "B");
const ok = a && b && a.runs === 2 && b.runs === 2 &&
  near(a.costUsd.avg, 0.95) && near(a.costUsd.min, 0.8) && near(a.costUsd.max, 1.1) &&
  near(a.wallTimeMs.avg, 25 * 60000) && near(a.wallTimeMs.min, 20 * 60000) && near(a.wallTimeMs.max, 30 * 60000) &&
  near(a.tasks, 2) && near(a.failed, 0.5) &&
  near(a.loops.research_review, 0.5) && near(a.loops.plan_review, 1) && near(a.loops.implement_review, 1) &&
  near(a.changes, 1) && near(a.refused, 0) && near(a.decisions, 3) && a.done === "done" &&
  a.topRoles[0].role === "orchestrator" && near(a.topRoles[0].costUsd, 0.6) &&
  b.done === "not done" && near(b.costUsd.avg, 0.85) && near(b.tasks, 1.5) && near(b.decisions, 0.5) && near(b.refused, 0.5);
process.exit(ok ? 0 : 1);
' "$js"
ok "json: averages, loops, min-max and stages match the fixtures" $? "$js"

# ---- missing costs.jsonl: '?' in markdown, null in JSON, exit 0 ----
mdC=$(node "$script" C="$c1" 2>&1); code=$?
ok "missing costs.jsonl: markdown still exits 0" $((code == 0 ? 0 : 1)) "$mdC"
ok "missing costs.jsonl: cost, tasks and failed print '?'" $(has "$mdC" '| C | 1 | ? | 5m [5m-5m] | ? | ? |' && echo 0 || echo 1) "$mdC"
ok "missing costs.jsonl: top roles prints '?'" $(has "$mdC" '| 0 | done | ? |' && echo 0 || echo 1) "$mdC"
jsC=$(node "$script" C="$c1" --json); code=$?
ok "missing costs.jsonl: json exits 0" $((code == 0 ? 0 : 1)) "$jsC"
node -e '
const j = JSON.parse(process.argv[1]);
const c = j.labels[0];
const ok = c.label === "C" && c.costUsd === null && c.tasks === null && c.failed === null &&
  c.topRoles === null && Math.abs(c.wallTimeMs.avg - 5 * 60000) < 1e-9 &&
  c.loops.plan_review === 0 && c.decisions === 0 && c.done === "done";
process.exit(ok ? 0 : 1);
' "$jsC"
ok "missing costs.jsonl: json has null cost/tasks/topRoles and keeps state data" $? "$jsC"

# ---- a nonexistent run dir is all '?', not an error ----
mdM=$(node "$script" M="$tmp/does-not-exist" 2>&1); code=$?
ok "missing run dir exits 0" $((code == 0 ? 0 : 1)) "$mdM"
ok "missing run dir prints '?' everywhere" $(has "$mdM" '| M | 1 | ? | ? | ? | ? | ? | ? | ? | ? | ? | ? |' && echo 0 || echo 1) "$mdM"

# ---- bad arguments exit 2 ----
node "$script" >/dev/null 2>&1; ok "no arguments exits 2" $(( $? == 2 ? 0 : 1 ))
node "$script" noequals >/dev/null 2>&1; ok "argument without '=' exits 2" $(( $? == 2 ? 0 : 1 ))
node "$script" "A=" >/dev/null 2>&1; ok "empty run-dir list exits 2" $(( $? == 2 ? 0 : 1 ))
node "$script" "A=$a1,,$a2" >/dev/null 2>&1; ok "empty run dir between commas exits 2" $(( $? == 2 ? 0 : 1 ))
node "$script" --bogus "A=$a1" >/dev/null 2>&1; ok "unknown option exits 2" $(( $? == 2 ? 0 : 1 ))
node "$script" "A=$a1" "A=$a2" >/dev/null 2>&1; ok "duplicate label exits 2" $(( $? == 2 ? 0 : 1 ))

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
