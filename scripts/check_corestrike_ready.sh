#!/usr/bin/env bash
# Read-only check for the CoreStrike DLL. This file does not copy, replace,
# stop, or start anything. Paste it into Ubuntu and run: bash check_corestrike_ready.sh
set -u
WIN_HOST="${1:-Administrator@192.168.1.40}"
PROD='C:/Quantower/Settings/Scripts/Strategies/TxSniperCoreStrike/TxSniperCoreStrike.dll'
STRATEGY_DIR='C:/Quantower/Settings/Scripts/Strategies'
CANDIDATE="/root/TxSniperCoreStrike.dll"
INSTALLER="/root/deploy_corestrike.sh"
EXPECT="97792ada19bc90fa8ca30f97fa5fbe9e8e807fd4cf4a9a43efa2b454caf4e008"

echo "=== 1. Installer on Ubuntu ==="
if [[ -f "${INSTALLER}" ]]; then
    got="$(sha256sum "${INSTALLER}" | awk '{print $1}')"
    echo "file: ${INSTALLER}"
    echo "sha256: ${got}"
    if [[ "${got}" == "${EXPECT}" ]]; then
        echo "result: installer matches the saved script"
    else
        echo "result: installer hash differs from the saved script"
    fi
else
    echo "result: MISSING ${INSTALLER}"
fi

echo "=== 2. New DLL on Ubuntu ==="
if [[ -f "${CANDIDATE}" ]]; then
    sha256sum "${CANDIDATE}"
    echo "result: candidate DLL is present"
else
    echo "result: MISSING ${CANDIDATE}"
    echo "This is the compiled strategy. The installer copies this file and cannot create it."
fi

echo "=== 3. SSH from Ubuntu to Windows ==="
if ssh -o BatchMode=yes -o ConnectTimeout=15 "${WIN_HOST}" "echo SSH_OK"; then
    echo "result: Ubuntu can reach ${WIN_HOST}"
else
    echo "result: Ubuntu cannot SSH to ${WIN_HOST}"
    exit 1
fi

echo "=== 4. DLL already on Windows ==="
ssh -o BatchMode=yes -o ConnectTimeout=20 "${WIN_HOST}" \
    "powershell.exe -NoProfile -NonInteractive -Command \"if (Test-Path -LiteralPath '${PROD}') { Write-Output ((Get-FileHash -LiteralPath '${PROD}' -Algorithm SHA256).Hash.ToLower()) } else { Write-Output 'MISSING' }\""

echo "=== 5. Strategy DLLs Quantower can see ==="
ssh -o BatchMode=yes -o ConnectTimeout=20 "${WIN_HOST}" \
    "powershell.exe -NoProfile -NonInteractive -Command \"if (Test-Path -LiteralPath '${STRATEGY_DIR}') { Get-ChildItem -LiteralPath '${STRATEGY_DIR}' -Recurse -Filter *.dll -ErrorAction SilentlyContinue | ForEach-Object { Write-Output \$_.FullName } } else { Write-Output 'MISSING ${STRATEGY_DIR}' }\""
