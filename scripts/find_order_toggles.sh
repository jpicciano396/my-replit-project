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
$research = 'C:\TxSniperResearch'
if (Test-Path -LiteralPath $research) {
    $dirs = @(Get-ChildItem -LiteralPath $research -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'UI|Dashboard|Web|Console|Operator|Screen' } |
        Select-Object -First 20)
    if ($dirs.Count -eq 0) { Say 'UI_DIR' 'none' }
    foreach ($dir in $dirs) { Say 'UI_DIR' $dir.FullName }
} else { Say 'UI_DIR' 'research_missing' }
$hits = 0
$roots = @($research, 'C:\Users\Administrator\Desktop', 'C:\Users\Administrator\Documents')
foreach ($dir in $roots) {
    Say 'SCAN' $dir
    if (-not (Test-Path -LiteralPath $dir)) { Say 'SKIP' $dir; continue }
    $found = @(& findstr.exe /s /m /c:"auto-routing" /c:"ORDER-REVIEW" "$dir\*.html" "$dir\*.js" "$dir\*.tsx" "$dir\*.ts" "$dir\*.cs" "$dir\*.json" "$dir\*.vue" "$dir\*.htm")
    foreach ($path in $found) {
        $text = ([string]$path).Trim()
        if ($text -notmatch '^[A-Za-z]:\\') { continue }
        Say 'TOGGLE_FILE' $text
        $hits++
        if ($hits -ge 15) { break }
    }
    if ($hits -ge 15) { break }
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
        timeout 25 rg -l -g '!find_order_toggles.sh' -g '!txsniper-order-toggles*' -g '!node_modules/**' -F 'auto-routing' /root /opt /home /srv /var/www /usr/local 2>/dev/null | head -n 20 || true
    fi
    echo "UBUNTU_END"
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
