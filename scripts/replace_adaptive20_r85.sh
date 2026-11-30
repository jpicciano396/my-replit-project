#!/bin/bash
# Force-close Quantower, then replace the installed Adaptive 20 R85 DLL with the
# corrected numeric-guard build. A normal close is refused for this Starter.exe.
# Does not start Quantower and does not send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/adaptive20-replace-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-adaptive-replace.XXXXXX.ps1)"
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
    $outFile = 'C:\ProgramData\TxSniper\adaptive20-replace.txt'
    $dir = Split-Path -Parent $outFile
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $lines = New-Object System.Collections.Generic.List[string]
    $lines.Add('VERDICT ' + $Verdict)
    foreach ($line in $script:report) { $lines.Add($line) }
    $lines.Add('VERDICT ' + $Verdict)
    foreach ($n in 1..12) { $lines.Add('PAD ' + $n) }
    Set-Content -LiteralPath $outFile -Value $lines -Encoding ASCII
    Get-Content -LiteralPath $outFile
    [Console]::Out.Flush()
}
function Get-QuantowerRows {
    $found = @()
    foreach ($image in @('Starter.exe', 'Quantower.exe', 'Console.StarterNew.exe')) {
        $rows = @(& tasklist.exe /FI ('IMAGENAME eq ' + $image) /FO CSV /NH)
        foreach ($row in $rows) {
            if ($row -match [regex]::Escape($image)) { $found += $row.Trim() }
        }
    }
    return @($found)
}
function Stop-Image([string]$Image) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'taskkill.exe'
    $psi.Arguments = '/F /IM ' + $Image
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $text = (($proc.StandardOutput.ReadToEnd() + ' ' + $proc.StandardError.ReadToEnd()) -replace '\s+', ' ').Trim()
    $proc.WaitForExit()
    if ($text.Length -gt 0) { Say 'TASKKILL' ($Image + ' ' + $text) }
}

$candidate = 'C:\TxSniperResearch\MES21U_VALIDATION_20261129\Adaptive20NumericGuard\bin\Release\net10.0-windows\TxSniperAdaptive20R85ManualAlerts.dll'
$production = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies\TxSniperAdaptive20R85ManualAlerts.dll'
$accountReceipt = 'C:\TxSniperResearch\MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'
$expectedCandidate = 'cb842ce8b2ec1f445a16b449ac6f197d860782f1dfc4ddf3220b45b4bfd56883'
$expectedProduction = 'ef749bf3b03b7e39bba84fcbdc9a53c8e703f32ff025036a2a710dcfc0dd5ac0'

$dispatch = 'unknown'
if (Test-Path -LiteralPath $accountReceipt) {
    try {
        $account = Get-Content -Raw -LiteralPath $accountReceipt | ConvertFrom-Json
        $dispatch = [string]$account.samples[-1].dispatchEnabled
        Say 'ACCOUNT' ([string]$account.accountPlan)
        Say 'DISPATCH' $dispatch
        Say 'ORDERS' ([string]$account.ordersSubmitted)
    } catch { Say 'DISPATCH' 'unreadable' }
} else { Say 'DISPATCH' 'receipt_missing' }
if ($dispatch -ne 'False') { Save-Report 'refused_dispatch_not_off'; exit 0 }
if (-not (Test-Path -LiteralPath $candidate)) { Save-Report 'candidate_missing'; exit 0 }
if (-not (Test-Path -LiteralPath $production)) { Save-Report 'production_missing'; exit 0 }

$candidateHash = (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash.ToLower()
$productionHash = (Get-FileHash -LiteralPath $production -Algorithm SHA256).Hash.ToLower()
Say 'CANDIDATE_SHA' $candidateHash
Say 'PRODUCTION_SHA_BEFORE' $productionHash
if ($candidateHash -ne $expectedCandidate) { Save-Report 'candidate_hash_changed'; exit 0 }
$already = $productionHash -eq $expectedCandidate
if (-not $already -and $productionHash -ne $expectedProduction) { Save-Report 'production_hash_changed'; exit 0 }

foreach ($row in (Get-QuantowerRows)) { Say 'PROCESS_BEFORE' $row }
foreach ($image in @('Starter.exe', 'Quantower.exe', 'Console.StarterNew.exe')) { Stop-Image $image }
Start-Sleep -Seconds 2
$still = @(Get-QuantowerRows)
foreach ($row in $still) { Say 'PROCESS_AFTER' $row }
if ($still.Count -gt 0) { Save-Report 'quantower_still_running'; exit 0 }
Say 'PROCESS_AFTER' 'none'
if ($already) {
    Say 'DLL_REPLACED' 'already'
    Say 'QUANTOWER_STARTED' 'no'
    Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
    Save-Report 'already_replaced'
    exit 0
}

$backup = $production + '.bak-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
try {
    Copy-Item -LiteralPath $production -Destination $backup -Force
    Copy-Item -LiteralPath $candidate -Destination $production -Force
    $after = (Get-FileHash -LiteralPath $production -Algorithm SHA256).Hash.ToLower()
    Say 'BACKUP' $backup
    Say 'PRODUCTION_SHA_AFTER' $after
    if ($after -ne $expectedCandidate) {
        Copy-Item -LiteralPath $backup -Destination $production -Force
        Say 'RESTORED' $backup
        Save-Report 'copy_failed_restored'
        exit 0
    }
} catch {
    Say 'ERROR' $_.Exception.Message
    if (Test-Path -LiteralPath $backup) { Copy-Item -LiteralPath $backup -Destination $production -Force }
    Save-Report 'copy_failed_restored'
    exit 0
}
Say 'DLL_REPLACED' 'yes'
Say 'QUANTOWER_STARTED' 'no'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Save-Report 'dll_replaced_dispatch_off'
exit 0
PS
ssh_opts=(
    -o PreferredAuthentications=password
    -o PubkeyAuthentication=no
    -o StrictHostKeyChecking=yes
    -o ConnectTimeout=20
)
timeout 120 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT" || true
timeout 20 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" \
    'cmd /c type C:\ProgramData\TxSniper\adaptive20-replace.txt' | tee -a "$RECEIPT" || true
echo "receipt: $RECEIPT"
if grep -q 'VERDICT already_replaced' "$RECEIPT"; then
    echo "result: the corrected R85 file is already in place. Quantower was closed and was not started. No order was sent."
    exit 0
fi
if grep -q 'VERDICT dll_replaced_dispatch_off' "$RECEIPT"; then
    echo "result: Quantower was closed and the corrected R85 DLL replaced the Nov 26 file. Dispatch is still off. Quantower was not started. No order was sent."
    exit 0
fi
if grep -q 'VERDICT quantower_still_running' "$RECEIPT"; then
    echo "result: Quantower did not close, so the DLL was not copied. No order was sent."
    exit 0
fi
if grep -q 'VERDICT refused_dispatch_not_off' "$RECEIPT"; then
    echo "result: order dispatch is not off, so Quantower was left running and the DLL was not copied. No order was sent."
    exit 0
fi
if grep -q 'VERDICT ' "$RECEIPT"; then
    echo "result: the DLL was not copied. No order was sent."
    exit 0
fi
echo "result: the replace did not finish. No order was sent."
exit 1
