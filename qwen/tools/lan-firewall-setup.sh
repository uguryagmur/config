#!/usr/bin/env bash
# One-time firewall setup for qwen4-lan (needs root):  sudo qwen/tools/lan-firewall-setup.sh [--undo]
#
# - Creates zone "qwen-home": a copy of the current default zone's services/ports (so nothing else changes
#   at home), plus: port 8443/tcp only from the home subnet (IPv4), rejected from everywhere else and IPv6.
# - Binds the home Wi-Fi connection (HOME_CONN) to that zone.
# - In the default zone (all other networks: hotspots, cafés, wired) rejects 8443 and 8080 - Fedora
#   Workstation's default zone otherwise allows every port above 1024.
# DRY_RUN=1 prints the commands instead of running them.
set -euo pipefail

# Home Wi-Fi connection: HOME_CONN=<name> (sudo HOME_CONN=<name> ...) or the line HOME_CONN=<name> in
# $QWEN_HOME/lan.conf. Under sudo $HOME is root's, so the data folder is that of the user who ran sudo.
if [[ -z "${QWEN_HOME:-}" ]]; then
  user_home="$(getent passwd "${SUDO_USER:-$USER}" | cut -d: -f6)"
  QWEN_HOME="${user_home:-$HOME}/Shop/qwen"
fi
if [[ -z "${HOME_CONN:-}" && -f "$QWEN_HOME/lan.conf" ]]; then
  HOME_CONN="$(sed -n 's/^HOME_CONN=//p' "$QWEN_HOME/lan.conf" | head -1)"
fi
[[ -n "${HOME_CONN:-}" ]] || { echo "lan-firewall-setup: set HOME_CONN=<NetworkManager connection name of the home Wi-Fi> (nmcli -t -f NAME,TYPE connection show --active) or put HOME_CONN=<name> in $QWEN_HOME/lan.conf" >&2; exit 1; }
LAN_PORT="${LAN_PORT:-8443}"
LOCAL_PORT="${LOCAL_PORT:-8080}"
ZONE=qwen-home

run() { if [[ "${DRY_RUN:-0}" == 1 ]]; then printf '%q ' "$@"; echo; else "$@"; fi; }
[[ "${DRY_RUN:-0}" == 1 || $EUID -eq 0 ]] || { echo "run with sudo (or DRY_RUN=1 to preview)" >&2; exit 1; }

default_zone=$(firewall-cmd --get-default-zone)
[[ "$default_zone" != "$ZONE" ]] || { echo "$ZONE must not be the default zone" >&2; exit 1; }
block_default=("rule port port=\"$LAN_PORT\" protocol=\"tcp\" reject"
               "rule port port=\"$LOCAL_PORT\" protocol=\"tcp\" reject")

if [[ "${1:-}" == --undo ]]; then
  run nmcli connection modify "$HOME_CONN" connection.zone ""
  for r in "${block_default[@]}"; do run firewall-cmd --permanent --zone="$default_zone" --remove-rich-rule="$r" || true; done
  if firewall-cmd --permanent --get-zones | tr ' ' '\n' | grep -qx "$ZONE"; then
    run firewall-cmd --permanent --delete-zone="$ZONE"
  fi
  run firewall-cmd --reload
  dev=$(nmcli -g GENERAL.DEVICES connection show "$HOME_CONN" 2>/dev/null || true)
  [[ -n "$dev" ]] && run nmcli device reapply "$dev"
  echo "undone: $HOME_CONN back in the default zone, rules removed"
  exit 0
fi

[[ "$(nmcli -g GENERAL.STATE connection show "$HOME_CONN" 2>/dev/null)" == activated ]] \
  || { echo "connect to $HOME_CONN first (the subnet is taken from it)" >&2; exit 1; }
dev=$(nmcli -g GENERAL.DEVICES connection show "$HOME_CONN")
addr=$(ip -4 -o addr show dev "$dev" scope global | awk '{print $4; exit}')
subnet=$(python3 -I -c 'import ipaddress,sys; n=ipaddress.ip_interface(sys.argv[1]).network; assert n.is_private; print(n)' "$addr")
echo "home Wi-Fi $HOME_CONN on $dev, subnet $subnet; default zone $default_zone"

if ! firewall-cmd --permanent --get-zones | tr ' ' '\n' | grep -qx "$ZONE"; then
  run firewall-cmd --permanent --new-zone="$ZONE"
fi
# Mirror the default zone so the home network behaves as before (services, ports, forward).
for s in $(firewall-cmd --permanent --zone="$default_zone" --list-services); do
  run firewall-cmd --permanent --zone="$ZONE" --add-service="$s"
done
for p in $(firewall-cmd --permanent --zone="$default_zone" --list-ports); do
  run firewall-cmd --permanent --zone="$ZONE" --add-port="$p"
done
home_rules=("rule family=\"ipv4\" source address=\"$subnet\" port port=\"$LAN_PORT\" protocol=\"tcp\" accept"
            "rule family=\"ipv4\" source NOT address=\"$subnet\" port port=\"$LAN_PORT\" protocol=\"tcp\" reject"
            "rule family=\"ipv6\" port port=\"$LAN_PORT\" protocol=\"tcp\" reject"
            "rule port port=\"$LOCAL_PORT\" protocol=\"tcp\" reject")
for r in "${home_rules[@]}"; do run firewall-cmd --permanent --zone="$ZONE" --add-rich-rule="$r"; done
for r in "${block_default[@]}"; do run firewall-cmd --permanent --zone="$default_zone" --add-rich-rule="$r"; done

run nmcli connection modify "$HOME_CONN" connection.zone "$ZONE"
run firewall-cmd --reload
run nmcli device reapply "$dev"
echo "done. Check: firewall-cmd --get-zone-of-interface=$dev  (expect $ZONE)"
