#!/usr/bin/env bash
# Centralized risk check. Same limits as scripts/mff-execution.sh.
# Reads state.kv as restricted key=value lines. Does not source it.
# Does not sign an order, arm the bridge, or enable execution.
# An entry is signed only later, by mff-execution.sh signal, after that script
# repeats these checks and a verified provider snapshot.
# Usage: mff-risk.sh [projected_risk]
set -euo pipefail

STATE_DIR="${MFF_STATE_DIR:-$HOME/.mff-execution}"
STATE="$STATE_DIR/state.kv"
DAILY_LOSS_LIMIT="200"
INTRATRADE_DRAWDOWN="100"
MAX_QTY=1
MAX_POSITIONS=1
RTH_OPEN_MIN=$((9 * 60 + 30))
RTH_CLOSE_MIN=$((16 * 60))
STALE_SEC=5
TZ_NAME="America/New_York"
RISK="${1:-}"

declare -A KV=()
if [[ -f "$STATE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*=[A-Za-z0-9_.=+-]*$ ]] || continue
    KV["${line%%=*}"]="${line#*=}"
  done <"$STATE"
fi
get() { printf '%s' "${KV[$1]:-${2:-}}"; }

ny_minutes() {
  local hm
  hm="$(TZ="$TZ_NAME" date +%H:%M)"
  echo $((10#${hm%:*} * 60 + 10#${hm#*:}))
}
data_age() {
  local q now
  q="$(get QUOTE_EPOCH 0)"
  now="$(date +%s)"
  [[ "$q" =~ ^[0-9]+$ ]] || { echo 999999; return; }
  if [[ "$q" == "0" || "$q" -gt "$now" ]]; then echo 999999; return; fi
  echo $((now - q))
}

reason=""
[[ "$(get MODE)" == "running" ]] || reason="mode is $(get MODE stopped)"
if [[ -z "$reason" && "$(get CONNECTED)" != "1" ]]; then reason="account disconnected"; fi
if [[ -z "$reason" && "$(get RECONCILED)" != "1" ]]; then reason="account not reconciled"; fi
age="$(data_age)"
if [[ -z "$reason" && "$age" -gt "$STALE_SEC" ]]; then reason="market data stale (${age}s)"; fi
m="$(ny_minutes)"
if [[ -z "$reason" && ( "$m" -lt "$RTH_OPEN_MIN" || "$m" -ge "$RTH_CLOSE_MIN" ) ]]; then
  reason="outside New York regular hours"
fi
if [[ -z "$reason" ]] && awk -v p="$(get DAY_PNL 0)" -v lim="$DAILY_LOSS_LIMIT" 'BEGIN{exit !(p+0 <= -lim)}'; then
  reason="daily loss limit ${DAILY_LOSS_LIMIT} hit"
fi
if [[ -z "$reason" && "$(get POSITIONS 0)" == "1" ]] && awk -v side="$(get POSITION_SIDE)" -v peak="$(get PEAK_PRICE 0)" -v p="$(get LAST_PRICE 0)" -v q="$(get POSITION_QTY 0)" -v lim="$INTRATRADE_DRAWDOWN" 'BEGIN{
  if (peak+0==0 || p+0==0) exit 1
  dd = (side=="buy" ? (peak-p) : (p-peak)) * q * 5
  exit !(dd >= lim)
}'; then
  reason="intratrade drawdown ${INTRATRADE_DRAWDOWN} hit"
fi
if [[ -z "$reason" && -n "$RISK" ]] && awk -v r="$RISK" -v lim="$DAILY_LOSS_LIMIT" -v pnl="$(get DAY_PNL 0)" 'BEGIN{exit !(r+0<=0 || ((-pnl)+r) > lim)}'; then
  reason="projected risk ${RISK} is not a positive budget inside the daily loss limit"
fi
if [[ -z "$reason" && "$(get POSITIONS 0)" -ge "$MAX_POSITIONS" ]]; then reason="position already open"; fi
if [[ -z "$reason" && "$(get WORKING 0)" != "0" ]]; then reason="working order already open"; fi
if [[ -z "$reason" && "$(get PROVIDER_FLAT 1)" != "1" ]]; then reason="provider still shows exposure"; fi
if [[ -z "$reason" && "$MAX_QTY" != "1" ]]; then reason="quantity is above 1"; fi

if [[ -n "$reason" ]]; then
  echo "rejected: $reason" >&2
  exit 3
fi
echo "risk checks passed qty=$MAX_QTY positions=$(get POSITIONS 0)/$MAX_POSITIONS day_pnl=$(get DAY_PNL 0) limit=-$DAILY_LOSS_LIMIT drawdown=$INTRATRADE_DRAWDOWN"
echo "no order was signed"
