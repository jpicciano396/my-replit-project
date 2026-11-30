#!/bin/bash
# Find the dashboard that locks Automatic Order Routing and Automatic Order Execution.
# Skips Devita. Does not change either switch and does not send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/dashboard-toggles-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-dashboard-toggles.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
$outFile = 'C:\ProgramData\TxSniper\dashboard-toggles.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Say([string]$Name, [string]$Value) {
    $script:lines.Add($Name + ' ' + $Value)
    Write-Output ($Name + ' ' + $Value)
}
Say 'SEARCH' 'started'
$phrase = 'Automatic Order'
$roots = @(
    'C:\ProgramData\TxSniper',
    'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies',
    'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat'
)
foreach ($root in $roots) {
    if (Test-Path -LiteralPath $root) { Say 'SCAN' $root } else { Say 'ABSENT' $root }
}
$hits = 0
function Note-Hit([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return }
    if ($Path -notmatch '^[A-Za-z]:\\') { return }
    if ($Path -match '\\[Dd]evita') { return }
    if ($script:hits -ge 12) { return }
    Say 'TOGGLE_FILE' $Path
    $script:hits++
}
$specs = @('*.html', '*.htm', '*.js', '*.json', '*.cs', '*.tsx', '*.vue', '*.xaml', '*.xml', '*.config')
foreach ($root in $roots) {
    if (-not (Test-Path -LiteralPath $root)) { continue }
    foreach ($spec in $specs) {
        $pattern = Join-Path $root $spec
        $found = & findstr.exe /s /m /c:$phrase $pattern 2>$null
        foreach ($path in @($found)) { Note-Hit ([string]$path).Trim() }
    }
}
$binaryRoots = @(
    'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies',
    'C:\ProgramData\TxSniper\Bridge'
)
foreach ($root in $binaryRoots) {
    if (-not (Test-Path -LiteralPath $root)) { continue }
    $bins = @(Get-ChildItem -LiteralPath $root -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Extension -match '^\.(dll|exe)$' -and $_.Length -lt 8000000 })
    foreach ($file in $bins) {
        try { $bytes = [System.IO.File]::ReadAllBytes($file.FullName) } catch { continue }
        $uni = [System.Text.Encoding]::Unicode.GetString($bytes)
        if ($uni.Contains($phrase)) { Note-Hit $file.FullName }
    }
}
if ($hits -eq 0) { Say 'TOGGLE_FILE' 'none' }
try {
    $listeners = Get-NetTCPConnection -State Listen -ErrorAction Stop |
        Where-Object { $_.LocalPort -ge 80 -and $_.LocalPort -lt 10000 } |
        Select-Object -ExpandProperty LocalPort -Unique
    foreach ($port in $listeners) {
        Say 'LISTEN' ([string]$port)
        try {
            $page = Invoke-WebRequest -Uri ("http://127.0.0.1:" + $port + "/") -UseBasicParsing -TimeoutSec 3
            $body = [string]$page.Content
            if ($body.Contains($phrase)) { Say 'PAGE_HIT' ([string]$port) }
        } catch {}
    }
} catch { Say 'LISTEN' 'unavailable' }
Say 'SWITCHES_CHANGED' '0'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'VERDICT' 'dashboard_toggle_search_finished'
$dir = Split-Path -Parent $outFile
if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
Set-Content -LiteralPath $outFile -Value $lines -Encoding ASCII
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
        timeout 25 rg -l -g '!**/node_modules/**' -g '!**/.git/**' -g '!**/*[Dd]evita*/**' -g '!*.dll' -g '!*.exe' -F 'Automatic Order' /root /opt /home /srv /var/www /usr/local 2>/dev/null | head -n 20 || true
    else
        timeout 25 grep -R -l -I --exclude-dir=node_modules --exclude-dir=.git --exclude-dir='*evita*' -F 'Automatic Order' /root /opt /home /srv /var/www /usr/local 2>/dev/null | head -n 20 || true
    fi
    echo "UBUNTU_LISTEN"
    if command -v ss >/dev/null 2>&1; then
        ss -lnt | awk 'NR>1 { print $4 }' | head -n 40
    fi
    echo "UBUNTU_END"
    echo "POWERSHELL_COPY"
    if ! timeout 30 sshpass -f "$PASSFILE" scp "${ssh_opts[@]}" "$PS1" "$WIN_HOST:C:/ProgramData/TxSniper/find-dashboard-toggles.ps1"; then
        echo "VERDICT copy_failed"
        exit 0
    fi
    echo "POWERSHELL_BEGIN"
    timeout 120 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
        'powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File C:\ProgramData\TxSniper\find-dashboard-toggles.ps1' || true
    echo "RESULT_FILE"
    timeout 20 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
        'cmd /c type C:\ProgramData\TxSniper\dashboard-toggles.txt' || true
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q 'TOGGLE_FILE ' "$RECEIPT" && ! grep -a -q 'TOGGLE_FILE none' "$RECEIPT"; then
    echo "result: the dashboard file that contains the locked switches is listed above. No switch was changed. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT dashboard_toggle_search_finished' "$RECEIPT"; then
    echo "result: the Quantower folders and the open local pages do not contain those switch labels. No switch was changed. No order was sent."
    exit 0
fi
echo "result: the dashboard search did not finish. No switch was changed. No order was sent."
exit 0
