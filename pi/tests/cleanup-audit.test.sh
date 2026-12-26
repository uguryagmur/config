#!/usr/bin/env bash
# Tests for the cleanup-audit skill: skill-usage.sh counts loads in session files.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail=0
ok() { if [[ $2 == 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; fail=1; fi; }

mkdir -p "$tmp"/skills/{used,typed,never} "$tmp/agent/sessions/p"
touch "$tmp"/skills/{used,typed,never}/SKILL.md
echo '{"name":"read","arguments":{"path":"/x/skills/used/SKILL.md"}}' >"$tmp/agent/sessions/p/2026-01-02T00_a.jsonl"
echo '{"name":"read","arguments":{"path":"/x/skills/used/SKILL.md"}}' >"$tmp/agent/sessions/p/2026-02-03T00_b.jsonl"
echo '{"text":"<skill name=\"typed\" location=\"/x\">"}' >"$tmp/agent/sessions/p/2026-01-05T00_c.jsonl"
out=$(PI_CODING_AGENT_DIR="$tmp/agent" bash "$here/../skills/cleanup-audit/scripts/skill-usage.sh" "$tmp/skills")
ok "least used first, with sessions and last date" $([[ $out == $'0 - never\n1 2026-01-05 typed\n2 2026-02-03 used' ]] && echo 0 || echo 1)
all=$(HOME="$tmp" PI_CODING_AGENT_DIR="$tmp/agent" bash "$here/../skills/cleanup-audit/scripts/skill-usage.sh")
ok "without a folder the pi-only skills of the package are counted too" $([[ $all == *" rpi-flow"* && $all == *" cleanup-audit"* ]] && echo 0 || echo 1)
exit $fail
