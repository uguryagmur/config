#!/usr/bin/env bash
# Tests for zed/: the settings and keymap are valid, the keymap only uses real Zed actions (when Zed is
# installed), the skills Zed would load are valid for Zed, install.sh links them (and not the pi-only
# ones), and install-zed.sh runs Zed's installer only when needed. No network, no Zed window.
#   pi/tests/zed.test.sh        (also run by pi/tests/run.sh)
set -uo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd -- "$here/../.." && pwd)
fail=0
ok() { if [[ $2 -eq 0 ]]; then echo "ok   $1"; else echo "FAIL $1"; [[ -n ${3:-} ]] && echo "      $3"; fail=$((fail + 1)); fi; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
command -v python3 >/dev/null || { echo "SKIP zed tests: python3 missing"; exit 0; }

# ---- settings.json / keymap.json are JSON with comments ---------------------------------------------
cat >"$tmp/jsonc.py" <<'PY'
import json, re, sys
def strip(t):
    out, i, ins = [], 0, False
    while i < len(t):
        c = t[i]
        if ins:
            out.append(c)
            if c == "\\": out.append(t[i + 1]); i += 1
            elif c == '"': ins = False
        elif c == '"': ins = True; out.append(c)
        elif t[i:i + 2] == "//":
            while i < len(t) and t[i] != "\n": i += 1
            continue
        else: out.append(c)
        i += 1
    return re.sub(r",(\s*[}\]])", r"\1", "".join(out))
print(json.dumps(json.loads(strip(open(sys.argv[1]).read()))))
PY
for f in settings keymap; do
    python3 "$tmp/jsonc.py" "$repo/zed/$f.json" >"$tmp/$f.json" 2>"$tmp/err"; ok "$f.json parses (JSON with comments)" $? "$(cat "$tmp/err")"
done
q() { python3 - "$tmp/settings.json" "$1" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); cur = d
for k in sys.argv[2].split("."):
    cur = cur.get(k) if isinstance(cur, dict) else None
print("" if cur is None else (json.dumps(cur) if isinstance(cur, (dict, list)) else cur))
PY
}
ok "settings: the pi agent is available in the Agent Panel (pi-acp)" $([[ $(q agent_servers) == *pi-acp* ]] && echo 0 || echo 1)
ok "settings: the Qwen server of pi/models.json is the model provider" $([[ $(q language_models.openai_compatible.qwen-remote.api_url) == $(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["providers"]["qwen-local"]["baseUrl"])' "$repo/pi/models.json") ]] && echo 0 || echo 1)
ok "settings: the Nerd Font of kitty is the editor font" $([[ $(q buffer_font_family) == "JetBrainsMono Nerd Font Mono" ]] && echo 0 || echo 1)
ok "settings: which-key is on (like nvim)" $([[ $(q which_key.enabled) == True ]] && echo 0 || echo 1)
ok "settings: Python is formatted and import-sorted by ruff on save" $([[ $(q languages.Python.formatter) == *ruff* && $(q languages.Python.code_actions_on_format) == *organizeImports.ruff* && $(q languages.Python.format_on_save) == on ]] && echo 0 || echo 1)
ok "settings: Rust formats on save, C and C++ do not" $([[ $(q languages.Rust.format_on_save) == on && $(q languages.C.format_on_save) == off && $(q languages.C++.format_on_save) == off ]] && echo 0 || echo 1)
ok "settings: the Lua extension is installed" $([[ $(q auto_install_extensions.lua) == True ]] && echo 0 || echo 1)
ok "settings: subagents run on the Qwen model" $([[ $(q agent.subagent_model) == *qwen4-35b-a3b* && $(q agent.subagent_model) == *qwen-remote* ]] && echo 0 || echo 1)
nomodel=$(python3 - "$tmp/settings.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
print(" ".join(n for n, p in d["agent"]["profiles"].items() if "qwen4-35b-a3b" not in json.dumps(p.get("default_model", {}))))
PY
)
ok "settings: every profile has a default model (Qwen)" $([[ -z $nomodel ]] && echo 0 || echo 1) "without: $nomodel"
known="read_file grep find_path list_directory diagnostics terminal edit_file write_file create_directory move_path copy_path delete_path delete_path skill spawn_agent fetch search_web"
bad=$(python3 - "$tmp/settings.json" "$known" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); known = set(sys.argv[2].split())
print(" ".join(sorted({t for p in d["agent"]["profiles"].values() for t in p["tools"]} - known)))
PY
)
ok "settings: profiles only use tools Zed has" $([[ -z $bad ]] && echo 0 || echo 1) "unknown: $bad"

# ---- keymap actions exist in the installed Zed ------------------------------------------------------------
editor=$HOME/.local/zed.app/libexec/zed-editor
if [[ -x $editor ]]; then
    timeout 60 "$editor" --dump-all-actions >"$tmp/actions.json" 2>/dev/null
    missing=$(python3 - "$tmp/actions.json" "$tmp/keymap.json" <<'PY'
import json, re, sys
d = json.load(open(sys.argv[1]))
names = {a["name"] if isinstance(a, dict) else a for a in (d if isinstance(d, list) else d.get("actions", d))}
used = set(re.findall(r'"([a-z_]+(?:::[A-Za-z_.]+)+)"', open(sys.argv[2]).read()))
print(" ".join(sorted(used - names)))
PY
)
    ok "keymap: every action exists in this Zed ($("$HOME/.local/bin/zed" --version 2>/dev/null | cut -d' ' -f1-2))" $([[ -z $missing ]] && echo 0 || echo 1) "missing: $missing"
else
    echo "SKIP keymap actions: Zed is not installed"
fi

# ---- the skills Zed loads ----------------------------------------------------------------------------------
pi_only=$(grep -v '^#' "$repo/zed/pi-only-skills" | grep -v '^$')
for s in $pi_only; do
    ok "pi-only list: $s is a skill" $([[ -f $repo/pi/skills/$s/SKILL.md ]] && echo 0 || echo 1)
done
for dir in "$repo"/pi/skills/*/; do
    name=$(basename "$dir")
    grep -qx -- "$name" <<<"$pi_only" && continue
    desc=$(sed -n 's/^description: //p' "$dir/SKILL.md" | head -1)
    ok "skill $name is valid for Zed (name rule, description <= 1024)" $([[ $name =~ ^[a-z0-9]+(-[a-z0-9]+)*$ && ${#name} -le 64 && -n $desc && ${#desc} -le 1024 && $(sed -n 's/^name: //p' "$dir/SKILL.md" | head -1) == "$name" ]] && echo 0 || echo 1)
done

# ---- install.sh --links ------------------------------------------------------------------------------------------
export HOME=$tmp/home; mkdir -p "$HOME"
"$repo/install.sh" --links >"$tmp/install.log" 2>&1
ok "install: ~/.config/zed/{settings,keymap}.json and AGENTS.md are links into the repo" $([[ $(readlink "$HOME/.config/zed/settings.json") == "$repo/zed/settings.json" && -L $HOME/.config/zed/keymap.json && -L $HOME/.config/zed/AGENTS.md ]] && echo 0 || echo 1)
n=0; for dir in "$repo"/pi/skills/*/; do name=$(basename "$dir"); grep -qx -- "$name" <<<"$pi_only" && continue; [[ -f $HOME/.agents/skills/$name/SKILL.md ]] && n=$((n + 1)); done
total=$(ls -d "$repo"/pi/skills/*/ | wc -l); expect=$((total - $(wc -w <<<"$pi_only")))
ok "install: every shared skill is readable through ~/.agents/skills ($n of $expect)" $((n == expect ? 0 : 1))
ok "install: the pi-only skills are not linked into ~/.agents/skills" $([[ -z $(for s in $pi_only; do ls "$HOME/.agents/skills/$s" 2>/dev/null; done) ]] && echo 0 || echo 1)
dangling=$(for d in "$HOME"/.agents/skills/*/; do (cd "$d" && grep -oh '\.\./[a-z-]*/' SKILL.md | sort -u | while read -r l; do [[ -d $l ]] || echo "$(basename "$d"): $l"; done); done)
ok "install: skills that point to other skills (../name/) still find them" $([[ -z $dangling ]] && echo 0 || echo 1) "$dangling"
ok "install: install-zed is on PATH" $([[ -x $HOME/.local/bin/install-zed ]] && echo 0 || echo 1)

# ---- install-zed.sh: Zed's own installer, only when needed ------------------------------------------------------------
mkdir -p "$tmp/bin"
cat >"$tmp/bin/curl" <<'EOS'
#!/usr/bin/env bash
echo "curl $*" >>"$FAKE_LOG"
cat <<'EOI'
mkdir -p "$HOME/.local/bin"; printf '#!/bin/sh\necho "Zed 0.0 (fake)"\n' >"$HOME/.local/bin/zed"; chmod +x "$HOME/.local/bin/zed"; echo "Zed has been installed"
EOI
EOS
chmod +x "$tmp/bin/curl"
export FAKE_LOG=$tmp/curl.log; : >"$FAKE_LOG"
rm -f "$HOME/.local/bin/zed"
out=$(PATH=$tmp/bin:$PATH "$repo/zed/install-zed.sh" 2>&1); code=$?
ok "install-zed: runs the official installer (curl -f https://zed.dev/install.sh | sh)" $([[ $code -eq 0 && $(cat "$FAKE_LOG") == "curl -f https://zed.dev/install.sh" && -x $HOME/.local/bin/zed ]] && echo 0 || echo 1) "$out / $(cat "$FAKE_LOG")"
: >"$FAKE_LOG"
out=$(PATH=$tmp/bin:$PATH "$repo/zed/install-zed.sh" 2>&1)
ok "install-zed: an installed Zed is left alone (no download)" $([[ -z $(cat "$FAKE_LOG") && $out == *"is installed"* ]] && echo 0 || echo 1) "$out"
out=$(PATH=$tmp/bin:$PATH "$repo/zed/install-zed.sh" --update 2>&1)
ok "install-zed: --update runs the installer again" $([[ -n $(cat "$FAKE_LOG") ]] && echo 0 || echo 1)

if ((fail)); then echo; echo "$fail FAILED"; exit 1; fi
echo; echo "all passed"
