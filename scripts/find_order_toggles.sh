#!/bin/bash
# Find the Automatic Order Execution and Automatic Order Routing switches.
# Skips Devita. Does not change either switch and does not send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/order-toggles-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-order-toggles.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
function Say([string]$Name, [string]$Value) {
    Write-Output ($Name + ' ' + $Value)
    [Console]::Out.Flush()
}
Say 'SEARCH' 'started'
$research = 'C:\TxSniperResearch'
Say 'SCAN' $research
$hits = 0
if (Test-Path -LiteralPath $research) {
    $found = @(& findstr.exe /s /m /c:"ORDER ROUTING" /c:"ORDER-REVIEW" "$research\*.xaml" "$research\*.cshtml" "$research\*.razor" "$research\*.py" "$research\*.resx")
    foreach ($path in $found) {
        $text = ([string]$path).Trim()
        if ($text -notmatch '^[A-Za-z]:\\') { continue }
        Say 'TOGGLE_FILE' $text
        $hits++
        if ($hits -ge 15) { break }
    }
}
if ($hits -eq 0) { Say 'TOGGLE_FILE' 'none' }
Say 'SWITCHES_CHANGED' '0'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'VERDICT' 'toggle_source_listed'
[Console]::Out.Flush()
exit 0
PS

ssh_opts=(
    -o PreferredAuthentications=password
    -o PubkeyAuthentication=no
    -o StrictHostKeyChecking=yes
    -o ConnectTimeout=8
    -o ConnectionAttempts=1
)
{
    echo "UBUNTU_BEGIN"
    if command -v rg >/dev/null 2>&1; then
        timeout 30 rg -l --hidden --no-ignore -g '!**/.git/**' -g '!**/node_modules/**' -g '!**/devita*/**' -g '!**/*[Dd]evita*/**' -g '!find_order_toggles.sh' -F 'AUTOMATIC ORDER ROUTING' /root /opt /home /srv /var/www 2>/dev/null | head -n 30 || true
    fi
    echo "UBUNTU_END"
    echo "POWERSHELL_COPY"
    if ! timeout 30 sshpass -f "$PASSFILE" scp "${ssh_opts[@]}" "$PS1" "$WIN_HOST:C:/ProgramData/TxSniper/find-order-toggles.ps1"; then
        echo "VERDICT copy_failed"
        exit 0
    fi
    echo "POWERSHELL_BEGIN"
    timeout 90 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
        'powershell -NoProfile -NonInteractive -File C:\ProgramData\TxSniper\find-order-toggles.ps1' || true
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q 'VERDICT toggle_source_listed' "$RECEIPT"; then
    echo "result: the toggle search finished. No switch was changed. No order was sent."
    exit 0
fi
echo "result: the toggle search did not finish. No switch was changed. No order was sent."
exit 0
