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
$masks = @('*.html', '*.js', '*.tsx', '*.ts', '*.cs', '*.json', '*.razor', '*.xaml', '*.vue')
$hits = 0
foreach ($dir in $roots) {
    Say 'SCAN' $dir
    if (-not (Test-Path -LiteralPath $dir)) { Say 'SKIP' $dir; continue }
    foreach ($mask in $masks) {
        $pattern = Join-Path $dir $mask
        $found = @(& findstr.exe /s /m /c:"Broker auto-routing" /c:"AUTOMATIC ORDER ROUTING" /c:"ORDER-REVIEW PERMISSION" $pattern 2>$null)
        foreach ($path in $found) {
            if ([string]::IsNullOrWhiteSpace($path)) { continue }
            Say 'TOGGLE_FILE' $path.Trim()
            $hits++
            if ($hits -ge 12) { break }
        }
        if ($hits -ge 12) { break }
    }
    if ($hits -ge 12) { break }
}
if ($hits -eq 0) { Say 'TOGGLE_FILE' 'none' }
Say 'SWITCHES_CHANGED' '0'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'VERDICT' 'toggle_source_listed'
$outFile = 'C:\ProgramData\TxSniper\order-toggles.txt'
$dir = Split-Path -Parent $outFile
if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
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
    echo "LOCAL_BEGIN"
    echo "LOCAL_END"
    ready=0
    for attempt in 1 2 3 4 5 6; do
        if timeout 20 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" 'cmd /c echo SSH_OK' | tr -d '\r' | grep -q 'SSH_OK'; then
            ready=1
            echo "SSH_READY $attempt"
            break
        fi
        echo "SSH_WAIT $attempt"
        sleep 5
    done
    if [[ "$ready" -ne 1 ]]; then
        echo "VERDICT ssh_not_ready"
        echo "result: Windows SSH is not answering. No switch was changed. No order was sent."
        exit 0
    fi
    timeout 90 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
        powershell -NoProfile -NonInteractive -Command - < "$PS1" || true
} | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q 'VERDICT toggle_source_listed' "$RECEIPT"; then
    echo "result: the toggle source search finished. No switch was changed. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT ssh_not_ready' "$RECEIPT"; then
    exit 0
fi
echo "result: the toggle source search did not finish. No switch was changed. No order was sent."
exit 0
