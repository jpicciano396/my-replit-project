#!/bin/bash
# Close Quantower, copy the corrected Adaptive 20 R85 DLL, and keep the copy
# if Windows opens Quantower again. The copy runs outside the SSH session.
# Does not start Quantower and does not send an order.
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
CMD="$(mktemp /tmp/txsniper-adaptive-replace.XXXXXX.cmd)"
trap 'rm -f "$PS1" "$CMD"' EXIT
cat > "$PS1" << EOF
\$ErrorActionPreference = 'Continue'
\$runId = '$RUN_ID'
\$outFile = 'C:\ProgramData\TxSniper\adaptive20-replace.txt'
\$lines = New-Object System.Collections.Generic.List[string]
function Say([string]\$Name, [string]\$Value) { \$script:lines.Add(\$Name + ' ' + \$Value) }
function Save([string]\$Verdict) {
    Say 'VERDICT' \$Verdict
    \$all = New-Object System.Collections.Generic.List[string]
    \$all.Add('RUN ' + \$runId)
    foreach (\$line in \$script:lines) { \$all.Add(\$line) }
    \$all.Add('VERDICT ' + \$Verdict)
    Set-Content -LiteralPath \$outFile -Value \$all -Encoding ASCII
}
trap {
    Say 'ERROR' \$_.Exception.Message
    Save 'script_error'
    exit 0
}
function Stop-Image([string]\$Image) {
    \$psi = New-Object System.Diagnostics.ProcessStartInfo
    \$psi.FileName = 'taskkill.exe'
    \$psi.Arguments = '/F /IM ' + \$Image
    \$psi.RedirectStandardOutput = \$true
    \$psi.RedirectStandardError = \$true
    \$psi.UseShellExecute = \$false
    \$psi.CreateNoWindow = \$true
    \$proc = [System.Diagnostics.Process]::Start(\$psi)
    \$text = ((\$proc.StandardOutput.ReadToEnd() + ' ' + \$proc.StandardError.ReadToEnd()) -replace '\s+', ' ').Trim()
    \$proc.WaitForExit()
    if (\$text.Length -gt 0) { Say 'TASKKILL' (\$Image + ' ' + \$text) }
}
Say 'RUN' \$runId
Save 'running'
\$candidate = 'C:\TxSniperResearch\MES21U_VALIDATION_20261129\Adaptive20NumericGuard\bin\Release\net10.0-windows\TxSniperAdaptive20R85ManualAlerts.dll'
\$production = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies\TxSniperAdaptive20R85ManualAlerts.dll'
\$accountReceipt = 'C:\TxSniperResearch\MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'
\$expectedCandidate = 'cb842ce8b2ec1f445a16b449ac6f197d860782f1dfc4ddf3220b45b4bfd56883'
\$expectedProduction = 'ef749bf3b03b7e39bba84fcbdc9a53c8e703f32ff025036a2a710dcfc0dd5ac0'
\$dispatch = 'unknown'
if (Test-Path -LiteralPath \$accountReceipt) {
    try {
        \$account = Get-Content -Raw -LiteralPath \$accountReceipt | ConvertFrom-Json
        \$dispatch = [string]\$account.samples[-1].dispatchEnabled
        Say 'ACCOUNT' ([string]\$account.accountPlan)
        Say 'DISPATCH' \$dispatch
        Say 'ORDERS' ([string]\$account.ordersSubmitted)
    } catch { Say 'DISPATCH' 'unreadable' }
} else { Say 'DISPATCH' 'receipt_missing' }
if (\$dispatch -ne 'False') { Save 'refused_dispatch_not_off'; exit 0 }
if (-not (Test-Path -LiteralPath \$candidate)) { Save 'candidate_missing'; exit 0 }
if (-not (Test-Path -LiteralPath \$production)) { Save 'production_missing'; exit 0 }
\$candidateHash = (Get-FileHash -LiteralPath \$candidate -Algorithm SHA256).Hash.ToLower()
\$productionHash = (Get-FileHash -LiteralPath \$production -Algorithm SHA256).Hash.ToLower()
Say 'CANDIDATE_SHA' \$candidateHash
Say 'PRODUCTION_SHA_BEFORE' \$productionHash
if (\$candidateHash -ne \$expectedCandidate) { Save 'candidate_hash_changed'; exit 0 }
if (\$productionHash -eq \$expectedCandidate) {
    Say 'DLL_REPLACED' 'already'
    Say 'QUANTOWER_STARTED' 'no'
    Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
    Save 'already_replaced'
    exit 0
}
if (\$productionHash -ne \$expectedProduction) { Save 'production_hash_changed'; exit 0 }
\$copied = \$false
foreach (\$attempt in 1..6) {
    Say 'ATTEMPT' ([string]\$attempt)
    foreach (\$image in @('Starter.exe', 'Quantower.exe', 'Console.StarterNew.exe')) { Stop-Image \$image }
    Start-Sleep -Seconds 1
    \$backup = \$production + '.bak-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
    try {
        Copy-Item -LiteralPath \$production -Destination \$backup -Force
        Copy-Item -LiteralPath \$candidate -Destination \$production -Force
        \$after = (Get-FileHash -LiteralPath \$production -Algorithm SHA256).Hash.ToLower()
        Say 'BACKUP' \$backup
        Say 'PRODUCTION_SHA_AFTER' \$after
        if (\$after -eq \$expectedCandidate) { \$copied = \$true; break }
        Copy-Item -LiteralPath \$backup -Destination \$production -Force
        Say 'RESTORED' \$backup
    } catch {
        Say 'ERROR' \$_.Exception.Message
        if (Test-Path -LiteralPath \$backup) {
            try { Copy-Item -LiteralPath \$backup -Destination \$production -Force } catch {}
        }
    }
}
Say 'QUANTOWER_STARTED' 'no'
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
if (\$copied) { Say 'DLL_REPLACED' 'yes'; Save 'dll_replaced_dispatch_off'; exit 0 }
Say 'DLL_REPLACED' 'no'
Save 'copy_failed_quantower_restarted'
exit 0
EOF
printf '%s\r\n' \
    '@echo off' \
    'echo LAUNCHED> C:\ProgramData\TxSniper\replace-r85-launch.txt' \
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\ProgramData\TxSniper\replace-r85.ps1 >> C:\ProgramData\TxSniper\replace-r85-launch.txt 2>&1' \
    'echo EXITCODE %ERRORLEVEL%>> C:\ProgramData\TxSniper\replace-r85-launch.txt' \
    > "$CMD"

ENC="$(python3 - "$CMD" << 'PY'
import base64, sys
script = r"""
$launch = 'C:\ProgramData\TxSniper\replace-r85-launch.txt'
if (Test-Path -LiteralPath $launch) { Remove-Item -LiteralPath $launch -Force }
$cmd = 'C:\Windows\System32\cmd.exe /c C:\ProgramData\TxSniper\replace-r85.cmd'
try {
  $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
  Write-Output ('PROCESS_ID ' + $r.ProcessId + ' RETURN ' + $r.ReturnValue)
} catch {
  Write-Output ('CIM_ERROR ' + $_.Exception.Message)
  $r2 = ([wmiclass]'Win32_Process').Create($cmd)
  Write-Output ('PROCESS_ID ' + $r2.ProcessId + ' RETURN ' + $r2.ReturnValue)
}
"""
sys.stdout.write(base64.b64encode(script.encode("utf-16le")).decode("ascii"))
PY
)"

ssh_opts=(
    -o PreferredAuthentications=password
    -o PubkeyAuthentication=no
    -o StrictHostKeyChecking=yes
    -o ConnectTimeout=8
    -o ConnectionAttempts=1
)
ssh_try() {
    timeout 25 sshpass -f "$PASSFILE" ssh "${ssh_opts[@]}" "$WIN_HOST" "$@"
}
final_verdict='VERDICT (dll_replaced_dispatch_off|already_replaced|copy_failed_quantower_restarted|refused_dispatch_not_off|candidate_missing|production_missing|candidate_hash_changed|production_hash_changed|script_error)'

{
    echo "RUN $RUN_ID"
    ready=0
    for attempt in 1 2 3 4 5 6; do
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
        exit 0
    fi
    echo "POWERSHELL_COPY"
    if ! timeout 30 sshpass -f "$PASSFILE" scp "${ssh_opts[@]}" "$PS1" "$WIN_HOST:C:/ProgramData/TxSniper/replace-r85.ps1"; then
        echo "VERDICT copy_failed"
        exit 0
    fi
    if ! timeout 30 sshpass -f "$PASSFILE" scp "${ssh_opts[@]}" "$CMD" "$WIN_HOST:C:/ProgramData/TxSniper/replace-r85.cmd"; then
        echo "VERDICT copy_failed"
        exit 0
    fi
    if ssh_try "findstr /C:$RUN_ID C:\\ProgramData\\TxSniper\\replace-r85.ps1" | tr -d '\r' | grep -q "$RUN_ID"; then
        echo "PS1_PRESENT $RUN_ID"
    else
        echo "VERDICT ps1_missing"
        exit 0
    fi
    echo "TASK_CREATE"
    ssh_try "powershell -NoProfile -NonInteractive -EncodedCommand $ENC" || true
    echo "TASK_STARTED $RUN_ID"
    found=0
    for attempt in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18; do
        sleep 5
        poll="$(ssh_try 'cmd /c type C:\ProgramData\TxSniper\adaptive20-replace.txt' 2>/dev/null || true)"
        clean="$(printf '%s\n' "$poll" | tr -d '\r')"
        if printf '%s\n' "$clean" | grep -q "RUN $RUN_ID" && printf '%s\n' "$clean" | grep -Eq "$final_verdict"; then
            printf '%s\n' "$clean"
            found=1
            break
        fi
        echo "RESULT_WAIT $attempt"
        if [[ "$attempt" == "2" || "$attempt" == "6" || "$attempt" == "12" ]]; then
            echo "LAUNCH_LOG"
            ssh_try 'cmd /c type C:\ProgramData\TxSniper\replace-r85-launch.txt' 2>/dev/null || true
        fi
    done
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q 'VERDICT ssh_not_ready' "$RECEIPT"; then
    echo "result: Windows SSH is not answering. The DLL was not copied. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT copy_failed' "$RECEIPT"; then
    echo "result: the copy program was not placed on Windows. The DLL was not copied. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT ps1_missing' "$RECEIPT"; then
    echo "result: the copy program on Windows does not contain this run. The DLL was not copied. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT dll_replaced_dispatch_off' "$RECEIPT"; then
    echo "result: the corrected R85 DLL replaced the Nov 26 file. Dispatch is still off. Quantower was not started by this script. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT already_replaced' "$RECEIPT"; then
    echo "result: the corrected R85 file is already in place. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT copy_failed_quantower_restarted' "$RECEIPT"; then
    echo "result: Quantower kept restarting and the DLL was not copied. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT refused_dispatch_not_off' "$RECEIPT"; then
    echo "result: order dispatch is not off, so the DLL was not copied. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT script_error' "$RECEIPT"; then
    echo "result: the copy program reported an error before the DLL was copied. No order was sent."
    exit 0
fi
echo "result: the copy program did not report this run. The DLL was not copied. No order was sent."
exit 0
