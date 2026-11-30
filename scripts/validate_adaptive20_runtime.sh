#!/bin/bash
# Read-only check while Quantower and order routing are off.
# Hashes the Adaptive 20 DLLs Quantower would load, looks for the isolated
# corrected build, and reads the last overflow line it can find.
# Does not start Quantower, replace a DLL, or submit an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/adaptive20-runtime-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-adaptive-runtime.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
function Say([string]$Name, [string]$Value) {
    Write-Output ($Name + ' ' + $Value)
    [Console]::Out.Flush()
}
function File-Stamp([string]$Path) {
    $item = Get-Item -LiteralPath $Path
    $hash = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower()
    return ($item.Length.ToString() + ' ' + $item.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') + ' ' + $hash)
}

$strategies = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies'
$research = 'C:\TxSniperResearch'
$receipt = 'C:\TxSniperResearch\MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'
$platformRoot = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10'

$prodHashes = @{}
$watch = @('TxSniperAdaptive20NativeR6.dll', 'TxSniperAdaptive20R85ManualAlerts.dll')
foreach ($name in $watch) {
    $path = Join-Path $strategies $name
    if (Test-Path -LiteralPath $path) {
        $stamp = File-Stamp $path
        Say 'PRODUCTION_DLL' ($name + ' ' + $stamp)
        $prodHashes[$stamp.Split(' ')[-1]] = $name
    } else { Say 'PRODUCTION_DLL' ($name + ' absent') }
}
$others = @(Get-ChildItem -LiteralPath $strategies -Filter 'TxSniperAdaptive20*.dll' -ErrorAction SilentlyContinue |
    Where-Object { $watch -notcontains $_.Name })
Say 'OTHER_ADAPTIVE_DLLS' ([string]$others.Count)

$searchRoots = @(
    'C:\ProgramData\TxSniper',
    'C:\Users\Administrator\Desktop',
    'C:\Users\Administrator\Documents'
)
if (Test-Path -LiteralPath $research) {
    $searchRoots += @(Get-ChildItem -LiteralPath $research -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'Adaptive' } |
        ForEach-Object { $_.FullName })
}
$candidates = @()
foreach ($dir in $searchRoots) {
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    $candidates += @(Get-ChildItem -LiteralPath $dir -Recurse -Depth 6 -Filter '*.dll' -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'Adaptive20' -and $_.FullName -notmatch '\\obj\\|\\Scripts\\Strategies\\' })
}
$isolated = @($candidates | Sort-Object LastWriteTimeUtc -Descending | Group-Object FullName | ForEach-Object { $_.Group[0] } | Select-Object -First 5)
$notLoaded = $false
$matched = $false
foreach ($file in $isolated) {
    $stamp = File-Stamp $file.FullName
    $hash = $stamp.Split(' ')[-1]
    if ($prodHashes.ContainsKey($hash)) {
        $matched = $true
        Say 'CANDIDATE_DLL' ($file.FullName + ' same_as ' + $prodHashes[$hash] + ' ' + $stamp)
    } else {
        $notLoaded = $true
        Say 'CANDIDATE_DLL' ($file.FullName + ' not_loaded ' + $stamp)
    }
}
if ($isolated.Count -eq 0) { Say 'CANDIDATE_DLL' 'none' }

$logDirs = @(
    (Join-Path $platformRoot 'Logs'),
    (Join-Path $platformRoot 'bin\Logs'),
    'C:\ProgramData\TxSniper'
) + $searchRoots
$seen = @{}
$logs = @()
foreach ($dir in $logDirs) {
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    if ($seen.ContainsKey($dir)) { continue }
    $seen[$dir] = $true
    $logs += @(Get-ChildItem -LiteralPath $dir -Recurse -Depth 4 -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'overflow|Overflow|Adaptive20' -and $_.Extension -match '\.(log|txt|jsonl|csv)$' -and $_.Length -lt 20000000 })
}
$logs = @($logs | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 3)
if ($logs.Count -eq 0) { Say 'OVERFLOW_LOG' 'none' }
foreach ($log in $logs) {
    Say 'OVERFLOW_LOG' ($log.FullName + ' ' + $log.Length + ' ' + $log.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ'))
    $tail = @(Select-String -LiteralPath $log.FullName -Pattern 'overflow|OverflowException' -ErrorAction SilentlyContinue | Select-Object -Last 1)
    if ($tail.Count -gt 0) { Say 'OVERFLOW_LAST' ($tail[0].Line.Trim()) }
}

if (Test-Path -LiteralPath $receipt) {
    try {
        $account = Get-Content -Raw -LiteralPath $receipt | ConvertFrom-Json
        Say 'ACCOUNT' ([string]$account.accountPlan)
        Say 'DISPATCH' ([string]$account.samples[-1].dispatchEnabled)
        Say 'ORDERS' ([string]$account.ordersSubmitted)
    } catch { Say 'ACCOUNT' 'unreadable' }
} else { Say 'ACCOUNT' 'receipt_missing' }

$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^(Starter|Quantower|CefSharp\.BrowserSubprocess)$' })
if ($procs.Count -eq 0) { Say 'PLATFORM' 'off' } else {
    foreach ($proc in ($procs | Select-Object -First 5)) { Say 'PLATFORM' ($proc.ProcessName + ' pid=' + $proc.Id) }
}
Say 'DLL_REPLACED' 'no'
Say 'STARTED' 'no'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
if ($procs.Count -gt 0) { Say 'VERDICT' 'platform_still_running' }
elseif ($notLoaded) { Say 'VERDICT' 'platform_off_candidate_not_loaded' }
elseif ($matched) { Say 'VERDICT' 'platform_off_candidate_matches_production' }
else { Say 'VERDICT' 'platform_off_candidate_not_found' }
[Console]::Out.Flush()
exit 0
PS
chmod +x "$PS1"
sshpass -f "$PASSFILE" ssh \
    -o PreferredAuthentications=password \
    -o PubkeyAuthentication=no \
    -o StrictHostKeyChecking=yes \
    -o ConnectTimeout=20 \
    "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -q '^VERDICT platform_off_' "$RECEIPT"; then
    echo "result: Quantower is off. The corrected DLL was not copied in. No order was sent."
    exit 0
fi
if grep -q '^VERDICT platform_still_running$' "$RECEIPT"; then
    echo "result: a Quantower process is still running. Nothing was started or replaced. No order was sent."
    exit 0
fi
echo "result: the check did not finish. Nothing was started. No order was sent."
exit 1
