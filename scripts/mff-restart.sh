#!/usr/bin/env bash
# Restart reconciliation. Pulls one signature-checked provider snapshot through
# scripts/mff-execution.sh recover and stops there. A new entry stays blocked
# until that snapshot matches. Does not source state. The HMAC key stays in
# the secret file. Does not arm the bridge, commence, or resume.
# Does not replace TxSniper MFF Account Telemetry R2 or TxSniper MFF Order Confirmation.
# TxSniper MFF Execution Bridge is not installed and is not loaded. If recover
# cannot reach it, this script exits with that failure and does not invent a snapshot.
set -euo pipefail

ENGINE="$(cd "$(dirname "$0")" && pwd)/mff-execution.sh"
[[ -x "$ENGINE" ]] || { echo "execution engine is missing" >&2; exit 2; }
exec "$ENGINE" recover
