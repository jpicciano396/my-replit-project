#!/bin/bash
# See whether the Windows VM is up and whether SSH answers.
# Does not start the VM, close Quantower, copy a DLL, or send an order.
set -u
WIN_IP="${WIN_IP:-192.168.122.56}"
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/windows-vm-$(date -u +%Y%m%dT%H%M%SZ).txt"
exec > >(tee "$RECEIPT") 2>&1

echo "VM_LIST_BEGIN"
if command -v virsh >/dev/null 2>&1; then
    virsh list --all || true
else
    echo "virsh missing"
fi
echo "VM_LIST_END"

dom=""
state="unknown"
if command -v virsh >/dev/null 2>&1; then
    dom=$(virsh list --all --name | grep -Ei 'windows|txsniper' | head -1 || true)
    if [[ -n "$dom" ]]; then
        state=$(virsh domstate "$dom" 2>/dev/null || echo unknown)
    else
        dom="none"
    fi
else
    dom="none"
fi
echo "VM_NAME $dom"
echo "VM_STATE $state"

if ping -c 2 -W 2 "$WIN_IP" >/dev/null 2>&1; then
    echo "PING up"
else
    echo "PING down"
fi

port="closed"
if timeout 5 bash -c "echo >/dev/tcp/${WIN_IP}/22" 2>/dev/null; then
    port="open"
fi
echo "PORT22 $port"
echo "DLL_REPLACED no"
echo "ORDERS_SUBMITTED_BY_SCRIPT 0"

verdict="vm_not_reachable"
if [[ "$state" == "shut off" ]]; then
    verdict="vm_shut_off"
elif [[ "$port" == "open" ]]; then
    verdict="vm_up_ssh_port_open"
elif [[ "$state" == "running" ]]; then
    verdict="vm_running_ssh_closed"
fi
echo "VERDICT $verdict"
echo "receipt: $RECEIPT"
if [[ "$verdict" == "vm_up_ssh_port_open" ]]; then
    echo "result: the Windows VM is up and port 22 is open. The DLL was not copied. No order was sent."
elif [[ "$verdict" == "vm_running_ssh_closed" ]]; then
    echo "result: the Windows VM is running and SSH is not answering. The DLL was not copied. No order was sent."
elif [[ "$verdict" == "vm_shut_off" ]]; then
    echo "result: the Windows VM is shut off. It was not started. The DLL was not copied. No order was sent."
else
    echo "result: the Windows VM could not be reached. The DLL was not copied. No order was sent."
fi
exit 0
