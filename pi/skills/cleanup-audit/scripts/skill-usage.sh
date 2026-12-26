#!/usr/bin/env bash
# skill-usage.sh [skills-dir] - in how many sessions pi loaded each skill, from the session files.
# A load is a read of its SKILL.md, or /skill:<name>. Prints "<sessions> <last-date|-> <name>", least used first.
# Zed's threads are not counted, and a subagent's session is not saved: 0 means "not seen", not "unused".
# A session that reviewed or edited the skills reads them too, so a single load on that date proves little.
set -euo pipefail

# without an argument: the installed skills and those of this package (some are pi-only and not installed there)
if [[ $# -gt 0 ]]; then
    folders=("$1")
else
    folders=("$HOME/.agents/skills" "$(dirname "$(readlink -f "$0")")/../..")
fi
sessions=${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/sessions

declare -A seen=()
for skills in "${folders[@]}"; do for dir in "$skills"/*/; do
    name=$(basename "$dir")
    [[ -f $dir/SKILL.md && -z ${seen[$name]:-} ]] || continue
    seen[$name]=1
    files=$(grep -rlE "\"path\":\"[^\"]*skills/$name/SKILL\.md\"|<skill name=\\\\\"$name\\\\\"" "$sessions" 2>/dev/null || true)
    last=-
    # session files are named <ISO date>_<id>.jsonl
    [[ -z $files ]] || last=$(sed 's#.*/##' <<<"$files" | sort | tail -1 | cut -c1-10)
    printf '%d %s %s\n' "$(grep -c . <<<"$files" || true)" "$last" "$name"
done; done | sort -n
