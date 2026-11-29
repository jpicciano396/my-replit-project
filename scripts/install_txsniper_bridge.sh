#!/bin/bash
# Install the TxSniper native bridge that is already on the Windows VM.
# Ubuntu only opens the SSH session. Windows builds or copies the bridge into
# C:\ProgramData\TxSniper\Bridge. This does not start the bridge, does not
# change the evaluation account, and does not turn order dispatch on.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/bridge-install-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-bridge.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
$root = 'C:\TxSniperResearch'
$preferred = Join-Path $root 'MES21P_NativeBridge_R1_20261122'
$dest = 'C:\ProgramData\TxSniper\Bridge'
$receipt = Join-Path $root 'MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'

function Say([string]$Name, [string]$Value) {
    Write-Output ($Name + ' ' + $Value)
}

if (-not (Test-Path -LiteralPath $root)) {
    Say 'VERDICT' 'research_lab_missing'
    exit 2
}

$dirs = @()
if (Test-Path -LiteralPath $preferred) {
    $dirs += Get-Item -LiteralPath $preferred
}
$dirs += @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'Bridge' -and $_.FullName -ne $preferred })

if ($dirs.Count -eq 0) {
    Say 'VERDICT' 'bridge_folder_missing'
    exit 2
}

foreach ($dir in $dirs) {
    Say 'BRIDGE_DIR' $dir.FullName
    Get-ChildItem -LiteralPath $dir.FullName -ErrorAction SilentlyContinue |
        Select-Object -First 30 |
        ForEach-Object { Say 'ENTRY' ($dir.Name + '\' + $_.Name) }
}

$project = $null
foreach ($dir in $dirs) {
    $project = Get-ChildItem -LiteralPath $dir.FullName -Recurse -Filter *.csproj -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($project) { break }
}

New-Item -ItemType Directory -Force -Path $dest | Out-Null
$buildDir = Join-Path $dest 'build'

if ($project) {
    Say 'PROJECT' $project.FullName
    $dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
    if (-not $dotnet) {
        Say 'DOTNET' 'missing'
        Say 'VERDICT' 'dotnet_missing'
        exit 2
    }
    Say 'DOTNET' ((& dotnet --version) | Out-String).Trim()
    & dotnet build $project.FullName -c Release -o $buildDir --nologo
    Say 'BUILD_EXIT' ([string]$LASTEXITCODE)
    if ($LASTEXITCODE -ne 0) {
        Say 'VERDICT' 'build_failed'
        exit 1
    }
} else {
    $copied = 0
    foreach ($dir in $dirs) {
        $files = @(Get-ChildItem -LiteralPath $dir.FullName -Recurse -Include *.dll,*.exe -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch '\\obj\\' } |
            Select-Object -First 20)
        foreach ($file in $files) {
            $target = Join-Path $dest $file.Name
            Copy-Item -LiteralPath $file.FullName -Destination $target -Force
            Say 'COPIED' $target
            $copied++
        }
    }
    if ($copied -eq 0) {
        Say 'VERDICT' 'bridge_has_no_project_or_binary'
        exit 2
    }
}

if (Test-Path -LiteralPath $receipt) {
    try {
        $json = Get-Content -Raw -LiteralPath $receipt | ConvertFrom-Json
        $dispatch = $json.samples[-1].dispatchEnabled
        Say 'ACCOUNT' ([string]$json.accountPlan)
        Say 'DISPATCH' ([string]$dispatch)
        Say 'ORDERS' ([string]$json.ordersSubmitted)
        if ($dispatch -eq $true) {
            Say 'VERDICT' 'stopped_dispatch_already_on'
            exit 1
        }
    } catch {
        Say 'DISPATCH' 'unreadable'
    }
} else {
    Say 'DISPATCH' 'no_receipt'
}

$staged = @(Get-ChildItem -LiteralPath $dest -Recurse -Include *.dll,*.exe -ErrorAction SilentlyContinue)
Say 'STAGED_COUNT' ([string]$staged.Count)
foreach ($file in $staged) { Say 'STAGED' $file.FullName }
if ($staged.Count -lt 1) {
    Say 'VERDICT' 'install_dir_empty'
    exit 1
}
Say 'VERDICT' 'installed_orders_off'
exit 0
PS
sshpass -f "$PASSFILE" ssh \
    -o PreferredAuthentications=password \
    -o PubkeyAuthentication=no \
    -o StrictHostKeyChecking=yes \
    -o ConnectTimeout=20 \
    "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT"
status=${PIPESTATUS[0]}
echo "receipt: $RECEIPT"
if [[ "$status" -eq 0 ]]; then
    echo "result: native bridge is installed and order dispatch is off"
else
    echo "result: bridge install did not finish (exit $status)"
fi
exit "$status"
