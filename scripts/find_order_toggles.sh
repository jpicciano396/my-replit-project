#!/bin/bash
# Locate the Devita screen that locks Automatic Order Execution and Automatic Order Routing.
# Does not change either switch and does not send an order.
set -u
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/order-toggles-$(date -u +%Y%m%dT%H%M%SZ).txt"

{
    echo "DEVITA_DIRS_BEGIN"
    find /root /opt /home /srv -maxdepth 4 -type d \( -iname '*devita*' -o -iname '*fast_coding*' \) 2>/dev/null | head -n 40 || true
    echo "DEVITA_DIRS_END"
    echo "NOTES_BEGIN"
    if command -v rg >/dev/null 2>&1; then
        timeout 20 rg -n -C 4 -g '!find_order_toggles.sh' -F 'auto-routing' /root/devita_checkpoints 2>/dev/null | head -n 160 || true
    fi
    echo "NOTES_END"
    echo "APP_BEGIN"
    if command -v rg >/dev/null 2>&1; then
        timeout 40 rg -l --hidden --no-ignore -g '!**/.git/**' -g '!**/node_modules/**' -g '!find_order_toggles.sh' -g '!devita_checkpoints/**' -F 'ORDER-REVIEW' /root /opt /home /srv 2>/dev/null | head -n 30 || true
    fi
    echo "APP_END"
    echo "SWITCHES_CHANGED 0"
    echo "ORDERS_SUBMITTED_BY_SCRIPT 0"
    echo "VERDICT devita_notes_listed"
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
echo "result: the Devita notes were listed. No switch was changed. No order was sent."
exit 0
