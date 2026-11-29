#!/bin/bash
# Set the Windows Administrator password through WinRM.
# The current WinRM login is blank. The new password is typed here and is not stored.
read -r -s -p "New Administrator password: " P </dev/tty
echo
P=${P//$'\r'/}
if [[ -z "$P" ]]; then
    echo "Password was empty. Type a password, then press Enter."
    exit 1
fi
export P
python3 - << 'PY'
import base64, os, sys
import winrm
password = os.environ["P"]
encoded = base64.b64encode(password.encode("utf-16-le")).decode("ascii")
session = winrm.Session(
    "192.168.122.56",
    auth=("Administrator", ""),
    transport="ntlm",
    operation_timeout_sec=120,
    read_timeout_sec=150,
)
ps = r"""
$np = [System.Text.Encoding]::Unicode.GetString([System.Convert]::FromBase64String('%s'))
$out = net user Administrator $np 2>&1 | Out-String
Write-Output $out
Write-Output ("NET_USER_EXIT " + $LASTEXITCODE)
""" % encoded
result = session.run_ps(ps)
text = (result.std_out or b"").decode("utf-8", "replace")
sys.stdout.write(text)
if b"CLIXML" not in (result.std_err or b""):
    sys.stderr.buffer.write(result.std_err or b"")
if "The command completed successfully" in text or "NET_USER_EXIT 0" in text:
    print("password status set")
    sys.exit(0)
print("password status notset")
sys.exit(1)
PY
status=$?
unset P
exit "$status"
