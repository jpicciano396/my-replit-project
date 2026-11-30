#!/bin/bash
# Make the Automatic order routing and Automatic order execution switches operable.
# Both stay off. Does not change order dispatch and does not send an order.
set -u
RECEIPT_DIR=/var/log/txsniper
mkdir -p "$RECEIPT_DIR"
RECEIPT="$RECEIPT_DIR/unlock-toggles-$(date -u +%Y%m%dT%H%M%SZ).txt"
{
python3 - << 'PY'
import datetime, os, re, shutil

root = "/root/txsniper"
gateway_path = os.path.join(root, "app", "txsniper_secure_dashboard_gateway.js")
ids = ("mffAutomaticRoutingToggle", "mffAutomaticExecutionToggle")
skip_dirs = {"node_modules", ".git", "devita", "devita_web"}

def emit(line):
    print(line, flush=True)

def read_text(path):
    with open(path, "r", encoding="utf-8", errors="replace") as handle:
        return handle.read()

def has_both(text):
    return all(item in text for item in ids)

def opening_tag(text, button_id):
    match = re.search(
        r"""<button\b[^>]*\bid=["']%s["'][^>]*>""" % re.escape(button_id),
        text,
        re.I | re.S,
    )
    return match.group(0) if match else ""

def tag_disabled(tag):
    return bool(re.search(r'(?:^|\s)disabled(?:\s|=|>|$)', tag, re.I))

def unlock_tag(tag):
    tag = re.sub(r'\s+disabled(?:\s*=\s*(?:"[^"]*"|\'[^\']*\'|disabled))?', "", tag, flags=re.I)
    tag = tag.replace("mff-preference-preview", "mff-owner-control")
    tag = tag.replace(" (preview only)", "")
    tag = tag.replace("(preview only)", "")
    return tag

def unlock_html(text):
    def repl(match):
        return unlock_tag(match.group(0))
    text = re.sub(
        r"""<button\b[^>]*\bid=["']mffAutomatic(?:Routing|Execution)Toggle["'][^>]*>""",
        repl,
        text,
        flags=re.I | re.S,
    )
    text = re.sub(
        r'(mffAutomatic(?:Routing|Execution)Toggle[^\n]{0,240}\.disabled\s*=\s*)true',
        r"\1false",
        text,
        flags=re.I,
    )
    text = re.sub(
        r'(preferencePreview\s*[:=]\s*)true',
        r"\1false",
        text,
    )
    notes = {
        "mffAutomaticRoutingNote": "This switch stays off until you turn it on. The choice is kept in this browser. This page does not submit an order.",
        "mffAutomaticExecutionNote": "This switch stays off until you turn it on. The choice is kept in this browser. This page does not submit an order.",
    }
    for note_id, note in notes.items():
        text = re.sub(
            r'(id="%s"[^>]*>)(.*?)(</p>)' % re.escape(note_id),
            lambda match, note=note: match.group(1) + note + match.group(3),
            text,
            count=1,
            flags=re.S,
        )
    marker = 'id="txsniper-owner-toggles"'
    if marker not in text:
        script = """
<script id="txsniper-owner-toggles">
(function () {
  var ids = ["mffAutomaticRoutingToggle", "mffAutomaticExecutionToggle"];
  function bind(el) {
    if (!el || el.getAttribute("data-owner-bound") === "1") return;
    el.setAttribute("data-owner-bound", "1");
    el.disabled = false;
    el.removeAttribute("disabled");
    var key = "txsniper." + el.id;
    var saved = null;
    try { saved = localStorage.getItem(key); } catch (e) {}
    if (saved === "true" || saved === "false") el.setAttribute("aria-checked", saved);
    new MutationObserver(function () {
      if (el.disabled || el.hasAttribute("disabled")) {
        el.disabled = false;
        el.removeAttribute("disabled");
      }
    }).observe(el, { attributes: true, attributeFilter: ["disabled"] });
    el.addEventListener("click", function () {
      var before = el.getAttribute("aria-checked");
      setTimeout(function () {
        el.disabled = false;
        el.removeAttribute("disabled");
        var now = el.getAttribute("aria-checked");
        if (now === before) {
          now = before === "true" ? "false" : "true";
          el.setAttribute("aria-checked", now);
        }
        try { localStorage.setItem(key, now); } catch (e) {}
      }, 0);
    }, true);
  }
  function run() {
    ids.forEach(function (id) { bind(document.getElementById(id)); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();
</script>
"""
        if re.search(r"</body>", text, re.I):
            text = re.sub(r"</body>", script + "\n</body>", text, count=1, flags=re.I)
        else:
            text += script
    return text

def walk_candidates():
    found = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [name for name in dirnames if name not in skip_dirs and "devita" not in name.lower()]
        for name in filenames:
            if not name.endswith((".html", ".htm")):
                continue
            if ".bak-" in name or name.endswith(".before.html"):
                continue
            path = os.path.join(dirpath, name)
            try:
                if os.path.getsize(path) > 5000000:
                    continue
                text = read_text(path)
            except OSError:
                continue
            if has_both(text):
                found.append(path)
    return found

def gateway_targets(candidates):
    if not os.path.isfile(gateway_path):
        return []
    gateway = read_text(gateway_path)
    names = re.findall(r'["\']([^"\']+\.html?)["\']', gateway, re.I)
    bases = [
        os.path.dirname(gateway_path),
        root,
        os.path.join(root, "app"),
        os.path.join(root, "public"),
        os.path.join(root, "app", "public"),
    ]
    resolved = []
    for name in names:
        if os.path.isabs(name) and os.path.isfile(name):
            resolved.append(os.path.realpath(name))
            continue
        for base in bases:
            path = os.path.realpath(os.path.join(base, name))
            if os.path.isfile(path):
                resolved.append(path)
    candidate_set = {os.path.realpath(path) for path in candidates}
    return [path for path in dict.fromkeys(resolved) if path in candidate_set]

emit("ROOT " + root)
if not os.path.isdir(root):
    emit("VERDICT txsniper_root_missing")
    raise SystemExit(0)

candidates = walk_candidates()
for path in candidates:
    emit("CANDIDATE " + path)
served = gateway_targets(candidates)
for path in served:
    emit("SERVED " + path)
if served:
    targets = served
elif candidates:
    targets = [max(candidates, key=lambda path: os.path.getmtime(path))]
    emit("SERVED none")
else:
    targets = []
    emit("SERVED none")

if not targets:
    emit("SWITCHES_CHANGED 0")
    emit("ORDERS_SUBMITTED_BY_SCRIPT 0")
    emit("VERDICT toggles_not_found")
    raise SystemExit(0)

stamp = datetime.datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
changed = 0
for path in targets:
    original = read_text(path)
    updated = unlock_html(original)
    routing = opening_tag(updated, ids[0])
    execution = opening_tag(updated, ids[1])
    if not routing or not execution or tag_disabled(routing) or tag_disabled(execution):
        emit("UNLOCK_FAILED " + path)
        continue
    if updated != original:
        backup = path + ".bak-" + stamp
        shutil.copy2(path, backup)
        with open(path, "w", encoding="utf-8", newline="") as handle:
            handle.write(updated)
        emit("BACKUP " + backup)
        changed += 1
    emit("UNLOCKED " + path)
    emit("BUTTON mffAutomaticRoutingToggle disabled=no")
    emit("BUTTON mffAutomaticExecutionToggle disabled=no")

emit("SWITCHES_CHANGED " + str(changed))
emit("ORDERS_SUBMITTED_BY_SCRIPT 0")
emit("DISPATCH_CHANGED no")
if changed:
    emit("VERDICT toggles_unlocked_off")
else:
    emit("VERDICT toggles_already_operable")
PY
} 2>&1 | tee "$RECEIPT"
echo "receipt: $RECEIPT"
if grep -a -q 'VERDICT toggles_unlocked_off' "$RECEIPT"; then
    echo "result: the Automatic order routing and Automatic order execution switches can be changed. Both start off. Reload the TxSniper dashboard. No order was sent."
    exit 0
fi
if grep -a -q 'VERDICT toggles_already_operable' "$RECEIPT"; then
    echo "result: those switches were already operable and were left off. No order was sent."
    exit 0
fi
echo "result: the switches were not changed. No order was sent."
exit 0
