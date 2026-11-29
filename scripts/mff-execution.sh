#!/usr/bin/env bash
# TxSniper MFF execution. One script. Simulated evaluation only.
# Records provider-reported events. Does not invent fills or cancel a live order locally.
#
#   mff-execution.sh commence|pause|resume|stop|status|exit
#   mff-execution.sh signal <strategy> <buy|sell> <price> <signal_id> <projected_risk>
#   mff-execution.sh ack <local_id> <provider_order_id>
#   mff-execution.sh stop-verify <local_id> <provider_stop_id> <stop_price>
#   mff-execution.sh fill --order <local_id> --price <px> --qty <n> --fill-id <id> [--stop-id <id>]
#   mff-execution.sh fill-event <file|->
#   mff-execution.sh flatten <provider_confirms_flat 0|1> <exit_fill_id> <exit_price> <pnl>
#   mff-execution.sh recover <snapshot_file>
#   mff-execution.sh quote <price> <epoch_seconds>
#
# snapshot_file and fill-event lines are key=value, restricted to [A-Za-z0-9_.=+-].
# Strategies: adaptive-momentum-20 adaptive-time-20 corestrike-v51 vwap-strong-10
# State: ${MFF_STATE_DIR:-$HOME/.mff-execution}
set -euo pipefail

STATE_DIR="${MFF_STATE_DIR:-$HOME/.mff-execution}"
LEDGER="$STATE_DIR/ledger.tsv"
STATE="$STATE_DIR/state.kv"
ORDERS="$STATE_DIR/orders.tsv"
SIGNALS="$STATE_DIR/signals.tsv"
LOCK="$STATE_DIR/lock"

MAX_QTY=1
MAX_POSITIONS=1
DAILY_LOSS_LIMIT="200"
INTRATRADE_DRAWDOWN="100"
CONTRACT="MES"
RTH_OPEN_MIN=$((9 * 60 + 30))
RTH_CLOSE_MIN=$((16 * 60))
STALE_SEC=5
TZ_NAME="America/New_York"

mkdir -p "$STATE_DIR"
touch "$LEDGER" "$ORDERS" "$SIGNALS"
exec 9>"$LOCK"
flock 9

# Restricted keys only. Never sourced.
declare -A KV=()
load_state() {
  KV=()
  [[ -f "$STATE" ]] || return 0
  local line k v
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*=[A-Za-z0-9_.=+-]*$ ]] || continue
    k="${line%%=*}"
    v="${line#*=}"
    KV["$k"]="$v"
  done <"$STATE"
}
save_state() {
  local tmp="$STATE.tmp"
  : >"$tmp"
  local k
  for k in "${!KV[@]}"; do
    printf '%s=%s\n' "$k" "${KV[$k]}" >>"$tmp"
  done
  mv "$tmp" "$STATE"
}
get() { printf '%s' "${KV[$1]:-${2:-}}"; }
setv() { KV["$1"]="$2"; }

load_state
[[ -n "$(get SESSION_DATE)" ]] || setv SESSION_DATE ""
[[ -n "$(get MODE)" ]] || setv MODE stopped
[[ -n "$(get CONNECTED)" ]] || setv CONNECTED 0
[[ -n "$(get QUOTE_EPOCH)" ]] || setv QUOTE_EPOCH 0
[[ -n "$(get LAST_PRICE)" ]] || setv LAST_PRICE 0
[[ -n "$(get POSITIONS)" ]] || setv POSITIONS 0
[[ -n "$(get POSITION_QTY)" ]] || setv POSITION_QTY 0
[[ -n "$(get WORKING)" ]] || setv WORKING 0
[[ -n "$(get DAY_PNL)" ]] || setv DAY_PNL 0
[[ -n "$(get ENTRY_PRICE)" ]] || setv ENTRY_PRICE 0
[[ -n "$(get PROVIDER_FLAT)" ]] || setv PROVIDER_FLAT 1
[[ -n "$(get RECONCILED)" ]] || setv RECONCILED 0
[[ -n "$(get SNAPSHOT_OK)" ]] || setv SNAPSHOT_OK 0
[[ -n "$(get PEAK_PRICE)" ]] || setv PEAK_PRICE 0
[[ -n "$(get EVENTS_AUTH)" ]] || setv EVENTS_AUTH unauthenticated

log() { printf '%s\t%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >>"$LEDGER"; }

ny_date() { TZ="$TZ_NAME" date +%F; }
ny_minutes() {
  local hm
  hm="$(TZ="$TZ_NAME" date +%H:%M)"
  echo $((10#${hm%:*} * 60 + 10#${hm#*:}))
}
in_rth() {
  local m
  m="$(ny_minutes)"
  [[ "$m" -ge "$RTH_OPEN_MIN" && "$m" -lt "$RTH_CLOSE_MIN" ]]
}

roll_session() {
  local today
  today="$(ny_date)"
  if [[ "$(get SESSION_DATE)" != "$today" ]]; then
    setv SESSION_DATE "$today"
    setv DAY_PNL 0
    log "session_roll $today day_pnl_reset"
    save_state
  fi
}

data_age() {
  local q now
  q="$(get QUOTE_EPOCH 0)"
  now="$(date +%s)"
  [[ "$q" =~ ^[0-9]+$ ]] || { echo 999999; return; }
  if [[ "$q" == "0" || "$q" -gt "$now" ]]; then echo 999999; return; fi
  echo $((now - q))
}

loss_hit() {
  awk -v p="$(get DAY_PNL 0)" -v lim="$DAILY_LOSS_LIMIT" 'BEGIN{exit !(p+0 <= -lim)}'
}

update_peak() {
  local side last peak
  [[ "$(get POSITIONS 0)" == "1" ]] || return 0
  side="$(get POSITION_SIDE)"
  last="$(get LAST_PRICE 0)"
  peak="$(get PEAK_PRICE 0)"
  [[ "$last" != "0" ]] || return 0
  if [[ "$peak" == "0" ]]; then
    setv PEAK_PRICE "$last"
    return 0
  fi
  awk -v side="$side" -v last="$last" -v peak="$peak" 'BEGIN{exit !((side=="buy" && last+0>peak+0) || (side=="sell" && last+0<peak+0))}' \
    && setv PEAK_PRICE "$last"
}

drawdown_hit() {
  local side peak last qty
  side="$(get POSITION_SIDE)"
  peak="$(get PEAK_PRICE 0)"
  last="$(get LAST_PRICE 0)"
  qty="$(get POSITION_QTY 0)"
  [[ "$(get POSITIONS 0)" == "1" && "$peak" != "0" && "$last" != "0" ]] || return 1
  awk -v side="$side" -v peak="$peak" -v p="$last" -v q="$qty" -v lim="$INTRATRADE_DRAWDOWN" 'BEGIN{
    dd = (side=="buy" ? (peak-p) : (p-peak)) * q * 5
    exit !(dd >= lim)
  }'
}

known_strategy() {
  case "$1" in
    adaptive-momentum-20|adaptive-time-20|corestrike-v51|vwap-strong-10) return 0 ;;
    *) return 1 ;;
  esac
}

seen_signal() { grep -qx "$1" "$SIGNALS" 2>/dev/null; }
seen_order() { awk -F'\t' -v id="$1" '$1==id{found=1} END{exit !found}' "$ORDERS"; }

block_reason() {
  local age risk="$1"
  roll_session
  [[ "$(get MODE)" == "running" ]] || { echo "mode is $(get MODE)"; return 0; }
  [[ "$(get CONNECTED)" == "1" ]] || { echo "account disconnected"; return 0; }
  [[ "$(get RECONCILED)" == "1" ]] || { echo "account not reconciled"; return 0; }
  age="$(data_age)"
  [[ "$age" -le "$STALE_SEC" ]] || { echo "market data stale (${age}s)"; return 0; }
  in_rth || { echo "outside New York regular hours"; return 0; }
  loss_hit && { echo "daily loss limit ${DAILY_LOSS_LIMIT} hit"; return 0; }
  update_peak
  drawdown_hit && { echo "intratrade drawdown ${INTRATRADE_DRAWDOWN} hit"; return 0; }
  awk -v r="$risk" -v lim="$DAILY_LOSS_LIMIT" -v pnl="$(get DAY_PNL 0)" 'BEGIN{exit !(r+0<=0 || ((-pnl)+r) > lim)}' \
    && { echo "projected risk ${risk} is not a positive budget inside the daily loss limit"; return 0; }
  [[ "$(get POSITIONS 0)" -lt "$MAX_POSITIONS" ]] || { echo "position already open"; return 0; }
  [[ "$(get WORKING 0)" == "0" ]] || { echo "working order already open"; return 0; }
  [[ "$(get PROVIDER_FLAT 1)" == "1" ]] || { echo "provider still shows exposure"; return 0; }
  echo ""
}

cmd="${1:-status}"
shift || true
roll_session

case "$cmd" in
  commence)
    setv MODE running
    save_state
    log "control commence"
    echo "commenced"
    ;;
  pause)
    setv MODE paused
    save_state
    log "control pause"
    echo "paused"
    ;;
  resume)
    [[ "$(get CONNECTED)" == "1" && "$(get RECONCILED)" == "1" ]] || {
      echo "refusing resume: run recover with an authoritative snapshot first" >&2
      exit 2
    }
    setv MODE running
    save_state
    log "control resume"
    echo "resumed"
    ;;
  stop)
    # Does not drop a working order unless the provider already confirmed it is gone.
    if [[ "$(get WORKING 0)" == "1" && "$(get PROVIDER_WORKING 0)" == "1" ]]; then
      setv MODE stopped
      save_state
      log "control stop blocked: provider order $(get PROVIDER_ORDER_ID) still active"
      echo "stopped for new risk; provider order $(get PROVIDER_ORDER_ID) still active" >&2
      exit 4
    fi
    setv MODE stopped
    save_state
    log "control stop"
    echo "stopped"
    ;;
  quote)
    setv LAST_PRICE "${1:?price}"
    setv QUOTE_EPOCH "${2:?epoch}"
    update_peak
    save_state
    echo "quote $(get LAST_PRICE) age $(data_age)s"
    ;;
  signal)
    strategy="${1:?strategy}"
    side="${2:?buy|sell}"
    price="${3:?price}"
    signal_id="${4:?signal_id}"
    risk="${5:?projected_risk}"
    known_strategy "$strategy" || { echo "unknown strategy: $strategy" >&2; exit 2; }
    [[ "$side" == "buy" || "$side" == "sell" ]] || { echo "side must be buy or sell" >&2; exit 2; }
    if seen_signal "$signal_id"; then
      log "reject duplicate signal $signal_id"
      echo "rejected: duplicate signal $signal_id" >&2
      exit 3
    fi
    reason="$(block_reason "$risk")"
    if [[ -n "$reason" ]]; then
      log "reject signal $signal_id $strategy $side : $reason"
      echo "rejected: $reason" >&2
      exit 3
    fi
    local_id="ord-$(date +%s)-$RANDOM"
    printf '%s\n' "$signal_id" >>"$SIGNALS"
    printf '%s\t%s\t%s\t%s\tlocal\n' "$local_id" "$signal_id" "$strategy" "$side" >>"$ORDERS"
    setv WORKING 1
    setv WORKING_ID "$local_id"
    setv WORKING_STRATEGY "$strategy"
    setv WORKING_SIDE "$side"
    setv PROVIDER_ORDER_ID ""
    setv PROVIDER_WORKING 0
    setv STOP_ID ""
    setv STOP_PRICE ""
    setv PROVIDER_FLAT 0
    setv EVENTS_AUTH unauthenticated
    setv PEAK_PRICE 0
    save_state
    log "submit_local $local_id signal=$signal_id $strategy $side qty=$MAX_QTY @$price risk=$risk quantower=missing"
    echo "$local_id local id only. Quantower/MFF interface is missing, so this is not a provider order."
    ;;
  ack)
    local_id="${1:?local_id}"
    provider_id="${2:?provider_order_id}"
    [[ "$(get WORKING_ID)" == "$local_id" ]] || { echo "unknown local order $local_id" >&2; exit 2; }
    if awk -F'\t' -v id="$provider_id" '$5==id{found=1} END{exit !found}' "$ORDERS"; then
      echo "rejected: provider order $provider_id already tracked" >&2
      exit 3
    fi
    printf '%s\t%s\t%s\t%s\t%s\n' "$local_id" "-" "-" "-" "$provider_id" >>"$ORDERS"
    setv PROVIDER_ORDER_ID "$provider_id"
    setv PROVIDER_WORKING 0
    setv EVENTS_AUTH unauthenticated
    save_state
    log "ack_unauthenticated $local_id $provider_id"
    echo "recorded $provider_id as an unauthenticated id. It is not an MFF acknowledgement." >&2
    exit 4
    ;;
  stop-verify)
    local_id="${1:?local_id}"
    stop_id="${2:?provider_stop_id}"
    stop_price="${3:?stop_price}"
    [[ "$(get WORKING_ID)" == "$local_id" || "$(get POSITION_ORDER)" == "$local_id" ]] || {
      echo "stop does not match the live order" >&2
      exit 2
    }
    setv EVENTS_AUTH unauthenticated
    save_state
    log "stop_unauthenticated $local_id $stop_id @$stop_price"
    echo "recorded $stop_id as unauthenticated. It is not native MFF stop verification." >&2
    exit 4
    ;;
  fill|fill-event)
    order="" price="" qty="" fill_id="" stop_id=""
    if [[ "$cmd" == "fill-event" ]]; then
      src="${1:?file or -}"
      [[ "$src" == "-" ]] && src="/dev/stdin"
      while IFS= read -r line || [[ -n "$line" ]]; do
        [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*=[A-Za-z0-9_.=+-]*$ ]] || continue
        k="${line%%=*}"; v="${line#*=}"
        case "$k" in
          order) order="$v" ;; price) price="$v" ;; qty) qty="$v" ;;
          fill_id) fill_id="$v" ;; stop_id) stop_id="$v" ;;
        esac
      done <"$src"
    else
      while [[ $# -gt 0 ]]; do
        case "$1" in
          --order) order="$2"; shift 2 ;;
          --price) price="$2"; shift 2 ;;
          --qty) qty="$2"; shift 2 ;;
          --fill-id) fill_id="$2"; shift 2 ;;
          --stop-id) stop_id="$2"; shift 2 ;;
          *) echo "unknown fill arg $1" >&2; exit 2 ;;
        esac
      done
    fi
    [[ -n "$order" && -n "$price" && -n "$qty" && -n "$fill_id" ]] || {
      echo "fill requires order, price, qty, fill-id" >&2
      exit 2
    }
    [[ "$order" == "$(get WORKING_ID)" ]] || { echo "unknown working order $order" >&2; exit 2; }
    [[ "$qty" == "$MAX_QTY" ]] || { echo "qty must be $MAX_QTY" >&2; exit 2; }
    seen_order "$fill_id" && { echo "duplicate fill $fill_id" >&2; exit 3; }
    if [[ "$(get EVENTS_AUTH)" != "mff" || -z "$stop_id" || -z "$(get STOP_ID)" || "$stop_id" != "$(get STOP_ID)" ]]; then
      setv PROVIDER_FLAT 0
      setv MODE paused
      save_state
      log "fill_rejected $fill_id no verified stop; exposure still live; flatten required"
      echo "rejected: native stop not verified. Exposure is still live. Run flatten with a provider-confirmed exit." >&2
      exit 3
    fi
    printf '%s\tfill\t%s\n' "$fill_id" "$order" >>"$ORDERS"
    setv POSITIONS 1
    setv POSITION_SIDE "$(get WORKING_SIDE)"
    setv POSITION_QTY "$qty"
    setv ENTRY_PRICE "$price"
    setv PEAK_PRICE "$price"
    setv POSITION_ORDER "$order"
    setv WORKING 0
    setv PROVIDER_WORKING 0
    setv PROVIDER_FLAT 0
    save_state
    log "fill $fill_id $order $(get POSITION_SIDE) $qty @$price stop=$(get STOP_ID)"
    echo "filled $fill_id $(get POSITION_SIDE) $qty @$price"
    ;;
  flatten)
    confirmed="${1:?provider_confirms_flat 0|1}"
    exit_id="${2:?exit_fill_id}"
    exit_px="${3:?exit_price}"
    pnl="${4:?pnl}"
    [[ "$confirmed" == "1" ]] || {
      echo "provider has not confirmed the position is flat" >&2
      exit 3
    }
    seen_order "$exit_id" && { echo "duplicate exit $exit_id" >&2; exit 3; }
    printf '%s\texit\t%s\n' "$exit_id" "$(get POSITION_ORDER)" >>"$ORDERS"
    setv DAY_PNL "$(awk -v a="$(get DAY_PNL 0)" -v b="$pnl" 'BEGIN{printf "%.2f", a+b}')"
    setv POSITIONS 0
    setv POSITION_SIDE ""
    setv POSITION_QTY 0
    setv ENTRY_PRICE 0
    setv PEAK_PRICE 0
    setv WORKING 0
    setv WORKING_ID ""
    setv PROVIDER_ORDER_ID ""
    setv PROVIDER_WORKING 0
    setv STOP_ID ""
    setv STOP_PRICE ""
    setv PROVIDER_FLAT 1
    setv POSITION_ORDER ""
    save_state
    log "flatten $exit_id @$exit_px pnl=$pnl day=$(get DAY_PNL)"
    echo "flat. day pnl $(get DAY_PNL)"
    ;;
  exit)
    [[ "$(get POSITIONS 0)" == "1" || "$(get WORKING 0)" == "1" || "$(get PROVIDER_FLAT 1)" == "0" ]] || {
      echo "nothing open"
      exit 0
    }
    echo "exit requested. Waiting for provider flatten confirmation. Do not clear the position locally." >&2
    log "exit_requested position=$(get POSITIONS) working=$(get WORKING_ID) provider_order=$(get PROVIDER_ORDER_ID)"
    exit 4
    ;;
  recover)
    snap="${1:?snapshot_file}"
    [[ -f "$snap" ]] || { echo "snapshot not found" >&2; exit 2; }
    declare -A S=()
    while IFS= read -r line || [[ -n "$line" ]]; do
      [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*=[A-Za-z0-9_.=+-]*$ ]] || continue
      S["${line%%=*}"]="${line#*=}"
    done <"$snap"
    for k in positions working pnl connected quote_epoch provider_flat provider_order_id stop_id; do
      [[ -n "${S[$k]+x}" ]] || { echo "snapshot missing $k" >&2; exit 2; }
    done
    if [[ "$(get POSITIONS 0)" != "${S[positions]}" || "$(get WORKING 0)" != "${S[working]}" || "$(get PROVIDER_ORDER_ID)" != "${S[provider_order_id]}" ]]; then
      setv RECONCILED 0
      setv SNAPSHOT_OK 1
      setv MODE paused
      setv POSITIONS "${S[positions]}"
      setv WORKING "${S[working]}"
      setv PROVIDER_ORDER_ID "${S[provider_order_id]}"
      setv PROVIDER_WORKING "${S[working]}"
      setv DAY_PNL "${S[pnl]}"
      setv CONNECTED "${S[connected]}"
      setv QUOTE_EPOCH "${S[quote_epoch]}"
      setv PROVIDER_FLAT "${S[provider_flat]}"
      setv STOP_ID "${S[stop_id]}"
      [[ "${S[working]}" == "0" ]] && setv WORKING_ID ""
      [[ "${S[positions]}" == "0" ]] && { setv POSITION_SIDE ""; setv POSITION_QTY 0; }
      save_state
      log "recover mismatch adopted provider snapshot"
      echo "mismatch. Adopted the provider snapshot and paused. Resume only after you accept this state with recover-accept." >&2
      exit 4
    fi
    setv DAY_PNL "${S[pnl]}"
    setv CONNECTED "${S[connected]}"
    setv QUOTE_EPOCH "${S[quote_epoch]}"
    setv PROVIDER_FLAT "${S[provider_flat]}"
    setv STOP_ID "${S[stop_id]}"
    setv RECONCILED 1
    setv SNAPSHOT_OK 1
    setv MODE paused
    save_state
    log "recover matched"
    echo "reconciled; mode=paused"
    ;;
  recover-accept)
    [[ "$(get SNAPSHOT_OK)" == "1" ]] || {
      echo "refusing: no valid provider snapshot is loaded" >&2
      exit 2
    }
    setv RECONCILED 1
    setv MODE paused
    save_state
    log "recover_accepted"
    echo "provider snapshot accepted; still paused"
    ;;
  status)
    age="$(data_age)"
    echo "mode=$(get MODE) contract=$CONTRACT session_date=$(get SESSION_DATE)"
    in_rth && echo "session=rth_new_york" || echo "session=closed_new_york"
    echo "connected=$(get CONNECTED) reconciled=$(get RECONCILED) data_age=${age}s quote=$(get LAST_PRICE)"
    echo "positions=$(get POSITIONS)/$MAX_POSITIONS side=$(get POSITION_SIDE) qty=$(get POSITION_QTY) entry=$(get ENTRY_PRICE)"
    echo "working=$(get WORKING) local_id=$(get WORKING_ID) provider_order=$(get PROVIDER_ORDER_ID) provider_working=$(get PROVIDER_WORKING)"
    echo "stop_id=$(get STOP_ID) stop_price=$(get STOP_PRICE) provider_flat=$(get PROVIDER_FLAT)"
    echo "day_pnl=$(get DAY_PNL) daily_limit=-$DAILY_LOSS_LIMIT intratrade_limit=$INTRATRADE_DRAWDOWN peak=$(get PEAK_PRICE)"
    echo "quantower=missing events=$(get EVENTS_AUTH) operational=no"
    ;;
  *)
    echo "usage: $0 commence|pause|resume|stop|status|quote|signal|ack|stop-verify|fill|fill-event|flatten|exit|recover|recover-accept" >&2
    exit 1
    ;;
esac
