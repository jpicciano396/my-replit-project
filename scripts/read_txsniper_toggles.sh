#!/bin/bash
# Read the lock on the TxSniper dashboard switches in /root/txsniper.
# Does not change either switch and does not send an order.
set -u
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/txsniper-toggles-$(date -u +%Y%m%dT%H%M%SZ).txt"
{
python3 - << 'PY'
import os, re
from urllib.request import Request, urlopen

root = "/root/txsniper"
needles = ("order routing", "order execution", "automatic routing", "routing configured", "automatic order")
skip_dirs = {"node_modules", ".git", "devita", "devita_web"}

def emit(line):
    print(line, flush=True)

emit("ROOT " + root)
if not os.path.isdir(root):
    emit("VERDICT txsniper_root_missing")
    raise SystemExit(0)

dash = os.path.join(root, "app", "txsniper_realtime_dashboard.js")
gate = os.path.join(root, "app", "txsniper_secure_dashboard_gateway.js")
for path in (dash, gate):
    if os.path.isfile(path):
        emit("DASHBOARD_FILE %s %s" % (os.path.getsize(path), path))
    else:
        emit("ABSENT " + path)

hits = 0
for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = [name for name in dirnames if name not in skip_dirs and "devita" not in name.lower()]
    for name in filenames:
        path = os.path.join(dirpath, name)
        if not name.endswith((".js", ".mjs", ".html", ".json", ".css", ".vue", ".tsx")):
            continue
        try:
            if os.path.getsize(path) > 2000000:
                continue
            text = open(path, "r", encoding="utf-8", errors="replace").read()
        except OSError:
            continue
        lower = text.lower()
        if not any(needle in lower for needle in needles):
            continue
        emit("TOGGLE_FILE " + path)
        for needle in needles:
            start = 0
            while hits < 30:
                idx = lower.find(needle, start)
                if idx < 0:
                    break
                snippet = re.sub(r"\s+", " ", text[max(0, idx - 120):idx + 180]).strip()
                emit("SNIPPET " + snippet)
                hits += 1
                start = idx + len(needle)
        if hits >= 30:
            break
    if hits >= 30:
        break
if hits == 0:
    emit("TOGGLE_FILE none")

def fetch(url):
    req = Request(url, headers={"User-Agent": "txsniper-toggle-read"})
    with urlopen(req, timeout=3) as resp:
        return resp.read(300000).decode("utf-8", "replace")

for url in ("http://127.0.0.1:8091/", "http://127.0.0.1:8090/"):
    try:
        page = fetch(url)
    except Exception as exc:
        emit("PAGE_CLOSED " + url + " " + str(exc)[:80])
        continue
    emit("PAGE " + url + " bytes=" + str(len(page)))
    refs = re.findall(r'(?:src|href)=["\']([^"\']+\.(?:js|mjs|html))', page, re.I)
    for ref in refs[:12]:
        if ref.startswith("http"):
            asset = ref
        elif ref.startswith("/"):
            asset = "http://127.0.0.1:8091" + ref
        else:
            asset = "http://127.0.0.1:8091/" + ref
        try:
            body = fetch(asset)
        except Exception:
            continue
        low = body.lower()
        if any(needle in low for needle in needles):
            emit("ASSET_HIT " + asset)
            idx = min(low.find(needle) for needle in needles if needle in low)
            emit("SNIPPET " + re.sub(r"\s+", " ", body[max(0, idx - 120):idx + 180]).strip())

emit("SWITCHES_CHANGED 0")
emit("ORDERS_SUBMITTED_BY_SCRIPT 0")
emit("VERDICT txsniper_toggles_read")
PY
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q '^TOGGLE_FILE none$' "$RECEIPT" && ! grep -a -q '^ASSET_HIT ' "$RECEIPT"; then
    echo "result: /root/txsniper does not contain the switch labels. No switch was changed. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT txsniper_toggles_read' "$RECEIPT"; then
    echo "result: the TxSniper dashboard switch text is listed above. No switch was changed. No order was sent."
    exit 0
fi
echo "result: the TxSniper dashboard was not read. No switch was changed. No order was sent."
exit 0
