#!/usr/bin/env bash
# set-api-key.sh - store an API key for a pi provider that /login does not offer
# (custom providers from models.json, e.g. anthropic-api), without echoing it or leaving
# it in the shell history.
#
#   pi/scripts/set-api-key.sh anthropic-api      # asks for the key, checks it, saves it
#   pi/scripts/set-api-key.sh qwen-local         # the remote Qwen server (URL from pi/models.json)
#   pi/scripts/set-api-key.sh --remove anthropic-api
#
# Writes ~/.pi/agent/auth.json (or $PI_CODING_AGENT_DIR/auth.json), mode 600, keeping every
# other entry (e.g. your Anthropic OAuth login under "anthropic"). anthropic-*, deepinfra and
# qwen-local keys are checked first with a free request (Anthropic GET /v1/models, DeepInfra
# GET /v1/me, the Qwen server's GET /v1/models); nothing is billed.
set -euo pipefail

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
remove=0
[[ ${1:-} == --remove ]] && { remove=1; shift; }
provider=${1:-}
[[ $provider =~ ^[a-z0-9][a-z0-9-]*$ ]] || usage
auth="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/auth.json"

if ((remove)); then
    key=""
else
    read -rsp "API key for $provider (input hidden): " key
    echo
    [[ -n $key ]] || { echo "set-api-key: empty key, nothing saved" >&2; exit 1; }
    # The key goes to curl on stdin (-H @-), not on its command line, where ps could show it.
    vendor="" code=""
    if [[ $provider == anthropic* ]]; then
        vendor=Anthropic
        code=$(printf 'x-api-key: %s\nanthropic-version: 2023-06-01\n' "$key" | curl -s -o /dev/null -w '%{http_code}' \
            --max-time 20 -H @- https://api.anthropic.com/v1/models || true)
    elif [[ $provider == deepinfra* ]]; then
        vendor=DeepInfra
        code=$(printf 'Authorization: Bearer %s\n' "$key" | curl -s -o /dev/null -w '%{http_code}' \
            --max-time 20 -H @- https://api.deepinfra.com/v1/me || true)
    elif [[ $provider == qwen-local ]]; then
        vendor="the Qwen server"
        url=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["providers"]["qwen-local"]["baseUrl"])' \
            "$(dirname "$(readlink -f "$0")")/../models.json")
        code=$(printf 'Authorization: Bearer %s\n' "$key" | curl -s -o /dev/null -w '%{http_code}' \
            --max-time 20 -H @- "$url/models" || true)
    fi
    case $vendor:$code in
        :*) ;;
        *:200) echo "key accepted by $vendor" ;;
        *:401|*:403) echo "set-api-key: $vendor rejected the key (HTTP $code); nothing saved" >&2; exit 1 ;;
        *) echo "warning: could not verify the key (HTTP ${code:-none}); saving it anyway" >&2 ;;
    esac
fi

mkdir -p "$(dirname "$auth")"
umask 077
KEY="$key" PROVIDER="$provider" AUTH="$auth" python3 - <<'EOF'
import json, os
path, provider, key = os.environ["AUTH"], os.environ["PROVIDER"], os.environ["KEY"]
try:
    data = json.load(open(path))
except FileNotFoundError:
    data = {}
if key:
    data[provider] = {"type": "api_key", "key": key}
else:
    data.pop(provider, None)
tmp = path + ".tmp"
with open(tmp, "w") as f:
    json.dump(data, f, indent=2)
    f.write("\n")
os.chmod(tmp, 0o600)
os.replace(tmp, path)
print(("saved" if key else "removed"), provider, "in", path, "- other entries kept:", ", ".join(k for k in data if k != provider) or "none")
EOF
