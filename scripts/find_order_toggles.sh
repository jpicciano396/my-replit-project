#!/bin/bash
# Find the screen that locks Automatic Order Execution and Automatic Order Routing.
# Does not change either switch, start Quantower, or send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/order-toggles-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "VERDICT password_file_missing"
    echo "result: the Windows password file is missing. No switch was changed. No order was sent."
    exit 0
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
$roots = @(
    'C:\TxSniperResearch\DashboardDevelopmentWorkspace',
    'C:\TxSniperResearch\DEVELOPMENT_CONSOLE_WINDOWS_R2',
    'C:\TxSniperResearch\MES21T_MFF_OPERATOR_UI_20261128',
    'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10'
)
$hits = 0
foreach ($dir in $roots) {
    Say 'SCAN' $dir
    if (-not (Test-Path -LiteralPath $dir)) { Say 'SKIP' $dir; continue }
    $found = @(& findstr.exe /s /m /c:"Broker auto-routing" /c:"AUTOMATIC ORDER ROUTING" /c:"ORDER-REVIEW PERMISSION" "$dir\*.html" "$dir\*.js" "$dir\*.tsx" "$dir\*.cs" "$dir\*.json" "$dir\*.razor")
    foreach ($path in $found) {
        $text = ([string]$path).Trim()
        if ($text.Length -lt 3) { continue }
        if ($text -notmatch '^[A-Za-z]:\\') { continue }
        Say 'TOGGLE_FILE' $text
        $hits++
        if ($hits -ge 12) { break }
    }
    if ($hits -ge 12) { break }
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
    echo "POWERSHELL_COPY"
    if ! timeout 30 sshpass -f "$PASSFILE" scp "${ssh_opts[@]}" "$PS1" "$WIN_HOST:C:/ProgramData/TxSniper/find-order-toggles.ps1"; then
        echo "VERDICT copy_failed"
        echo "result: the search file was not copied to Windows. No switch was changed. No order was sent."
        exit 0
    fi
    echo "POWERSHELL_BEGIN"
    timeout 90 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
        'powershell -NoProfile -NonInteractive -File C:\ProgramData\TxSniper\find-order-toggles.ps1' || true
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q 'VERDICT toggle_source_listed' "$RECEIPT"; then
    echo "result: the toggle source search finished. No switch was changed. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT copy_failed' "$RECEIPT"; then
    exit 0
fi
echo "result: the toggle source search did not finish. No switch was changed. No order was sent."
exit 0
