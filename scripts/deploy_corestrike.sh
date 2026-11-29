#!/usr/bin/env bash
# TxSniper CoreStrike installer.
# Ubuntu is the controller: checksums, acceptance tests, notifications contract,
# and the consolidated receipt. Windows PowerShell (embedded below and copied
# over SSH) is the only component that touches the DLL, the recorder, or the
# Quantower process. Nothing reads or writes a WSL drive mapping.
set -Eeuo pipefail
IFS=$'\n\t'
exec 3>&1 4>&2

# ==============================================================================
# CONFIGURATION
# ==============================================================================
CANDIDATE_DLL="${CANDIDATE_DLL:-}"
RELEASE_MANIFEST="${RELEASE_MANIFEST:-}"
WIN_HOST="${WIN_HOST:-Administrator@192.168.1.40}"
WIN_PROD_DLL="${WIN_PROD_DLL:-C:/Quantower/Settings/Scripts/Strategies/TxSniperCoreStrike/TxSniperCoreStrike.dll}"
WIN_BACKUP_DIR="${WIN_BACKUP_DIR:-C:/ProgramData/TxSniper/Backups/CoreStrike}"
WIN_STAGE_DIR="${WIN_STAGE_DIR:-C:/ProgramData/TxSniper/Staging/CoreStrike}"
WIN_HEARTBEAT="${WIN_HEARTBEAT:-C:/ProgramData/TxSniper/CoreStrike/v51_heartbeat.json}"
WIN_STOP_FILE="${WIN_STOP_FILE:-C:/ProgramData/TxSniper/CoreStrike/control/strategy.stop}"
WIN_RAW_TAPE_DIR="${WIN_RAW_TAPE_DIR:-C:/ProgramData/TxSniper/CoreStrike/V52_LR2_RawTape/MESZ26}"
WIN_ARCHIVE_DIR="${WIN_ARCHIVE_DIR:-C:/ProgramData/TxSniper/CoreStrike/V52_LR2_LiveSessionArchive/MESZ26}"
WIN_RECOVERY_REPORT="${WIN_RECOVERY_REPORT:-C:/ProgramData/TxSniper/CoreStrike/recovery_report.json}"
WIN_RECORDER_STATUS="${WIN_RECORDER_STATUS:-C:/ProgramData/TxSniper/CoreStrike/recorder_status.json}"
WIN_ACCT_SNAPSHOT="${WIN_ACCT_SNAPSHOT:-C:/ProgramData/TxSniper/MFFAccountR2/account_snapshot.json}"
WIN_PROTECTIVE_STOP="${WIN_PROTECTIVE_STOP:-C:/ProgramData/TxSniper/CoreStrike/test/protective_stop_lifecycle.json}"
WIN_SIZING="${WIN_SIZING:-C:/ProgramData/TxSniper/CoreStrike/test/sizing_simulation.json}"
WIN_EXTENDED_HOURS="${WIN_EXTENDED_HOURS:-C:/ProgramData/TxSniper/CoreStrike/extended_hours_callbacks.json}"
WIN_PNL="${WIN_PNL:-C:/ProgramData/TxSniper/CoreStrike/test/pnl_reconciliation.json}"
WIN_APNS="${WIN_APNS:-C:/ProgramData/TxSniper/CoreStrike/notifications/apns_receipts.json}"
WIN_PAPER="${WIN_PAPER:-C:/ProgramData/TxSniper/CoreStrike/test/paper_roundtrip.json}"
WIN_QUANTOWER_EXE="${WIN_QUANTOWER_EXE:-C:/Quantower/Quantower.exe}"
UBUNTU_RECEIPT_DIR="${UBUNTU_RECEIPT_DIR:-/var/log/txsniper/receipts}"
ALLOW_UNVERIFIED_LIVE="${ALLOW_UNVERIFIED_LIVE:-0}"
MAX_ACCT_SNAPSHOT_AGE_SEC="${MAX_ACCT_SNAPSHOT_AGE_SEC:-300}"
HEARTBEAT_FRESH_SEC="${HEARTBEAT_FRESH_SEC:-15}"
SETTLE_SECONDS="${SETTLE_SECONDS:-10}"

# Recorder artifacts the Windows agent reads. Missing files fail closed unless
# --allow-unverified-live is set. A file that is present but wrong always fails.
#   tape dir/*.jsonl                 {"seq","channel":"L1"|"L2","ts","minute"}
#   archive dir/minutes.json         ["YYYY-MM-DDTHH:MM", ...]
#   recovery_report.json             {"restored_minutes":[...]}
#   recorder_status.json             {"write_failures": <int>}
#   account_snapshot.json            {"source":"broker","timestamp_utc","broker_timestamp_utc"}
#   protective_stop_lifecycle.json   {"environment":"test"|"paper","transitions":[...]}
#   sizing_simulation.json           equity, risk_fraction, stop_distance, tick_value, quantity
#                                    quantity = floor(equity * risk_fraction / (stop_distance * tick_value))
#   extended_hours_callbacks.json    {"callbacks":[{"name":"OnExtendedSessionStart"|"OnExtendedSessionEnd","timestamp_utc"}]}
#   pnl_reconciliation.json          {"fills":[{"realized_pnl","commission"}], "reported_realized_pnl", "reported_commission"}
#   apns_receipts.json               {"receipts":[{"transport":"apns","status":"delivered","apns_id","timestamp_utc"}]}
#   paper_roundtrip.json             {"environment":"paper","events":["submitted","acknowledged","filled","flat"],"completed_utc"}
# The heartbeat is NOT a checksum source. It has no loaded_assembly_sha256.

usage() {
    cat >&2 <<EOF
Usage: $0 --candidate <dll> --manifest <manifest.json> [--win-host user@host] [--allow-unverified-live]

Ubuntu controller for the Quantower host. Exit 0 only after every required
acceptance gate passes and the receipt is re-read from disk. Exit 1 rolls
back. Exit 2 is a usage error and does not touch Windows.

--allow-unverified-live turns ABSENT live evidence into UNVERIFIED. It does
not accept a bad checksum, a hash mismatch, a lock that is not Quantower's,
a heartbeat that did not advance, or any artifact that contradicts itself.
EOF
}

# ==============================================================================
# STATE
# ==============================================================================
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
STAGING_DIR="$(mktemp -d "/tmp/txsniper_deploy_${RUN_ID}_XXXXXX")"
LEDGER_FILE="${STAGING_DIR}/gates.tsv"
: > "${LEDGER_FILE}"
WIN_RUN_STAGE="${WIN_STAGE_DIR}/${RUN_ID}"
WIN_PS1="${WIN_RUN_STAGE}/windows_agent.ps1"
WIN_CONFIG="${WIN_RUN_STAGE}/agent_config.json"
WIN_STAGED_DLL="${WIN_RUN_STAGE}/TxSniperCoreStrike.dll"

DEPLOYMENT_DIRTY=0
QUANTOWER_STOPPED=0
VERIFIED_BACKUP_WIN=""
PROD_HASH_BEFORE=""
EXPECTED_SHA256=""
EXPECTED_VERSION=""
PRE_HEARTBEAT_TS="NONE"
POST_HEARTBEAT_TS=""
PROCESS_START_UTC=""
RUNTIME_SHA256=""
PRE_STATE_JSON="${STAGING_DIR}/pre_state.json"
EVIDENCE_JSON="${STAGING_DIR}/evidence.json"
CURRENT_GATE="Initialization"
FAILURE_DETAIL=""
UNVERIFIED_COUNT=0
FINAL_EXIT=1
RECEIPT_PATH=""

# ==============================================================================
# REPORTING
# ==============================================================================
record_gate() {
    local status="$1" gate="$2" details="$3" ts
    case "${status}" in
        PASS|FAIL|UNVERIFIED|ROLLBACK) ;;
        *) status="FAIL"; details="invalid gate status: ${1} ${details}" ;;
    esac
    ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    printf '%s\t%s\t%s\t%s\n' "${ts}" "${status}" "${gate}" "${details}" >> "${LEDGER_FILE}"
    case "${status}" in
        PASS)       printf '\033[0;32m[PASS]\033[0m       %-42s : %s\n' "${gate}" "${details}" ;;
        FAIL)       printf '\033[0;31m[FAIL]\033[0m       %-42s : %s\n' "${gate}" "${details}" ;;
        UNVERIFIED) printf '\033[0;33m[UNVERIFIED]\033[0m %-42s : %s\n' "${gate}" "${details}" ;;
        ROLLBACK)   printf '\033[0;35m[ROLLBACK]\033[0m   %-42s : %s\n' "${gate}" "${details}" ;;
    esac
    [[ "${status}" == "UNVERIFIED" ]] && UNVERIFIED_COUNT=$((UNVERIFIED_COUNT + 1))
    return 0
}

fail_gate() {
    FAILURE_DETAIL="$*"
    return 1
}

line_n() {
    python3 -c 'import sys; lines=sys.stdin.read().replace("\r","").splitlines(); i=int(sys.argv[1]); print(lines[i] if 0 <= i < len(lines) else "")' "$2" <<<"$1"
}

write_consolidated_report() {
    local outcome="$1" reason="${2:-}"
    RECEIPT_PATH="${UBUNTU_RECEIPT_DIR}/deployment_receipt_${RUN_ID}_${outcome}.json"
    TX_LEDGER="${LEDGER_FILE}" TX_RECEIPT="${RECEIPT_PATH}" TX_RUN_ID="${RUN_ID}" \
    TX_OUTCOME="${outcome}" TX_REASON="${reason}" TX_PROD="${WIN_PROD_DLL}" \
    TX_BACKUP="${VERIFIED_BACKUP_WIN}" TX_SHA="${EXPECTED_SHA256}" TX_VERSION="${EXPECTED_VERSION}" \
    TX_UNVERIFIED="${UNVERIFIED_COUNT}" TX_PRE_HB="${PRE_HEARTBEAT_TS}" TX_POST_HB="${POST_HEARTBEAT_TS}" \
    TX_METHOD="restart_manager_lock_plus_file_sha256" \
    python3 - <<'PY'
import json, os
env = os.environ
gates = []
with open(env["TX_LEDGER"], encoding="utf-8") as handle:
    for line in handle:
        parts = line.rstrip("\n").split("\t")
        if len(parts) == 4:
            gates.append({"timestamp_utc": parts[0], "status": parts[1], "gate": parts[2], "details": parts[3]})
payload = {
    "run_id": env["TX_RUN_ID"],
    "final_outcome": env["TX_OUTCOME"],
    "failure_reason": env["TX_REASON"],
    "production_dll": env["TX_PROD"],
    "verified_backup": env["TX_BACKUP"],
    "expected_sha256": env["TX_SHA"],
    "expected_version": env["TX_VERSION"],
    "pre_heartbeat_utc": env["TX_PRE_HB"],
    "post_heartbeat_utc": env["TX_POST_HB"],
    "runtime_checksum_method": env["TX_METHOD"],
    "loaded_assembly_sha256_from_heartbeat": False,
    "unverified_gate_count": int(env["TX_UNVERIFIED"]),
    "gates": gates,
}
with open(env["TX_RECEIPT"], "w", encoding="utf-8") as handle:
    json.dump(payload, handle, indent=2)
    handle.write("\n")
PY
}

verify_receipt_on_disk() {
    local outcome="$1"
    TX_RECEIPT="${RECEIPT_PATH}" TX_OUTCOME="${outcome}" TX_SHA="${EXPECTED_SHA256}" \
    TX_BACKUP="${VERIFIED_BACKUP_WIN}" TX_LEDGER="${LEDGER_FILE}" \
    python3 - <<'PY'
import json, os, sys
env = os.environ
with open(env["TX_RECEIPT"], encoding="utf-8") as handle:
    payload = json.load(handle)
errors = []
if payload.get("final_outcome") != env["TX_OUTCOME"]:
    errors.append("outcome mismatch")
if payload.get("expected_sha256") != env["TX_SHA"]:
    errors.append("sha mismatch")
if payload.get("verified_backup") != env["TX_BACKUP"]:
    errors.append("backup mismatch")
if payload.get("loaded_assembly_sha256_from_heartbeat") is not False:
    errors.append("receipt claims the heartbeat supplied the runtime checksum")
gates = payload.get("gates") or []
allowed = {"PASS", "FAIL", "UNVERIFIED", "ROLLBACK"}
if not gates:
    errors.append("receipt has no gates")
for gate in gates:
    if gate.get("status") not in allowed:
        errors.append("bad gate status")
ledger_gates = []
with open(env["TX_LEDGER"], encoding="utf-8") as handle:
    for line in handle:
        parts = line.rstrip("\n").split("\t")
        if len(parts) == 4:
            ledger_gates.append(parts[2])
if [g.get("gate") for g in gates] != ledger_gates:
    errors.append("receipt gates do not match the ledger")
if errors:
    sys.stderr.write("; ".join(errors) + "\n")
    sys.exit(1)
print(env["TX_RECEIPT"])
PY
}

# ==============================================================================
# WINDOWS AGENT
# The CLR cannot unload a strategy assembly. Reload is a recorder stop, a
# process restart, an exclusive-lock handoff, and a heartbeat that moves forward.
# File.Replace of a disposable copy is the only production write. The backup
# file is never that copy and is never deleted.
# ==============================================================================
write_windows_agent() {
    cat > "${STAGING_DIR}/windows_agent.ps1" <<'END_WINDOWS_AGENT'
param(
    [Parameter(Mandatory=$true)][string]$Action,
    [Parameter(Mandatory=$true)][string]$ConfigPath,
    [string]$Source = '',
    [string]$Destination = '',
    [string]$ExpectedSha = '',
    [string]$PreHeartbeat = ''
)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
$Config = Get-Content -LiteralPath $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json

function Get-Sha256([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { throw "missing file: $Path" }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Test-ExclusiveOpen([string]$Path) {
    try {
        $stream = [System.IO.File]::Open($Path, 'Open', 'ReadWrite', 'None')
        $stream.Dispose()
        return $true
    } catch { return $false }
}
function Initialize-RestartManager {
    if ('TxRm' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class TxRm {
  [StructLayout(LayoutKind.Sequential)]
  public struct FILETIME { public uint dwLowDateTime; public uint dwHighDateTime; }
  [StructLayout(LayoutKind.Sequential)]
  public struct RM_UNIQUE_PROCESS { public int dwProcessId; public FILETIME ProcessStartTime; }
  public const int AppName = 255;
  public const int SvcName = 63;
  public enum RM_APP_TYPE { RmUnknownApp=0, RmMainWindow=1, RmOtherWindow=2, RmService=3, RmExplorer=4, RmConsole=5, RmCritical=1000 }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct RM_PROCESS_INFO {
    public RM_UNIQUE_PROCESS Process;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=AppName+1)] public string strAppName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=SvcName+1)] public string strServiceShortName;
    public RM_APP_TYPE ApplicationType;
    public uint AppStatus;
    public uint TSSessionId;
    [MarshalAs(UnmanagedType.Bool)] public bool bRestartable;
  }
  [DllImport("rstrtmgr.dll", CharSet=CharSet.Unicode)]
  public static extern int RmStartSession(out uint pSessionHandle, int dwSessionFlags, StringBuilder strSessionKey);
  [DllImport("rstrtmgr.dll")]
  public static extern int RmEndSession(uint pSessionHandle);
  [DllImport("rstrtmgr.dll", CharSet=CharSet.Unicode)]
  public static extern int RmRegisterResources(uint pSessionHandle, uint nFiles, string[] rgsFilenames, uint nApplications, IntPtr rgApplications, uint nServices, string[] rgsServiceNames);
  [DllImport("rstrtmgr.dll")]
  public static extern int RmGetList(uint dwSessionHandle, out uint pnProcInfoNeeded, ref uint pnProcInfo, [In, Out] RM_PROCESS_INFO[] rgAffectedApps, ref uint lpdwRebootReasons);
}
'@
}
function Get-LockingPids([string]$Path) {
    Initialize-RestartManager
    $session = [uint32]0
    $key = New-Object System.Text.StringBuilder 64
    $rc = [TxRm]::RmStartSession([ref]$session, 0, $key)
    if ($rc -ne 0) { throw "RmStartSession failed: $rc" }
    try {
        $rc = [TxRm]::RmRegisterResources($session, 1, @($Path), 0, [IntPtr]::Zero, 0, $null)
        if ($rc -ne 0) { throw "RmRegisterResources failed: $rc" }
        $needed = [uint32]0
        $count = [uint32]64
        $reasons = [uint32]0
        $info = New-Object TxRm+RM_PROCESS_INFO[] 64
        $rc = [TxRm]::RmGetList($session, [ref]$needed, [ref]$count, $info, [ref]$reasons)
        if ($rc -ne 0) { throw "RmGetList failed: $rc" }
        $pids = @()
        for ($i = 0; $i -lt [int]$count; $i++) { $pids += [int]$info[$i].Process.dwProcessId }
        return $pids
    } finally { [void][TxRm]::RmEndSession($session) }
}
function Assert-QuantowerOwnsDll([string]$Path, [bool]$ShouldOwn) {
    $lockers = @(Get-LockingPids $Path)
    $qt = @(Get-Process -Name 'Quantower' -ErrorAction SilentlyContinue | ForEach-Object { [int]$_.Id })
    $owned = $false
    foreach ($id in $lockers) { if ($qt -contains [int]$id) { $owned = $true } }
    if ($ShouldOwn -and -not $owned) { throw "Quantower does not hold $Path (lockers=$($lockers -join ','))" }
    if (-not $ShouldOwn -and $owned) { throw "Quantower still holds $Path" }
}
function Read-JsonFile([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    return (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json)
}
function Get-TapeEvents {
    $dir = [string]$Config.tape_dir
    if (-not (Test-Path -LiteralPath $dir)) { return ,@() }
    $all = New-Object System.Collections.Generic.List[object]
    Get-ChildItem -LiteralPath $dir -Filter *.jsonl -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
        foreach ($line in [System.IO.File]::ReadLines($_.FullName)) {
            if (-not [string]::IsNullOrWhiteSpace($line)) { $all.Add(($line | ConvertFrom-Json)) | Out-Null }
        }
    }
    if ($all.Count -gt 5000) { return $all.GetRange($all.Count - 5000, 5000) }
    return $all
}
function Get-TapeMinutes {
    $minutes = New-Object System.Collections.Generic.List[string]
    foreach ($event in (Get-TapeEvents)) {
        if ($event.minute -and -not $minutes.Contains([string]$event.minute)) { $minutes.Add([string]$event.minute) }
    }
    return $minutes
}
function Invoke-AtomicReplace([string]$From, [string]$To, [string]$Expect) {
    if ($From -eq $To) { throw 'refusing to replace a file with itself' }
    if (-not (Test-Path -LiteralPath $From)) { throw "replace source missing: $From" }
    $destDir = Split-Path -Parent $To
    if (-not (Test-Path -LiteralPath $destDir)) { throw "destination directory missing: $destDir" }
    $before = Get-Sha256 $From
    if ($Expect -and ($before -ne $Expect.ToLowerInvariant())) { throw "source is not the expected release" }
    $tmp = Join-Path $destDir ('.{0}.{1}.tmp' -f (Split-Path -Leaf $To), [guid]::NewGuid().ToString('N'))
    Copy-Item -LiteralPath $From -Destination $tmp -Force
    try {
        if ((Get-Sha256 $tmp) -ne $before) { throw 'disposable copy hash mismatch' }
        if (Test-Path -LiteralPath $To) {
            [System.IO.File]::Replace($tmp, $To, $null, $true)
        } else {
            [System.IO.File]::Move($tmp, $To)
        }
    } finally {
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
    }
    if ((Get-Sha256 $From) -ne $before) { throw 'source was consumed; the backup must stay on disk' }
    $destHash = Get-Sha256 $To
    if ($destHash -ne $before) { throw 'destination hash does not match the preserved source' }
    Write-Output 'REPLACED'
    Write-Output $destHash
}
function Wait-AdvancingHeartbeat([string]$Previous) {
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {
        if (Test-Path -LiteralPath $Config.heartbeat) {
            try {
                $raw = Get-Content -LiteralPath $Config.heartbeat -Raw -Encoding UTF8
                $hb = $raw | ConvertFrom-Json
                $ts = [DateTimeOffset]::Parse([string]$hb.timestamp_utc)
                $fresh = (([DateTimeOffset]::UtcNow) - $ts).TotalSeconds -le 15 -and (([DateTimeOffset]::UtcNow) - $ts).TotalSeconds -ge -5
                $moved = ($Previous -eq '' -or $Previous -eq 'NONE' -or $ts -gt [DateTimeOffset]::Parse($Previous))
                if ($fresh -and $moved) { return [string]$hb.timestamp_utc }
            } catch {}
        }
        Start-Sleep -Seconds 1
    }
    throw 'heartbeat did not advance within 60s'
}
function Prove-RuntimeLoad([string]$Expect, [string]$Previous) {
    $sha = Get-Sha256 $Config.prod_dll
    if ($Expect -and ($sha -ne $Expect.ToLowerInvariant())) { throw "locked file sha $sha != $Expect" }
    if (Test-ExclusiveOpen $Config.prod_dll) { throw 'production DLL is not locked by a running recorder' }
    Assert-QuantowerOwnsDll $Config.prod_dll $true
    $hb = Wait-AdvancingHeartbeat $Previous
    $proc = Get-Process -Name 'Quantower' | Select-Object -First 1
    Write-Output 'LOCKED'
    Write-Output $sha
    Write-Output $hb
    Write-Output $proc.StartTime.ToUniversalTime().ToString('o')
    Write-Output 'Quantower'
}

switch ($Action) {
    'Hash' { Write-Output (Get-Sha256 $Source) }
    'Backup' {
        $dir = Split-Path -Parent $Destination
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        if (Test-Path -LiteralPath $Destination) { throw "backup already exists: $Destination" }
        Copy-Item -LiteralPath $Config.prod_dll -Destination $Destination
        $prod = Get-Sha256 $Config.prod_dll
        $copy = Get-Sha256 $Destination
        if ($prod -ne $copy) { throw 'backup does not match production' }
        Write-Output 'BACKED_UP'
        Write-Output $copy
    }
    'Snapshot' {
        $hb = Read-JsonFile ([string]$Config.heartbeat)
        $status = Read-JsonFile ([string]$Config.recorder_status)
        $wf = $null
        if ($null -ne $status -and $null -ne $status.write_failures) { $wf = [int]$status.write_failures }
        $ts = 'NONE'
        if ($null -ne $hb -and $hb.timestamp_utc) { $ts = [string]$hb.timestamp_utc }
        [ordered]@{
            heartbeat_timestamp = $ts
            write_failures = $wf
            tape_minutes = @(Get-TapeMinutes)
        } | ConvertTo-Json -Compress -Depth 5
    }
    'StopUnlock' {
        $stopDir = Split-Path -Parent ([string]$Config.stop_file)
        New-Item -ItemType Directory -Force -Path $stopDir | Out-Null
        Set-Content -LiteralPath ([string]$Config.stop_file) -Value ((Get-Date).ToUniversalTime().ToString('o')) -Encoding ascii
        $procs = Get-Process -Name 'Quantower' -ErrorAction SilentlyContinue
        if ($procs) {
            foreach ($p in $procs) { [void]$p.CloseMainWindow() }
            $deadline = (Get-Date).AddSeconds(20)
            while ((Get-Process -Name 'Quantower' -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) {
                Start-Sleep -Milliseconds 500
            }
            $remaining = Get-Process -Name 'Quantower' -ErrorAction SilentlyContinue
            if ($remaining) { $remaining | Stop-Process -Force; Start-Sleep -Seconds 2 }
        }
        if (-not (Test-ExclusiveOpen ([string]$Config.prod_dll))) { throw 'DLL still locked after strategy stop' }
        Assert-QuantowerOwnsDll ([string]$Config.prod_dll) $false
        $hb = Read-JsonFile ([string]$Config.heartbeat)
        $ts = 'NONE'
        if ($null -ne $hb -and $hb.timestamp_utc) { $ts = [string]$hb.timestamp_utc }
        Write-Output 'UNLOCKED'
        Write-Output $ts
    }
    'Replace' { Invoke-AtomicReplace $Source $Destination $ExpectedSha }
    'RemoveStop' {
        if (Test-Path -LiteralPath ([string]$Config.stop_file)) {
            Remove-Item -LiteralPath ([string]$Config.stop_file) -Force
        }
        Write-Output 'STOP_CLEARED'
    }
    'StartLock' {
        if (-not (Get-Process -Name 'Quantower' -ErrorAction SilentlyContinue)) {
            if (-not (Test-Path -LiteralPath ([string]$Config.quantower_exe))) { throw 'Quantower.exe missing' }
            Start-Process -FilePath ([string]$Config.quantower_exe) -WorkingDirectory (Split-Path -Parent ([string]$Config.quantower_exe))
        }
        Prove-RuntimeLoad $ExpectedSha $PreHeartbeat
    }
    'ProveLock' { Prove-RuntimeLoad $ExpectedSha $PreHeartbeat }
    'Collect' {
        function Present([string]$Path) { return [bool](Test-Path -LiteralPath $Path) }
        $archiveMinutes = $null
        $archiveFile = Join-Path ([string]$Config.archive_dir) 'minutes.json'
        if (Present $archiveFile) { $archiveMinutes = @(Read-JsonFile $archiveFile) }
        [ordered]@{
            present = [ordered]@{
                heartbeat = (Present ([string]$Config.heartbeat))
                tape = (Present ([string]$Config.tape_dir))
                archive = (Present $archiveFile)
                recovery = (Present ([string]$Config.recovery_report))
                recorder = (Present ([string]$Config.recorder_status))
                account = (Present ([string]$Config.account_snapshot))
                protective_stop = (Present ([string]$Config.protective_stop))
                sizing = (Present ([string]$Config.sizing))
                extended_hours = (Present ([string]$Config.extended_hours))
                pnl = (Present ([string]$Config.pnl))
                apns = (Present ([string]$Config.apns))
                paper = (Present ([string]$Config.paper))
            }
            heartbeat = (Read-JsonFile ([string]$Config.heartbeat))
            tape_events = @(Get-TapeEvents)
            archive_minutes = $archiveMinutes
            recovery = (Read-JsonFile ([string]$Config.recovery_report))
            write_failures = $(if (Present ([string]$Config.recorder_status)) { [int](Read-JsonFile ([string]$Config.recorder_status)).write_failures } else { $null })
            account = (Read-JsonFile ([string]$Config.account_snapshot))
            protective_stop = (Read-JsonFile ([string]$Config.protective_stop))
            sizing = (Read-JsonFile ([string]$Config.sizing))
            extended_hours = (Read-JsonFile ([string]$Config.extended_hours))
            pnl = (Read-JsonFile ([string]$Config.pnl))
            apns = (Read-JsonFile ([string]$Config.apns))
            paper_trade = (Read-JsonFile ([string]$Config.paper))
        } | ConvertTo-Json -Compress -Depth 8
    }
    'CleanupStage' {
        if (Test-Path -LiteralPath ([string]$Config.stage_run)) {
            Remove-Item -LiteralPath ([string]$Config.stage_run) -Recurse -Force
        }
        Write-Output 'STAGE_CLEARED'
    }
    default { throw "unknown action: $Action" }
}
END_WINDOWS_AGENT
}

write_agent_config() {
    TX_CFG_OUT="${STAGING_DIR}/agent_config.json" \
    TX_RUN_ID="${RUN_ID}" TX_PROD="${WIN_PROD_DLL}" TX_BACKUP_DIR="${WIN_BACKUP_DIR}" \
    TX_STAGE="${WIN_RUN_STAGE}" TX_EXE="${WIN_QUANTOWER_EXE}" TX_HB="${WIN_HEARTBEAT}" \
    TX_STOP="${WIN_STOP_FILE}" TX_TAPE="${WIN_RAW_TAPE_DIR}" TX_ARCHIVE="${WIN_ARCHIVE_DIR}" \
    TX_RECOVERY="${WIN_RECOVERY_REPORT}" TX_RECORDER="${WIN_RECORDER_STATUS}" \
    TX_ACCOUNT="${WIN_ACCT_SNAPSHOT}" TX_PSTOP="${WIN_PROTECTIVE_STOP}" TX_SIZING="${WIN_SIZING}" \
    TX_EXT="${WIN_EXTENDED_HOURS}" TX_PNL="${WIN_PNL}" TX_APNS="${WIN_APNS}" TX_PAPER="${WIN_PAPER}" \
    python3 - <<'PY'
import json, os
env = os.environ
payload = {
    "run_id": env["TX_RUN_ID"], "prod_dll": env["TX_PROD"], "backup_dir": env["TX_BACKUP_DIR"],
    "stage_run": env["TX_STAGE"], "quantower_exe": env["TX_EXE"], "heartbeat": env["TX_HB"],
    "stop_file": env["TX_STOP"], "tape_dir": env["TX_TAPE"], "archive_dir": env["TX_ARCHIVE"],
    "recovery_report": env["TX_RECOVERY"], "recorder_status": env["TX_RECORDER"],
    "account_snapshot": env["TX_ACCOUNT"], "protective_stop": env["TX_PSTOP"],
    "sizing": env["TX_SIZING"], "extended_hours": env["TX_EXT"], "pnl": env["TX_PNL"],
    "apns": env["TX_APNS"], "paper": env["TX_PAPER"],
}
with open(env["TX_CFG_OUT"], "w", encoding="utf-8") as handle:
    json.dump(payload, handle)
PY
}

# ==============================================================================
# SSH
# ==============================================================================
win_mkdir_stage() {
    local encoded
    encoded="$(printf '%s' "New-Item -ItemType Directory -Force -Path '${WIN_RUN_STAGE}' | Out-Null" | iconv -f UTF-8 -t UTF-16LE | base64 -w 0)" || return 1
    ssh -o BatchMode=yes -o ConnectTimeout=10 "${WIN_HOST}" \
        "powershell.exe -NoProfile -NonInteractive -EncodedCommand ${encoded}" </dev/null >/dev/null || return 1
}

win_ps() {
    local action="$1"
    shift
    local remote="powershell.exe -NoProfile -NonInteractive -File ${WIN_PS1} -Action ${action} -Config ${WIN_CONFIG}"
    local arg
    for arg in "$@"; do
        remote+=" ${arg}"
    done
    local out
    out="$(ssh -o BatchMode=yes -o ConnectTimeout=20 "${WIN_HOST}" "${remote}" </dev/null)" || return 1
    printf '%s\n' "${out}" | tr -d '\r'
}

install_windows_agent() {
    write_windows_agent
    write_agent_config
    win_mkdir_stage || return 1
    scp -o BatchMode=yes -o ConnectTimeout=20 \
        "${STAGING_DIR}/windows_agent.ps1" "${WIN_HOST}:${WIN_PS1}" >/dev/null || return 1
    scp -o BatchMode=yes -o ConnectTimeout=20 \
        "${STAGING_DIR}/agent_config.json" "${WIN_HOST}:${WIN_CONFIG}" >/dev/null || return 1
}

# ==============================================================================
# ACCEPTANCE
# Ubuntu owns the pass/fail decision. Windows only supplies the evidence bundle.
# ==============================================================================
run_acceptance_suite() {
    local results="${STAGING_DIR}/acceptance.tsv" rc=0
    if TX_EVIDENCE="${EVIDENCE_JSON}" TX_PRE="${PRE_STATE_JSON}" TX_SHA="${EXPECTED_SHA256}" \
        TX_VERSION="${EXPECTED_VERSION}" TX_ALLOW="${ALLOW_UNVERIFIED_LIVE}" \
        TX_PROCESS_START="${PROCESS_START_UTC}" TX_MAX_AGE="${MAX_ACCT_SNAPSHOT_AGE_SEC}" \
        python3 - > "${results}" <<'END_ACCEPTANCE_PY'
import json, os, sys
from datetime import datetime, timezone
from decimal import Decimal, ROUND_FLOOR

env = os.environ
with open(env["TX_EVIDENCE"], encoding="utf-8") as handle:
    evidence = json.load(handle)
with open(env["TX_PRE"], encoding="utf-8") as handle:
    pre = json.load(handle)
expected_sha = env["TX_SHA"]
expected_version = env["TX_VERSION"]
allow = env["TX_ALLOW"] == "1"
process_start = env["TX_PROCESS_START"]
max_age = int(env["TX_MAX_AGE"])
rows = []

def emit(status, gate, detail):
    rows.append((status, gate, detail.replace("\t", " ").replace("\n", " ")))

def absent(gate, detail):
    emit("UNVERIFIED" if allow else "FAIL", gate, detail if allow else detail + "; required acceptance evidence is missing")

def parse_ts(value):
    if value is None or value == "" or value == "NONE":
        return None
    text = str(value).replace("Z", "+00:00")
    parsed = datetime.fromisoformat(text)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)

def present(name):
    return bool((evidence.get("present") or {}).get(name))

start = parse_ts(process_start)
now = datetime.now(timezone.utc)

def check_identity():
    gate = "9b. Heartbeat Release Identity"
    if not present("heartbeat"):
        absent(gate, "heartbeat file missing")
        return
    hb = evidence.get("heartbeat") or {}
    if "loaded_assembly_sha256" in hb and str(hb.get("loaded_assembly_sha256") or "").lower() != expected_sha:
        emit("FAIL", gate, "heartbeat loaded_assembly_sha256 disagrees with the locked file")
        return
    if "release_version" in hb and str(hb.get("release_version")) != expected_version:
        emit("FAIL", gate, "heartbeat release_version=%s expected %s" % (hb.get("release_version"), expected_version))
        return
    emit("PASS", gate, "identity taken from the locked file; heartbeat has no loaded_assembly_sha256 requirement")

def check_l1_l2():
    gate = "10. L1/L2 Sequence Continuity"
    if not present("tape"):
        absent(gate, "raw tape directory missing")
        return
    events = evidence.get("tape_events") or []
    chosen = []
    for event in events:
        ts = parse_ts(event.get("ts"))
        if start is not None and (ts is None or ts < start):
            continue
        chosen.append(event)
    groups = {"L1": [], "L2": []}
    for event in chosen:
        channel = event.get("channel")
        if channel not in groups:
            emit("FAIL", gate, "event channel is not L1 or L2")
            return
        groups[channel].append(event.get("seq"))
    if not groups["L1"] or not groups["L2"]:
        absent(gate, "no post-reload L1 and L2 events")
        return
    for channel, seqs in groups.items():
        for prev, nxt in zip(seqs, seqs[1:]):
            if nxt != prev + 1:
                emit("FAIL", gate, "%s sequence broke from %s to %s" % (channel, prev, nxt))
                return
    emit("PASS", gate, "L1 %d events and L2 %d events are contiguous after reload" % (len(groups["L1"]), len(groups["L2"])))

def check_minutes():
    gate = "11. Missing Minute Recovery"
    if not present("archive") or not present("recovery"):
        absent(gate, "archive minutes or recovery report missing")
        return
    before = set(pre.get("tape_minutes") or [])
    archive = evidence.get("archive_minutes") or []
    restored = set((evidence.get("recovery") or {}).get("restored_minutes") or [])
    after = set()
    for event in evidence.get("tape_events") or []:
        ts = parse_ts(event.get("ts"))
        if start is not None and (ts is None or ts < start):
            continue
        if event.get("minute"):
            after.add(event["minute"])
    missing = [minute for minute in archive if minute not in before]
    for minute in missing:
        if minute not in restored or minute not in after:
            emit("FAIL", gate, "archived minute %s was not recovered into the post-reload tape" % minute)
            return
    emit("PASS", gate, "%d archived minute(s) missing before reload were recovered" % len(missing))

def check_write_failures():
    gate = "12. Recorder Write Failures"
    if not present("recorder") or pre.get("write_failures") is None or evidence.get("write_failures") is None:
        absent(gate, "recorder_status.json missing before or after reload")
        return
    before = int(pre["write_failures"])
    after = int(evidence["write_failures"])
    if after > before:
        emit("FAIL", gate, "write_failures increased from %d to %d during capture" % (before, after))
        return
    emit("PASS", gate, "write_failures %d did not increase (baseline %d)" % (after, before))

def check_account():
    gate = "13. Broker Account Freshness"
    if not present("account"):
        absent(gate, "account snapshot missing")
        return
    account = evidence.get("account") or {}
    if str(account.get("source") or "").lower() != "broker":
        emit("FAIL", gate, "account source is %s, not broker" % account.get("source"))
        return
    stamps = [parse_ts(account.get("timestamp_utc")), parse_ts(account.get("broker_timestamp_utc"))]
    if any(item is None for item in stamps):
        emit("FAIL", gate, "account snapshot is missing broker timestamps")
        return
    for item in stamps:
        age = (now - item).total_seconds()
        if age > max_age or age < -5:
            emit("FAIL", gate, "broker account timestamp is %.0fs old" % age)
            return
    emit("PASS", gate, "broker-originated account snapshot is fresh")

def check_protective_stop():
    gate = "14. Protective Stop Lifecycle"
    if not present("protective_stop"):
        absent(gate, "protective stop artifact missing")
        return
    body = evidence.get("protective_stop") or {}
    environment = str(body.get("environment") or "").lower()
    if environment not in {"test", "paper"}:
        emit("FAIL", gate, "protective stop environment is %s; refusing a live-account lifecycle" % (environment or "unset"))
        return
    transitions = body.get("transitions")
    allowed = (
        ["submitted", "acknowledged", "working", "cancelled"],
        ["submitted", "acknowledged", "working", "filled"],
    )
    if transitions not in allowed:
        emit("FAIL", gate, "protective stop transitions are not a complete test lifecycle")
        return
    emit("PASS", gate, "protective stop completed in %s: %s" % (environment, " -> ".join(transitions)))

def check_sizing():
    gate = "15. Dynamic Sizing Simulation"
    if not present("sizing"):
        absent(gate, "sizing simulation artifact missing")
        return
    body = evidence.get("sizing") or {}
    try:
        equity = Decimal(str(body["equity"]))
        risk = Decimal(str(body["risk_fraction"]))
        distance = Decimal(str(body["stop_distance"]))
        tick = Decimal(str(body["tick_value"]))
        quantity = Decimal(str(body["quantity"]))
    except KeyError as exc:
        emit("FAIL", gate, "sizing artifact missing %s" % exc)
        return
    if min(equity, risk, distance, tick) <= 0:
        emit("FAIL", gate, "sizing inputs must be positive")
        return
    expected = (equity * risk / (distance * tick)).to_integral_value(rounding=ROUND_FLOOR)
    if quantity != expected:
        emit("FAIL", gate, "quantity %s != simulated floor %s" % (quantity, expected))
        return
    emit("PASS", gate, "quantity %s matches floor(equity * risk / (stop_distance * tick_value))" % quantity)

def check_extended_hours():
    gate = "16. Extended Hours Callbacks"
    if not present("extended_hours"):
        absent(gate, "extended-hours callback artifact missing")
        return
    found = {}
    for callback in (evidence.get("extended_hours") or {}).get("callbacks") or []:
        found[callback.get("name")] = parse_ts(callback.get("timestamp_utc"))
    for name in ("OnExtendedSessionStart", "OnExtendedSessionEnd"):
        ts = found.get(name)
        if ts is None:
            emit("FAIL", gate, "missing or unparseable %s callback" % name)
            return
        if start is not None and ts < start:
            emit("FAIL", gate, "%s fired before the recorder reload" % name)
            return
    emit("PASS", gate, "OnExtendedSessionStart and OnExtendedSessionEnd ran after reload")

def check_pnl():
    gate = "17. Realized P&L and Commission"
    if not present("pnl"):
        absent(gate, "P&L reconciliation artifact missing")
        return
    body = evidence.get("pnl") or {}
    fills = body.get("fills") or []
    if not fills:
        emit("FAIL", gate, "P&L artifact has no fills to reconcile")
        return
    pnl = sum((Decimal(str(fill["realized_pnl"])) for fill in fills), Decimal("0"))
    commission = sum((Decimal(str(fill["commission"])) for fill in fills), Decimal("0"))
    reported_pnl = Decimal(str(body.get("reported_realized_pnl")))
    reported_commission = Decimal(str(body.get("reported_commission")))
    tolerance = Decimal("0.01")
    if abs(pnl - reported_pnl) > tolerance or abs(commission - reported_commission) > tolerance:
        emit("FAIL", gate, "reported pnl/commission does not match the fills")
        return
    emit("PASS", gate, "realized pnl %s and commission %s match the fills" % (pnl, commission))

def check_apns():
    gate = "18. iPhone Notification Receipts"
    if not present("apns"):
        absent(gate, "APNS receipt file missing")
        return
    banned = {"", "none", "local", "fake", "test", "stub"}
    good = 0
    for receipt in (evidence.get("apns") or {}).get("receipts") or []:
        transport = str(receipt.get("transport") or "").lower()
        status = str(receipt.get("status") or "").lower()
        apns_id = str(receipt.get("apns_id") or "").strip().lower()
        ts = parse_ts(receipt.get("timestamp_utc"))
        if transport != "apns" or status != "delivered" or apns_id in banned or len(apns_id) < 8 or ts is None:
            emit("FAIL", gate, "receipt is not a delivered APNS provider receipt")
            return
        if start is not None and ts < start:
            emit("FAIL", gate, "APNS receipt predates the recorder reload")
            return
        good += 1
    if good < 1:
        emit("FAIL", gate, "no delivered APNS receipt")
        return
    emit("PASS", gate, "%d delivered APNS receipt(s) with provider ids" % good)

def check_paper():
    gate = "19. Paper-Trading Round Trip"
    if not present("paper"):
        absent(gate, "paper round-trip artifact missing")
        return
    body = evidence.get("paper_trade") or {}
    if str(body.get("environment") or "").lower() != "paper":
        emit("FAIL", gate, "round trip environment is not paper")
        return
    if body.get("events") != ["submitted", "acknowledged", "filled", "flat"]:
        emit("FAIL", gate, "paper trade did not run submitted -> acknowledged -> filled -> flat")
        return
    completed = parse_ts(body.get("completed_utc"))
    if completed is None or (start is not None and completed < start):
        emit("FAIL", gate, "paper round trip did not complete after reload")
        return
    emit("PASS", gate, "paper round trip completed flat after reload")

check_identity()
check_l1_l2()
check_minutes()
check_write_failures()
check_account()
check_protective_stop()
check_sizing()
check_extended_hours()
check_pnl()
check_apns()
check_paper()
failed = False
for status, gate, detail in rows:
    sys.stdout.write("%s\t%s\t%s\n" % (status, gate, detail))
    if status == "FAIL":
        failed = True
sys.exit(1 if failed else 0)
END_ACCEPTANCE_PY
    then
        rc=0
    else
        rc=$?
    fi
    local status gate detail
    while IFS=$'\t' read -r status gate detail; do
        [[ -n "${status}" ]] || continue
        record_gate "${status}" "${gate}" "${detail}"
    done < "${results}"
    [[ "${rc}" -eq 0 ]] || fail_gate "production acceptance failed"
}

verify_native_reload() {
    local status sha owner
    status="$(line_n "${START_STATUS}" 0)"
    sha="$(line_n "${START_STATUS}" 1)"
    PROCESS_START_UTC="$(line_n "${START_STATUS}" 3)"
    owner="$(line_n "${START_STATUS}" 4)"
    [[ "${status}" == "LOCKED" ]] || fail_gate "recorder did not lock the production DLL after restart"
    [[ "${owner}" == "Quantower" ]] || fail_gate "DLL lock owner is ${owner}, not Quantower"
    [[ "${sha}" == "${EXPECTED_SHA256}" ]] || fail_gate "loaded file sha ${sha} != ${EXPECTED_SHA256}"
    RUNTIME_SHA256="${sha}"
    record_gate "PASS" "7. Native Recorder Reload" \
        "Quantower holds ${WIN_PROD_DLL} since ${PROCESS_START_UTC}; CLR reload is a process restart"
}

verify_advancing_heartbeat() {
    local post age_status
    post="$(line_n "${START_STATUS}" 2)"
    POST_HEARTBEAT_TS="${post}"
    age_status="$(TX_PRE="${PRE_HEARTBEAT_TS}" TX_POST="${post}" TX_FRESH="${HEARTBEAT_FRESH_SEC}" python3 - <<'PY'
import os, sys
from datetime import datetime, timezone
def parse(value):
    if not value or value == "NONE":
        return None
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)
pre = parse(os.environ["TX_PRE"])
post = parse(os.environ["TX_POST"])
if post is None:
    print("heartbeat timestamp missing")
    sys.exit(1)
age = (datetime.now(timezone.utc) - post).total_seconds()
fresh = int(os.environ["TX_FRESH"])
if age > fresh or age < -5:
    print("heartbeat age %.0fs is outside %ss" % (age, fresh))
    sys.exit(1)
if pre is not None and post <= pre:
    print("heartbeat %s did not advance past %s" % (os.environ["TX_POST"], os.environ["TX_PRE"]))
    sys.exit(1)
print("advanced")
PY
)" || fail_gate "advancing heartbeat check failed: ${age_status}"
    record_gate "PASS" "8. Advancing Recorder Heartbeat" \
        "${PRE_HEARTBEAT_TS} -> ${POST_HEARTBEAT_TS}"
}

verify_runtime_checksum() {
    [[ "${RUNTIME_SHA256}" == "${EXPECTED_SHA256}" ]] || fail_gate "runtime checksum ${RUNTIME_SHA256} != ${EXPECTED_SHA256}"
    record_gate "PASS" "9. Runtime Checksum" \
        "sha256 ${RUNTIME_SHA256} of the file Quantower has locked; loaded_assembly_sha256 was not read"
}

prove_soak() {
    local out status sha hb soak_note
    out="$(win_ps ProveLock -ExpectedSha "${EXPECTED_SHA256}" -PreHeartbeat "${PRE_HEARTBEAT_TS}")" \
        || fail_gate "soak could not prove the recorder lock"
    status="$(line_n "${out}" 0)"
    sha="$(line_n "${out}" 1)"
    hb="$(line_n "${out}" 2)"
    [[ "${status}" == "LOCKED" && "${sha}" == "${EXPECTED_SHA256}" ]] || fail_gate "soak lock proof failed"
    soak_note="$(TX_PRE="${POST_HEARTBEAT_TS}" TX_POST="${hb}" TX_FRESH="${HEARTBEAT_FRESH_SEC}" python3 - <<'PY'
import os, sys
from datetime import datetime, timezone
def parse(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)
pre, post = parse(os.environ["TX_PRE"]), parse(os.environ["TX_POST"])
age = (datetime.now(timezone.utc) - post).total_seconds()
if post < pre or age > int(os.environ["TX_FRESH"]) or age < -5:
    print("soak heartbeat %s is not still fresh relative to %s" % (os.environ["TX_POST"], os.environ["TX_PRE"]))
    sys.exit(1)
print("fresh")
PY
)" || fail_gate "soak heartbeat check failed: ${soak_note}"
    record_gate "PASS" "8b. Soak Heartbeat" "still locked after ${SETTLE_SECONDS}s; heartbeat ${hb}"
}

# This is the full post-replace verification. It does not stop midway.
deploy_and_verify_runtime_load() {
    verify_native_reload
    verify_advancing_heartbeat
    verify_runtime_checksum
    sleep "${SETTLE_SECONDS}"
    prove_soak
    win_ps Collect > "${EVIDENCE_JSON}" || fail_gate "could not collect recorder evidence"
    [[ -s "${EVIDENCE_JSON}" ]] || fail_gate "recorder evidence bundle is empty"
    run_acceptance_suite
    return 0
}

# ==============================================================================
# ROLLBACK
# ==============================================================================
on_exit() {
    local code=$?
    trap - EXIT
    [[ -n "${STAGING_DIR:-}" && -d "${STAGING_DIR}" ]] && rm -rf "${STAGING_DIR}"
    if [[ "${FINAL_EXIT}" -eq 0 ]]; then
        exit 0
    fi
    if [[ "${code}" -ne 0 ]]; then
        exit "${code}"
    fi
    exit "${FINAL_EXIT}"
}

on_error_rollback() {
    local line_no="$1" exit_code="$2"
    if [[ "${BASH_SUBSHELL}" -ne 0 ]]; then
        exit "${exit_code:-1}"
    fi
    exec 1>&3 2>&4
    trap - ERR INT TERM
    set +e
    [[ "${exit_code}" =~ ^[0-9]+$ ]] || exit_code=1
    [[ "${exit_code}" -eq 0 ]] && exit_code=1
    FINAL_EXIT="${exit_code}"
    local reason="${FAILURE_DETAIL:-Command failed}"
    reason="${reason} [line ${line_no}, ${CURRENT_GATE}, exit code ${exit_code}]"
    record_gate "FAIL" "${CURRENT_GATE}" "${reason}"
    printf '\n\033[0;31m[CRITICAL] Initiating rollback: %s\033[0m\n' "${reason}"
    if [[ "${DEPLOYMENT_DIRTY}" -eq 1 && -n "${VERIFIED_BACKUP_WIN}" ]]; then
        local backup_hash="" restored="" backup_after=""
        backup_hash="$(win_ps Hash -Source "${VERIFIED_BACKUP_WIN}")"
        if [[ "${backup_hash}" == "${PROD_HASH_BEFORE}" ]] && \
           win_ps StopUnlock >/dev/null && \
           win_ps Replace -Source "${VERIFIED_BACKUP_WIN}" -Destination "${WIN_PROD_DLL}" -ExpectedSha "${PROD_HASH_BEFORE}" >/dev/null && \
           backup_after="$(win_ps Hash -Source "${VERIFIED_BACKUP_WIN}")" && \
           restored="$(win_ps Hash -Source "${WIN_PROD_DLL}")" && \
           [[ "${backup_after}" == "${PROD_HASH_BEFORE}" && "${restored}" == "${PROD_HASH_BEFORE}" ]] && \
           win_ps RemoveStop >/dev/null && \
           win_ps StartLock -ExpectedSha "${PROD_HASH_BEFORE}" -PreHeartbeat "NONE" >/dev/null; then
            record_gate "ROLLBACK" "Verified Rollback" \
                "File.Replace restored ${VERIFIED_BACKUP_WIN}; backup file still ${backup_after}"
        else
            record_gate "FAIL" "Verified Rollback" \
                "CRITICAL: backup ${VERIFIED_BACKUP_WIN} was not restored; production and the backup were not deleted"
        fi
    elif [[ "${QUANTOWER_STOPPED}" -eq 1 && -n "${PROD_HASH_BEFORE}" ]]; then
        if win_ps RemoveStop >/dev/null && \
           win_ps StartLock -ExpectedSha "${PROD_HASH_BEFORE}" -PreHeartbeat "NONE" >/dev/null; then
            record_gate "ROLLBACK" "Verified Rollback" "Production DLL was not modified; Quantower restarted"
        else
            record_gate "FAIL" "Verified Rollback" "CRITICAL: Quantower was stopped and did not restart"
        fi
    else
        record_gate "ROLLBACK" "Verified Rollback" "Production DLL unmodified; backup left in place"
    fi
    if ! write_consolidated_report "ROLLBACK" "${reason}"; then
        printf 'Receipt write failed; exiting %s\n' "${FINAL_EXIT}" >&2
        exit "${FINAL_EXIT}"
    fi
    if ! verify_receipt_on_disk "ROLLBACK" >/dev/null; then
        printf 'Rollback receipt failed verification; exiting %s\n' "${FINAL_EXIT}" >&2
        record_gate "FAIL" "20. Installation Receipt" "rollback receipt did not match the ledger"
        write_consolidated_report "ROLLBACK" "${reason}" || true
    fi
    printf '\nPersistent installation receipt: %s\n' "${RECEIPT_PATH}"
    exit "${FINAL_EXIT}"
}

# ==============================================================================
# ARGUMENTS
# ==============================================================================
need_value() { [[ $# -ge 2 ]] || { echo "Missing value for $1" >&2; usage; exit 2; }; }
while [[ $# -gt 0 ]]; do
    case "$1" in
        --candidate) need_value "$@"; CANDIDATE_DLL="$2"; shift 2 ;;
        --manifest) need_value "$@"; RELEASE_MANIFEST="$2"; shift 2 ;;
        --win-host) need_value "$@"; WIN_HOST="$2"; shift 2 ;;
        --allow-unverified-live) ALLOW_UNVERIFIED_LIVE=1; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "Unknown argument: $1" >&2; usage; exit 2 ;;
    esac
done
[[ -n "${CANDIDATE_DLL}" && -n "${RELEASE_MANIFEST}" ]] || { usage; exit 2; }
[[ "${ALLOW_UNVERIFIED_LIVE}" == "0" || "${ALLOW_UNVERIFIED_LIVE}" == "1" ]] || {
    echo "ALLOW_UNVERIFIED_LIVE must be 0 or 1" >&2; exit 2; }
required_tools=(
ssh
scp
python3
iconv
base64
sha256sum
tr
)
for tool in "${required_tools[@]}"; do
    command -v "${tool}" >/dev/null 2>&1 || { echo "Required tool not found: ${tool}" >&2; exit 2; }
done
path_names=(
WIN_PROD_DLL
WIN_BACKUP_DIR
WIN_STAGE_DIR
WIN_HEARTBEAT
WIN_STOP_FILE
WIN_RAW_TAPE_DIR
WIN_ARCHIVE_DIR
WIN_RECOVERY_REPORT
WIN_RECORDER_STATUS
WIN_ACCT_SNAPSHOT
WIN_PROTECTIVE_STOP
WIN_SIZING
WIN_EXTENDED_HOURS
WIN_PNL
WIN_APNS
WIN_PAPER
WIN_QUANTOWER_EXE
WIN_HOST
)
for name in "${path_names[@]}"; do
    if [[ "${!name}" == *$'\n'* || "${!name}" == *\'* || "${!name}" == *'`'* || "${!name}" == *'$'* || "${!name}" == *' '* ]]; then
        echo "Unsupported character in ${name}" >&2
        exit 2
    fi
done
[[ "${WIN_HOST}" =~ ^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$ ]] || { echo "WIN_HOST must look like user@host" >&2; exit 2; }
if ! mkdir -p "${UBUNTU_RECEIPT_DIR}" 2>/dev/null; then
    UBUNTU_RECEIPT_DIR="${HOME}/txsniper_receipts"
    mkdir -p "${UBUNTU_RECEIPT_DIR}"
fi

trap 'on_error_rollback $LINENO $?' ERR
trap 'FAILURE_DETAIL="Interrupted"; on_error_rollback $LINENO 130' INT TERM
trap on_exit EXIT

printf 'TxSniper CoreStrike %s -> %s (allow_unverified_live=%s)\n' \
    "${RUN_ID}" "${WIN_HOST}" "${ALLOW_UNVERIFIED_LIVE}"

# ==============================================================================
# GATES
# ==============================================================================
CURRENT_GATE="1. Candidate Checksum & Identity"
[[ -f "${CANDIDATE_DLL}" ]] || fail_gate "Candidate DLL not found: ${CANDIDATE_DLL}"
[[ -f "${RELEASE_MANIFEST}" ]] || fail_gate "Release manifest not found: ${RELEASE_MANIFEST}"
EXPECTED_SHA256="$(python3 -c 'import json,sys; print(str(json.load(open(sys.argv[1], encoding="utf-8"))["sha256"]).lower())' "${RELEASE_MANIFEST}")"
EXPECTED_VERSION="$(python3 -c 'import json,sys; print(str(json.load(open(sys.argv[1], encoding="utf-8"))["release_version"]))' "${RELEASE_MANIFEST}")"
[[ "${EXPECTED_SHA256}" =~ ^[0-9a-f]{64}$ ]] || fail_gate "Manifest sha256 is not 64 hex chars"
[[ -n "${EXPECTED_VERSION}" ]] || fail_gate "Manifest release_version is empty"
CANDIDATE_SHA256="$(sha256sum "${CANDIDATE_DLL}" | cut -d' ' -f1 | tr 'A-F' 'a-f')"
[[ "${CANDIDATE_SHA256}" == "${EXPECTED_SHA256}" ]] || \
    fail_gate "Candidate sha256 ${CANDIDATE_SHA256} != manifest ${EXPECTED_SHA256}"
record_gate "PASS" "${CURRENT_GATE}" "sha256=${CANDIDATE_SHA256} release_version=${EXPECTED_VERSION}"

CURRENT_GATE="2. Windows Host & Production State"
install_windows_agent || fail_gate "Could not install the Windows agent on ${WIN_HOST}"
PROD_HASH_BEFORE="$(win_ps Hash -Source "${WIN_PROD_DLL}")" || fail_gate "Could not hash ${WIN_PROD_DLL}"
[[ "${PROD_HASH_BEFORE}" =~ ^[0-9a-f]{64}$ ]] || fail_gate "Production hash invalid: ${PROD_HASH_BEFORE}"
if [[ "${PROD_HASH_BEFORE}" == "${EXPECTED_SHA256}" ]]; then
    record_gate "PASS" "${CURRENT_GATE}" "Production already at ${EXPECTED_SHA256}; nothing replaced"
    record_gate "PASS" "20. Installation Receipt" "no-op; production unchanged"
    write_consolidated_report "NOOP" "Candidate already deployed" || fail_gate "Could not write the no-op receipt"
    verify_receipt_on_disk "NOOP" >/dev/null || fail_gate "No-op receipt failed verification"
    printf 'Persistent installation receipt: %s\n' "${RECEIPT_PATH}"
    FINAL_EXIT=0
    exit 0
fi
record_gate "PASS" "${CURRENT_GATE}" "current production sha256=${PROD_HASH_BEFORE}"

CURRENT_GATE="3. Candidate Transfer & Remote Checksum"
scp -o BatchMode=yes -o ConnectTimeout=20 "${CANDIDATE_DLL}" "${WIN_HOST}:${WIN_STAGED_DLL}" >/dev/null \
    || fail_gate "scp to ${WIN_STAGED_DLL} failed"
STAGED_HASH="$(win_ps Hash -Source "${WIN_STAGED_DLL}")" || fail_gate "Could not hash the staged DLL"
[[ "${STAGED_HASH}" == "${EXPECTED_SHA256}" ]] || fail_gate "Staged sha ${STAGED_HASH} != ${EXPECTED_SHA256}"
record_gate "PASS" "${CURRENT_GATE}" "staged ${WIN_STAGED_DLL} sha256=${STAGED_HASH}"

CURRENT_GATE="4. Backup Integrity"
BACKUP_WIN="${WIN_BACKUP_DIR}/TxSniperCoreStrike_${RUN_ID}_${PROD_HASH_BEFORE:0:12}.dll"
BACKUP_OUT="$(win_ps Backup -Destination "${BACKUP_WIN}")" || fail_gate "Backup copy failed"
[[ "$(line_n "${BACKUP_OUT}" 0)" == "BACKED_UP" ]] || fail_gate "Backup did not report BACKED_UP"
[[ "$(line_n "${BACKUP_OUT}" 1)" == "${PROD_HASH_BEFORE}" ]] || fail_gate "Backup hash != production hash"
VERIFIED_BACKUP_WIN="${BACKUP_WIN}"
record_gate "PASS" "${CURRENT_GATE}" "preserved backup ${BACKUP_WIN} sha256=${PROD_HASH_BEFORE}"

CURRENT_GATE="5. Strategy Stop & DLL Unlock"
win_ps Snapshot > "${PRE_STATE_JSON}" || fail_gate "Could not snapshot recorder state before stop"
[[ -s "${PRE_STATE_JSON}" ]] || fail_gate "Pre-reload snapshot is empty"
PRE_HEARTBEAT_TS="$(TX_PRE_FILE="${PRE_STATE_JSON}" python3 -c 'import json,os; print(json.load(open(os.environ["TX_PRE_FILE"], encoding="utf-8")).get("heartbeat_timestamp") or "NONE")')"
QUANTOWER_STOPPED=1
STOP_OUT="$(win_ps StopUnlock)" || fail_gate "Strategy stop did not unlock the DLL"
STOP_STATUS="${STOP_OUT}"
[[ "$(line_n "${STOP_STATUS}" 0)" == "UNLOCKED" ]] || fail_gate "DLL remained locked; production was not modified"
record_gate "PASS" "${CURRENT_GATE}" "strategy stop file written, Quantower stopped, exclusive open succeeded"

CURRENT_GATE="6. Atomic Replace"
DEPLOYMENT_DIRTY=1
REPLACE_OUT="$(win_ps Replace -Source "${WIN_STAGED_DLL}" -Destination "${WIN_PROD_DLL}" -ExpectedSha "${EXPECTED_SHA256}")" \
    || fail_gate "Atomic replace failed"
[[ "$(line_n "${REPLACE_OUT}" 0)" == "REPLACED" ]] || fail_gate "Replace did not report REPLACED"
[[ "$(line_n "${REPLACE_OUT}" 1)" == "${EXPECTED_SHA256}" ]] || fail_gate "Production hash changed incorrectly"
record_gate "PASS" "${CURRENT_GATE}" "File.Replace committed ${EXPECTED_SHA256}; staged source left intact"

CURRENT_GATE="7. Start Recorder"
win_ps RemoveStop >/dev/null || fail_gate "Could not clear the strategy stop file"
START_OUT="$(win_ps StartLock -ExpectedSha "${EXPECTED_SHA256}" -PreHeartbeat "${PRE_HEARTBEAT_TS}")" \
    || fail_gate "Quantower did not reload the recorder"
START_STATUS="${START_OUT}"
QUANTOWER_STOPPED=0

CURRENT_GATE="8. Runtime Load Verification"
deploy_and_verify_runtime_load

CURRENT_GATE="20. Installation Receipt"
win_ps CleanupStage >/dev/null || fail_gate "Could not remove the Windows staging directory"
record_gate "PASS" "20. Installation Receipt" "receipt will be re-read from ${UBUNTU_RECEIPT_DIR}"
if [[ "${UNVERIFIED_COUNT}" -gt 0 ]]; then
    write_consolidated_report "SUCCESS_UNVERIFIED" "" || fail_gate "Could not write the receipt"
    verify_receipt_on_disk "SUCCESS_UNVERIFIED" >/dev/null || fail_gate "Receipt on disk failed verification"
else
    write_consolidated_report "SUCCESS" "" || fail_gate "Could not write the receipt"
    verify_receipt_on_disk "SUCCESS" >/dev/null || fail_gate "Receipt on disk failed verification"
fi
printf '\nPersistent installation receipt: %s\n' "${RECEIPT_PATH}"
if [[ "${UNVERIFIED_COUNT}" -gt 0 ]]; then
    column -t -s $'\t' "${LEDGER_FILE}" || cat "${LEDGER_FILE}"
fi
FINAL_EXIT=0
exit 0
