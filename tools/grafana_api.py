"""Tiny Grafana HTTP API helper (standard library only).

Configuration comes from environment variables, or from a `.env` file next to the repo root:
    GRAFANA_URL     e.g. https://grafana.example.com
    GRAFANA_TOKEN   service-account token (Viewer for read-only tools, Editor to stage/promote)

Never commit the token. `.env` is git-ignored.
"""
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent


def _load_dotenv(path=ROOT / ".env"):
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()
BASE = os.environ.get("GRAFANA_URL", "").rstrip("/")
TOKEN = os.environ.get("GRAFANA_TOKEN", "")

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def log(*a):
    print(*a, flush=True)


def api(method, path, body=None, timeout=60):
    """Call the Grafana API. Returns parsed JSON, or {"_http_error": code, "_body": text}."""
    if not BASE or not TOKEN:
        sys.exit("Set GRAFANA_URL and GRAFANA_TOKEN (environment or .env)")
    req = urllib.request.Request(
        BASE + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        return {"_http_error": e.code, "_body": e.read().decode(errors="replace")}


def get_dashboard(uid):
    full = api("GET", f"/api/dashboards/uid/{uid}")
    if "_http_error" in full:
        sys.exit(f"cannot read dashboard {uid}: HTTP {full['_http_error']} {full['_body'][:200]}")
    return full


def run_sql(datasource, sql, frm="now-1h", to="now", timeout=300):
    """Run one SQL query through /api/ds/query (same path panels use).

    datasource: {"type": "mssql"|"postgres"|"mysql"|..., "uid": "..."}
    Returns (seconds, error_or_None, first_row_values_or_None, row_count).
    """
    t = time.time()
    res = api("POST", "/api/ds/query", {"from": frm, "to": to, "queries": [
        {"refId": "A", "datasource": datasource, "format": "table", "rawSql": sql}]}, timeout=timeout)
    dt = time.time() - t
    if "_http_error" in res:
        return dt, f"HTTP {res['_http_error']}: {res['_body'][:300]}", None, 0
    r = res["results"]["A"]
    if r.get("error"):
        return dt, r["error"], None, 0
    frames = r.get("frames") or []
    if not frames:
        return dt, None, None, 0
    vals = frames[0]["data"]["values"]
    rows = len(vals[0]) if vals else 0
    return dt, None, [v[0] if v else None for v in vals][:6], rows
