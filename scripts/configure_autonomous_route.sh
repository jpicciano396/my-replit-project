#!/bin/bash
# Record the autonomous strategy route for the three Quantower strategy files.
# Order dispatch stays off. Does not start Quantower and does not send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/autonomous-route-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-autonomous-route.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
$report = New-Object System.Collections.Generic.List[string]
function Say([string]$Name, [string]$Value) {
    $line = $Name + ' ' + $Value
    $script:report.Add($line)
    Write-Output $line
    [Console]::Out.Flush()
}
function Save-Report([string]$Verdict) {
    Say 'VERDICT' $Verdict
    $outFile = 'C:\ProgramData\TxSniper\autonomous-route-check.txt'
    $dir = Split-Path -Parent $outFile
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $lines = New-Object System.Collections.Generic.List[string]
    $lines.Add('VERDICT ' + $Verdict)
    foreach ($line in $script:report) { $lines.Add($line) }
    $lines.Add('VERDICT ' + $Verdict)
    foreach ($n in 1..8) { $lines.Add('PAD ' + $n) }
    Set-Content -LiteralPath $outFile -Value $lines -Encoding ASCII
    Get-Content -LiteralPath $outFile
    [Console]::Out.Flush()
}

$strategies = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies'
$accountReceipt = 'C:\TxSniperResearch\MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'
$routeFile = 'C:\ProgramData\TxSniper\autonomous-route.json'
$automated = @(
    @{ Name = 'adaptive-momentum-20'; File = 'TxSniperAdaptive20NativeR6.dll' },
    @{ Name = 'adaptive-time-20'; File = 'TxSniperAdaptiveTime20EthTrendR1.dll' },
    @{ Name = 'corestrike-v52-live'; File = 'TxSniperCoreStrikeV52LR2LiveCapture.dll' }
)
$manual = @(
    @{ Name = 'adaptive-time-20'; File = 'TxSniperTime20B_R2_ManualAlerts.dll' },
    @{ Name = 'corestrike-v51'; File = 'TxSniperCoreStrikeV51ManualAlerts.dll' },
    @{ Name = 'vwap-strong-10'; File = 'TxSniperVwap10B_R2_ManualAlerts.dll' }
)

$autoOut = @()
foreach ($item in $automated) {
    $path = Join-Path $strategies $item.File
    $present = Test-Path -LiteralPath $path
    if ($present) { Say 'AUTOMATED' ($item.Name + ' ' + $item.File) } else { Say 'ABSENT' ($item.Name + ' ' + $item.File) }
    $autoOut += [ordered]@{ name = $item.Name; file = $item.File; present = [bool]$present; role = 'automated' }
}
$manualOut = @()
foreach ($item in $manual) {
    $path = Join-Path $strategies $item.File
    $present = Test-Path -LiteralPath $path
    if ($present) { Say 'MANUAL_ONLY' ($item.Name + ' ' + $item.File) } else { Say 'ABSENT' ($item.Name + ' ' + $item.File) }
    $manualOut += [ordered]@{ name = $item.Name; file = $item.File; present = [bool]$present; role = 'manual_only' }
}

$accountPlan = 'unknown'
$dispatch = 'absent'
$orders = 'absent'
$serverStop = 'absent'
$fresh = 'absent'
$autoExec = 'absent'
if (Test-Path -LiteralPath $accountReceipt) {
    try {
        $account = Get-Content -Raw -LiteralPath $accountReceipt | ConvertFrom-Json
        $accountPlan = [string]$account.accountPlan
        $dispatch = [string]$account.samples[-1].dispatchEnabled
        $orders = [string]$account.ordersSubmitted
        foreach ($pair in @(
            @{ Name = 'serverStopVerified'; Target = 'serverStop' },
            @{ Name = 'accountFreshnessCertified'; Target = 'fresh' },
            @{ Name = 'automaticProviderExecutionTested'; Target = 'autoExec' }
        )) {
            $prop = $account.PSObject.Properties[$pair.Name]
            $value = 'absent'
            if ($null -ne $prop) { $value = [string]$prop.Value }
            if ($pair.Target -eq 'serverStop') { $serverStop = $value }
            if ($pair.Target -eq 'fresh') { $fresh = $value }
            if ($pair.Target -eq 'autoExec') { $autoExec = $value }
        }
    } catch { Say 'ACCOUNT' 'unreadable' }
} else { Say 'ACCOUNT' 'receipt_missing' }
Say 'ACCOUNT' $accountPlan
Say 'DISPATCH' $dispatch
Say 'ORDERS' $orders
Say 'SERVER_STOP' $serverStop
Say 'ACCOUNT_FRESH' $fresh
Say 'AUTO_EXECUTION_TESTED' $autoExec

$dir = Split-Path -Parent $routeFile
if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$route = [ordered]@{
    accountPlan = $accountPlan
    mode = 'autonomous'
    dispatchEnabled = $false
    ordersSubmittedByScript = 0
    automated = $autoOut
    manualOnly = $manualOut
    serverStopVerified = $serverStop
    accountFreshnessCertified = $fresh
    automaticProviderExecutionTested = $autoExec
}
$route | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $routeFile -Encoding UTF8
Say 'ROUTE_FILE' $routeFile
Say 'ROUTE_DISPATCH' 'false'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Save-Report 'route_configured_dispatch_off'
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
    echo "result: Windows SSH is not answering. The route was not written. No order was sent."
    exit 0
fi
timeout 90 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT" || true
timeout 20 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    'cmd /c type C:\ProgramData\TxSniper\autonomous-route-check.txt' | tee -a "$RECEIPT" || true
echo "receipt: $RECEIPT"
if grep -q 'VERDICT route_configured_dispatch_off' "$RECEIPT"; then
    echo "result: the autonomous route is recorded for the three strategy files. Order dispatch is off. No order was sent."
    exit 0
fi
echo "result: the route was not written. No order was sent."
exit 1
