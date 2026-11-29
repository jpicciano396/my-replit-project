#!/bin/bash
# Open Windows firewall port 22 and set a new Administrator password.
# The current WinRM login is the blank password. The new password is typed
# at this prompt and is not stored.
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
$rule = Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue
if (-not $rule) {
  New-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -DisplayName 'OpenSSH Server (sshd)' -Enabled True -Direction Inbound -Protocol TCP -Action Allow -LocalPort 22 -Profile Any | Out-Null
} else {
  Set-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -Enabled True -Action Allow -Profile Any
}
net user Administrator $np | Out-String
Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' | Format-List Name,Enabled,Profile,Action | Out-String
""" % encoded
result = session.run_ps(ps)
sys.stdout.buffer.write(result.std_out or b"")
err = result.std_err or b""
if b"CLIXML" not in err:
    sys.stderr.buffer.write(err)
print("firewall status %s" % result.status_code)
sys.exit(0 if result.status_code == 0 else 1)
PY
status=$?
unset P
if timeout 5 bash -c 'echo >/dev/tcp/192.168.122.56/22' 2>/dev/null; then
    echo "result: SSH port is open"
else
    echo "result: SSH port is still closed"
fi
exit "$status"
