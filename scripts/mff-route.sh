#!/usr/bin/env bash
# Strategy-to-broker routing. Submits a real signal from Adaptive Momentum 20,
# Adaptive Time 20, CoreStrike V51, or VWAP Strong 10 through
# scripts/mff-execution.sh signal (qty 1, MES, risk checks, then a signed entry).
# Those four engines are not in this repository. This script does not invent a
# signal, does not arm the bridge, and does not call PlaceOrder.
# It does not replace TxSniper MFF Account Telemetry R2 or TxSniper MFF Order Confirmation.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
hit=0
while IFS= read -r path; do
  case "$path" in
    "$ROOT"/scripts/mff-*.sh|"$ROOT"/scripts/mff-bridge.cs) continue ;;
  esac
  if grep -E -i -q 'adaptive-momentum-20|adaptive momentum 20|adaptive-time-20|adaptive time 20|corestrike-v51|corestrike v51|vwap-strong-10|vwap strong 10' "$path"; then
    echo "strategy file present with no confirmed signal record: $path" >&2
    hit=1
  fi
done < <(find "$ROOT" -type f \
  \( -name '*.cs' -o -name '*.py' -o -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.sh' \) \
  ! -path '*/node_modules/*' ! -path '*/dist/*')

if [[ "$hit" == "0" ]]; then
  echo "The four TxSniper engines are not in this repository. No signal was submitted." >&2
  exit 2
fi
echo "No confirmed signal record was found. No order was signed." >&2
exit 2
