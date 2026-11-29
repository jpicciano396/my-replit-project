#!/usr/bin/env bash
set -Eeuo pipefail
IFS=$'\n\t'
# Saved so the rollback report still prints when the failing command was redirected.
exec 3>&1 4>&2

# ==============================================================================
# CONFIGURATION (Override via environment variables or CLI flags)
# ==============================================================================
CANDIDATE_DLL="${CANDIDATE_DLL:-}"
RELEASE_MANIFEST="${RELEASE_MANIFEST:-}"

WIN_HOST="${WIN_HOST:-Administrator@192.168.1.40}"
WIN_PROD_DLL="${WIN_PROD_DLL:-C:/Quantower/Settings/Scripts/Strategies/TxSniperCoreStrike/TxSniperCoreStrike.dll}"
WIN_BACKUP_DIR="${WIN_BACKUP_DIR:-C:/ProgramData/TxSniper/Backups/CoreStrike}"
WIN_STAGE_DIR="${WIN_STAGE_DIR:-C:/ProgramData/TxSniper/Staging/CoreStrike}"
WIN_HEARTBEAT="${WIN_HEARTBEAT:-C:/ProgramData/TxSniper/CoreStrike/v51_heartbeat.json}"
WIN_RAW_TAPE_DIR="${WIN_RAW_TAPE_DIR:-C:/ProgramData/TxSniper/CoreStrike/V52_LR2_RawTape/MESZ26}"
WIN_ARCHIVE_DIR="${WIN_ARCHIVE_DIR:-C:/ProgramData/TxSniper/CoreStrike/V52_LR2_LiveSessionArchive/MESZ26}"
WIN_ACCT_SNAPSHOT="${WIN_ACCT_SNAPSHOT:-C:/ProgramData/TxSniper/MFFAccountR2/account_snapshot.json}"
WIN_QUANTOWER_EXE="${WIN_QUANTOWER_EXE:-C:/Quantower/Quantower.exe}"

UBUNTU_RECEIPT_DIR="${UBUNTU_RECEIPT_DIR:-/var/log/txsniper/receipts}"
UBUNTU_TELEMETRY_PY="${UBUNTU_TELEMETRY_PY:-/opt/txsniper/telemetry/verify_acceptance.py}"
ALLOW_UNVERIFIED_LIVE="${ALLOW_UNVERIFIED_LIVE:-0}"

MAX_TAPE_AGE_SEC="${MAX_TAPE_AGE_SEC:-120}"
MAX_ACCT_SNAPSHOT_AGE_SEC="${MAX_ACCT_SNAPSHOT_AGE_SEC:-300}"
SETTLE_SECONDS="${SETTLE_SECONDS:-10}"

usage() {
    cat >&2 <<EOF
Usage: $0 --candidate <path_to_dll> --manifest <path_to_manifest.json> [options]

Options:
  --candidate <path>         Candidate DLL to deploy (or CANDIDATE_DLL)
  --manifest <path>          Release manifest JSON with "sha256" and "release_version" (or RELEASE_MANIFEST)
  --win-host <user@host>     Windows SSH target (default: ${WIN_HOST})
  --allow-unverified-live    Permit live-evidence gates that cannot be proven (market closed,
                             telemetry script absent, heartbeat without identity fields) to be
                             recorded as UNVERIFIED instead of failing and rolling back
  -h, --help                 Show this help

Exit codes: 0 deployed (or no-op), 1 gate failure (rolled back), 2 usage/prerequisite error.
EOF
}

# ==============================================================================
# RUNTIME STATE & LEDGER
# ==============================================================================
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
STAGING_DIR="$(mktemp -d "/tmp/txsniper_deploy_${RUN_ID}_XXXXXX")"
LEDGER_FILE="${STAGING_DIR}/gates.tsv"
touch "${LEDGER_FILE}"

DEPLOYMENT_DIRTY=0
QUANTOWER_STOPPED=0
VERIFIED_BACKUP_WIN=""
PROD_HASH_BEFORE=""
WIN_RUN_STAGE=""
EXPECTED_SHA256=""
EXPECTED_VERSION=""
CURRENT_GATE="Initialization"
FAILURE_DETAIL=""
UNVERIFIED_COUNT=0

if ! mkdir -p "${UBUNTU_RECEIPT_DIR}" 2>/dev/null; then
    UBUNTU_RECEIPT_DIR="${HOME}/txsniper_receipts"
    mkdir -p "${UBUNTU_RECEIPT_DIR}"
fi

# ==============================================================================
# LOGGING, REPORTING & EXIT HANDLER
# ==============================================================================
record_gate() {
    local status="$1"   # PASS | FAIL | UNVERIFIED | ROLLBACK
    local gate="$2"
    local details="$3"
    local ts
    ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    printf "%s\t%s\t%s\t%s\n" "${ts}" "${status}" "${gate}" "${details}" >> "${LEDGER_FILE}"

    case "${status}" in
        PASS)       printf "\033[0;32m[PASS]\033[0m       %-42s : %s\n" "${gate}" "${details}" ;;
        FAIL)       printf "\033[0;31m[FAIL]\033[0m       %-42s : %s\n" "${gate}" "${details}" ;;
        UNVERIFIED) printf "\033[0;33m[UNVERIFIED]\033[0m %-42s : %s\n" "${gate}" "${details}" ;;
        ROLLBACK)   printf "\033[0;35m[ROLLBACK]\033[0m   %-42s : %s\n" "${gate}" "${details}" ;;
    esac
}

# Abort the current gate with a specific reason; the ERR trap performs the rollback.
fail_gate() {
    FAILURE_DETAIL="$*"
    return 1
}

# Live evidence that cannot be proven is fatal unless the operator opted in.
unverified_or_fail() {
    local gate="$1"
    local details="$2"
    if [[ "${ALLOW_UNVERIFIED_LIVE}" -eq 1 ]]; then
        UNVERIFIED_COUNT=$((UNVERIFIED_COUNT + 1))
        record_gate "UNVERIFIED" "${gate}" "${details}"
    else
        fail_gate "${details} (re-run with --allow-unverified-live to accept)"
    fi
}

win_exec() {
    # Executes PowerShell commands cleanly on the Windows host over OpenSSH.
    # Failures return to the caller; they must not trip the ERR trap from inside
    # a redirected function, or the rollback report is discarded with that redirect.
    local ps_cmd="$1"
    local encoded
    encoded="$(printf '%s' "${ps_cmd}" | iconv -f UTF-8 -t UTF-16LE | base64 -w 0)" || return 1
    ssh -o BatchMode=yes -o ConnectTimeout=10 "${WIN_HOST}" \
        "powershell.exe -NoProfile -NonInteractive -EncodedCommand ${encoded}" </dev/null || return 1
}

win_hash() {
    local path="$1"
    local out
    out="$(win_exec "
        \$ErrorActionPreference = 'Stop'
        (Get-FileHash -LiteralPath '${path}' -Algorithm SHA256).Hash.ToLowerInvariant()
    " | tr -d '\r\n\t ' | tr 'A-F' 'a-f')" || return 1
    printf '%s' "${out}"
}

win_probe() {
    # Prints MISSING | EMPTY | OK|<name>|<age_sec>|<size_bytes>|<file_count>|<json_valid>
    local path="$1"
    local out
    out="$(win_exec "
        \$ErrorActionPreference = 'Stop'
        \$p = '${path}'
        if (-not (Test-Path -LiteralPath \$p)) { Write-Output 'MISSING'; exit 0 }
        \$item = Get-Item -LiteralPath \$p
        if (\$item.PSIsContainer) {
            \$files = @(Get-ChildItem -LiteralPath \$p -File -Recurse)
            \$f = \$files | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
            \$count = \$files.Count
        } else {
            \$f = \$item
            \$count = 1
        }
        if (-not \$f) { Write-Output 'EMPTY'; exit 0 }
        \$valid = 'na'
        if (\$f.Extension -eq '.json') {
            try { \$null = Get-Content -LiteralPath \$f.FullName -Raw | ConvertFrom-Json; \$valid = '1' } catch { \$valid = '0' }
        }
        \$age = [int]((Get-Date).ToUniversalTime() - \$f.LastWriteTimeUtc).TotalSeconds
        Write-Output ('OK|{0}|{1}|{2}|{3}|{4}' -f \$f.Name, \$age, \$f.Length, \$count, \$valid)
    " | tr -d '\r')" || return 1
    printf '%s' "${out}"
}

stop_quantower_gracefully() {
    win_exec '
        $ErrorActionPreference = "Stop"
        $procs = Get-Process -Name "Quantower" -ErrorAction SilentlyContinue
        if ($procs) {
            foreach ($p in $procs) { $null = $p.CloseMainWindow() }
            $deadline = (Get-Date).AddSeconds(20)
            while ((Get-Process -Name "Quantower" -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
                Start-Sleep -Milliseconds 500
            }
            $rem = Get-Process -Name "Quantower" -ErrorAction SilentlyContinue
            if ($rem) { $rem | Stop-Process -Force; Start-Sleep -Seconds 2 }
        }
    ' || return 1
}

start_quantower_and_wait_heartbeat() {
    local exe_path="$1"
    local hb_path="$2"
    win_exec "
        \$ErrorActionPreference = 'Stop'
        if (-not (Get-Process -Name 'Quantower' -ErrorAction SilentlyContinue)) {
            if (-not (Test-Path -LiteralPath '${exe_path}')) { throw 'Quantower.exe missing at ${exe_path}' }
            Start-Process -FilePath '${exe_path}' -WorkingDirectory (Split-Path -Parent '${exe_path}')
        }
        \$deadline = (Get-Date).AddSeconds(60)
        while ((Get-Date) -lt \$deadline) {
            if (Test-Path -LiteralPath '${hb_path}') {
                try {
                    \$raw = Get-Content -LiteralPath '${hb_path}' -Raw
                    \$hb = \$raw | ConvertFrom-Json
                    \$ts = [DateTimeOffset]::Parse(\$hb.timestamp_utc)
                    if ((([DateTimeOffset]::UtcNow) - \$ts).TotalSeconds -le 15) {
                        Write-Output \$raw
                        exit 0
                    }
                } catch {}
            }
            Start-Sleep -Seconds 1
        }
        throw 'Timed out waiting 60s for fresh heartbeat'
    " || return 1
}

atomic_replace_on_windows() {
    local src_path="$1"
    local dst_path="$2"
    win_exec "
        \$ErrorActionPreference = 'Stop'
        \$dir = Split-Path -Parent '${dst_path}'
        \$leaf = Split-Path -Leaf '${dst_path}'
        \$tmp = Join-Path \$dir (\".{0}.{1}.tmp\" -f \$leaf, [guid]::NewGuid().ToString('N'))
        Copy-Item -LiteralPath '${src_path}' -Destination \$tmp -Force
        try {
            if (Test-Path -LiteralPath '${dst_path}') {
                [System.IO.File]::Replace(\$tmp, '${dst_path}', \$null, \$true)
            } else {
                Move-Item -LiteralPath \$tmp -Destination '${dst_path}' -Force
            }
        } finally {
            if (Test-Path -LiteralPath \$tmp) { Remove-Item -LiteralPath \$tmp -Force -ErrorAction SilentlyContinue }
        }
    " || return 1
}

write_consolidated_report() {
    local final_outcome="$1"
    local failure_reason="${2:-}"
    local receipt_json="${UBUNTU_RECEIPT_DIR}/deployment_receipt_${RUN_ID}_${final_outcome}.json"

    python3 - "${LEDGER_FILE}" "${receipt_json}" "${RUN_ID}" "${final_outcome}" \
        "${failure_reason}" "${WIN_PROD_DLL}" "${VERIFIED_BACKUP_WIN}" \
        "${EXPECTED_SHA256}" "${EXPECTED_VERSION}" "${UNVERIFIED_COUNT}" <<'PY'
import csv, json, sys

ledger_path, out_path, run_id, outcome, reason, prod_dll, backup_dll, sha, ver, unverified = sys.argv[1:11]
gates = []
with open(ledger_path, "r", encoding="utf-8") as f:
    for row in csv.reader(f, delimiter="\t"):
        if len(row) == 4:
            gates.append({
                "timestamp_utc": row[0],
                "status": row[1],
                "gate": row[2],
                "details": row[3]
            })

payload = {
    "run_id": run_id,
    "final_outcome": outcome,
    "failure_reason": reason,
    "production_dll": prod_dll,
    "verified_backup": backup_dll,
    "expected_sha256": sha,
    "expected_version": ver,
    "unverified_gate_count": int(unverified),
    "gates": gates
}
with open(out_path, "w", encoding="utf-8") as out:
    json.dump(payload, out, indent=2)
PY

    printf "\n================================================================================\n"
    printf " CONSOLIDATED VERIFICATION REPORT (%s) - RunId: %s\n" "${final_outcome}" "${RUN_ID}"
    printf "================================================================================\n"
    column -t -s $'\t' "${LEDGER_FILE}" || cat "${LEDGER_FILE}"
    printf "\nPersistent Installation Receipt: %s\n" "${receipt_json}"
}

cleanup_windows_stage() {
    if [[ -n "${WIN_RUN_STAGE}" ]]; then
        win_exec "Remove-Item -LiteralPath '${WIN_RUN_STAGE}' -Recurse -Force -ErrorAction SilentlyContinue" \
            >/dev/null 2>&1 || true
    fi
}

cleanup_staging() {
    rm -rf "${STAGING_DIR}"
}

on_error_rollback() {
    local line_no="$1"
    local exit_code="$2"

    # With errtrace the trap is inherited by $(...) and pipelines; only the main shell rolls back.
    if [[ "${BASH_SUBSHELL}" -ne 0 ]]; then
        exit "${exit_code:-1}"
    fi

    exec 1>&3 2>&4
    trap - ERR INT TERM
    set +e
    [[ "${exit_code}" -eq 0 ]] && exit_code=1

    local reason="${FAILURE_DETAIL:-Command failed}"
    reason="${reason} [line ${line_no}, ${CURRENT_GATE}, exit code ${exit_code}]"

    record_gate "FAIL" "${CURRENT_GATE}" "${reason}"
    printf "\n\033[0;31m[CRITICAL] Initiating Rollback: %s\033[0m\n" "${reason}"

    if [[ "${DEPLOYMENT_DIRTY}" -eq 1 && -n "${VERIFIED_BACKUP_WIN}" ]]; then
        local restored_hash=""
        if stop_quantower_gracefully && \
           atomic_replace_on_windows "${VERIFIED_BACKUP_WIN}" "${WIN_PROD_DLL}" && \
           restored_hash="$(win_hash "${WIN_PROD_DLL}")" && \
           [[ "${restored_hash}" == "${PROD_HASH_BEFORE}" ]] && \
           start_quantower_and_wait_heartbeat "${WIN_QUANTOWER_EXE}" "${WIN_HEARTBEAT}" >/dev/null; then
            record_gate "ROLLBACK" "Atomic Rollback & Recovery" \
                "Restored verified backup ${VERIFIED_BACKUP_WIN} to ${WIN_PROD_DLL} (sha256 ${restored_hash})"
        else
            record_gate "FAIL" "Atomic Rollback & Recovery" \
                "CRITICAL: Failed to restore and restart from backup ${VERIFIED_BACKUP_WIN}; manual intervention required"
        fi
    elif [[ "${QUANTOWER_STOPPED}" -eq 1 ]]; then
        if start_quantower_and_wait_heartbeat "${WIN_QUANTOWER_EXE}" "${WIN_HEARTBEAT}" >/dev/null; then
            record_gate "ROLLBACK" "Atomic Rollback & Recovery" \
                "Production DLL unmodified; Quantower restarted with fresh heartbeat."
        else
            record_gate "FAIL" "Atomic Rollback & Recovery" \
                "CRITICAL: Production DLL unmodified but Quantower failed to restart; manual intervention required"
        fi
    else
        record_gate "ROLLBACK" "Atomic Rollback & Recovery" "Production DLL unmodified; backup intact."
    fi

    cleanup_windows_stage
    write_consolidated_report "ROLLBACK" "${reason}"
    exit "${exit_code}"
}

trap 'on_error_rollback $LINENO $?' ERR
trap 'FAILURE_DETAIL="Interrupted by signal"; on_error_rollback $LINENO 130' INT TERM
trap cleanup_staging EXIT

# ==============================================================================
# ARGUMENT PARSING & PREREQUISITES
# ==============================================================================
need_value() { [[ $# -ge 2 ]] || { echo "Missing value for $1" >&2; usage; exit 2; }; }

while [[ $# -gt 0 ]]; do
    case "$1" in
        --candidate) need_value "$@"; CANDIDATE_DLL="$2"; shift 2 ;;
        --manifest)  need_value "$@"; RELEASE_MANIFEST="$2"; shift 2 ;;
        --win-host)  need_value "$@"; WIN_HOST="$2"; shift 2 ;;
        --allow-unverified-live) ALLOW_UNVERIFIED_LIVE=1; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "Unknown argument: $1" >&2; usage; exit 2 ;;
    esac
done

if [[ -z "${CANDIDATE_DLL}" || -z "${RELEASE_MANIFEST}" ]]; then
    usage
    exit 2
fi

for tool in ssh scp python3 iconv base64 sha256sum tr; do
    command -v "${tool}" >/dev/null 2>&1 || { echo "Required tool not found: ${tool}" >&2; exit 2; }
done

# Windows values are embedded in single-quoted PowerShell literals.
for name in WIN_PROD_DLL WIN_BACKUP_DIR WIN_STAGE_DIR WIN_HEARTBEAT WIN_RAW_TAPE_DIR \
            WIN_ARCHIVE_DIR WIN_ACCT_SNAPSHOT WIN_QUANTOWER_EXE; do
    if [[ "${!name}" == *\'* || "${!name}" == *'`'* || "${!name}" == *'$'* ]]; then
        echo "Unsafe character in ${name}: ${!name}" >&2
        exit 2
    fi
done

printf "TxSniper CoreStrike deployment %s -> %s (allow_unverified_live=%s)\n" \
    "${RUN_ID}" "${WIN_HOST}" "${ALLOW_UNVERIFIED_LIVE}"

# ==============================================================================
# GATE 1: Candidate Checksum & Release Identity
# ==============================================================================
CURRENT_GATE="1. Candidate Checksum & Identity"
[[ -f "${CANDIDATE_DLL}" ]] || fail_gate "Candidate DLL not found: ${CANDIDATE_DLL}"
[[ -f "${RELEASE_MANIFEST}" ]] || fail_gate "Release manifest not found: ${RELEASE_MANIFEST}"

EXPECTED_SHA256="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["sha256"].lower())' "${RELEASE_MANIFEST}")"
EXPECTED_VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["release_version"])' "${RELEASE_MANIFEST}")"

[[ "${EXPECTED_SHA256}" =~ ^[0-9a-f]{64}$ ]] || fail_gate "Manifest sha256 is not a 64-char hex digest: ${EXPECTED_SHA256}"
[[ -n "${EXPECTED_VERSION}" ]] || fail_gate "Manifest release_version is empty"

CANDIDATE_SHA256="$(sha256sum "${CANDIDATE_DLL}" | cut -d' ' -f1)"
[[ "${CANDIDATE_SHA256}" == "${EXPECTED_SHA256}" ]] || \
    fail_gate "Candidate sha256 ${CANDIDATE_SHA256} != manifest ${EXPECTED_SHA256}"

record_gate "PASS" "${CURRENT_GATE}" "sha256=${CANDIDATE_SHA256} release_version=${EXPECTED_VERSION}"

# ==============================================================================
# GATE 2: Windows Host Reachability & Pre-Deploy State
# ==============================================================================
CURRENT_GATE="2. Windows Host & Production State"
win_exec "
    \$ErrorActionPreference = 'Stop'
    if (-not (Test-Path -LiteralPath '${WIN_PROD_DLL}')) { throw 'Production DLL missing at ${WIN_PROD_DLL}' }
    if (-not (Test-Path -LiteralPath '${WIN_QUANTOWER_EXE}')) { throw 'Quantower.exe missing at ${WIN_QUANTOWER_EXE}' }
" >/dev/null || fail_gate "Windows host unreachable or production prerequisites missing"

PROD_HASH_BEFORE="$(win_hash "${WIN_PROD_DLL}")" || fail_gate "Could not hash production DLL ${WIN_PROD_DLL}"
[[ "${PROD_HASH_BEFORE}" =~ ^[0-9a-f]{64}$ ]] || fail_gate "Could not hash production DLL (got '${PROD_HASH_BEFORE}')"

if [[ "${PROD_HASH_BEFORE}" == "${EXPECTED_SHA256}" ]]; then
    record_gate "PASS" "${CURRENT_GATE}" "Production already at sha256=${EXPECTED_SHA256}; nothing to deploy"
    write_consolidated_report "NOOP" "Candidate already deployed"
    exit 0
fi
record_gate "PASS" "${CURRENT_GATE}" "Host reachable; current production sha256=${PROD_HASH_BEFORE}"

# ==============================================================================
# GATE 3: Candidate Transfer & Remote Checksum
# ==============================================================================
CURRENT_GATE="3. Candidate Transfer & Remote Checksum"
WIN_RUN_STAGE="${WIN_STAGE_DIR}/${RUN_ID}"
WIN_STAGED_DLL="${WIN_RUN_STAGE}/TxSniperCoreStrike.dll"

win_exec "
    \$ErrorActionPreference = 'Stop'
    New-Item -ItemType Directory -Force -Path '${WIN_RUN_STAGE}' | Out-Null
" >/dev/null || fail_gate "Could not create Windows staging directory ${WIN_RUN_STAGE}"
scp -q -o BatchMode=yes -o ConnectTimeout=10 "${CANDIDATE_DLL}" "${WIN_HOST}:${WIN_STAGED_DLL}" || \
    fail_gate "scp of candidate to ${WIN_HOST}:${WIN_STAGED_DLL} failed"

STAGED_HASH="$(win_hash "${WIN_STAGED_DLL}")" || fail_gate "Could not hash staged DLL ${WIN_STAGED_DLL}"
[[ "${STAGED_HASH}" == "${EXPECTED_SHA256}" ]] || \
    fail_gate "Staged sha256 ${STAGED_HASH} != expected ${EXPECTED_SHA256}"
record_gate "PASS" "${CURRENT_GATE}" "Staged ${WIN_STAGED_DLL} sha256=${STAGED_HASH}"

# ==============================================================================
# GATE 4: Verified Backup of Production DLL
# ==============================================================================
CURRENT_GATE="4. Verified Production Backup"
BACKUP_WIN="${WIN_BACKUP_DIR}/TxSniperCoreStrike_${RUN_ID}_${PROD_HASH_BEFORE:0:12}.dll"
win_exec "
    \$ErrorActionPreference = 'Stop'
    New-Item -ItemType Directory -Force -Path '${WIN_BACKUP_DIR}' | Out-Null
    Copy-Item -LiteralPath '${WIN_PROD_DLL}' -Destination '${BACKUP_WIN}' -Force
" >/dev/null || fail_gate "Could not back up production DLL to ${BACKUP_WIN}"

BACKUP_HASH="$(win_hash "${BACKUP_WIN}")" || fail_gate "Could not hash backup ${BACKUP_WIN}"
[[ "${BACKUP_HASH}" == "${PROD_HASH_BEFORE}" ]] || \
    fail_gate "Backup sha256 ${BACKUP_HASH} != production ${PROD_HASH_BEFORE}"
VERIFIED_BACKUP_WIN="${BACKUP_WIN}"
record_gate "PASS" "${CURRENT_GATE}" "Backup ${BACKUP_WIN} sha256=${BACKUP_HASH}"

# ==============================================================================
# GATE 5: Stop Quantower & Atomic Replace
# ==============================================================================
CURRENT_GATE="5. Atomic Replace"
QUANTOWER_STOPPED=1
stop_quantower_gracefully >/dev/null || fail_gate "Failed to stop Quantower before replacing the DLL"

DEPLOYMENT_DIRTY=1
atomic_replace_on_windows "${WIN_STAGED_DLL}" "${WIN_PROD_DLL}" >/dev/null || \
    fail_gate "Atomic replace of ${WIN_PROD_DLL} failed"

PROD_HASH_AFTER="$(win_hash "${WIN_PROD_DLL}")" || fail_gate "Could not hash production DLL after replace"
[[ "${PROD_HASH_AFTER}" == "${EXPECTED_SHA256}" ]] || \
    fail_gate "Post-replace production sha256 ${PROD_HASH_AFTER} != expected ${EXPECTED_SHA256}"

FILE_VERSION="$(win_exec "(Get-Item -LiteralPath '${WIN_PROD_DLL}').VersionInfo.FileVersion" | tr -d '\r\n' || true)"
record_gate "PASS" "${CURRENT_GATE}" "Production sha256=${PROD_HASH_AFTER} file_version=${FILE_VERSION:-unknown}"

# ==============================================================================
# GATE 6: Restart & Fresh Heartbeat
# ==============================================================================
CURRENT_GATE="6. Restart & Fresh Heartbeat"
HEARTBEAT_FILE="${STAGING_DIR}/heartbeat.json"
if ! start_quantower_and_wait_heartbeat "${WIN_QUANTOWER_EXE}" "${WIN_HEARTBEAT}" | tr -d '\r' > "${HEARTBEAT_FILE}"; then
    fail_gate "Quantower did not publish a fresh heartbeat within 60s"
fi
[[ -s "${HEARTBEAT_FILE}" ]] || fail_gate "Heartbeat output empty after restart"
QUANTOWER_STOPPED=0
record_gate "PASS" "${CURRENT_GATE}" "Quantower running; heartbeat timestamp fresh (<=15s)"

# ==============================================================================
# GATE 7: Heartbeat Release Identity
# ==============================================================================
CURRENT_GATE="7. Heartbeat Release Identity"
HB_RC=0
HB_OUT="$(python3 - "${HEARTBEAT_FILE}" "${EXPECTED_SHA256}" "${EXPECTED_VERSION}" <<'PY'
import json, sys

path, sha, ver = sys.argv[1:4]
with open(path, "r", encoding="utf-8-sig") as f:
    hb = json.load(f)

checked = []
for key in ("sha256", "dll_sha256", "candidate_sha256"):
    if key in hb:
        if str(hb[key]).lower() != sha:
            print(f"{key}={hb[key]} != expected {sha}")
            sys.exit(1)
        checked.append(key)
for key in ("release_version", "version", "strategy_version"):
    if key in hb:
        if str(hb[key]) != ver:
            print(f"{key}={hb[key]} != expected {ver}")
            sys.exit(1)
        checked.append(key)

if not checked:
    print("heartbeat carries no sha256/version fields")
    sys.exit(3)
print("matched fields: " + ",".join(checked))
PY
)" || HB_RC=$?

case "${HB_RC}" in
    0) record_gate "PASS" "${CURRENT_GATE}" "${HB_OUT}" ;;
    3) unverified_or_fail "${CURRENT_GATE}" "${HB_OUT}" ;;
    *) fail_gate "Heartbeat identity mismatch: ${HB_OUT}" ;;
esac

# ==============================================================================
# GATE 8: Stability Soak
# ==============================================================================
CURRENT_GATE="8. Stability Soak"
sleep "${SETTLE_SECONDS}"
start_quantower_and_wait_heartbeat "${WIN_QUANTOWER_EXE}" "${WIN_HEARTBEAT}" >/dev/null || \
    fail_gate "Quantower heartbeat lost during the ${SETTLE_SECONDS}s soak"
record_gate "PASS" "${CURRENT_GATE}" "Quantower still running with fresh heartbeat after ${SETTLE_SECONDS}s"

# ==============================================================================
# GATE 9: Live Raw Tape Evidence
# ==============================================================================
CURRENT_GATE="9. Live Raw Tape"
TAPE_RESULT="$(win_probe "${WIN_RAW_TAPE_DIR}")" || fail_gate "Could not read raw tape directory ${WIN_RAW_TAPE_DIR}"
IFS='|' read -r TAPE_STATE TAPE_NAME TAPE_AGE TAPE_SIZE TAPE_COUNT _ <<<"${TAPE_RESULT}"
if [[ "${TAPE_STATE}" == "OK" && "${TAPE_AGE}" -le "${MAX_TAPE_AGE_SEC}" ]]; then
    record_gate "PASS" "${CURRENT_GATE}" "${TAPE_NAME} age=${TAPE_AGE}s size=${TAPE_SIZE}B files=${TAPE_COUNT}"
elif [[ "${TAPE_STATE}" == "OK" ]]; then
    unverified_or_fail "${CURRENT_GATE}" "Newest tape ${TAPE_NAME} is stale (${TAPE_AGE}s > ${MAX_TAPE_AGE_SEC}s)"
else
    unverified_or_fail "${CURRENT_GATE}" "Raw tape directory ${TAPE_STATE}: ${WIN_RAW_TAPE_DIR}"
fi

# ==============================================================================
# GATE 10: Live Session Archive
# ==============================================================================
CURRENT_GATE="10. Live Session Archive"
ARCHIVE_RESULT="$(win_probe "${WIN_ARCHIVE_DIR}")" || fail_gate "Could not read session archive ${WIN_ARCHIVE_DIR}"
IFS='|' read -r ARCH_STATE ARCH_NAME ARCH_AGE ARCH_SIZE ARCH_COUNT _ <<<"${ARCHIVE_RESULT}"
if [[ "${ARCH_STATE}" == "OK" ]]; then
    record_gate "PASS" "${CURRENT_GATE}" "Newest ${ARCH_NAME} age=${ARCH_AGE}s files=${ARCH_COUNT}"
else
    unverified_or_fail "${CURRENT_GATE}" "Session archive directory ${ARCH_STATE}: ${WIN_ARCHIVE_DIR}"
fi

# ==============================================================================
# GATE 11: Account Snapshot
# ==============================================================================
CURRENT_GATE="11. Account Snapshot"
ACCT_RESULT="$(win_probe "${WIN_ACCT_SNAPSHOT}")" || fail_gate "Could not read account snapshot ${WIN_ACCT_SNAPSHOT}"
IFS='|' read -r ACCT_STATE ACCT_NAME ACCT_AGE ACCT_SIZE ACCT_COUNT ACCT_VALID <<<"${ACCT_RESULT}"
if [[ "${ACCT_STATE}" == "OK" && "${ACCT_VALID}" == "1" && "${ACCT_AGE}" -le "${MAX_ACCT_SNAPSHOT_AGE_SEC}" ]]; then
    record_gate "PASS" "${CURRENT_GATE}" "${ACCT_NAME} valid JSON age=${ACCT_AGE}s"
elif [[ "${ACCT_STATE}" == "OK" && "${ACCT_VALID}" != "1" ]]; then
    fail_gate "Account snapshot is not valid JSON: ${WIN_ACCT_SNAPSHOT}"
elif [[ "${ACCT_STATE}" == "OK" ]]; then
    unverified_or_fail "${CURRENT_GATE}" "Account snapshot stale (${ACCT_AGE}s > ${MAX_ACCT_SNAPSHOT_AGE_SEC}s)"
else
    unverified_or_fail "${CURRENT_GATE}" "Account snapshot ${ACCT_STATE}: ${WIN_ACCT_SNAPSHOT}"
fi

# ==============================================================================
# GATE 12: Ubuntu Telemetry Acceptance
# ==============================================================================
CURRENT_GATE="12. Ubuntu Telemetry Acceptance"
if [[ -f "${UBUNTU_TELEMETRY_PY}" ]]; then
    TELEMETRY_RC=0
    TELEMETRY_OUT="$(python3 "${UBUNTU_TELEMETRY_PY}" \
        --heartbeat "${HEARTBEAT_FILE}" \
        --expected-sha256 "${EXPECTED_SHA256}" \
        --expected-version "${EXPECTED_VERSION}" 2>&1)" || TELEMETRY_RC=$?
    TELEMETRY_OUT="$(printf '%s' "${TELEMETRY_OUT}" | tr '\n\t' '  ' | cut -c1-300)"
    if [[ "${TELEMETRY_RC}" -eq 0 ]]; then
        record_gate "PASS" "${CURRENT_GATE}" "${UBUNTU_TELEMETRY_PY} accepted: ${TELEMETRY_OUT:-ok}"
    else
        fail_gate "Telemetry acceptance exited ${TELEMETRY_RC}: ${TELEMETRY_OUT}"
    fi
else
    unverified_or_fail "${CURRENT_GATE}" "Telemetry verifier not found: ${UBUNTU_TELEMETRY_PY}"
fi

# ==============================================================================
# FINALIZE
# ==============================================================================
CURRENT_GATE="Finalize"
cleanup_windows_stage

trap - ERR INT TERM
if [[ "${UNVERIFIED_COUNT}" -gt 0 ]]; then
    record_gate "PASS" "Deployment Complete" "Deployed ${EXPECTED_VERSION}; ${UNVERIFIED_COUNT} gate(s) UNVERIFIED (operator-approved)"
    write_consolidated_report "SUCCESS_UNVERIFIED" ""
else
    record_gate "PASS" "Deployment Complete" "Deployed ${EXPECTED_VERSION}; all gates verified"
    write_consolidated_report "SUCCESS" ""
fi
