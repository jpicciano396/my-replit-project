#!/bin/bash
# Confirm the four TxSniper strategies already installed in Quantower.
# Removes the extra subfolders created by the earlier name mismatch.
# Does not activate a strategy and does not submit an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/four-strategies-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-four.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
function Say([string]$Name, [string]$Value) {
    Write-Output ($Name + ' ' + $Value)
    [Console]::Out.Flush()
}

$platformBin = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin'
$strategies = Join-Path $platformBin 'Scripts\Strategies'
$expected = @(
    @{ Name = 'adaptive-momentum-20'; File = 'TxSniperAdaptive20NativeR6.dll' },
    @{ Name = 'adaptive-time-20'; File = 'TxSniperTime20B_R2_ManualAlerts.dll' },
    @{ Name = 'corestrike-v51'; File = 'TxSniperCoreStrikeV51ManualAlerts.dll' },
    @{ Name = 'vwap-strong-10'; File = 'TxSniperVwap10B_R2_ManualAlerts.dll' }
)

if (-not (Test-Path -LiteralPath $strategies)) {
    Say 'VERDICT' 'strategies_folder_missing'
    Say 'EXITCODE' '2'
    [Console]::Out.Flush()
    exit 2
}

foreach ($item in $expected) {
    $extra = Join-Path $strategies $item.Name
    if (Test-Path -LiteralPath $extra) {
        Remove-Item -LiteralPath $extra -Recurse -Force -ErrorAction SilentlyContinue
        Say 'REMOVED_EXTRA' $extra
    }
}

$connected = 0
foreach ($item in $expected) {
    $path = Join-Path $strategies $item.File
    if (Test-Path -LiteralPath $path) {
        Say 'CONNECTED' ($item.Name + ' ' + $item.File)
        $connected++
    } else {
        Say 'MISSING' ($item.Name + ' ' + $item.File)
    }
}

$procs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -eq 'Starter.exe' -and $_.ExecutablePath -like '*TxSniper_Quantower_Compat*' })
if ($procs.Count -gt 0) { Say 'QUANTOWER' ('running pid=' + $procs[0].ProcessId) } else { Say 'QUANTOWER' 'not_running' }
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'CONNECTED_COUNT' ([string]$connected + '/4')
if ($connected -eq 4) {
    Say 'VERDICT' 'four_strategies_connected_not_activated'
    Say 'EXITCODE' '0'
    [Console]::Out.Flush()
    exit 0
}
Say 'VERDICT' 'strategies_missing'
Say 'EXITCODE' '2'
[Console]::Out.Flush()
exit 2
PS
sshpass -f "$PASSFILE" ssh \
    -o PreferredAuthentications=password \
    -o PubkeyAuthentication=no \
    -o StrictHostKeyChecking=yes \
    -o ConnectTimeout=20 \
    "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -q '^VERDICT four_strategies_connected_not_activated$' "$RECEIPT"; then
    echo "result: all 4 strategies are in the Quantower strategies folder. None were activated. No order was sent."
    exit 0
fi
echo "result: fewer than 4 strategies were found. No order was sent."
exit 2
