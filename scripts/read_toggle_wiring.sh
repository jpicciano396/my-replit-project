#!/bin/bash
# Print what the TxSniper dashboard page sends to the server when its switches
# are clicked, and where the server keeps that state. Read only. Does not change
# a switch and does not send an order.
set -u
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/toggle-wiring-$(date -u +%Y%m%dT%H%M%SZ).txt"
{
python3 - << 'PY'
import os, re

public_dir = "/root/txsniper/public"
page_path = os.path.join(public_dir, "txsniper-mes.html")
gateway_path = "/root/txsniper/app/txsniper_secure_dashboard_gateway.js"
realtime_path = "/root/txsniper/app/txsniper_realtime_dashboard.js"

def redact(text):
    text = re.sub(r"(?i)\b(bearer)\s+[^\s'\"`,;)]+", r"\1 [redacted]", text)
    text = re.sub(
        r"(?i)([A-Za-z0-9_]*(?:token|secret|password|passwd|api[_-]?key|authorization|cookie)[A-Za-z0-9_]*)(\s*[:=]\s*[\"'`]?)([^\s'\"`,;)]{6,})",
        r"\1\2[redacted]",
        text,
    )
    text = re.sub(r"(?=[A-Za-z0-9+/=\-]*\d)(?=[A-Za-z0-9+/=\-]*[A-Z])(?=[A-Za-z0-9+/=\-]*[a-z])[A-Za-z0-9+/=\-]{40,}", "[redacted]", text)
    return text

def emit(line):
    print(redact(line), flush=True)

def read(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as handle:
            return redact(handle.read())
    except OSError as exc:
        emit("UNREADABLE " + path + " " + str(exc.strerror))
        return ""

def around(label, text, pattern, width, limit):
    count = 0
    for match in re.finditer(pattern, text, re.I):
        start = max(0, match.start() - width)
        end = min(len(text), match.end() + width)
        emit(label + " " + re.sub(r"\s+", " ", text[start:end]).strip())
        count += 1
        if count >= limit:
            break
    if count == 0:
        emit(label + " none")

def unique(label, text, pattern, limit):
    seen = []
    for match in re.finditer(pattern, text, re.I):
        value = match.group(1)
        if value not in seen:
            seen.append(value)
        if len(seen) >= limit:
            break
    for value in seen:
        emit(label + " " + value)
    if not seen:
        emit(label + " none")

html = read(page_path)
emit("PAGE %s bytes=%d" % (page_path, len(html)))
unique("SWITCH", html, r'id="(mff[A-Za-z]*Toggle)"', 20)

blocks = re.findall(r"<script\b([^>]*)>(.*?)</script>", html, re.I | re.S)
code_parts = [body for attrs, body in blocks if "txsniper-owner-toggles" not in attrs]
for attrs, _ in blocks:
    match = re.search(r'\bsrc=["\']([^"\']+)["\']', attrs, re.I)
    if not match:
        continue
    src = match.group(1)
    emit("PAGE_SCRIPT_SRC " + src)
    if src.startswith(("http://", "https://", "//")):
        continue
    local = os.path.normpath(os.path.join(public_dir, src.lstrip("/")))
    if local.startswith(public_dir) and os.path.isfile(local):
        code_parts.append(read(local))
code = "\n".join(code_parts)
emit("PAGE_SCRIPT_BYTES %d" % len(code))
unique("PAGE_CALL", code, r"fetch\(\s*[\"'`]([^\"'`]+)", 30)
around("PAGE_AUTOMATIC", code, r"mffAutomatic(?:Routing|Execution)(?:Toggle|Note)|preferencePreview|mff-preference-preview", 140, 10)
around("PAGE_ALERTS", code, r"mffAlertsToggle", 140, 4)
around("PAGE_EXECUTION", code, r"mffExecutionToggle|mffActualExecution", 140, 4)

for path, label in ((gateway_path, "GATEWAY"), (realtime_path, "REALTIME")):
    js = read(path)
    emit("%s_FILE %s bytes=%d" % (label, path, len(js)))
    around(label + "_SERVES_PAGE", js, r"txsniper-mes\.html", 100, 3)
    around(label + "_READS_FILE", js, r"readFileSync|readFile\(|createReadStream", 80, 6)
    unique(label + "_ROUTE", js, r"[\"'`](/(?:api|mes)/[^\"'`\s]*)[\"'`]", 40)
    unique(label + "_STATE", js, r"[\"'`]([^\"'`\s]*\.(?:json|jsonl|txt))[\"'`]", 20)
    around(label + "_ORDER", js, r"dispatch(?!Event)|order.?rout|automatic.?(?:rout|exec)|execution", 100, 12)

emit("SWITCHES_CHANGED 0")
emit("ORDERS_SUBMITTED_BY_SCRIPT 0")
emit("VERDICT toggle_wiring_read")
PY
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q 'VERDICT toggle_wiring_read' "$RECEIPT"; then
    echo "result: the dashboard wiring is listed above. No switch was changed. No order was sent."
    exit 0
fi
echo "result: the dashboard wiring was not read. No switch was changed. No order was sent."
exit 0
