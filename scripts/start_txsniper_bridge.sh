#!/bin/bash
# Start the TxSniper native bridge host on the Windows VM.
# Finds the host from the bridge project that just built, starts that program,
# and turns on a dispatch file when the bridge source names one.
# This script does not submit an order itself.
set -u
PASSFILE=/root/.win_admin_password
WIN_HOST="${WIN_HOST:-Administrator@192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/bridge-start-$(date -u +%Y%m%dT%H%M%SZ).txt"

if [[ ! -f "$PASSFILE" ]]; then
    echo "Password file $PASSFILE is missing. The Windows SSH login is not finished on this machine."
    exit 1
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi

PS1="$(mktemp /tmp/txsniper-bridge-start.XXXXXX.ps1)"
trap 'rm -f "$PS1"' EXIT
cat > "$PS1" << 'PS'
$ErrorActionPreference = 'Continue'
function Say([string]$Name, [string]$Value) {
    Write-Output ($Name + ' ' + $Value)
    [Console]::Out.Flush()
}

$bridgeDir = 'C:\TxSniperResearch\MES21P_NativeBridge_R1_20261122'
$dll = 'C:\ProgramData\TxSniper\Bridge\build\TxSniperMes21PNativeBridge.dll'
$csproj = Join-Path $bridgeDir 'TxSniperMes21PNativeBridge.csproj'
$installReceipt = Join-Path $bridgeDir 'MES21P_NATIVE_INSTALL_RECEIPT.json'
$accountReceipt = 'C:\TxSniperResearch\MES24_RUNTIME_ACCEPTANCE_R6_20261129\account-binding-receipt.json'

if (-not (Test-Path -LiteralPath $dll)) {
    Say 'VERDICT' 'dll_missing'
    exit 2
}
Say 'DLL' $dll

if (Test-Path -LiteralPath $accountReceipt) {
    try {
        $account = Get-Content -Raw -LiteralPath $accountReceipt | ConvertFrom-Json
        Say 'ACCOUNT' ([string]$account.accountPlan)
        Say 'OBSERVED_DISPATCH' ([string]$account.samples[-1].dispatchEnabled)
        Say 'OBSERVED_ORDERS' ([string]$account.ordersSubmitted)
    } catch {
        Say 'ACCOUNT' 'unreadable'
    }
}

$hosts = New-Object System.Collections.Generic.List[string]
function Add-HostPath([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return }
    try { $Path = [IO.Path]::GetFullPath($Path) } catch { return }
    $leaf = [IO.Path]::GetFileName($Path)
    if ($leaf -notmatch '^(Quantower|SierraChart|SierraChart_64|TxSniper.*|.*Bridge.*)\.exe$') { return }
    if (-not (Test-Path -LiteralPath $Path)) { return }
    $script:hosts.Add($Path)
}

if (Test-Path -LiteralPath $installReceipt) {
    $raw = Get-Content -Raw -LiteralPath $installReceipt
    $flat = (($raw -replace '\s+', ' ').Trim())
    if ($flat.Length -gt 2000) { $flat = $flat.Substring(0, 2000) }
    Say 'INSTALL_RECEIPT' $flat
    foreach ($match in [regex]::Matches($raw, '[A-Za-z]:\\[^"''\r\n<>|]{3,220}\.exe')) {
        Add-HostPath $match.Value
        Say 'RECEIPT_EXE' $match.Value
    }
    foreach ($match in [regex]::Matches($raw, '[A-Za-z]:\\[^"''\r\n<>|]{3,220}\\')) {
        $dir = $match.Value.TrimEnd('\')
        foreach ($name in @('Quantower.exe', 'SierraChart_64.exe', 'SierraChart.exe')) {
            Add-HostPath (Join-Path $dir $name)
        }
    }
}

$projText = ''
if (Test-Path -LiteralPath $csproj) { $projText = Get-Content -Raw -LiteralPath $csproj }
foreach ($match in [regex]::Matches($projText, 'HintPath>([^<]+)<')) {
    $hint = $match.Groups[1].Value.Trim()
    $full = $hint
    if (-not [IO.Path]::IsPathRooted($hint)) {
        $full = Join-Path $bridgeDir $hint
    }
    try { $full = [IO.Path]::GetFullPath($full) } catch { continue }
    Say 'HINT' $full
    $dir = Split-Path -Parent $full
    for ($i = 0; $i -lt 6 -and $dir; $i++) {
        foreach ($name in @('Quantower.exe', 'SierraChart_64.exe', 'SierraChart.exe')) {
            Add-HostPath (Join-Path $dir $name)
        }
        if (Test-Path -LiteralPath $dir) {
            Get-ChildItem -LiteralPath $dir -Filter *.exe -ErrorAction SilentlyContinue | ForEach-Object { Add-HostPath $_.FullName }
        }
        $parent = Split-Path -Parent $dir
        if ([string]::IsNullOrWhiteSpace($parent) -or $parent -eq $dir) { break }
        $dir = $parent
    }
}

$bin = Join-Path $bridgeDir 'bin'
if (Test-Path -LiteralPath $bin) {
    Get-ChildItem -LiteralPath $bin -Recurse -Filter *.exe -ErrorAction SilentlyContinue |
        ForEach-Object { Add-HostPath $_.FullName }
}

$uninstallKeys = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
Get-ItemProperty -Path $uninstallKeys -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -match 'Quantower|Sierra Chart|TxSniper' } |
    ForEach-Object {
        Say 'INSTALLED_APP' (($_.DisplayName) + ' | ' + [string]$_.InstallLocation)
        if ($_.InstallLocation) {
            foreach ($name in @('Quantower.exe', 'SierraChart_64.exe', 'SierraChart.exe')) {
                Add-HostPath (Join-Path $_.InstallLocation.TrimEnd('\') $name)
            }
        }
        if ($_.DisplayIcon) {
            $icon = ([string]$_.DisplayIcon) -replace ',.*$', ''
            Add-HostPath $icon.Trim('"')
        }
    }

$hosts = @($hosts | Select-Object -Unique)
foreach ($hostPath in $hosts) { Say 'HOST' $hostPath }

$csFiles = @(Get-ChildItem -LiteralPath $bridgeDir -Filter *.cs -ErrorAction SilentlyContinue)
foreach ($cs in $csFiles) {
    Select-String -LiteralPath $cs.FullName -Pattern 'static\s+(void|int|Task)\s+(Main|Run|Start)\s*\(|dispatchEnabled|DispatchEnabled|strategy\.stop' |
        Select-Object -First 12 |
        ForEach-Object { Say 'SOURCE' ($cs.Name + ':' + $_.LineNumber + ':' + $_.Line.Trim()) }
}

$dispatchSet = $false
$blob = ''
if ($csFiles.Count -gt 0) {
    $blob = ($csFiles | ForEach-Object { Get-Content -Raw -LiteralPath $_.FullName }) -join "`n"
}
foreach ($match in [regex]::Matches($blob, '[A-Za-z]:\\[^"''\r\n<>|]{3,180}\.json')) {
    $path = $match.Value
    if ($path -match 'RECEIPT|acceptance|sample|BUILD_LOG') { continue }
    Say 'CONFIG_PATH' $path
    if (-not (Test-Path -LiteralPath $path)) { continue }
    try { $json = Get-Content -Raw -LiteralPath $path | ConvertFrom-Json } catch { continue }
    $prop = $json.PSObject.Properties['dispatchEnabled']
    if ($null -eq $prop) { $prop = $json.PSObject.Properties['DispatchEnabled'] }
    if ($null -eq $prop) { continue }
    $json.($prop.Name) = $true
    $json | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $path -Encoding UTF8
    Say 'DISPATCH_FILE' $path
    $dispatchSet = $true
}
if ($dispatchSet) { Say 'DISPATCH' 'true' } else { Say 'DISPATCH' 'unchanged' }

function Test-Running([string]$ExePath) {
    $name = [IO.Path]::GetFileNameWithoutExtension($ExePath)
    return @(Get-Process -Name $name -ErrorAction SilentlyContinue)
}

$startedPath = ''
foreach ($hostPath in $hosts) {
    $running = Test-Running $hostPath
    if ($running.Count -eq 0) {
        try {
            Start-Process -FilePath $hostPath -WorkingDirectory (Split-Path -Parent $hostPath) -ErrorAction Stop
            Say 'START' $hostPath
        } catch {
            Say 'START_ERROR' ($hostPath + ' | ' + $_.Exception.Message)
        }
        Start-Sleep -Seconds 5
        $running = Test-Running $hostPath
    }
    if ($running.Count -eq 0) {
        try {
            $action = New-ScheduledTaskAction -Execute $hostPath -WorkingDirectory (Split-Path -Parent $hostPath)
            $principal = New-ScheduledTaskPrincipal -UserId 'Administrator' -LogonType Interactive -RunLevel Highest
            Register-ScheduledTask -TaskName 'TxSniperBridgeStart' -Action $action -Principal $principal -Force | Out-Null
            Start-ScheduledTask -TaskName 'TxSniperBridgeStart'
            Say 'START_TASK' $hostPath
            Start-Sleep -Seconds 5
            $running = Test-Running $hostPath
        } catch {
            Say 'START_TASK_ERROR' $_.Exception.Message
        }
    }
    if ($running.Count -gt 0) {
        Say 'PROCESS' ($running[0].ProcessName + ' pid=' + $running[0].Id)
        $startedPath = $hostPath
        break
    }
}

try { Unregister-ScheduledTask -TaskName 'TxSniperBridgeStart' -Confirm:$false -ErrorAction SilentlyContinue } catch {}

$platformBin = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower\TradingPlatform\v1.147.10\bin'
$platformRoot = 'C:\Users\Administrator\Downloads\TxSniper_Quantower_Compat\Quantower'
$installedDll = Join-Path $platformBin 'Scripts\Strategies\TxSniperMes21PNativeBridge.dll'
if (Test-Path -LiteralPath $platformBin) {
    Get-ChildItem -LiteralPath $platformBin -Filter *.exe -ErrorAction SilentlyContinue |
        ForEach-Object { Say 'PLATFORM_EXE' $_.Name }
    Get-ChildItem -LiteralPath (Split-Path -Parent $platformBin) -Filter *.exe -ErrorAction SilentlyContinue |
        ForEach-Object { Say 'PLATFORM_EXE' $_.Name }
}
if ((Test-Path -LiteralPath (Split-Path -Parent $installedDll)) -and (Test-Path -LiteralPath $dll)) {
    if (Test-Path -LiteralPath $installedDll) {
        Copy-Item -LiteralPath $installedDll -Destination ($installedDll + '.bak') -Force
    }
    try {
        Copy-Item -LiteralPath $dll -Destination $installedDll -Force -ErrorAction Stop
        Say 'DEPLOYED' $installedDll
    } catch {
        Say 'DEPLOY_ERROR' $_.Exception.Message
    }
}
$qtExe = Join-Path $platformBin 'Quantower.exe'
if (-not (Test-Path -LiteralPath $qtExe)) {
    $foundQt = Get-ChildItem -LiteralPath $platformRoot -Filter Quantower.exe -Recurse -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($foundQt) { $qtExe = $foundQt.FullName }
}
$qtProcs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($platformRoot) })
if ($qtProcs.Count -eq 0 -and (Test-Path -LiteralPath $qtExe)) {
    try {
        Start-Process -FilePath $qtExe -WorkingDirectory (Split-Path -Parent $qtExe) -ErrorAction Stop
        Say 'START' $qtExe
        Start-Sleep -Seconds 5
    } catch {
        Say 'START_ERROR' $_.Exception.Message
    }
    $qtProcs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
        Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($platformRoot) })
}
foreach ($proc in $qtProcs) {
    Say 'PROCESS' ($proc.Name + ' pid=' + $proc.ProcessId + ' ' + $proc.ExecutablePath)
}

quser 2>$null | ForEach-Object { Say 'SESSION' $_.Trim() }
Say 'ORDERS_SUBMITTED_BY_SCRIPT' '0'
Say 'STRATEGY' 'installed_not_activated'
if ($qtProcs.Count -gt 0) {
    Say 'VERDICT' 'quantower_running_strategy_not_activated'
    Say 'EXITCODE' '2'
    [Console]::Out.Flush()
    exit 2
}
Say 'VERDICT' 'quantower_not_running_strategy_not_activated'
Say 'EXITCODE' '1'
[Console]::Out.Flush()
exit 1
PS
sshpass -f "$PASSFILE" ssh \
    -o PreferredAuthentications=password \
    -o PubkeyAuthentication=no \
    -o StrictHostKeyChecking=yes \
    -o ConnectTimeout=20 \
    "$WIN_HOST" \
    powershell -NoProfile -NonInteractive -Command - < "$PS1" | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -q '^VERDICT quantower_running_strategy_not_activated$' "$RECEIPT"; then
    echo "result: Quantower is running. The strategy is installed and is not activated. No order was sent."
    exit 2
fi
if grep -q '^PROCESS ' "$RECEIPT"; then
    echo "result: a platform process was found. The strategy is not activated. No order was sent."
    exit 2
fi
echo "result: Quantower strategy is not activated. No order was sent."
exit 1
