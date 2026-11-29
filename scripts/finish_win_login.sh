#!/bin/bash
# Finish Windows login from Ubuntu.
# WinRM is already signed in with a blank password. This relaxes the local
# password rules, sets a new Administrator password, and checks SSH.
set -u
umask 077
PASSFILE=/root/.win_admin_password
python3 - << 'PY'
import secrets, string
alphabet = string.ascii_letters + string.digits
body = "".join(secrets.choice(alphabet) for _ in range(16))
open("/root/.win_admin_password", "w").write("Aa1!" + body)
PY
chmod 600 "$PASSFILE"
export PASSFILE
python3 - << 'PY'
import base64, sys
import winrm
password = open("/root/.win_admin_password").read()
encoded = base64.b64encode(password.encode("utf-16-le")).decode("ascii")
session = winrm.Session(
    "192.168.122.56",
    auth=("Administrator", ""),
    transport="ntlm",
    operation_timeout_sec=180,
    read_timeout_sec=200,
)
ps = r"""
$np = [System.Text.Encoding]::Unicode.GetString([System.Convert]::FromBase64String('%s'))
$cfg = @'
[Unicode]
Unicode=yes
[System Access]
MinimumPasswordAge = 0
MaximumPasswordAge = 42
MinimumPasswordLength = 8
PasswordComplexity = 0
PasswordHistorySize = 0
[Version]
signature="$CHICAGO$"
Revision=1
'@
Set-Content -Path C:\Windows\Temp\txsec.cfg -Value $cfg -Encoding Unicode
$sec = secedit /configure /db C:\Windows\Temp\txsec.sdb /cfg C:\Windows\Temp\txsec.cfg /areas SECURITYPOLICY
Write-Output ($sec | Out-String)
Remove-Item C:\Windows\Temp\txsec.cfg -Force -ErrorAction SilentlyContinue
$out = net user Administrator $np 2>&1 | Out-String
Write-Output $out
Write-Output ("NET_USER_EXIT " + $LASTEXITCODE)
$dll = 'C:\Quantower\Settings\Scripts\Strategies\TxSniperCoreStrike\TxSniperCoreStrike.dll'
$exe = 'C:\Quantower\Quantower.exe'
if (Test-Path -LiteralPath $dll) { Write-Output 'DLL_FOUND' } else { Write-Output 'DLL_MISSING' }
if (Test-Path -LiteralPath $exe) { Write-Output 'QUANTOWER_FOUND' } else { Write-Output 'QUANTOWER_MISSING' }
""" % encoded
result = session.run_ps(ps)
text = (result.std_out or b"").decode("utf-8", "replace")
sys.stdout.write(text)
if "The command completed successfully" in text or "NET_USER_EXIT 0" in text:
    print("password status set")
    sys.exit(0)
print("password status notset")
sys.exit(1)
PY
status=$?
if [[ "$status" -ne 0 ]]; then
    echo "Windows did not accept the new password. SSH was not changed."
    exit "$status"
fi
if ! command -v sshpass >/dev/null 2>&1; then
    apt-get install -y sshpass >/tmp/sshpass-install.log
fi
if sshpass -f "$PASSFILE" ssh -o PreferredAuthentications=password -o PubkeyAuthentication=no -o StrictHostKeyChecking=yes -o ConnectTimeout=15 Administrator@192.168.122.56 "echo SSH_OK"; then
    echo "result: SSH login works"
    echo "Password file: $PASSFILE"
else
    echo "result: password was set but SSH login failed"
    exit 1
fi
