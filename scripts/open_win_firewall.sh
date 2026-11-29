#!/bin/bash
# Open Windows firewall port 22 and set a new Administrator password.
# The current WinRM login is the blank password. The new password is typed
# at this prompt and is not stored.
read -r -s -p "New Administrator password (letters and numbers only): " P </dev/tty
echo
case "$P" in
    *[!A-Za-z0-9]*|"") echo "Use letters and numbers only."; exit 1 ;;
esac
export P
python3 - << 'PY'
import os, sys
import winrm
password = os.environ["P"]
session = winrm.Session(
    "192.168.122.56",
    auth=("Administrator", ""),
    transport="ntlm",
    operation_timeout_sec=120,
    read_timeout_sec=150,
)
ps = r"""
$np = '%s'
$rule = Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue
if (-not $rule) {
  New-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -DisplayName 'OpenSSH Server (sshd)' -Enabled True -Direction Inbound -Protocol TCP -Action Allow -LocalPort 22 -Profile Any | Out-Null
} else {
  Set-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -Enabled True -Action Allow -Profile Any
}
net user Administrator $np | Out-String
Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' | Format-List Name,Enabled,Profile,Action | Out-String
""" % password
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
