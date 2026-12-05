"""Preview-before-save workflow for a Grafana dashboard.

Change scripts call `stage(dash, note)` instead of saving to the live dashboard. That:
  1. writes the candidate JSON to staging/candidate.json, with the live version it was based on
  2. pushes it to a separate preview dashboard (uid PREVIEW_UID, title prefixed with [PREVIEW])
  3. prints the preview URL and a summary of what changed vs. the live dashboard

Then, from the command line:
  python tools/preview.py status    # preview URL + diff again
  python tools/preview.py promote   # back up live, save the candidate to the real dashboard, delete the preview
  python tools/preview.py discard   # delete the preview and the candidate; live is untouched

`promote` refuses if the live dashboard changed after staging (someone else saved meanwhile),
so nobody's edits are overwritten silently.

Environment:
  DASHBOARD_UID   the live dashboard
  PREVIEW_UID     optional, default "<DASHBOARD_UID[:30]>-preview"
  PREVIEW_QS      optional query string appended to preview links (time range, variables)
"""
import copy
import json
import os
import sys
import time

from grafana_api import BASE, ROOT, api, get_dashboard, log

UID = os.environ.get("DASHBOARD_UID", "")
PREVIEW_UID = os.environ.get("PREVIEW_UID") or (UID[:30] + "-preview")
PREVIEW_PREFIX = "[PREVIEW] "
QS = os.environ.get("PREVIEW_QS", "")
STAGING = ROOT / "staging"
BACKUPS = ROOT / "backups"
CANDIDATE = STAGING / "candidate.json"


def _need_uid():
    if not UID:
        sys.exit("Set DASHBOARD_UID")


def _url(path):
    return BASE + path + (("?" + QS) if QS else "")


def _backup(full):
    BACKUPS.mkdir(exist_ok=True)
    path = BACKUPS / f"{UID}_v{full['dashboard']['version']}.json"
    if not path.exists():
        path.write_text(json.dumps(full, ensure_ascii=False, indent=1), encoding="utf-8")
        log("backup:", path.name)
    return path


def _strip(p):
    return {k: v for k, v in p.items() if k not in ("id", "gridPos")}


def _sql(p):
    return [t.get("rawSql") or t.get("expr") or t.get("query") for t in p.get("targets", [])]


def diff(old, new):
    """Human-readable summary of differences between two dashboard models."""
    out = []
    op = {p["id"]: p for p in old.get("panels", [])}
    np_ = {p["id"]: p for p in new.get("panels", [])}
    for pid in sorted(np_.keys() - op.keys()):
        out.append(f"+ panel {pid} '{np_[pid].get('title', '')}' ({np_[pid].get('type')})")
    for pid in sorted(op.keys() - np_.keys()):
        out.append(f"- panel {pid} '{op[pid].get('title', '')}'")
    for pid in sorted(op.keys() & np_.keys()):
        a, b = op[pid], np_[pid]
        what = []
        if a.get("title") != b.get("title"):
            what.append(f"title '{a.get('title')}' -> '{b.get('title')}'")
        if a.get("gridPos") != b.get("gridPos"):
            what.append("position/size")
        if _sql(a) != _sql(b):
            what.append("query")
        for k in ("fieldConfig", "options"):
            if a.get(k) != b.get(k):
                what.append(k)
        if a.get("type") != b.get("type"):
            what.append(f"type {a.get('type')} -> {b.get('type')}")
        rest = {k for k in (_strip(a).keys() | _strip(b).keys())
                if k not in ("title", "targets", "fieldConfig", "options", "type") and a.get(k) != b.get(k)}
        what += sorted(rest)
        if what:
            out.append(f"~ panel {pid} '{b.get('title', '')}': " + ", ".join(what))
    ov = {v["name"]: v for v in old.get("templating", {}).get("list", [])}
    nv = {v["name"]: v for v in new.get("templating", {}).get("list", [])}
    for n in sorted(nv.keys() - ov.keys()):
        out.append(f"+ variable {n}")
    for n in sorted(ov.keys() - nv.keys()):
        out.append(f"- variable {n}")
    for n in sorted(ov.keys() & nv.keys()):
        a = {k: v for k, v in ov[n].items() if k not in ("current", "options")}
        b = {k: v for k, v in nv[n].items() if k not in ("current", "options")}
        if a != b:
            out.append(f"~ variable {n}")
    skip = {"panels", "templating", "version", "id", "uid", "title"}
    for k in sorted((old.keys() | new.keys()) - skip):
        if old.get(k) != new.get(k):
            out.append(f"~ dashboard.{k}")
    return out or ["(no differences)"]


def _push_preview(dash):
    pv = copy.deepcopy(dash)
    pv.pop("id", None)
    pv.pop("version", None)
    pv["uid"] = PREVIEW_UID
    pv["title"] = PREVIEW_PREFIX + dash["title"]
    res = api("POST", "/api/dashboards/db", {
        "dashboard": pv, "folderUid": "", "overwrite": True,
        "message": "preview (not the live dashboard)"})
    if "_http_error" in res:
        sys.exit(f"preview push failed: HTTP {res['_http_error']} {res['_body'][:300]}")
    return _url(res["url"])


def stage(dash, note=""):
    """Stage a modified dashboard model for preview. Does NOT touch the live dashboard."""
    _need_uid()
    full = get_dashboard(UID)
    base_version = dash.get("version", full["dashboard"]["version"])
    STAGING.mkdir(exist_ok=True)
    CANDIDATE.write_text(json.dumps({
        "base_version": base_version, "note": note,
        "staged_at": time.strftime("%Y-%m-%d %H:%M:%S"), "dashboard": dash,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    url = _push_preview(dash)
    log(f"staged (based on live v{base_version})" + (f": {note}" if note else ""))
    log("changes vs live:")
    for line in diff(full["dashboard"], dash):
        log("  " + line)
    log("PREVIEW:", url)
    log("approve: python tools/preview.py promote   |   reject: python tools/preview.py discard")
    return url


def _load():
    if not CANDIDATE.exists():
        sys.exit("nothing staged")
    return json.loads(CANDIDATE.read_text(encoding="utf-8"))


def status():
    _need_uid()
    c = _load()
    full = get_dashboard(UID)
    log(f"staged {c['staged_at']} on live v{c['base_version']} (live now v{full['dashboard']['version']})"
        + (f": {c['note']}" if c["note"] else ""))
    for line in diff(full["dashboard"], c["dashboard"]):
        log("  " + line)
    pv = api("GET", f"/api/dashboards/uid/{PREVIEW_UID}")
    log("PREVIEW:", _url(pv["meta"]["url"]) if "meta" in pv else "(preview dashboard missing)")


def _delete_preview():
    res = api("DELETE", f"/api/dashboards/uid/{PREVIEW_UID}")
    log("preview deleted" if "_http_error" not in res else f"preview delete: HTTP {res['_http_error']}")


def promote():
    _need_uid()
    c = _load()
    full = get_dashboard(UID)
    live_v = full["dashboard"]["version"]
    if live_v != c["base_version"]:
        sys.exit(f"ABORT: live dashboard is now v{live_v} but the candidate was based on v{c['base_version']} "
                 f"(last saved by {full['meta'].get('updatedBy')}). Re-run the change script on the new version.")
    _backup(full)
    dash = c["dashboard"]
    dash["uid"], dash["id"], dash["version"] = UID, full["dashboard"]["id"], live_v
    res = api("POST", "/api/dashboards/db", {
        "dashboard": dash, "folderUid": full["meta"].get("folderUid", ""), "overwrite": False,
        "message": (c["note"] or "promoted from preview")[:480]})  # Grafana rejects version messages over 500 chars
    if "version" not in res:
        sys.exit(f"save failed: {json.dumps(res, ensure_ascii=False)[:300]}")
    log(f"saved live dashboard v{res['version']}")
    _backup(get_dashboard(UID))
    _delete_preview()
    CANDIDATE.unlink()


def discard():
    _delete_preview()
    if CANDIDATE.exists():
        CANDIDATE.unlink()
    log("candidate discarded; live dashboard untouched")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    {"status": status, "promote": promote, "discard": discard}.get(cmd, lambda: sys.exit(f"unknown: {cmd}"))()
