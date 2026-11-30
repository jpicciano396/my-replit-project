#!/usr/bin/env bash
# Broker-side protective stop check. Asks scripts/mff-execution.sh stop-verify
# for the one attached native stop the execution-bridge source reports.
# Quantower exposes Core.PlaceOrders(..., GroupOrderType) and the examples
# show LinkOCORequestParameters. An OCO link cancels the other order when one
# fills, which would remove the protective stop, so this path does not send one.
# A verified stop line is not a certification. This script does not arm the
# bridge and does not replace the running telemetry or order-confirmation strategies.
# TxSniper MFF Execution Bridge is not installed and is not loaded.
set -euo pipefail

ENGINE="$(cd "$(dirname "$0")" && pwd)/mff-execution.sh"
[[ -x "$ENGINE" ]] || { echo "execution engine is missing" >&2; exit 2; }
echo "stop check only. The attached native stop is not certified. OCO was not sent."
exec "$ENGINE" stop-verify
