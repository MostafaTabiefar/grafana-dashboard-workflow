---
name: grafana-dashboard-workflow
description: Safely change a live Grafana dashboard through its HTTP API — build the new JSON model in a script, validate every SQL query via /api/ds/query, run panel JavaScript offline on sample and empty data, stage a [PREVIEW] copy, and promote only after the user approves. Use for any edit to an existing Grafana dashboard (panels, queries, variables, styling).
---

# Grafana dashboard change workflow

## Never
- Never save to the live dashboard uid directly. Every change goes through `tools/preview.py stage()`.
- Never print, log or commit `GRAFANA_TOKEN`. Never paste dashboard JSON from `backups/` or `staging/` into public places, because it contains queries and user names.

## Loop

1. **Read live:** `get_dashboard(UID)`. Work on a deep copy. Keep change scripts in `tools/` so every change is reproducible.
2. **Edit the model in code.** Find panels by `id` or title, not by list index.
3. **Validate SQL:** `python tools/validate_sql.py staging/candidate.json cases.json` (or the in-memory model). Cover at least three cases: today, a past or closed day, and a narrow filter. Report timings. A query over about 10 s on a live dashboard needs attention.
4. **Check JS:** `node tools/check_panels.mjs <model> samples.json`. It must pass on sample data **and** on empty frames. Samples must be synthetic or local-only, never committed.
5. **Stage:** `stage(dash, note)`. Send the user the preview link and the printed diff, then **wait**.
6. **On approval:** `python tools/preview.py promote`. If it aborts because the live version changed, re-run the change script on the new live version; don't force it. If the user rejects the change, run `discard`.
7. Optional: `node tools/screenshot.mjs <preview-uid> shot.png 1920 dark` to check the layout yourself. Don't share screenshots of real data.

## Useful API facts
- `GET /api/dashboards/uid/<uid>` → `{dashboard, meta}`. `meta.updatedBy`, `meta.folderUid` and `dashboard.version` are used by the version guard.
- `POST /api/dashboards/db` with `overwrite: false` and the current `version` fails if someone saved in between, which is what you want. The version `message` must be under 500 characters.
- `POST /api/ds/query` with `{from, to, queries:[{refId, datasource:{type,uid}, rawSql, format:"table"}]}` runs exactly what a panel runs.
- A panel can reuse another panel's results through the `-- Dashboard --` datasource: `{"datasource":{"type":"datasource","uid":"-- Dashboard --"},"panelId":N}`.
