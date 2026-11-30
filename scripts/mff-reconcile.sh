#!/usr/bin/env bash
# Joins provider ack, entry fill, exit fill, and flat rows on one local id.
# Reads orders.tsv and state.kv as data. Does not source state, does not invent
# a fill, and does not arm the bridge. Does not replace TxSniper MFF Order
# Confirmation, which is the installed strategy that confirms orders individually.
# TxSniper MFF Execution Bridge is not installed and is not loaded, so this
# audit does not pretend a live PlaceOrder happened.
set -euo pipefail

STATE_DIR="${MFF_STATE_DIR:-$HOME/.mff-execution}"
ORDERS="$STATE_DIR/orders.tsv"
STATE="$STATE_DIR/state.kv"
touch "$ORDERS"

declare -A ENTRY=() ACK=() FILLS=() EXITS=() FLATS=()
bad=0
while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -n "$line" ]] || continue
  IFS=$'\t' read -r c1 c2 c3 c4 c5 <<<"$line"
  if [[ "$c5" == "local" && -n "$c1" ]]; then
    ENTRY["$c1"]=1
  elif [[ "$c2" == "ack" && -n "$c1" && -n "$c5" ]]; then
    ACK["$c1"]="$c5"
  elif [[ "$c2" == "fill" && -n "$c1" && -n "$c3" ]]; then
    if [[ -n "${FILLS[$c3]:-}" ]]; then
      echo "two entry fills for $c3" >&2
      bad=1
    fi
    FILLS["$c3"]="$c1"
  elif [[ "$c2" == "exit" && -n "$c1" ]]; then
    if [[ -z "$c3" ]]; then
      echo "exit $c1 has no local id" >&2
      bad=1
    else
      EXITS["$c3"]="${EXITS[$c3]:-} $c1"
    fi
  elif [[ "$c2" == "flat" && -n "$c1" ]]; then
    FLATS["$c1"]="${c3:-}"
  fi
done <"$ORDERS"

for lid in "${!EXITS[@]}"; do
  [[ -n "${ENTRY[$lid]:-}" ]] || { echo "exit for $lid has no entry" >&2; bad=1; }
done
for lid in "${!FILLS[@]}"; do
  [[ -n "${ENTRY[$lid]:-}" ]] || { echo "entry fill for $lid has no entry" >&2; bad=1; }
done
for lid in "${!FLATS[@]}"; do
  [[ -n "${ENTRY[$lid]:-}" ]] || { echo "flat for $lid has no entry" >&2; bad=1; }
  fid="${FLATS[$lid]}"
  if [[ -n "$fid" && " ${EXITS[$lid]:-} " != *" $fid "* ]]; then
    echo "flat $lid names exit $fid that is not on that local id" >&2
    bad=1
  fi
done
for lid in "${!ACK[@]}"; do
  [[ -n "${ENTRY[$lid]:-}" ]] || { echo "ack for $lid has no entry" >&2; bad=1; }
done

if [[ "$bad" == "1" ]]; then
  exit 3
fi

if [[ "${#ENTRY[@]}" == "0" ]]; then
  echo "no local entries in the ledger"
  echo "execution bridge is not installed and was not polled"
  exit 0
fi

for lid in "${!ENTRY[@]}"; do
  exits="${EXITS[$lid]:-}"
  exits="${exits# }"
  echo "local_id=$lid ack=${ACK[$lid]:-} entry_fill=${FILLS[$lid]:-} exit_fill=$exits flat=${FLATS[$lid]:-}"
done
echo "execution bridge is not installed and was not polled"
