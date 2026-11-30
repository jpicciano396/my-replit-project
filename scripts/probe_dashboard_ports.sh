#!/bin/bash
# Open the local services on this Ubuntu host and name the one that serves
# the locked order switches. Does not change either switch and does not send an order.
set -u
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/dashboard-ports-$(date -u +%Y%m%dT%H%M%SZ).txt"
{
python3 - << 'PY'
import os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.request import Request, urlopen

phrase_re = re.compile(r".{0,90}(automatic order|order routing|order execution|routing configured).{0,90}", re.I)

def redact(text):
    text = re.sub(r"(?i)(--(?:token|password|secret|api-key)[ =])(?!/)\S+", r"\1[redacted]", text)
    text = re.sub(r"(?=[A-Za-z0-9+/=\-]*\d)(?=[A-Za-z0-9+/=\-]*[A-Z])(?=[A-Za-z0-9+/=\-]*[a-z])[A-Za-z0-9+/=\-]{40,}", "[redacted]", text)
    return text

def emit(line):
    print(redact(line), flush=True)

def listeners():
    try:
        text = subprocess.check_output(["ss", "-lntp"], text=True, stderr=subprocess.DEVNULL)
    except Exception as exc:
        emit("SS_ERROR " + str(exc))
        return []
    rows = []
    for line in text.splitlines()[1:]:
        parts = line.split()
        if len(parts) < 4:
            continue
        local = parts[3]
        proc = ""
        pid = ""
        match = re.search(r'\("([^"]+)",pid=(\d+)', line)
        if match:
            proc, pid = match.group(1), match.group(2)
        host, sep, port = local.rpartition(":")
        if not sep or not port.isdigit():
            continue
        host = host.strip("[]")
        host = host.split("%")[0]
        rows.append((host, int(port), proc, pid, local))
    return rows

def curl(url):
    req = Request(url, headers={"User-Agent": "txsniper-dashboard-probe"})
    with urlopen(req, timeout=2) as resp:
        raw = resp.read(200000)
        ctype = resp.headers.get("Content-Type", "")
    text = raw.decode("utf-8", "replace")
    return ctype, text

def interesting(text):
    hits = phrase_re.findall(text)
    lines = []
    for match in phrase_re.finditer(text):
        snippet = re.sub(r"\s+", " ", match.group(0)).strip()
        if snippet and snippet not in lines:
            lines.append(snippet)
        if len(lines) >= 4:
            break
    return lines

emit("PROBE_BEGIN")
rows = listeners()
seen_pid = set()
for host, port, proc, pid, local in rows:
    if not pid or pid in seen_pid:
        continue
    seen_pid.add(pid)
    cwd = ""
    cmd = ""
    try:
        cwd = os.readlink("/proc/%s/cwd" % pid)
    except Exception:
        cwd = "unreadable"
    try:
        with open("/proc/%s/cmdline" % pid, "rb") as handle:
            cmd = handle.read().replace(b"\0", b" ").decode("utf-8", "replace")[:240]
    except Exception:
        cmd = "unreadable"
    emit("PROCESS %s pid=%s cwd=%s cmd=%s" % (proc or "unknown", pid, cwd, cmd))

targets = []
for host, port, proc, pid, local in rows:
    if port < 80 or port in (53, 135, 139, 445):
        continue
    bind = host if host not in ("0.0.0.0", "*", "") else "127.0.0.1"
    if bind in ("::", ""):
        bind = "127.0.0.1"
    targets.append((bind, port, proc or "unknown"))
    if bind != "127.0.0.1":
        targets.append(("127.0.0.1", port, proc or "unknown"))

uniq = []
seen_url = set()
for bind, port, proc in targets:
    url = "http://%s:%s/" % (bind, port)
    if url in seen_url:
        continue
    seen_url.add(url)
    uniq.append((url, proc))

def fetch(item):
    url, proc = item
    try:
        ctype, text = curl(url)
    except Exception as exc:
        return url, proc, "closed", str(exc)[:120], []
    hits = interesting(text)
    title = ""
    match = re.search(r"<title>(.*?)</title>", text, re.I | re.S)
    if match:
        title = re.sub(r"\s+", " ", match.group(1)).strip()[:80]
    kind = "hit" if hits else ("page" if (title or "html" in ctype.lower() or text[:1] in "<{") else "other")
    return url, proc, kind, title or ctype[:40], hits

emit("PAGE_COUNT %s" % len(uniq))
with ThreadPoolExecutor(max_workers=8) as pool:
    futures = [pool.submit(fetch, item) for item in uniq]
    for future in as_completed(futures):
        url, proc, kind, detail, hits = future.result()
        if kind == "closed":
            continue
        if kind == "other":
            continue
        emit("PAGE %s %s %s %s" % (kind, proc, url, detail))
        for hit in hits:
            emit("HIT %s" % hit)

emit("SWITCHES_CHANGED 0")
emit("ORDERS_SUBMITTED_BY_SCRIPT 0")
emit("VERDICT dashboard_ports_probed")
PY
} 2>&1 | tee "$RECEIPT"
status=${PIPESTATUS[0]}
echo "receipt: $RECEIPT"
if grep -a -q '^HIT ' "$RECEIPT"; then
    echo "result: a local page contains the locked switch text. The page is listed above. No switch was changed. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT dashboard_ports_probed' "$RECEIPT"; then
    echo "result: the local services were opened. None of the pages contain the locked switch text. No switch was changed. No order was sent."
    exit 0
fi
echo "result: the local services were not all opened. No switch was changed. No order was sent."
exit "$status"
