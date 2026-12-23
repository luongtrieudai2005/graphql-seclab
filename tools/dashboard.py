#!/usr/bin/env python3
"""Dashboard cho GraphQL SecLab.

Usage:
  python3 tools/dashboard.py          # in bảng trạng thái một lần
  python3 tools/dashboard.py watch    # refresh mỗi 3 giây
  python3 tools/dashboard.py web      # web UI tại http://127.0.0.1:8090

Web UI có nút Start/Stop/Reset cho từng lab và checkbox theo dõi tiến độ.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import html
import json
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = json.loads((ROOT / "labs" / "registry.json").read_text(encoding="utf-8"))
LABS = REGISTRY["labs"]
LAB_BY_ID = {lab["id"]: lab for lab in LABS}
PROGRESS_FILE = ROOT / "progress.json"
PROGRESS_LOCK = threading.Lock()
ACTION_LOCK = threading.Lock()
DEFAULT_PORT = 8090
CLI_REFRESH_SECONDS = 3


# --------------------------------------------------------------------------- #
# Progress tracking
# --------------------------------------------------------------------------- #
def load_progress() -> dict:
    if not PROGRESS_FILE.exists():
        return {}
    try:
        return json.loads(PROGRESS_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}


def save_progress(progress: dict) -> None:
    PROGRESS_FILE.write_text(json.dumps(progress, indent=2, sort_keys=True), encoding="utf-8")


def progress_counts(lab: dict, progress: dict | None = None) -> tuple[int, int]:
    progress = progress if progress is not None else load_progress()
    done = sum(1 for i in range(len(lab["challenges"])) if progress.get(f"{lab['id']}:{i}"))
    return done, len(lab["challenges"])


# --------------------------------------------------------------------------- #
# Docker / status collection
# --------------------------------------------------------------------------- #
def entry_field(entry: dict, name: str) -> str:
    for key in (name, name.lower(), name.capitalize()):
        value = entry.get(key)
        if value:
            return str(value)
    return ""


def compose_containers() -> tuple[dict, str]:
    """Return {service_name: ps_entry} and an optional docker error message."""
    try:
        result = subprocess.run(
            ["docker", "compose", "ps", "-a", "--format", "json"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=30,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired) as exc:
        return {}, str(exc)

    error = ""
    if result.returncode != 0:
        error = (result.stderr or "docker compose ps failed").strip().splitlines()[-1]

    text = result.stdout.strip()
    entries: list[dict] = []
    if text:
        try:
            parsed = json.loads(text)
            entries = parsed if isinstance(parsed, list) else [parsed]
        except json.JSONDecodeError:
            for line in text.splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    entries.append(json.loads(line))
                except json.JSONDecodeError:
                    continue

    containers: dict[str, dict] = {}
    for entry in entries:
        service = entry_field(entry, "Service")
        if not service:
            continue
        current = containers.get(service)
        if current is None or entry_field(entry, "State") == "running":
            containers[service] = entry
    return containers, error


def probe(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            response.read(1)
            return True
    except urllib.error.HTTPError:
        return True
    except Exception:
        return False


def compute_state(services: list[dict], probes: list[dict]) -> str:
    existing = [s for s in services if s["exists"]]
    running = [s for s in services if s["running"]]
    if not existing:
        return "DOWN"
    if not running:
        return "STOPPED"
    if len(running) < len(services):
        return "DEGRADED"
    if any(s["health"] == "starting" for s in running):
        return "STARTING"
    if all(p["up"] for p in probes):
        return "UP"
    return "DEGRADED"


def collect_status() -> list[dict]:
    containers, docker_error = compose_containers()

    probe_results: dict[tuple[str, str], bool] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = {}
        for lab in LABS:
            for endpoint in lab["endpoints"]:
                key = (lab["id"], endpoint["label"])
                futures[pool.submit(probe, endpoint["url"])] = key
        for future, key in futures.items():
            probe_results[key] = future.result()

    progress = load_progress()
    statuses = []
    for lab in LABS:
        services = []
        for service in lab["services"]:
            entry = containers.get(service)
            services.append(
                {
                    "name": service,
                    "exists": entry is not None,
                    "running": bool(entry) and entry_field(entry, "State") == "running",
                    "health": entry_field(entry, "Health") if entry else "",
                }
            )
        probes = [
            {
                "label": endpoint["label"],
                "url": endpoint["url"],
                "up": probe_results[(lab["id"], endpoint["label"])],
            }
            for endpoint in lab["endpoints"]
        ]
        done, total = progress_counts(lab, progress)
        statuses.append(
            {
                "id": lab["id"],
                "name": lab["name"],
                "level": lab["level"],
                "state": compute_state(services, probes),
                "services": services,
                "probes": probes,
                "progress": {"done": done, "total": total},
                "docker_error": docker_error,
            }
        )
    return statuses


# --------------------------------------------------------------------------- #
# Actions
# --------------------------------------------------------------------------- #
def compose(profile: str, *args: str) -> list[str]:
    return ["docker", "compose", "--profile", profile, *args]


def run_action(lab_id: str, action: str) -> tuple[bool, str]:
    lab = LAB_BY_ID.get(lab_id)
    if not lab:
        return False, "Lab không tồn tại"
    profile = lab["profile"]

    commands: list[list[str]] = []
    if action == "start":
        commands = [compose(profile, "up", "-d", "--build")]
    elif action == "stop":
        commands = [compose(profile, "stop")]
    elif action == "reset":
        commands = [compose(profile, "stop"), compose(profile, "rm", "-sf")]
        commands += [["docker", "volume", "rm", volume] for volume in lab.get("volumes", [])]
    else:
        return False, "Action không hợp lệ"

    with ACTION_LOCK:
        for command in commands:
            try:
                result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=900)
            except subprocess.TimeoutExpired:
                return False, f"{lab_id}: {action} timeout sau 900 giây"
            if result.returncode != 0 and command[:3] != ["docker", "volume", "rm"]:
                detail = (result.stderr or result.stdout or "").strip().splitlines()
                return False, f"{lab_id}: {action} lỗi: {detail[-1] if detail else 'unknown'}"
    return True, f"{lab_id}: {action} xong"


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
def print_table(statuses: list[dict]) -> None:
    header = ["LAB", "NAME", "STATUS", "SERVICES", "ENDPOINTS", "PROGRESS"]
    rows = []
    for status in statuses:
        running = sum(1 for service in status["services"] if service["running"])
        up = sum(1 for p in status["probes"] if p["up"])
        rows.append(
            [
                status["id"],
                status["name"],
                status["state"],
                f"{running}/{len(status['services'])}",
                f"{up}/{len(status['probes'])}",
                f"{status['progress']['done']}/{status['progress']['total']}",
            ]
        )

    widths = [max(len(str(row[i])) for row in [header] + rows) for i in range(len(header))]

    def render(row: list[str]) -> str:
        return "  ".join(str(cell).ljust(widths[i]) for i, cell in enumerate(row))

    print(render(header))
    print("  ".join("-" * width for width in widths))
    for row in rows:
        print(render(row))

    docker_error = next((s["docker_error"] for s in statuses if s["docker_error"]), "")
    if docker_error:
        print(f"\nCảnh báo Docker: {docker_error}")


def cli_status() -> None:
    print_table(collect_status())


def cli_watch() -> None:
    try:
        while True:
            print("\033[2J\033[H", end="")
            print(f"GraphQL SecLab  {time.strftime('%H:%M:%S')}  (Ctrl+C để thoát)\n")
            print_table(collect_status())
            time.sleep(CLI_REFRESH_SECONDS)
    except KeyboardInterrupt:
        pass


# --------------------------------------------------------------------------- #
# Web UI
# --------------------------------------------------------------------------- #
CSS = """
:root { color-scheme: dark; --bg: #070a07; --line: #1d2a1d; --text: #a8b5a8;
        --dim: #5f6f5f; --green: #86c986; --amber: #b99a4a; --red: #b05a5a; }
* { box-sizing: border-box; }
html { background: var(--bg); }
body { margin: 0; background: var(--bg); color: var(--text); font-size: 13px; line-height: 1.55;
       font-family: "JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo,
                    Consolas, "Liberation Mono", monospace;
       font-variant-numeric: tabular-nums; }
::selection { background: #1f3a1f; color: #d7e4d7; }
header.top { padding: 18px 24px 14px; border-bottom: 1px solid var(--line); }
.prompt { font-size: 14px; }
.prompt .path { color: var(--text); }
.prompt .cmd { color: var(--green); }
.cursor { display: inline-block; width: 7px; height: 14px; margin-left: 3px;
          background: var(--green); vertical-align: -2px; animation: blink 1.2s steps(1) infinite; }
@keyframes blink { 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .cursor { animation: none; } }
.subline { margin-top: 6px; color: var(--dim); font-size: 12px; }
.msg { margin-top: 8px; color: var(--amber); font-size: 12px; }
.msg::before { content: ":: "; color: var(--dim); }
main { max-width: 1180px; padding: 6px 24px 40px; }
.lab { padding: 18px 0 16px; border-bottom: 1px dashed var(--line); }
.lab:last-child { border-bottom: 0; }
.lab-head { display: flex; align-items: baseline; gap: 10px; }
.tag { color: var(--dim); }
.lab-name { color: #c4cec4; font-size: 12px; font-weight: 600;
            letter-spacing: .5px; text-transform: uppercase; }
.fill { flex: 1; border-bottom: 1px dotted #223022; transform: translateY(-3px); }
.badge { font-size: 12px; letter-spacing: 1px; white-space: nowrap; }
.badge.UP { color: var(--green); }
.badge.STARTING, .badge.DEGRADED { color: var(--amber); }
.badge.STOPPED { color: var(--dim); }
.badge.DOWN { color: var(--red); }
.line { display: flex; gap: 12px; margin-top: 5px; font-size: 12px; }
.k { flex: none; width: 84px; color: var(--dim); }
.k::after { content: ":"; }
.v { min-width: 0; }
.svc { margin-right: 12px; }
.svc.on { color: var(--green); }
.svc.on::before { content: "+ "; color: var(--dim); }
.svc.off { color: var(--dim); }
.svc.off::before { content: "- "; }
.endpoints a { margin-right: 14px; }
a { color: #9dbf9d; text-decoration: none; }
a:hover { color: var(--green); text-decoration: underline; text-underline-offset: 3px; }
.endpoints a::before { content: "> "; color: var(--dim); }
.endpoints a.off { color: var(--dim); text-decoration: line-through; }
code { color: #b9c7b9; }
code::before, code::after { color: var(--dim); }
code::before { content: "`"; }
code::after { content: "`"; }
.muted { color: var(--dim); }
.actions { display: inline-flex; gap: 8px; }
button { font: inherit; font-size: 12px; padding: 1px 8px; color: var(--text);
         background: transparent; border: 1px solid #2b3b2b; border-radius: 0;
         letter-spacing: .5px; text-transform: lowercase; cursor: pointer; }
button::before { content: "[ "; color: var(--dim); }
button::after { content: " ]"; color: var(--dim); }
button:hover { background: var(--green); border-color: var(--green); color: var(--bg); }
button:hover::before, button:hover::after { color: var(--bg); }
button:focus-visible { outline: 1px dashed var(--green); outline-offset: 2px; }
.bar::before { content: "["; color: var(--dim); }
.bar::after { content: "]"; color: var(--dim); }
.bar .on { color: var(--green); }
.bar .off { color: #263426; }
.progress-list { margin-top: 3px; display: grid; gap: 2px; }
.progress-list label { display: flex; align-items: baseline; gap: 8px;
                       color: #93a293; font-size: 12px; cursor: pointer; }
.progress-list label:hover { color: var(--text); }
input[type=checkbox] { appearance: none; -webkit-appearance: none; flex: none;
                       width: 12px; height: 12px; margin: 0; position: relative; top: 1px;
                       border: 1px solid #2b3b2b; background: transparent; cursor: pointer; }
input[type=checkbox]:checked { border-color: var(--green); }
input[type=checkbox]:checked::after { content: "x"; position: absolute; left: 2px; top: -5px;
                                     color: var(--green); font-size: 12px; }
input[type=checkbox]:focus-visible { outline: 1px dashed var(--green); outline-offset: 2px; }
"""

JS = """
const markers = { UP: '[ UP ]', STARTING: '[WAIT]', DEGRADED: '[DEG ]', STOPPED: '[STOP]', DOWN: '[DOWN]' };

function renderBar(el, done, total) {
  el.innerHTML =
    '<span class="on">' + '#'.repeat(done) + '</span>' +
    '<span class="off">' + '-'.repeat(Math.max(total - done, 0)) + '</span>';
}
document.querySelectorAll('.bar').forEach((el) => renderBar(el, Number(el.dataset.done), Number(el.dataset.total)));

const boxes = document.querySelectorAll('input[type=checkbox][data-lab]');
for (const box of boxes) {
  box.addEventListener('change', () => {
    fetch('/progress', {
      method: 'POST',
      body: new URLSearchParams({
        lab: box.dataset.lab,
        index: box.dataset.index,
        checked: box.checked ? '1' : '0',
      }),
    });
  });
}

async function refresh() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    for (const lab of data.labs) {
      const card = document.getElementById('lab-' + lab.id);
      if (!card) continue;
      const badge = card.querySelector('.badge');
      badge.textContent = markers[lab.state] || lab.state;
      badge.className = 'badge ' + lab.state;
      card.querySelector('.services').innerHTML = lab.services
        .map((s) => `<span class="svc ${s.running ? 'on' : 'off'}" title="${s.health}">${s.name}</span>`)
        .join('');
      card.querySelector('.endpoints').innerHTML = lab.probes
        .map((p) => `<a class="${p.up ? 'on' : 'off'}" href="${p.url}" target="_blank" rel="noreferrer">${p.label}</a>`)
        .join('');
      const bar = card.querySelector('.bar');
      if (bar) renderBar(bar, lab.progress.done, lab.progress.total);
      const done = card.querySelector('.done');
      if (done) done.textContent = lab.progress.done;
    }
  } catch (err) {
    // Dashboard server may be shutting down; ignore.
  }
}
setInterval(refresh, 5000);
"""


STATE_MARKERS = {
    "UP": "[ UP ]",
    "STARTING": "[WAIT]",
    "DEGRADED": "[DEG ]",
    "STOPPED": "[STOP]",
    "DOWN": "[DOWN]",
}


def render_card(status: dict, progress: dict) -> str:
    lab = LAB_BY_ID[status["id"]]
    state = status["state"]
    marker = STATE_MARKERS.get(state, state)

    services = "".join(
        f'<span class="svc {"on" if s["running"] else "off"}" title="{html.escape(s["health"])}">'
        f'{html.escape(s["name"])}</span>'
        for s in status["services"]
    )
    endpoints = "".join(
        f'<a class="{"on" if p["up"] else "off"}" href="{html.escape(p["url"])}" target="_blank" rel="noreferrer">'
        f'{html.escape(p["label"])}</a>'
        for p in status["probes"]
    )
    credentials = " · ".join(
        f'<code>{html.escape(c["user"])} / {html.escape(c["pass"])}</code>'
        + (f' <span class="muted">({html.escape(c["note"])})</span>' if c.get("note") else "")
        for c in lab["credentials"]
    )
    check_items = []
    for i, name in enumerate(lab["challenges"]):
        key = f"{lab['id']}:{i}"
        checked = "checked" if progress.get(key) else ""
        check_items.append(
            f'<label><input type="checkbox" data-lab="{lab["id"]}" data-index="{i}" {checked}> '
            f'{i + 1}. {html.escape(name)}</label>'
        )
    checks = "".join(check_items)
    done = status["progress"]["done"]
    total = status["progress"]["total"]

    return f"""
    <section class="lab" id="lab-{lab['id']}">
      <div class="lab-head">
        <span class="tag">[ {html.escape(lab['level'])} ]</span>
        <span class="lab-name">{html.escape(lab['name'])}</span>
        <span class="fill"></span>
        <span class="badge {state}">{marker}</span>
      </div>
      <div class="line"><span class="k">containers</span><span class="v services">{services}</span></div>
      <div class="line"><span class="k">endpoints</span><span class="v endpoints">{endpoints}</span></div>
      <div class="line"><span class="k">creds</span><span class="v">{credentials}</span></div>
      <div class="line"><span class="k">docs</span><span class="v"><a href="/docs/{lab['id']}">SCOPE</a>
        <a href="/writeups/{lab['id']}">writeups</a>
        <span class="muted">verify</span> <code>{html.escape(lab['verify'])}</code></span></div>
      <div class="line"><span class="k">actions</span><div class="v">
        <form class="actions" method="post" action="/action">
          <input type="hidden" name="lab" value="{lab['id']}">
          <button name="action" value="start">start</button>
          <button name="action" value="stop">stop</button>
          <button name="action" value="reset"
            onclick="return confirm('Reset {lab['id']}? Xoá container và dữ liệu của lab này.')">reset</button>
        </form>
      </div></div>
      <div class="line"><span class="k">progress</span><span class="v">
        <span class="bar" data-done="{done}" data-total="{total}"></span>
        <span class="done">{done}</span>/<span class="total">{total}</span>
      </span></div>
      <div class="progress-list">{checks}</div>
    </section>"""


def render_page(message: str = "") -> str:
    statuses = collect_status()
    progress = load_progress()
    cards = "".join(render_card(status, progress) for status in statuses)
    up = sum(1 for status in statuses if status["state"] == "UP")
    msg = f'<div class="msg">{html.escape(message)}</div>' if message else ""
    return f"""<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><title>graphql-seclab</title><style>{CSS}</style></head>
<body>
<header class="top">
  <div class="prompt"><span class="path">graphql-seclab:~$</span> <span class="cmd">dashboard</span><span class="cursor"></span></div>
  <div class="subline">compose=graphql-seclab  labs={len(statuses)}  up={up}  time={time.strftime('%H:%M:%S')}</div>
  {msg}
</header>
<main>{cards}</main>
<script>{JS}</script>
</body></html>"""


DOC_PAGE = """<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>{title}</title>
<style>
html{{background:#070a07}}
body{{margin:0;background:#070a07;color:#a8b5a8;font-size:13px;line-height:1.6;
     font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}}
header{{padding:14px 24px;border-bottom:1px solid #1d2a1d;color:#5f6f5f;font-size:12px}}
a{{color:#9dbf9d;text-decoration:none}}
a:hover{{color:#86c986;text-decoration:underline;text-underline-offset:3px}}
pre{{padding:20px 24px;white-space:pre-wrap;word-break:break-word;max-width:1000px}}
</style></head>
<body><header><a href="/">[ back to dashboard ]</a>  {title}</header><pre>{body}</pre></body></html>"""


class DashboardHandler(BaseHTTPRequestHandler):
    server_version = "SecLabDashboard/1.0"

    def log_message(self, fmt, *args):  # quiet
        pass

    def send_html(self, body: str, code: int = 200) -> None:
        payload = body.encode("utf-8")
        self.send_response(code)
        self.send_header("content-type", "text/html; charset=utf-8")
        self.send_header("content-length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def send_json(self, data, code: int = 200) -> None:
        payload = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)

        if parsed.path == "/":
            message = parse_qs(parsed.query).get("msg", [""])[0]
            self.send_html(render_page(message))
            return

        if parsed.path == "/api/status":
            self.send_json({"labs": collect_status()})
            return

        if parsed.path.startswith("/docs/") or parsed.path.startswith("/writeups/"):
            kind, _, lab_id = parsed.path.strip("/").partition("/")
            lab = LAB_BY_ID.get(lab_id)
            if not lab:
                self.send_html("<h1>Not found</h1>", 404)
                return
            rel = lab["docs"] if kind == "docs" else lab["writeups"]
            try:
                body = html.escape((ROOT / rel).read_text(encoding="utf-8"))
            except FileNotFoundError:
                self.send_html("<h1>Not found</h1>", 404)
                return
            title = html.escape(f"{lab['level']} · {lab['name']} · {kind}")
            self.send_html(DOC_PAGE.format(title=title, body=body))
            return

        self.send_html("<h1>Not found</h1>", 404)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        length = int(self.headers.get("content-length") or 0)
        form = parse_qs(self.rfile.read(length).decode("utf-8"))

        if parsed.path == "/action":
            lab_id = form.get("lab", [""])[0]
            action = form.get("action", [""])[0]
            ok, message = run_action(lab_id, action)
            self.send_response(303)
            self.send_header("location", "/?msg=" + quote(message))
            self.end_headers()
            return

        if parsed.path == "/progress":
            lab_id = form.get("lab", [""])[0]
            index = form.get("index", [""])[0]
            checked = form.get("checked", ["0"])[0] == "1"
            if lab_id not in LAB_BY_ID or not index.isdigit():
                self.send_json({"ok": False, "error": "bad request"}, 400)
                return
            key = f"{lab_id}:{index}"
            with PROGRESS_LOCK:
                progress = load_progress()
                if checked:
                    progress[key] = True
                else:
                    progress.pop(key, None)
                save_progress(progress)
            self.send_json({"ok": True, key: checked})
            return

        self.send_json({"ok": False, "error": "not found"}, 404)


def run_web(port: int) -> None:
    server = ThreadingHTTPServer(("127.0.0.1", port), DashboardHandler)
    print(f"Dashboard: http://127.0.0.1:{port}  (Ctrl+C để thoát)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


# --------------------------------------------------------------------------- #
# Entry point
# --------------------------------------------------------------------------- #
def main() -> None:
    parser = argparse.ArgumentParser(description="GraphQL SecLab dashboard")
    parser.add_argument("command", nargs="?", choices=["status", "watch", "web"], default="status")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args()

    if args.command == "watch":
        cli_watch()
    elif args.command == "web":
        run_web(args.port)
    else:
        cli_status()


if __name__ == "__main__":
    main()
