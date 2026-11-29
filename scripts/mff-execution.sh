#!/usr/bin/env bash
# TxSniper MFF execution engine. One script.
# Simulated evaluation only. Records provider-reported fills. Does not invent them.
#
#   mff-execution.sh commence|pause|resume|stop|status|recover
#   mff-execution.sh signal <strategy> <buy|sell> <price>
#   mff-execution.sh fill <order_id> <price> <qty> <stop_confirmed 0|1>
#   mff-execution.sh reconcile <positions> <working> <pnl> <connected 0|1> <data_age_sec>
#
# Strategies: adaptive-momentum-20 adaptive-time-20 corestrike-v51 vwap-strong-10
# State dir: ${MFF_STATE_DIR:-$HOME/.mff-execution}
set -euo pipefail

STATE_DIR="${MFF_STATE_DIR:-$HOME/.mff-execution}"
LEDGER="$STATE_DIR/ledger.tsv"
STATE="$STATE_DIR/state.env"
LOCK="$STATE_DIR/lock"

MAX_QTY=1
MAX_POSITIONS=1
DAILY_LOSS_LIMIT="200"
CONTRACT="MES"
RTH_OPEN_MIN=$((9 * 60 + 30))
RTH_CLOSE_MIN=$((16 * 60))
STALE_SEC=5

mkdir -p "$STATE_DIR"
touch "$LEDGER"
exec 9>"$LOCK"
flock 9

if [[ ! -f "$STATE" ]]; then
  cat >"$STATE" <<'EOF'
MODE=stopped
CONNECTED=0
DATA_AGE=9999
POSITIONS=0
POSITION_SIDE=
POSITION_QTY=0
WORKING=0
WORKING_ID=
WORKING_STRATEGY=
WORKING_SIDE=
DAY_PNL=0
STOP_CONFIRMED=0
LAST_STRATEGY=
EOF
fi
# shellcheck disable=SC1090
source "$STATE"

save() {
  cat >"$STATE" <<EOF
MODE=$MODE
CONNECTED=$CONNECTED
DATA_AGE=$DATA_AGE
POSITIONS=$POSITIONS
POSITION_SIDE=$POSITION_SIDE
POSITION_QTY=$POSITION_QTY
WORKING=$WORKING
WORKING_ID=$WORKING_ID
WORKING_STRATEGY=$WORKING_STRATEGY
WORKING_SIDE=$WORKING_SIDE
DAY_PNL=$DAY_PNL
STOP_CONFIRMED=$STOP_CONFIRMED
LAST_STRATEGY=$LAST_STRATEGY
EOF
}

log() { printf '%s\t%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >>"$LEDGER"; }

minutes_now() {
  local tz="${MFF_TZ:-America/Chicago}"
  local hm
  hm="$(TZ="$tz" date +%H:%M)"
  echo $((10#${hm%:*} * 60 + 10#${hm#*:}))
}

in_rth() {
  local m
  m="$(minutes_now)"
  [[ "$m" -ge "$RTH_OPEN_MIN" && "$m" -lt "$RTH_CLOSE_MIN" ]]
}

loss_hit() {
  awk -v p="$DAY_PNL" -v lim="$DAILY_LOSS_LIMIT" 'BEGIN{exit !(p <= -lim)}'
}

known_strategy() {
  case "$1" in
    adaptive-momentum-20|adaptive-time-20|corestrike-v51|vwap-strong-10) return 0 ;;
    *) return 1 ;;
  esac
}

block_reason() {
  [[ "$MODE" == "running" ]] || { echo "mode is $MODE"; return 0; }
  [[ "$CONNECTED" == "1" ]] || { echo "account disconnected"; return 0; }
  [[ "$DATA_AGE" -le "$STALE_SEC" ]] || { echo "market data stale (${DATA_AGE}s)"; return 0; }
  in_rth || { echo "outside regular trading hours"; return 0; }
  loss_hit && { echo "daily loss limit ${DAILY_LOSS_LIMIT} hit"; return 0; }
  [[ "$POSITIONS" -lt "$MAX_POSITIONS" ]] || { echo "position already open"; return 0; }
  [[ "$WORKING" == "0" ]] || { echo "working order already open"; return 0; }
  echo ""
}

cmd="${1:-status}"
shift || true

case "$cmd" in
  commence)
    MODE=running
    save
    log "control commence"
    echo "commenced"
    ;;
  pause)
    MODE=paused
    save
    log "control pause"
    echo "paused"
    ;;
  resume)
    [[ "$CONNECTED" == "1" ]] || { echo "refusing resume: disconnected; run recover first" >&2; exit 2; }
    MODE=running
    save
    log "control resume"
    echo "resumed"
    ;;
  stop)
    MODE=stopped
    WORKING=0
    WORKING_ID=
    WORKING_STRATEGY=
    WORKING_SIDE=
    save
    log "control stop"
    echo "stopped"
    ;;
  recover)
    # Caller passes provider snapshot: positions working pnl connected data_age
    POSITIONS="${1:?positions}"
    WORKING="${2:?working}"
    DAY_PNL="${3:?pnl}"
    CONNECTED="${4:?connected}"
    DATA_AGE="${5:?data_age}"
    STOP_CONFIRMED="${6:-0}"
    if [[ "$POSITIONS" == "0" ]]; then
      POSITION_SIDE=
      POSITION_QTY=0
    fi
    if [[ "$WORKING" == "0" ]]; then
      WORKING_ID=
      WORKING_STRATEGY=
      WORKING_SIDE=
    fi
    MODE=paused
    save
    log "recover positions=$POSITIONS working=$WORKING pnl=$DAY_PNL connected=$CONNECTED data_age=$DATA_AGE stop=$STOP_CONFIRMED"
    echo "reconciled; mode=paused"
    ;;
  reconcile)
    POSITIONS="${1:?positions}"
    WORKING="${2:?working}"
    DAY_PNL="${3:?pnl}"
    CONNECTED="${4:?connected}"
    DATA_AGE="${5:?data_age}"
    save
    log "reconcile positions=$POSITIONS working=$WORKING pnl=$DAY_PNL connected=$CONNECTED data_age=$DATA_AGE"
    echo "ledger updated from provider"
    ;;
  signal)
    strategy="${1:?strategy}"
    side="${2:?buy|sell}"
    price="${3:?price}"
    known_strategy "$strategy" || { echo "unknown strategy: $strategy" >&2; exit 2; }
    [[ "$side" == "buy" || "$side" == "sell" ]] || { echo "side must be buy or sell" >&2; exit 2; }
    reason="$(block_reason)"
    if [[ -n "$reason" ]]; then
      log "reject signal $strategy $side @$price : $reason"
      echo "rejected: $reason" >&2
      exit 3
    fi
    if [[ -n "$LAST_STRATEGY" && "$LAST_STRATEGY" == "$strategy" && "$POSITION_SIDE" == "$side" ]]; then
      log "reject duplicate $strategy $side"
      echo "rejected: duplicate trade" >&2
      exit 3
    fi
    WORKING=1
    WORKING_ID="ord-$(date +%s)"
    WORKING_STRATEGY="$strategy"
    WORKING_SIDE="$side"
    STOP_CONFIRMED=0
    LAST_STRATEGY="$strategy"
    save
    log "submit $WORKING_ID $strategy $side qty=$MAX_QTY $CONTRACT @$price stop_required=1"
    echo "$WORKING_ID submitted $side $MAX_QTY $CONTRACT @$price (awaiting native stop confirmation)"
    ;;
  fill)
    oid="${1:?order_id}"
    price="${2:?price}"
    qty="${3:?qty}"
    stop_ok="${4:?stop_confirmed 0|1}"
    [[ "$oid" == "$WORKING_ID" ]] || { echo "unknown working order $oid" >&2; exit 2; }
    [[ "$qty" == "$MAX_QTY" ]] || { echo "qty must be $MAX_QTY" >&2; exit 2; }
    if [[ "$stop_ok" != "1" ]]; then
      log "reject fill $oid no native stop"
      echo "rejected: native protective stop not confirmed" >&2
      exit 3
    fi
    POSITIONS=1
    POSITION_SIDE="$WORKING_SIDE"
    POSITION_QTY="$qty"
    WORKING=0
    STOP_CONFIRMED=1
    save
    log "fill $oid $POSITION_SIDE $qty @$price stop_confirmed=1"
    echo "filled $oid $POSITION_SIDE $qty @$price"
    ;;
  status)
    echo "mode=$MODE contract=$CONTRACT positions=$POSITIONS/$MAX_POSITIONS working=$WORKING"
    echo "side=${POSITION_SIDE:-none} qty=$POSITION_QTY pnl=$DAY_PNL limit=-$DAILY_LOSS_LIMIT"
    echo "connected=$CONNECTED data_age=${DATA_AGE}s stop_confirmed=$STOP_CONFIRMED"
    in_rth && echo "session=rth" || echo "session=closed"
    ;;
  *)
    echo "usage: $0 commence|pause|resume|stop|status|recover|reconcile|signal|fill" >&2
    exit 1
    ;;
esac
