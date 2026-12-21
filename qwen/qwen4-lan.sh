#!/usr/bin/env bash
# Share qwen with everybody on the home Wi-Fi, over HTTPS:
#   - Llama Chat (the built-in web UI) at https://<this PC>:8443/  - chats are stored in each browser,
#     never on this PC
#   - OpenAI-compatible API at https://<this PC>:8443/v1  (model: qwen4-35b-a3b)
#
# How it is protected (see docs/qwen.md):
#   llama listens on 127.0.0.1 only, in a bwrap sandbox (no $HOME, read-only filesystem, RAM-only /tmp)
#   -> TLS front (tools/lan-tls-proxy.py, also sandboxed) on the Wi-Fi address only, home subnet only
#   -> firewall zone "qwen-home" bound to the home Wi-Fi connection; port closed on every other network
#      (one-time setup: sudo tools/lan-firewall-setup.sh)
#   Starts only when the home Wi-Fi is the active connection, and stops by itself when that changes.
#
# Settings: HOME_CONN (NetworkManager connection name), LAN_PORT; QUANT/SLOTS/CTX_PER_SLOT/... are passed
# on to qwen4-serve.sh. Ctrl-C stops everything.
set -euo pipefail

HERE="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"   # the scripts (this repo's qwen/)
QWEN_HOME="${QWEN_HOME:-$HOME/Shop/qwen}"                # data: models/, tls/ (secrets: never in the repo)
export QWEN_HOME
# Home Wi-Fi connection: HOME_CONN in the environment, or the line HOME_CONN=<name> in $QWEN_HOME/lan.conf
# (names: nmcli -t -f NAME,TYPE connection show --active).
if [[ -z "${HOME_CONN:-}" && -f "$QWEN_HOME/lan.conf" ]]; then
  HOME_CONN="$(sed -n 's/^HOME_CONN=//p' "$QWEN_HOME/lan.conf" | head -1)"
fi
HOME_CONN="${HOME_CONN:-}"
LAN_PORT="${LAN_PORT:-8443}"
UPSTREAM_PORT="${PORT:-8080}"
ZONE=qwen-home
TLS_DIR="$QWEN_HOME/tls"

die() { echo "qwen4-lan: $*" >&2; exit 1; }
[[ -n "$HOME_CONN" ]] || die "which connection is your home Wi-Fi? Set HOME_CONN=<NetworkManager connection name> (nmcli -t -f NAME,TYPE connection show --active) or put the line HOME_CONN=<name> in $QWEN_HOME/lan.conf"
command -v bwrap >/dev/null || die "bwrap not found"
# The dealignai uncensored model's license (Section 3) forbids letting other people send it prompts
# ("hosted inference", paid or free) - it is for your own use on this PC via qwen4-serve.
if [[ "${QUANT:-}" == dealign-* || "${MODEL:-}" == *dealign* ]]; then
  die "the dealignai model's license does not allow serving it to others - use qwen4-serve for yourself"
fi
# The RVN and Heretic-v3 models are uncensored (RVN is marked adults-only by its authors); the home server has no
# logins, so anyone on the Wi-Fi (guests, children) could use them. Share them only on purpose.
if [[ "${QUANT:-}" == rvn-* || "${QUANT:-}" == heretic-* || "${MODEL:-}" == *rvn* || "${MODEL:-}" == *Heretic* ]] && [[ "${ALLOW_UNCENSORED_LAN:-0}" != 1 ]]; then
  die "QUANT=${QUANT:-} is an uncensored model and everyone on the Wi-Fi could use it. To share it anyway: ALLOW_UNCENSORED_LAN=1 QUANT=${QUANT:-rvn-q4} qwen4-lan"
fi

# ---------- 1. network checks ----------
# Prints "<device> <ip/prefix>" when the home Wi-Fi is the active connection, nothing otherwise.
net_state() {
  local state dev addr
  state=$(nmcli -g GENERAL.STATE connection show "$HOME_CONN" 2>/dev/null || true)
  [[ "$state" == activated ]] || return 0
  dev=$(nmcli -g GENERAL.DEVICES connection show "$HOME_CONN")
  addr=$(ip -4 -o addr show dev "$dev" scope global | awk '{print $4; exit}')
  [[ -n "$addr" ]] && echo "$dev $addr"
}

read -r DEV ADDR <<<"$(net_state)" || true
[[ -n "${DEV:-}" ]] || die "home Wi-Fi '$HOME_CONN' is not the active connection - not sharing"
IP="${ADDR%/*}"
netinfo=$(python3 -I -c '
import ipaddress, sys
n = ipaddress.ip_interface(sys.argv[1]).network
if not n.is_private: sys.exit(1)
print(n, n.network_address, n.netmask)' "$ADDR") || die "$ADDR is not a private address - not sharing"
read -r SUBNET SUBNET_IP NETMASK <<<"$netinfo"

zone=$(firewall-cmd --get-zone-of-interface="$DEV" 2>/dev/null || true)
[[ "$zone" == "$ZONE" ]] || die "firewall: $DEV is in zone '${zone:-none}', expected '$ZONE'. Run once: sudo $HERE/tools/lan-firewall-setup.sh"
firewall-cmd --zone="$ZONE" --list-rich-rules | grep -q "source NOT address=\"$SUBNET\" port port=\"$LAN_PORT\"" \
  || die "firewall: zone $ZONE has no rule for $SUBNET port $LAN_PORT. Run: sudo $HERE/tools/lan-firewall-setup.sh"
default_zone=$(firewall-cmd --get-default-zone)
firewall-cmd --zone="$default_zone" --list-rich-rules | grep -q "port port=\"$LAN_PORT\" protocol=\"tcp\" reject" \
  || die "firewall: default zone $default_zone does not block port $LAN_PORT. Run: sudo $HERE/tools/lan-firewall-setup.sh"

if ss -Htln "sport = :$UPSTREAM_PORT" | grep -q . ; then
  die "port $UPSTREAM_PORT is busy - stop the running server first (it must be started by this script)"
fi

# ---------- 2. TLS: a home CA that can only sign certificates for the home subnet ----------
umask 077
mkdir -p "$TLS_DIR"
if [[ ! -f "$TLS_DIR/ca.key" ]]; then
  echo "creating the home CA (install $TLS_DIR/qwen-home-ca.crt on each device once)" >&2
  openssl req -x509 -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
    -keyout "$TLS_DIR/ca.key" -out "$TLS_DIR/qwen-home-ca.crt" -days 1825 -subj "/CN=Qwen home CA ($(hostname))" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "extendedKeyUsage=serverAuth" \
    -addext "nameConstraints=critical,permitted;IP:$SUBNET_IP/$NETMASK,permitted;DNS:qwen-home.invalid" 2>/dev/null \
    || die "could not create the CA"
  chmod 644 "$TLS_DIR/qwen-home-ca.crt"
fi
issue_server_cert() {
  openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout "$TLS_DIR/server.key" \
    -subj "/CN=Qwen home server" 2>/dev/null \
  | openssl x509 -req -CA "$TLS_DIR/qwen-home-ca.crt" -CAkey "$TLS_DIR/ca.key" -days 397 \
    -set_serial "0x$(openssl rand -hex 16)" -out "$TLS_DIR/server.crt" -extfile <(printf '%s\n' \
      "basicConstraints=critical,CA:FALSE" "keyUsage=critical,digitalSignature" \
      "extendedKeyUsage=serverAuth" "subjectAltName=IP:$IP" \
      "subjectKeyIdentifier=hash" "authorityKeyIdentifier=keyid") 2>/dev/null
}
if [[ ! -f "$TLS_DIR/server.crt" ]] \
   || ! openssl x509 -in "$TLS_DIR/server.crt" -noout -ext subjectAltName | grep -qx "\s*IP Address:$IP" \
   || ! openssl x509 -in "$TLS_DIR/server.crt" -noout -checkend $((30*86400)) >/dev/null; then
  echo "issuing the server certificate for $IP" >&2
  issue_server_cert || die "could not issue the server certificate"
fi
openssl verify -CAfile "$TLS_DIR/qwen-home-ca.crt" "$TLS_DIR/server.crt" >/dev/null 2>&1 \
  || die "server certificate does not verify against the home CA (did the home subnet change? then delete $TLS_DIR and reinstall the CA on the devices)"
umask 022

# ---------- 3. start llama (loopback, sandboxed) and the TLS front (LAN, sandboxed) ----------
pids=()
cleanup() {
  trap - EXIT INT TERM
  for p in "${pids[@]}"; do kill -TERM "$p" 2>/dev/null || true; done
  wait 2>/dev/null || true
  echo "qwen4-lan: stopped" >&2
}
trap cleanup EXIT INT TERM

HOST=127.0.0.1 PORT="$UPSTREAM_PORT" CORS_ORIGINS="localhost,https://$IP:$LAN_PORT" "$HERE/qwen4-serve.sh" &
pids+=($!)
echo "loading the model..." >&2
for _ in $(seq 1 180); do
  curl -sf "http://127.0.0.1:$UPSTREAM_PORT/health" >/dev/null && break
  kill -0 "${pids[0]}" 2>/dev/null || die "llama exited during start-up"
  sleep 2
done
curl -sf "http://127.0.0.1:$UPSTREAM_PORT/health" >/dev/null || die "llama did not become healthy"

bwrap --unshare-all --share-net --die-with-parent --new-session \
  --ro-bind /usr /usr --symlink usr/lib64 /lib64 --symlink usr/lib /lib --symlink usr/bin /bin \
  --ro-bind /etc /etc --proc /proc --dev /dev --tmpfs /tmp \
  --ro-bind "$HERE/tools/lan-tls-proxy.py" /opt/lan-tls-proxy.py \
  --ro-bind "$TLS_DIR/server.crt" /tls/server.crt --ro-bind "$TLS_DIR/server.key" /tls/server.key \
  --setenv HOME /tmp --chdir /tmp --remount-ro / \
  python3 -I /opt/lan-tls-proxy.py --listen "$IP" --port "$LAN_PORT" --upstream-port "$UPSTREAM_PORT" \
    --allow "$SUBNET" --cert /tls/server.crt --key /tls/server.key &
pids+=($!)
sleep 1
kill -0 "${pids[1]}" 2>/dev/null || die "TLS front failed to start"

ca_fp=$(openssl x509 -in "$TLS_DIR/qwen-home-ca.crt" -noout -fingerprint -sha256 | cut -d= -f2)
cat >&2 <<EOF

  Sharing on the home Wi-Fi ($HOME_CONN):
    Chat (browser):  https://$IP:$LAN_PORT/
    API (OpenAI):    https://$IP:$LAN_PORT/v1   model: qwen4-35b-a3b
  Devices trust:     $TLS_DIR/qwen-home-ca.crt
                     SHA-256 $ca_fp
  pi on this PC keeps using http://127.0.0.1:$UPSTREAM_PORT. Ctrl-C stops everything.

EOF

# ---------- 4. stay on the home network only ----------
while sleep 5; do
  for p in "${pids[@]}"; do kill -0 "$p" 2>/dev/null || die "a component exited - stopping"; done
  now=$(net_state)
  [[ "$now" == "$DEV $ADDR" ]] || die "network changed (now: '${now:-not on $HOME_CONN}') - stopping"
  [[ "$(firewall-cmd --get-zone-of-interface="$DEV" 2>/dev/null || true)" == "$ZONE" ]] \
    || die "firewall zone of $DEV changed - stopping"
done
