#!/bin/bash
# Read-only Adaptive 20 check while Quantower is off.
# Writes the verdict to a file before it asks Windows about processes,
# then reads that file back. Does not start Quantower, copy a DLL, or send an order.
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
$report = New-Object System.Collections.Generic.List[string]
function Say([string]$Name, [string]$Value) {
    $line = $Name + ' ' + $Value
    $script:report.Add($line)
    Write-Output $line
    [Console]::Out.Flush()
}
function File-HashOf([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLower()
}

$strategies = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies'
$platformRoot = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10'
$research = 'C:\TxSniperResearch'
$receipt = 'C:\TxSniperResearch\MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'
$outFile = 'C:\ProgramData\TxSniper\adaptive20-check.txt'
$verdict = 'platform_off_no_newer_dll'

try {
    $prodR85 = Join-Path $strategies 'TxSniperAdaptive20R85ManualAlerts.dll'
    $prodR6 = Join-Path $strategies 'TxSniperAdaptive20NativeR6.dll'
    $cutoff = [datetime]::SpecifyKind([datetime]'2026-11-26T15:02:27', 'Utc')
    foreach ($pair in @(
        @{ Label = 'R85'; Path = $prodR85 },
        @{ Label = 'R6'; Path = $prodR6 }
    )) {
        if (Test-Path -LiteralPath $pair.Path) {
            $item = Get-Item -LiteralPath $pair.Path
            if ($pair.Label -eq 'R85') { $cutoff = $item.LastWriteTimeUtc }
            Say 'PRODUCTION_DLL' ($pair.Label + ' ' + $item.Name + ' ' + $item.Length + ' ' + $item.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') + ' ' + (File-HashOf $item.FullName))
        } else { Say 'PRODUCTION_DLL' ($pair.Label + ' absent') }
    }

    $roots = @(
        'C:\TxSniperResearch',
        'C:\ProgramData\TxSniper',
        'C:\Users\Administrator\Desktop',
        'C:\Users\Administrator\Documents',
        'C:\Users\Administrator\AppData\Local\Temp'
    )
    $newer = @()
    $older = @()
    foreach ($dir in $roots) {
        if (-not (Test-Path -LiteralPath $dir)) { continue }
        $found = @(Get-ChildItem -LiteralPath $dir -Recurse -Filter 'TxSniperAdaptive20*.dll' -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch '\\obj\\|\\Scripts\\Strategies\\' })
        foreach ($file in $found) {
            $hash = File-HashOf $file.FullName
            $stamp = $file.FullName + ' ' + $file.Length + ' ' + $file.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') + ' ' + $hash
            if ($file.LastWriteTimeUtc -gt $cutoff) { $newer += $stamp } else { $older += $stamp }
        }
    }
    $newer = @($newer | Select-Object -Unique -First 8)
    $older = @($older | Select-Object -Unique -First 8)
    if ($newer.Count -eq 0) { Say 'NEWER_DLL' 'none' } else { foreach ($line in $newer) { Say 'NEWER_DLL' $line } }
    if ($older.Count -eq 0) { Say 'OLDER_DLL' 'none' } else { foreach ($line in $older) { Say 'OLDER_DLL' $line } }

    if (Test-Path -LiteralPath $research) {
        $recentDirs = @(Get-ChildItem -LiteralPath $research -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.LastWriteTimeUtc -ge [datetime]::SpecifyKind([datetime]'2026-11-29T00:00:00', 'Utc') } |
            Select-Object -First 15)
        if ($recentDirs.Count -eq 0) { Say 'RECENT_RESEARCH' 'none' }
        foreach ($dir in $recentDirs) { Say 'RECENT_RESEARCH' ($dir.Name + ' ' + $dir.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ')) }
    }

    $overflow = @()
    foreach ($dir in @($research, 'C:\ProgramData\TxSniper', $platformRoot)) {
        if (-not (Test-Path -LiteralPath $dir)) { continue }
        $overflow += @(Get-ChildItem -LiteralPath $dir -Recurse -Filter '*overflow*' -File -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch '\\obj\\' } |
            Select-Object -First 5)
    }
    $overflow = @($overflow | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 5)
    if ($overflow.Count -eq 0) { Say 'OVERFLOW_LOG' 'none' }
    foreach ($log in $overflow) {
        Say 'OVERFLOW_LOG' ($log.FullName + ' ' + $log.Length + ' ' + $log.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ'))
    }

    if (Test-Path -LiteralPath $receipt) {
        try {
            $account = Get-Content -Raw -LiteralPath $receipt | ConvertFrom-Json
            Say 'ACCOUNT' ([string]$account.accountPlan)
            Say 'DISPATCH' ([string]$account.samples[-1].dispatchEnabled)
            Say 'ORDERS' ([string]$account.ordersSubmitted)
        } catch { Say 'ACCOUNT' 'unreadable' }
    } else { Say 'ACCOUNT' 'receipt_missing' }

    if ($newer.Count -gt 0) { $verdict = 'platform_off_newer_dll_found' }
} catch {
    Say 'ERROR' $_.Exception.Message
    $verdict = 'check_failed'
}

try {
    $starter = & tasklist.exe /FI 'IMAGENAME eq Starter.exe' /NH
    $quantower = & tasklist.exe /FI 'IMAGENAME eq Quantower.exe' /NH
    $running = (($starter -join ' ') -match 'Starter.exe') -or (($quantower -join ' ') -match 'Quantower.exe')
    if ($running) {
        Say 'PLATFORM' 'running'
        if ($verdict -eq 'platform_off_newer_dll_found') { $verdict = 'platform_running_newer_dll_found' } else { $verdict = 'platform_running' }
    } else { Say 'PLATFORM' 'off' }
} catch { Say 'PLATFORM' 'not_checked' }

Say 'DLL_REPLACED' 'no'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'VERDICT' $verdict

$dir = Split-Path -Parent $outFile
if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$lines = New-Object System.Collections.Generic.List[string]
$lines.Add('VERDICT ' + $verdict)
foreach ($line in $report) { $lines.Add($line) }
$lines.Add('VERDICT ' + $verdict)
foreach ($n in 1..20) { $lines.Add('PAD ' + $n) }
Set-Content -LiteralPath $outFile -Value $lines -Encoding ASCII
Get-Content -LiteralPath $outFile
[Console]::Out.Flush()
exit 0
PS
ssh_opts=(
    -o PreferredAuthentications=password
    -o PubkeyAuthentication=no
    -o StrictHostKeyChecking=yes
    -o ConnectTimeout=20
)
timeout 150 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT" || true
timeout 30 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    'cmd /c type C:\ProgramData\TxSniper\adaptive20-check.txt' | tee -a "$RECEIPT" || true
echo "receipt: $RECEIPT"
if grep -q '^VERDICT platform_off_no_newer_dll$' "$RECEIPT"; then
    echo "result: Quantower is off. No newer Adaptive 20 DLL was found. No order was sent."
    exit 0
fi
if grep -q '^VERDICT platform_off_newer_dll_found$' "$RECEIPT"; then
    echo "result: Quantower is off. A newer Adaptive 20 DLL is on disk and was not copied into Quantower. No order was sent."
    exit 0
fi
if grep -q '^VERDICT platform_running' "$RECEIPT"; then
    echo "result: a Quantower process is still running. Nothing was copied. No order was sent."
    exit 0
fi
echo "result: the check did not finish. Nothing was started. No order was sent."
exit 1
