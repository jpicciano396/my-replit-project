#!/bin/bash
# Build the automated versions of the three strategies that are only
# present as ManualAlerts DLLs. Adaptive momentum already has NativeR6.
# A ManualAlerts compile flag is removed only when the project source
# uses that flag. This does not activate a strategy and does not submit an order.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/automated-strategies-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-automated.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
function Say([string]$Name, [string]$Value) {
    Write-Output ($Name + ' ' + $Value)
    [Console]::Out.Flush()
}

$strategies = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin\Scripts\Strategies'
$research = 'C:\TxSniperResearch'
$stageRoot = 'C:\ProgramData\TxSniper\Bridge\automated'
New-Item -ItemType Directory -Force -Path $stageRoot | Out-Null

$momentum = Join-Path $strategies 'TxSniperAdaptive20NativeR6.dll'
if (Test-Path -LiteralPath $momentum) { Say 'AUTOMATED' 'adaptive-momentum-20 TxSniperAdaptive20NativeR6.dll' }
else { Say 'MISSING' 'adaptive-momentum-20 TxSniperAdaptive20NativeR6.dll' }

function Get-AutomatedProject([string]$Pattern) {
    if (-not (Test-Path -LiteralPath $research)) { return $null }
    $dirs = @(Get-ChildItem -LiteralPath $research -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match $Pattern -and $_.Name -notmatch 'MANUAL_ALERT' })
    $projects = @()
    foreach ($dir in $dirs) {
        $projects += @(Get-ChildItem -LiteralPath $dir.FullName -Recurse -Filter *.csproj -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -notmatch 'ManualAlert' })
    }
    if ($projects.Count -eq 0) {
        $dirs = @(Get-ChildItem -LiteralPath $research -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -match $Pattern })
        foreach ($dir in $dirs) {
            $projects += @(Get-ChildItem -LiteralPath $dir.FullName -Recurse -Filter *.csproj -ErrorAction SilentlyContinue)
        }
    }
    return $projects | Sort-Object LastWriteTime -Descending | Select-Object -First 1
}

$script:failed = $false
function Build-Automated([string]$Label, [string]$Pattern) {
    $project = Get-AutomatedProject $Pattern
    if (-not $project) {
        Say 'AUTOMATED_SOURCE_MISSING' $Label
        $script:failed = $true
        return
    }
    Say 'PROJECT' ($Label + ' ' + $project.FullName)
    $tree = @(Get-ChildItem -LiteralPath $project.DirectoryName -Recurse -Filter *.cs -ErrorAction SilentlyContinue)
    $usesFlag = $false
    foreach ($file in $tree) {
        if (Select-String -LiteralPath $file.FullName -Pattern 'MANUAL_ALERTS|ManualAlerts' -Quiet) {
            $usesFlag = $true
            break
        }
    }
    $projText = Get-Content -Raw -LiteralPath $project.FullName
    $defines = @('TRACE')
    foreach ($match in [regex]::Matches($projText, 'DefineConstants>([^<]+)')) {
        foreach ($part in ($match.Groups[1].Value -split ';')) {
            $token = $part.Trim()
            if ($token -and $token -notmatch '\$\(' -and $token -notmatch 'MANUAL_ALERT') {
                if ($defines -notcontains $token) { $defines += $token }
            }
        }
    }
    $out = Join-Path $stageRoot $Label
    New-Item -ItemType Directory -Force -Path $out | Out-Null
    $buildArgs = @('build', $project.FullName, '-c', 'Release', '-o', $out, '--nologo')
    if ($usesFlag -or $projText -match 'MANUAL_ALERT') {
        $buildArgs += @('-p:DefineConstants=' + ($defines -join ';'), '-p:ManualAlerts=false')
        Say 'BUILD_MODE' ($Label + ' automated_constants')
    } else {
        Say 'BUILD_MODE' ($Label + ' project_default')
    }
    & dotnet @buildArgs
    Say 'BUILD_EXIT' ($Label + ' ' + [string]$LASTEXITCODE)
    if ($LASTEXITCODE -ne 0) {
        $script:failed = $true
        return
    }
    $built = @(Get-ChildItem -LiteralPath $out -Filter *.dll -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notmatch 'ManualAlert' })
    if ($built.Count -lt 1) {
        Say 'BUILD_OUTPUT_MISSING' $Label
        $script:failed = $true
        return
    }
    $dest = Join-Path $strategies $built[0].Name
    Copy-Item -LiteralPath $built[0].FullName -Destination $dest -Force
    Say 'AUTOMATED' ($Label + ' ' + $built[0].Name)
}

foreach ($item in @(
    @{ Name = 'adaptive-time-20'; Pattern = 'TIME20|Time20' },
    @{ Name = 'corestrike-v51'; Pattern = 'CORESTRIKE_V51|CoreStrikeV51' },
    @{ Name = 'vwap-strong-10'; Pattern = 'VWAP|Vwap' }
)) {
    Build-Automated $item.Name $item.Pattern
}

$procs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -eq 'Starter.exe' -and $_.ExecutablePath -like '*TxSniper_Quantower_Compat*' })
if ($procs.Count -gt 0) { Say 'QUANTOWER' ('running pid=' + $procs[0].ProcessId) } else { Say 'QUANTOWER' 'not_running' }
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
if (-not $script:failed) {
    Say 'VERDICT' 'automated_builds_installed_not_activated'
    [Console]::Out.Flush()
    exit 0
}
Say 'VERDICT' 'automated_source_missing'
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
if grep -q '^VERDICT automated_builds_installed_not_activated$' "$RECEIPT"; then
    echo "result: automated strategy builds are installed. None were activated. No order was sent."
    exit 0
fi
echo "result: one or more automated strategy sources were not found. No order was sent."
exit 2
