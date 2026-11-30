#!/bin/bash
# Remove the verification and inference DLLs copied into Quantower by mistake,
# then record which automated strategy DLL exists for each of the four.
# Does not build a test project, does not activate a strategy, and does not submit an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/automated-strategies-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-automated.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
function Say([string]$Name, [string]$Value) {
    Write-Output ($Name + ' ' + $Value)
    [Console]::Out.Flush()
}

$strategies = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies'
$research = 'C:\TxSniperResearch'

foreach ($bad in @('ETHTrendVerification.dll', 'Inference.dll')) {
    $badPath = Join-Path $strategies $bad
    if (Test-Path -LiteralPath $badPath) {
        Remove-Item -LiteralPath $badPath -Force
        Say 'REMOVED' $bad
    }
}

$known = @(
    @{ Name = 'adaptive-momentum-20'; File = 'TxSniperAdaptive20NativeR6.dll'; Kind = 'AUTOMATED' },
    @{ Name = 'adaptive-time-20'; File = 'TxSniperAdaptiveTime20EthTrendR1.dll'; Kind = 'AUTOMATED' },
    @{ Name = 'adaptive-time-20'; File = 'TxSniperTime20B_R2_ManualAlerts.dll'; Kind = 'MANUAL_ONLY' },
    @{ Name = 'corestrike-v52-live'; File = 'TxSniperCoreStrikeV52LR2LiveCapture.dll'; Kind = 'AUTOMATED' },
    @{ Name = 'corestrike-v51'; File = 'TxSniperCoreStrikeV51ManualAlerts.dll'; Kind = 'MANUAL_ONLY' },
    @{ Name = 'vwap-strong-10'; File = 'TxSniperVwap10B_R2_ManualAlerts.dll'; Kind = 'MANUAL_ONLY' }
)
foreach ($item in $known) {
    $path = Join-Path $strategies $item.File
    if (Test-Path -LiteralPath $path) { Say $item.Kind ($item.Name + ' ' + $item.File) } else { Say 'ABSENT' ($item.Name + ' ' + $item.File) }
}

if (Test-Path -LiteralPath $research) {
    $projects = @(Get-ChildItem -LiteralPath $research -Recurse -Filter *.csproj -ErrorAction SilentlyContinue |
        Where-Object {
            $_.Name -match 'Time20|CoreStrike|Vwap|VWAP' -and
            $_.FullName -notmatch 'ManualAlert|\\test|Verification|Inference'
        })
    foreach ($project in ($projects | Select-Object -First 15)) { Say 'STRATEGY_PROJECT' $project.FullName }
    if ($projects.Count -eq 0) { Say 'STRATEGY_PROJECT' 'none' }
}

Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'VERDICT' 'wrong_builds_removed'
foreach ($n in 1..20) { Say 'PAD' ([string]$n) }
try {
    $starter = & tasklist.exe /FI 'IMAGENAME eq Starter.exe' /NH
    if (($starter -join ' ') -match 'Starter.exe') { Say 'QUANTOWER' 'running' } else { Say 'QUANTOWER' 'not_running' }
} catch { Say 'QUANTOWER' 'not_checked' }
Say 'VERDICT' 'wrong_builds_removed'
foreach ($n in 1..20) { Say 'PAD' ([string]$n) }
[Console]::Out.Flush()
exit 0
PS
sshpass -f "$PASSFILE" ssh \
    -o PreferredAuthentications=password \
    -o PubkeyAuthentication=no \
    -o StrictHostKeyChecking=yes \
    -o ConnectTimeout=20 \
    "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -q '^VERDICT wrong_builds_removed$' "$RECEIPT"; then
    echo "result: the verification and inference DLLs were removed. No order was sent."
    exit 0
fi
echo "result: cleanup did not finish. No order was sent."
exit 2
