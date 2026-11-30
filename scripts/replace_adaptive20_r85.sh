#!/bin/bash
# Wait until Windows SSH answers, then copy the corrected Adaptive 20 R85 DLL
# from a scheduled task. The task closes Starter.exe only when it is running.
# The copy continues if this SSH connection drops. Does not start Quantower
# and does not send an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/adaptive20-replace-$(date -u +%Y%m%dT%H%M%SZ).txt"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"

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
$runId = $env:TXRUN
if ([string]::IsNullOrWhiteSpace($runId)) { $runId = 'manual' }
$dir = 'C:\ProgramData\TxSniper'
if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
Set-Content -LiteralPath (Join-Path $dir 'replace-r85-run.txt') -Value $runId -Encoding ASCII
$worker = @'
$ErrorActionPreference = 'Continue'
$dir = 'C:\ProgramData\TxSniper'
$runId = (Get-Content -LiteralPath (Join-Path $dir 'replace-r85-run.txt') -ErrorAction SilentlyContinue | Select-Object -First 1)
if ([string]::IsNullOrWhiteSpace($runId)) { $runId = 'manual' }
$outFile = Join-Path $dir 'adaptive20-replace.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Say([string]$Name, [string]$Value) { $script:lines.Add($Name + ' ' + $Value) }
function Save([string]$Verdict) {
    Say 'VERDICT' $Verdict
    $all = New-Object System.Collections.Generic.List[string]
    $all.Add('RUN ' + $runId)
    foreach ($line in $script:lines) { $all.Add($line) }
    $all.Add('VERDICT ' + $Verdict)
    Set-Content -LiteralPath $outFile -Value $all -Encoding ASCII
}
function Rows {
    foreach ($image in @('Starter.exe', 'Quantower.exe', 'Console.StarterNew.exe')) {
        $raw = @(& tasklist.exe /FI ('IMAGENAME eq ' + $image) /FO CSV /NH)
        foreach ($row in $raw) { if ($row -match [regex]::Escape($image)) { Write-Output ($row.Trim()) } }
    }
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
Start-Sleep -Seconds 2
& schtasks.exe /Delete /TN TxSniperReplaceR85 /F | Out-Null
Say 'RUN' $runId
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
if ($dispatch -ne 'False') { Save 'refused_dispatch_not_off'; exit 0 }
if (-not (Test-Path -LiteralPath $candidate)) { Save 'candidate_missing'; exit 0 }
if (-not (Test-Path -LiteralPath $production)) { Save 'production_missing'; exit 0 }
$candidateHash = (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash.ToLower()
$productionHash = (Get-FileHash -LiteralPath $production -Algorithm SHA256).Hash.ToLower()
Say 'CANDIDATE_SHA' $candidateHash
Say 'PRODUCTION_SHA_BEFORE' $productionHash
if ($candidateHash -ne $expectedCandidate) { Save 'candidate_hash_changed'; exit 0 }
$already = $productionHash -eq $expectedCandidate
if (-not $already -and $productionHash -ne $expectedProduction) { Save 'production_hash_changed'; exit 0 }
foreach ($row in (Rows)) { Say 'PROCESS_BEFORE' $row }
if (@(Rows).Count -gt 0) {
    foreach ($image in @('Starter.exe', 'Quantower.exe', 'Console.StarterNew.exe')) { Stop-Image $image }
    Start-Sleep -Seconds 2
}
$still = @(Rows)
foreach ($row in $still) { Say 'PROCESS_AFTER' $row }
if ($still.Count -gt 0) { Save 'quantower_still_running'; exit 0 }
Say 'PROCESS_AFTER' 'none'
if ($already) {
    Say 'DLL_REPLACED' 'already'
    Say 'QUANTOWER_STARTED' 'no'
    Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
    Save 'already_replaced'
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
        Save 'copy_failed_restored'
        exit 0
    }
} catch {
    Say 'ERROR' $_.Exception.Message
    if (Test-Path -LiteralPath $backup) { Copy-Item -LiteralPath $backup -Destination $production -Force }
    Save 'copy_failed_restored'
    exit 0
}
Say 'DLL_REPLACED' 'yes'
Say 'QUANTOWER_STARTED' 'no'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Save 'dll_replaced_dispatch_off'
exit 0
'@
Set-Content -LiteralPath (Join-Path $dir 'replace-r85.ps1') -Value $worker -Encoding UTF8
$tr = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\ProgramData\TxSniper\replace-r85.ps1'
$create = New-Object System.Diagnostics.ProcessStartInfo
$create.FileName = 'schtasks.exe'
$create.Arguments = '/Create /TN TxSniperReplaceR85 /TR "' + $tr + '" /SC ONCE /ST 00:00 /F'
$create.RedirectStandardOutput = $true
$create.RedirectStandardError = $true
$create.UseShellExecute = $false
$create.CreateNoWindow = $true
$proc = [System.Diagnostics.Process]::Start($create)
$createText = (($proc.StandardOutput.ReadToEnd() + ' ' + $proc.StandardError.ReadToEnd()) -replace '\s+', ' ').Trim()
$proc.WaitForExit()
Write-Output ('TASK_CREATE ' + $createText)
$run = New-Object System.Diagnostics.ProcessStartInfo
$run.FileName = 'schtasks.exe'
$run.Arguments = '/Run /TN TxSniperReplaceR85'
$run.RedirectStandardOutput = $true
$run.RedirectStandardError = $true
$run.UseShellExecute = $false
$run.CreateNoWindow = $true
$proc = [System.Diagnostics.Process]::Start($run)
$runText = (($proc.StandardOutput.ReadToEnd() + ' ' + $proc.StandardError.ReadToEnd()) -replace '\s+', ' ').Trim()
$proc.WaitForExit()
Write-Output ('TASK_RUN ' + $runText)
Write-Output ('RUN ' + $runId)
Write-Output 'VERDICT task_started'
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
ssh_try() {
    timeout 20 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" "$@"
}

exec > >(tee "$RECEIPT") 2>&1
echo "RUN $RUN_ID"
ready=0
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if ssh_try 'cmd /c echo SSH_OK' | tr -d '\r' | grep -q 'SSH_OK'; then
        ready=1
        echo "SSH_READY $attempt"
        break
    fi
    echo "SSH_WAIT $attempt"
    sleep 5
done
if [[ "$ready" -ne 1 ]]; then
    echo "VERDICT ssh_not_ready"
    echo "receipt: $RECEIPT"
    echo "result: Windows SSH is not answering. The DLL was not copied. No order was sent."
    exit 0
fi

ssh_try "set TXRUN=$RUN_ID&& powershell -NoProfile -NonInteractive -Command -" < "$PS1" || true
echo "TASK_STARTED $RUN_ID"
found=0
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    sleep 5
    poll="$(ssh_try 'cmd /c type C:\ProgramData\TxSniper\adaptive20-replace.txt' 2>/dev/null || true)"
    printf '%s\n' "$poll"
    if printf '%s\n' "$poll" | tr -d '\r' | grep -q "RUN $RUN_ID" && printf '%s\n' "$poll" | tr -d '\r' | grep -q 'VERDICT '; then
        found=1
        break
    fi
    echo "RESULT_WAIT $attempt"
done
echo "receipt: $RECEIPT"
clean="$(printf '%s\n' "$poll" | tr -d '\r')"
if [[ "$found" -eq 1 ]] && printf '%s\n' "$clean" | grep -q 'VERDICT dll_replaced_dispatch_off'; then
    echo "result: the corrected R85 DLL replaced the Nov 26 file. Dispatch is still off. Quantower was not started. No order was sent."
    exit 0
fi
if [[ "$found" -eq 1 ]] && printf '%s\n' "$clean" | grep -q 'VERDICT already_replaced'; then
    echo "result: the corrected R85 file is already in place. Quantower was not started. No order was sent."
    exit 0
fi
if [[ "$found" -eq 1 ]] && printf '%s\n' "$clean" | grep -q 'VERDICT quantower_still_running'; then
    echo "result: Quantower did not close, so the DLL was not copied. No order was sent."
    exit 0
fi
if [[ "$found" -eq 1 ]] && printf '%s\n' "$clean" | grep -q 'VERDICT refused_dispatch_not_off'; then
    echo "result: order dispatch is not off, so the DLL was not copied. No order was sent."
    exit 0
fi
if [[ "$found" -eq 1 ]]; then
    echo "result: the copy task finished without replacing the DLL. No order was sent."
    exit 0
fi
echo "result: the copy task was started and Windows SSH dropped before the result came back. Run this same command again to read the result. No order was sent."
exit 0
