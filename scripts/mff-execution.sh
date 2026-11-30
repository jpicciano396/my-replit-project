#!/usr/bin/env bash
# TxSniper MFF execution. One script. Simulated evaluation only.
# Records provider-reported events. Does not invent fills or cancel a live order locally.
#
#   mff-execution.sh commence|pause|resume|stop|status|exit
#   mff-execution.sh signal <strategy> <buy|sell> <price> <signal_id> <projected_risk> <stop_price>
#   mff-execution.sh ack
#   mff-execution.sh stop-verify
#   mff-execution.sh fill|fill-event
#   mff-execution.sh flatten|recover|quote|bridge-sync
#
# Provider ack, stop, fill, exit, flatten, and snapshot lines come only from the
# Quantower execution-bridge source (scripts/mff-bridge.cs) after HMAC-SHA256
# verification. That strategy is not installed and is not loaded. This script
# does not arm it and does not replace TxSniper MFF Account Telemetry R2 or
# TxSniper MFF Order Confirmation.
# Secret file: ${MFF_BRIDGE_SECRET_FILE:-$STATE_DIR/bridge.secret}
# The secret is never passed on argv. Host ${MFF_BRIDGE_HOST:-127.0.0.1} port ${MFF_BRIDGE_PORT:-47721}.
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

bridge_secret_file() {
  if [[ -n "${MFF_BRIDGE_SECRET_FILE:-}" ]]; then
    printf '%s' "$MFF_BRIDGE_SECRET_FILE"
  else
    printf '%s' "$STATE_DIR/bridge.secret"
  fi
}

token_ok() { [[ "$1" =~ ^[A-Za-z0-9_.=+-]*$ ]]; }

# Sends one signed request and prints each signature-checked reply field list.
# The secret is read inside python from the secret file. It is not an argument value.
bridge_exchange() {
  local secret_file payload
  secret_file="$(bridge_secret_file)"
  [[ -f "$secret_file" && -r "$secret_file" ]] || {
    echo "bridge secret file is missing" >&2
    return 2
  }
  payload="$*"
  python3 - "$secret_file" "${MFF_BRIDGE_HOST:-127.0.0.1}" "${MFF_BRIDGE_PORT:-47721}" "$STATE_DIR/bridge-nonces" "$payload" << 'PY'
import hmac, hashlib, os, socket, sys, time
secret_path, host, port, nonce_path, payload = sys.argv[1:6]
key = open(secret_path, "rb").read().strip()
if not key:
    sys.stderr.write("bridge secret file is empty\n")
    sys.exit(2)

def sign(fields):
    canon = "\n".join("%s=%s" % (k, fields[k]) for k in sorted(fields)).encode()
    return hmac.new(key, canon, hashlib.sha256).hexdigest()

def parse(line):
    fields = {}
    for part in line.strip().split(" "):
        if not part:
            continue
        if "=" not in part:
            return None
        k, v = part.split("=", 1)
        if not k or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_" for c in k):
            return None
        if any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.=+-" for c in v):
            return None
        fields[k] = v
    return fields

def seen(nonce):
    try:
        with open(nonce_path, "r", encoding="utf-8") as handle:
            return nonce in {ln.strip() for ln in handle if ln.strip()}
    except FileNotFoundError:
        return False

def remember(nonce):
    with open(nonce_path, "a", encoding="utf-8") as handle:
        handle.write(nonce + "\n")

def verify(line):
    fields = parse(line)
    if not fields or "sig" not in fields or "ts" not in fields or "nonce" not in fields:
        return None
    sig = fields.pop("sig")
    if not hmac.compare_digest(sign(fields), sig):
        return None
    try:
        ts = int(fields["ts"])
    except ValueError:
        return None
    if abs(int(time.time()) - ts) > 30:
        return None
    if seen(fields["nonce"]):
        return None
    remember(fields["nonce"])
    return fields

fields = {"ts": str(int(time.time())), "nonce": os.urandom(16).hex()}
for part in payload.split(" "):
    if not part:
        continue
    k, v = part.split("=", 1)
    fields[k] = v
unsigned = dict(fields)
fields["sig"] = sign(unsigned)
line = " ".join("%s=%s" % (k, fields[k]) for k in sorted(fields))
sock = socket.create_connection((host, int(port)), 5)
sock.settimeout(5)
sock.sendall(line.encode() + b"\n")
buf = b""
checked_lines = []
while True:
    chunk = sock.recv(4096)
    if not chunk:
        break
    buf += chunk
    while b"\n" in buf:
        raw, buf = buf.split(b"\n", 1)
        text = raw.decode().strip()
        if not text:
            continue
        checked = verify(text)
        if checked is None:
            sys.stderr.write("rejected unsigned, stale, or replayed bridge line\n")
            sys.exit(3)
        if checked.get("op") == "end":
            sock.close()
            for item in checked_lines:
                sys.stdout.write(" ".join("%s=%s" % (k, item[k]) for k in sorted(item)) + "\n")
            sys.exit(0)
        checked_lines.append(checked)
sys.stderr.write("bridge closed without an end line\n")
sys.exit(2)
PY
}

LAST_BRIDGE_OPS=""
QUOTE_ONLY=0
apply_bridge_line() {
  local line="$1" part k v
  declare -A F=()
  for part in $line; do
    [[ "$part" =~ ^[A-Za-z_][A-Za-z0-9_]*=[A-Za-z0-9_.=+-]*$ ]] || return 3
    k="${part%%=*}"
    v="${part#*=}"
    F["$k"]="$v"
  done
  setv EVENTS_AUTH mff
  case "${F[op]}" in
    armed|disarmed|accepted|cancel_sent|flatten_sent|error)
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} ${F[op]}"
      log "bridge ${F[op]} ${F[reason]:-} ${F[local_id]:-}"
      ;;
    rejected)
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} rejected"
      log "bridge rejected ${F[reason]:-} ${F[local_id]:-}"
      ;;
    ack)
      [[ -n "${F[local_id]}" && -n "${F[provider_order_id]}" ]] || return 3
      [[ "$(get WORKING_ID)" == "${F[local_id]}" ]] || return 3
      if awk -F'\t' -v id="${F[provider_order_id]}" '$5==id{found=1} END{exit !found}' "$ORDERS"; then
        echo "rejected: provider order ${F[provider_order_id]} already tracked" >&2
        return 3
      fi
      printf '%s\tack\t-\t-\t%s\n' "${F[local_id]}" "${F[provider_order_id]}" >>"$ORDERS"
      setv PROVIDER_ORDER_ID "${F[provider_order_id]}"
      setv PROVIDER_WORKING "${F[working]:-1}"
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} ack"
      log "ack ${F[local_id]} ${F[provider_order_id]}"
      ;;
    stop)
      [[ "${F[verified]}" == "1" && -n "${F[stop_id]}" && -n "${F[stop_price]}" ]] || return 3
      [[ "$(get WORKING_ID)" == "${F[local_id]}" || "$(get POSITION_ORDER)" == "${F[local_id]}" ]] || return 3
      setv STOP_ID "${F[stop_id]}"
      setv STOP_PRICE "${F[stop_price]}"
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} stop"
      log "stop ${F[local_id]} ${F[stop_id]} @${F[stop_price]}"
      ;;
    fill)
      [[ -n "${F[local_id]}" && -n "${F[price]}" && -n "${F[qty]}" && -n "${F[fill_id]}" ]] || return 3
      [[ "${F[local_id]}" == "$(get WORKING_ID)" ]] || return 3
      [[ "${F[qty]}" == "$MAX_QTY" || "${F[qty]}" == "1" || "${F[qty]}" == "1.0" ]] || return 3
      if [[ "$(get POSITIONS 0)" == "1" ]]; then
        echo "rejected: an entry fill cannot open or reverse a position that is already open" >&2
        return 3
      fi
      seen_order "${F[fill_id]}" && { echo "duplicate fill ${F[fill_id]}" >&2; return 3; }
      if [[ -z "${F[stop_id]}" || -z "$(get STOP_ID)" || "${F[stop_id]}" != "$(get STOP_ID)" ]]; then
        setv PROVIDER_FLAT 0
        setv MODE paused
        LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} fill"
        log "fill_rejected ${F[fill_id]} no verified stop; exposure still live; flatten required"
        echo "rejected: native stop not verified. Exposure is still live." >&2
        save_state
        return 3
      fi
      printf '%s\tfill\t%s\n' "${F[fill_id]}" "${F[local_id]}" >>"$ORDERS"
      setv POSITIONS 1
      setv POSITION_SIDE "$(get WORKING_SIDE)"
      setv POSITION_QTY 1
      setv ENTRY_PRICE "${F[price]}"
      setv PEAK_PRICE "${F[price]}"
      setv POSITION_ORDER "${F[local_id]}"
      setv WORKING 0
      setv PROVIDER_WORKING 0
      setv PROVIDER_FLAT 0
      if [[ -n "${F[price]}" ]]; then setv LAST_PRICE "${F[price]}"; fi
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} fill"
      setv ENTRY_FILL_ID "${F[fill_id]}"
      log "fill ${F[fill_id]} ${F[local_id]} $(get POSITION_SIDE) 1 @${F[price]} stop=$(get STOP_ID)"
      ;;
    exit)
      [[ -n "${F[local_id]}" && -n "${F[price]}" && -n "${F[qty]}" && -n "${F[fill_id]}" ]] || return 3
      [[ "${F[local_id]}" == "$(get WORKING_ID)" || "${F[local_id]}" == "$(get POSITION_ORDER)" ]] || {
        echo "rejected: exit fill ${F[fill_id]} is not the open local id" >&2
        return 3
      }
      [[ "$(get POSITIONS 0)" == "1" ]] || {
        echo "rejected: an exit fill cannot open a position" >&2
        return 3
      }
      [[ "${F[qty]}" == "$MAX_QTY" || "${F[qty]}" == "1" || "${F[qty]}" == "1.0" ]] || return 3
      seen_order "${F[fill_id]}" && { echo "duplicate exit ${F[fill_id]}" >&2; return 3; }
      printf '%s\texit\t%s\n' "${F[fill_id]}" "${F[local_id]}" >>"$ORDERS"
      setv EXIT_FILL_ID "${F[fill_id]}"
      setv EXIT_PRICE "${F[price]}"
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} exit"
      log "exit ${F[fill_id]} ${F[local_id]} @${F[price]} side=$(get POSITION_SIDE)"
      ;;
    unprotected)
      setv PROVIDER_FLAT 0
      setv MODE paused
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} unprotected"
      log "unprotected ${F[fill_id]:-} flatten required"
      ;;
    flat)
      [[ "${F[confirmed]}" == "1" && -n "${F[local_id]}" ]] || return 3
      if [[ -n "$(get WORKING_ID)" && "${F[local_id]}" != "$(get WORKING_ID)" ]]; then
        echo "rejected: flat local id does not match the working entry" >&2
        return 3
      fi
      if [[ -n "$(get POSITION_ORDER)" && "${F[local_id]}" != "$(get POSITION_ORDER)" ]]; then
        echo "rejected: flat local id does not match the open entry" >&2
        return 3
      fi
      if [[ -n "${F[exit_fill_id]}" ]]; then
        if awk -F'\t' -v id="${F[exit_fill_id]}" -v lid="${F[local_id]}" '$1==id && $2=="exit" && $3==lid {found=1} END{exit !found}' "$ORDERS"; then
          :
        elif seen_order "${F[exit_fill_id]}"; then
          echo "duplicate exit ${F[exit_fill_id]}" >&2
          return 3
        else
          printf '%s\texit\t%s\n' "${F[exit_fill_id]}" "${F[local_id]}" >>"$ORDERS"
        fi
      fi
      printf '%s\tflat\t%s\n' "${F[local_id]}" "${F[exit_fill_id]:-}" >>"$ORDERS"
      if [[ "${F[pnl_reported]}" == "1" && -n "${F[pnl]}" ]]; then
        setv DAY_PNL "$(awk -v a="$(get DAY_PNL 0)" -v b="${F[pnl]}" 'BEGIN{printf "%.2f", a+b}')"
      fi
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
      setv ENTRY_FILL_ID ""
      setv EXIT_FILL_ID ""
      setv EXIT_PRICE ""
      LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} flat"
      log "flatten ${F[local_id]} ${F[exit_fill_id]:-} pnl_reported=${F[pnl_reported]:-0} day=$(get DAY_PNL)"
      ;;
    snapshot)
      for k in positions working pnl connected quote_epoch provider_flat provider_order_id stop_id pnl_reported; do
        [[ -n "${F[$k]+x}" ]] || { echo "snapshot missing $k" >&2; return 2; }
      done
      if [[ "${F[pnl_reported]}" == "1" ]]; then
        setv DAY_PNL "${F[pnl]}"
      fi
      setv CONNECTED "${F[connected]}"
      setv QUOTE_EPOCH "${F[quote_epoch]}"
      setv PROVIDER_FLAT "${F[provider_flat]}"
      setv STOP_ID "${F[stop_id]}"
      if [[ -n "${F[last_price]:-}" ]]; then setv LAST_PRICE "${F[last_price]}"; fi
      if [[ "$(get POSITIONS 0)" != "${F[positions]}" || "$(get WORKING 0)" != "${F[working]}" || "$(get PROVIDER_ORDER_ID)" != "${F[provider_order_id]}" ]]; then
        setv RECONCILED 0
        setv SNAPSHOT_OK 1
        setv MODE paused
        setv POSITIONS "${F[positions]}"
        setv WORKING "${F[working]}"
        setv PROVIDER_ORDER_ID "${F[provider_order_id]}"
        setv PROVIDER_WORKING "${F[working]}"
        [[ "${F[working]}" == "0" ]] && setv WORKING_ID ""
        [[ "${F[positions]}" == "0" ]] && { setv POSITION_SIDE ""; setv POSITION_QTY 0; }
        [[ "${F[positions]}" == "1" && -n "${F[position_side]:-}" ]] && setv POSITION_SIDE "${F[position_side]}"
        LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} snapshot snapshot_mismatch"
        log "recover mismatch adopted provider snapshot"
      else
        setv RECONCILED 1
        setv SNAPSHOT_OK 1
        if [[ "$QUOTE_ONLY" != "1" && "$KEEP_MODE" != "1" ]]; then
          setv MODE paused
        fi
        LAST_BRIDGE_OPS="${LAST_BRIDGE_OPS} snapshot"
        log "recover matched"
      fi
      ;;
    *)
      echo "unknown bridge op ${F[op]}" >&2
      return 3
      ;;
  esac
  save_state
}

pull_bridge() {
  local want="$1" out rc line found=0
  shift
  out="$(mktemp)"
  set +e
  bridge_exchange "$@" >"$out"
  rc=$?
  set -e
  if [[ "$rc" -ne 0 ]]; then
    cat "$out" >&2 || true
    rm -f "$out"
    return "$rc"
  fi
  LAST_BRIDGE_OPS=""
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -n "$line" ]] || continue
    apply_bridge_line "$line" || { rm -f "$out"; return $?; }
    case " $LAST_BRIDGE_OPS " in
      *" $want "*) found=1 ;;
    esac
  done <"$out"
  rm -f "$out"
  [[ "$found" == "1" ]]
}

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
    KEEP_MODE=1
    rc=0
    pull_bridge snapshot op=snapshot || rc=$?
    KEEP_MODE=0
    if [[ "$rc" -ne 0 ]]; then
      echo "refusing commence: provider snapshot was not verified. The bridge was not armed." >&2
      exit "$rc"
    fi
    if [[ " $LAST_BRIDGE_OPS " == *snapshot_mismatch* ]]; then
      echo "refusing commence: provider snapshot does not match. The bridge was not armed." >&2
      exit 4
    fi
    pull_bridge armed op=arm || exit $?
    setv MODE running
    save_state
    log "control commence"
    echo "commenced"
    ;;
  pause)
    pull_bridge disarmed op=disarm || exit $?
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
    pull_bridge armed op=arm || exit $?
    setv MODE running
    save_state
    log "control resume"
    echo "resumed"
    ;;
  stop)
    # Disarm the bridge. Do not drop a working order unless the provider already confirmed it is gone.
    pull_bridge disarmed op=disarm || exit $?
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
    [[ $# -eq 0 ]] || { echo "quote time comes from the Quantower bridge" >&2; exit 2; }
    QUOTE_ONLY=1
    pull_bridge snapshot op=snapshot || exit $?
    QUOTE_ONLY=0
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
    token_ok "$signal_id" || { echo "signal id has characters the bridge cannot sign" >&2; exit 2; }
    token_ok "$price" || { echo "price has characters the bridge cannot sign" >&2; exit 2; }
    stop_price="${6:?stop_price}"
    token_ok "$stop_price" || { echo "stop price has characters the bridge cannot sign" >&2; exit 2; }
    KEEP_MODE=1
    rc=0
    pull_bridge snapshot op=snapshot || rc=$?
    KEEP_MODE=0
    if [[ "$rc" -ne 0 ]]; then
      echo "entry refused: provider snapshot was not verified. No order was signed." >&2
      exit "$rc"
    fi
    if [[ " $LAST_BRIDGE_OPS " == *snapshot_mismatch* ]]; then
      echo "entry refused: provider snapshot does not match. No order was signed." >&2
      exit 4
    fi
    reason="$(block_reason "$risk")"
    if [[ -n "$reason" ]]; then
      log "reject signal $signal_id $strategy $side after snapshot : $reason"
      echo "rejected: $reason" >&2
      exit 3
    fi
    local_id="ord-$(date +%s)-$RANDOM"
    prev_provider="$(get PROVIDER_ORDER_ID)"
    prev_stop="$(get STOP_ID)"
    rc=0
    pull_bridge accepted op=entry "side=$side" qty=1 "stop=$stop_price" "local_id=$local_id" "signal_id=$signal_id" || rc=$?
    if [[ "$rc" -ne 0 ]]; then
      case " $LAST_BRIDGE_OPS " in
        *rejected*) echo "bridge rejected the entry" >&2; exit 3 ;;
      esac
      exit "$rc"
    fi
    printf '%s\n' "$signal_id" >>"$SIGNALS"
    printf '%s\t%s\t%s\t%s\tlocal\n' "$local_id" "$signal_id" "$strategy" "$side" >>"$ORDERS"
    setv WORKING 1
    setv WORKING_ID "$local_id"
    setv WORKING_STRATEGY "$strategy"
    setv WORKING_SIDE "$side"
    if [[ "$(get PROVIDER_ORDER_ID)" == "$prev_provider" ]]; then
      setv PROVIDER_ORDER_ID ""
      setv PROVIDER_WORKING 0
    fi
    if [[ "$(get STOP_ID)" == "$prev_stop" ]]; then
      setv STOP_ID ""
      setv STOP_PRICE ""
    fi
    setv PROVIDER_FLAT 0
    setv PEAK_PRICE 0
    save_state
    log "submit_local $local_id signal=$signal_id $strategy $side qty=$MAX_QTY @$price stop=$stop_price risk=$risk bridge=quantower"
    echo "$local_id sent to the Quantower bridge. A local id is not a provider acknowledgement."
    ;;
  ack)
    rc=0
    pull_bridge ack op=poll || rc=$?
    if [[ "$rc" -ne 0 ]]; then
      echo "no signature-verified provider acknowledgement" >&2
      exit "$rc"
    fi
    echo "provider order $(get PROVIDER_ORDER_ID)"
    ;;
  stop-verify)
    rc=0
    pull_bridge stop op=poll || rc=$?
    if [[ "$rc" -ne 0 ]]; then
      echo "no signature-verified native stop" >&2
      exit "$rc"
    fi
    echo "stop $(get STOP_ID) @$(get STOP_PRICE)"
    ;;
  fill|fill-event)
    pull_bridge fill op=poll || exit $?
    echo "filled $(get POSITION_ORDER) $(get POSITION_SIDE) $(get POSITION_QTY) @$(get ENTRY_PRICE)"
    ;;
  flatten)
    pull_bridge flat op=flatten || exit $?
    echo "flat. day pnl $(get DAY_PNL)"
    ;;
  exit)
    [[ "$(get POSITIONS 0)" == "1" || "$(get WORKING 0)" == "1" || "$(get PROVIDER_FLAT 1)" == "0" ]] || {
      echo "nothing open"
      exit 0
    }
    log "exit_requested position=$(get POSITIONS) working=$(get WORKING_ID) provider_order=$(get PROVIDER_ORDER_ID)"
    if pull_bridge flat op=flatten; then
      echo "flat. day pnl $(get DAY_PNL)"
      exit 0
    fi
    echo "exit requested. Provider has not confirmed the account is flat." >&2
    exit 4
    ;;
  recover)
    rc=0
    pull_bridge snapshot op=snapshot || rc=$?
    if [[ "$rc" -ne 0 ]]; then
      exit "$rc"
    fi
    if [[ " $LAST_BRIDGE_OPS " == *snapshot_mismatch* ]]; then
      echo "mismatch. Adopted the provider snapshot and paused. Resume only after you accept this state with recover-accept." >&2
      exit 4
    fi
    echo "reconciled; mode=paused"
    ;;
  bridge-sync)
    pull_bridge poll op=poll || true
    echo "bridge events=$(get EVENTS_AUTH)"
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
    echo "entry_fill=$(get ENTRY_FILL_ID) exit_fill=$(get EXIT_FILL_ID) position_order=$(get POSITION_ORDER)"
    echo "stop_id=$(get STOP_ID) stop_price=$(get STOP_PRICE) provider_flat=$(get PROVIDER_FLAT)"
    echo "day_pnl=$(get DAY_PNL) daily_limit=-$DAILY_LOSS_LIMIT intratrade_limit=$INTRATRADE_DRAWDOWN peak=$(get PEAK_PRICE)"
    echo "bridge=quantower host=${MFF_BRIDGE_HOST:-127.0.0.1} port=${MFF_BRIDGE_PORT:-47721} events=$(get EVENTS_AUTH) operational=no"
    ;;
  *)
    echo "usage: $0 commence|pause|resume|stop|status|quote|signal|ack|stop-verify|fill|fill-event|flatten|exit|recover|recover-accept|bridge-sync" >&2
    exit 1
    ;;
esac
