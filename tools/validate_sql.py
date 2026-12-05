"""Run every SQL panel query of a dashboard model through /api/ds/query, once per test case,
BEFORE staging it. A case is a set of template-variable values (e.g. today/All, a past day, one filter).

usage:
    python tools/validate_sql.py <dashboard.json | live:<uid>> <cases.json> [--panels 2,7,9]

cases.json:
    {
      "from": "now/d", "to": "now",
      "cases": {
        "today / all":  {"report_date": "today",      "region": "0",   "channel": "'web','app'"},
        "past day":     {"report_date": "2026-01-15", "region": "0",   "channel": "'web','app'"},
        "one region":   {"report_date": "today",      "region": "'3'", "channel": "'web'"}
      }
    }

Variables are substituted textually as ${name}, ${name:raw}, ${name:sqlstring} and $name, the way
you would see them in the query inspector. Quote the values in cases.json the way Grafana would
render them for your datasource. Exit code 1 if any query fails.
"""
import json
import re
import sys

from grafana_api import get_dashboard, log, run_sql


def substitute(sql, values):
    for k, v in sorted(values.items(), key=lambda kv: -len(kv[0])):
        sql = re.sub(r"\$\{" + re.escape(k) + r"(:[a-z]+)?\}", lambda _m, v=v: str(v), sql)
        sql = re.sub(r"\$" + re.escape(k) + r"\b", lambda _m, v=v: str(v), sql)
    return sql


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    src, cases_path = sys.argv[1], sys.argv[2]
    only = None
    if "--panels" in sys.argv:
        only = {int(x) for x in sys.argv[sys.argv.index("--panels") + 1].split(",")}
    if src.startswith("live:"):
        dash = get_dashboard(src[5:])["dashboard"]
    else:
        d = json.load(open(src, encoding="utf-8"))
        dash = d.get("dashboard", d)
    cfg = json.load(open(cases_path, encoding="utf-8"))
    frm, to = cfg.get("from", "now-1h"), cfg.get("to", "now")
    failed = 0
    for p in dash.get("panels", []):
        if only and p["id"] not in only:
            continue
        for t in p.get("targets", []):
            sql = t.get("rawSql")
            if not sql:
                continue
            ds = t.get("datasource") or p.get("datasource")
            if not ds or str(ds.get("uid", "")).startswith("$"):
                log(f"panel {p['id']:>3} {t.get('refId')}: skip (datasource is a variable; set a concrete uid)")
                continue
            for label, values in cfg["cases"].items():
                dt, err, first, rows = run_sql(ds, substitute(sql, values), frm, to)
                status = f"ERROR {err}" if err else f"ok rows={rows} first={first}"
                log(f"panel {p['id']:>3} {t.get('refId')} [{label:<14}] {dt:6.1f}s {status}")
                failed += bool(err)
    log(f"{failed} failing query run(s)" if failed else "all queries ran")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
