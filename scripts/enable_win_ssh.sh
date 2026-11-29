#!/bin/bash
# Turn on OpenSSH inside the Windows VM from Ubuntu, using the WinRM port
# that is already open. The password is typed at this prompt and is not stored.
read -r -p "Windows user [Administrator]: " WIN_USER </dev/tty
WIN_USER="${WIN_USER:-Administrator}"
read -r -s -p "Password: " WIN_PASS </dev/tty
echo
export WIN_HOST=192.168.122.56
export WIN_USER WIN_PASS
python3 - << 'PY'
import os, sys
try:
    import winrm
except ImportError:
    sys.stderr.write("pywinrm is not installed\n")
    sys.exit(2)
host = os.environ["WIN_HOST"]
user = os.environ["WIN_USER"]
password = os.environ["WIN_PASS"]
ps = r"""
Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0
Set-Service -Name sshd -StartupType Automatic
Start-Service sshd
if (-not (Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -DisplayName 'OpenSSH Server (sshd)' -Enabled True -Direction Inbound -Protocol TCP -Action Allow -LocalPort 22 | Out-Null
}
Get-Service sshd | Select-Object Status, StartType | Format-List | Out-String
"""
names = [user] if "\\" in user else [user, "WIN-8RBKMUF4V8S\\" + user]
for name in names:
    for transport in ("ntlm", "basic"):
        try:
            session = winrm.Session(
                host,
                auth=(name, password),
                transport=transport,
                operation_timeout_sec=300,
                read_timeout_sec=330,
            )
            probe = session.run_cmd("hostname")
        except Exception as exc:
            print("%s %s: %s" % (transport, name, exc))
            continue
        print("%s %s: probe %s" % (transport, name, probe.status_code))
        if probe.status_code != 0:
            continue
        result = session.run_ps(ps)
        sys.stdout.buffer.write(result.std_out or b"")
        sys.stderr.buffer.write(result.std_err or b"")
        print("enable %s" % result.status_code)
        sys.exit(0 if result.status_code == 0 else 1)
sys.exit(1)
PY
status=$?
unset WIN_PASS
if [[ "$status" -eq 2 ]]; then
    echo "Run: python3 -m pip install --user pywinrm"
    exit 2
fi
if timeout 5 bash -c 'echo >/dev/tcp/192.168.122.56/22' 2>/dev/null; then
    echo "result: SSH port is open"
else
    echo "result: SSH port is still closed"
fi
exit "$status"
