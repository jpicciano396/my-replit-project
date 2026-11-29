#!/bin/bash
# Place the four TxSniper strategies into the running Quantower strategies folder.
# adaptive-momentum-20, adaptive-time-20, corestrike-v51, vwap-strong-10.
# Copies a matching DLL when one already exists. Does not activate a strategy
# and does not submit an order.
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
$research = 'C:\TxSniperResearch'
$expected = @(
    @{ Name = 'adaptive-momentum-20'; Pattern = 'adaptive[-_ ]?momentum[-_ ]?20|AdaptiveMomentum20' },
    @{ Name = 'adaptive-time-20'; Pattern = 'adaptive[-_ ]?time[-_ ]?20|AdaptiveTime20|TIME20' },
    @{ Name = 'corestrike-v51'; Pattern = 'corestrike[-_ ]?v51|CORESTRIKE_V51|CoreStrikeV51' },
    @{ Name = 'vwap-strong-10'; Pattern = 'vwap[-_ ]?strong[-_ ]?10|VwapStrong10|VWAP_STRONG_10' }
)

if (-not (Test-Path -LiteralPath $strategies)) {
    Say 'VERDICT' 'strategies_folder_missing'
    Say 'EXITCODE' '2'
    [Console]::Out.Flush()
    exit 2
}

Get-ChildItem -LiteralPath $strategies -Force -ErrorAction SilentlyContinue |
    ForEach-Object { Say 'STRATEGY_ENTRY' $_.Name }
Get-ChildItem -LiteralPath $strategies -Recurse -Filter *.dll -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -notmatch '\\obj\\' } |
    Select-Object -First 40 |
    ForEach-Object { Say 'STRATEGY_DLL' $_.FullName }

$candidates = @()
$candidates += @(Get-ChildItem -LiteralPath $strategies -Recurse -Filter *.dll -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -notmatch '\\obj\\' })
if (Test-Path -LiteralPath $research) {
    Get-ChildItem -LiteralPath $research -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'Adaptive|CORESTRIKE_V51|VWAP|Vwap|Time20|Momentum' } |
        ForEach-Object { Say 'RESEARCH' $_.Name }
    $candidates += @(Get-ChildItem -LiteralPath $research -Recurse -Filter *.dll -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '\\obj\\' -and $_.Name -match 'Adaptive|CoreStrike|CORESTRIKE|Vwap|VWAP|TxSniper' } |
        Select-Object -First 80)
}

$connected = 0
foreach ($item in $expected) {
    $match = $candidates | Where-Object { $_.Name -match $item.Pattern -or $_.DirectoryName -match $item.Pattern } |
        Select-Object -First 1
    if (-not $match) {
        Say 'MISSING' $item.Name
        continue
    }
    $destDir = Join-Path $strategies $item.Name
    New-Item -ItemType Directory -Force -Path $destDir | Out-Null
    $dest = Join-Path $destDir $match.Name
    if ($match.FullName -ne $dest) {
        if (Test-Path -LiteralPath $dest) {
            Copy-Item -LiteralPath $dest -Destination ($dest + '.bak') -Force
        }
        try {
            Copy-Item -LiteralPath $match.FullName -Destination $dest -Force -ErrorAction Stop
        } catch {
            Say 'COPY_ERROR' ($item.Name + ' ' + $_.Exception.Message)
            Say 'FOUND' ($item.Name + ' ' + $match.FullName)
            continue
        }
    }
    Say 'CONNECTED' ($item.Name + ' ' + $dest)
    $connected++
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
