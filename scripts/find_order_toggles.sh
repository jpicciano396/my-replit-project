#!/bin/bash
# Find the screen that locks Automatic Order Execution and Automatic Order Routing.
# Does not change either switch, start Quantower, or send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/order-toggles-$(date -u +%Y%m%dT%H%M%SZ).txt"
exec > >(tee "$RECEIPT") 2>&1

echo "LOCAL_BEGIN"
if command -v rg >/dev/null 2>&1; then
    timeout 25 rg -l -F "Broker auto-routing" /var/www /opt /srv /root /home 2>/dev/null | head -n 20 || true
else
    timeout 25 grep -R -l -F "Broker auto-routing" /var/www /opt /srv /root /home 2>/dev/null | head -n 20 || true
fi
echo "LOCAL_END"

if [[ ! -f "$PASSFILE" ]]; then
    echo "VERDICT password_file_missing"
    echo "receipt: $RECEIPT"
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
$roots = @(
    'C:\TxSniperResearch\DashboardDevelopmentWorkspace',
    'C:\TxSniperResearch\DEVELOPMENT_CONSOLE_WINDOWS_R2',
    'C:\TxSniperResearch\MES21T_MFF_OPERATOR_UI_20261128',
    'C:\TxSniperResearch\MES24_OPS_R3',
    'C:\ProgramData\TxSniper'
)
if (Test-Path -LiteralPath 'C:\TxSniperResearch') {
    $roots += @(Get-ChildItem -LiteralPath 'C:\TxSniperResearch' -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'UI|Dashboard|Console|Operator' } |
        ForEach-Object { $_.FullName })
}
$seen = @{}
$hits = 0
foreach ($dir in $roots) {
    if (-not (Test-Path -LiteralPath $dir)) { Say 'SKIP' $dir; continue }
    if ($seen.ContainsKey($dir)) { continue }
    $seen[$dir] = $true
    $files = @(Get-ChildItem -LiteralPath $dir -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Extension -match '\.(html|js|tsx|ts|cs|json|css)$' -and $_.Length -lt 4000000 })
    foreach ($file in $files) {
        $match = @(Select-String -LiteralPath $file.FullName -Pattern 'Broker auto-routing|Automatic routing is not configured|AUTOMATIC ORDER ROUTING' -ErrorAction SilentlyContinue | Select-Object -First 3)
        if ($match.Count -eq 0) { continue }
        Say 'TOGGLE_FILE' $file.FullName
        foreach ($line in $match) { Say 'TOGGLE_LINE' ($line.LineNumber.ToString() + ' ' + $line.Line.Trim()) }
        $hits++
        if ($hits -ge 8) { break }
    }
    if ($hits -ge 8) { break }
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
ready=0
for attempt in 1 2 3 4 5 6; do
    if timeout 20 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" 'cmd /c echo SSH_OK' | tr -d '\r' | grep -q 'SSH_OK'; then
        ready=1
        break
    fi
    sleep 5
done
if [[ "$ready" -ne 1 ]]; then
    echo "VERDICT ssh_not_ready"
    echo "receipt: $RECEIPT"
    echo "result: Windows SSH is not answering. No switch was changed. No order was sent."
    exit 0
fi
timeout 120 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" || true
echo "receipt: $RECEIPT"
if grep -q 'VERDICT toggle_source_listed' "$RECEIPT"; then
    echo "result: the toggle source search finished. No switch was changed. No order was sent."
    exit 0
fi
echo "result: the toggle source search did not finish. No switch was changed. No order was sent."
exit 0
