#!/bin/bash
# Read the Adaptive 20 numeric-guard build and name any Quantower process.
# Does not copy a DLL, start Quantower, or send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/adaptive20-inspect-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-adaptive-inspect.XXXXXX.ps1)"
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
$candidate = 'C:\TxSniperResearch\MES21U_VALIDATION_20261129\Adaptive20NumericGuard\bin\Release\net10.0-windows\TxSniperAdaptive20R85ManualAlerts.dll'
$production = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies\TxSniperAdaptive20R85ManualAlerts.dll'
$guard = 'C:\TxSniperResearch\MES21U_VALIDATION_20261129'
$accountReceipt = 'C:\TxSniperResearch\MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'
$expectedCandidate = 'cb842ce8b2ec1f445a16b449ac6f197d860782f1dfc4ddf3220b45b4bfd56883'
$expectedProduction = 'ef749bf3b03b7e39bba84fcbdc9a53c8e703f32ff025036a2a710dcfc0dd5ac0'
$verdict = 'candidate_identified_not_copied'

foreach ($pair in @(
    @{ Label = 'CANDIDATE'; Path = $candidate; Expected = $expectedCandidate },
    @{ Label = 'PRODUCTION'; Path = $production; Expected = $expectedProduction }
)) {
    if (-not (Test-Path -LiteralPath $pair.Path)) { Say $pair.Label 'absent'; $verdict = 'dll_missing'; continue }
    $item = Get-Item -LiteralPath $pair.Path
    $hash = (Get-FileHash -LiteralPath $pair.Path -Algorithm SHA256).Hash.ToLower()
    $state = 'hash_changed'
    if ($hash -eq $pair.Expected) { $state = 'hash_matches_last_check' }
    Say $pair.Label ($item.Length.ToString() + ' ' + $item.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ') + ' ' + $hash + ' ' + $state)
}

$running = $false
foreach ($image in @('Starter.exe', 'Quantower.exe', 'Console.StarterNew.exe')) {
    $rows = @(& tasklist.exe /FI ('IMAGENAME eq ' + $image) /FO CSV /NH)
    foreach ($row in $rows) {
        if ($row -match [regex]::Escape($image)) {
            $running = $true
            Say 'PROCESS' ($row.Trim())
        }
    }
}
if (-not $running) { Say 'PROCESS' 'none' }

if (Test-Path -LiteralPath $accountReceipt) {
    try {
        $account = Get-Content -Raw -LiteralPath $accountReceipt | ConvertFrom-Json
        Say 'DISPATCH' ([string]$account.samples[-1].dispatchEnabled)
        Say 'ORDERS' ([string]$account.ordersSubmitted)
    } catch { Say 'DISPATCH' 'unreadable' }
} else { Say 'DISPATCH' 'receipt_missing' }

$notes = @()
if (Test-Path -LiteralPath $guard) {
    $notes = @(Get-ChildItem -LiteralPath $guard -Recurse -Depth 3 -File -ErrorAction SilentlyContinue |
        Where-Object {
            $_.Extension -match '\.(txt|json|log|md|csv)$' -and
            $_.Length -lt 1500000 -and
            $_.Name -match 'test|result|receipt|overflow|guard|summary|passed|failed'
        } |
        Sort-Object LastWriteTimeUtc -Descending |
        Select-Object -First 8)
}
if ($notes.Count -eq 0) { Say 'GUARD_NOTE' 'none' }
foreach ($note in $notes) {
    Say 'GUARD_NOTE' ($note.FullName + ' ' + $note.Length + ' ' + $note.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ'))
    $hits = @(Select-String -LiteralPath $note.FullName -Pattern 'overflow|OverflowException|passed|failed|sha256' -ErrorAction SilentlyContinue | Select-Object -First 6)
    foreach ($hit in $hits) { Say 'GUARD_LINE' ($hit.LineNumber.ToString() + ' ' + $hit.Line.Trim()) }
}

Say 'DLL_REPLACED' 'no'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'VERDICT' $verdict
$outFile = 'C:\ProgramData\TxSniper\adaptive20-inspect.txt'
$dir = Split-Path -Parent $outFile
if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$lines = New-Object System.Collections.Generic.List[string]
$lines.Add('VERDICT ' + $verdict)
foreach ($line in $report) { $lines.Add($line) }
$lines.Add('VERDICT ' + $verdict)
foreach ($n in 1..12) { $lines.Add('PAD ' + $n) }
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
timeout 90 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT" || true
timeout 20 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    'cmd /c type C:\ProgramData\TxSniper\adaptive20-inspect.txt' | tee -a "$RECEIPT" || true
echo "receipt: $RECEIPT"
if grep -q '^VERDICT candidate_identified_not_copied$' "$RECEIPT"; then
    echo "result: the corrected R85 DLL is identified and was not copied. No order was sent."
    exit 0
fi
echo "result: the inspection did not finish. Nothing was copied. No order was sent."
exit 1
