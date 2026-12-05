<div align="center">

# Grafana Dashboard Workflow

**Edit live Grafana dashboards from scripts or an AI agent without breaking them: validate every SQL query, test panel JavaScript on empty data, stage a `[PREVIEW]` copy and promote it only after a human approves it.**

[![Grafana](https://img.shields.io/badge/Grafana-HTTP%20API-F46800?logo=grafana&logoColor=white)](https://grafana.com/docs/grafana/latest/developers/http_api/dashboard/)
[![Python](https://img.shields.io/badge/Python-3.9%2B%20stdlib-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Claude Code skill](https://img.shields.io/badge/Claude%20Code-skill-D97757?logo=claude&logoColor=white)](.claude/skills/grafana-dashboard-workflow/SKILL.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**English** · [فارسی](README.fa.md)

<img src="assets/social-preview.png" alt="Grafana dashboard workflow: change script, validate SQL, check panel JavaScript, stage a preview dashboard, human approval, then promote with a version guard" width="900">

</div>

---

## Why this workflow?

Editing a live Grafana dashboard through `POST /api/dashboards/db` is easy, and that is the problem.
One script or one AI agent edit can break a panel that a whole team looks at, or silently overwrite a
colleague's changes. This repo is a small **dashboards-as-code** loop that makes every change safe:

```
change script ──► validate SQL ──► check panel JS ──► stage to [PREVIEW] ──► human looks ──► promote | discard
                  (/api/ds/query)   (offline, real +    (separate uid,                        (version guard,
                                     empty data)          diff printed)                         backup first)
```

Nothing is ever saved straight to the live dashboard. `promote` refuses when someone else saved the
live dashboard after you staged, so their edits are never silently overwritten.

## Features

| | Feature | Description |
|---|---|---|
| 🧪 | **SQL validation** | Runs every panel query through `/api/ds/query` for several variable cases (today, a past day, a narrow filter) and reports errors, timings and row counts |
| 🧩 | **Offline panel JS checks** | Runs Apache ECharts `getOption` and Business Text `afterRender` code on sample data **and on empty frames**; flags exceptions, `undefined` / `NaN` in labels and template fields the query doesn't return |
| 👀 | **Preview dashboard** | Pushes the candidate to a separate `[PREVIEW]` dashboard and prints a readable diff of panels, queries, options and variables |
| 🔒 | **Version guard** | `promote` backs up the live dashboard first and aborts if anyone saved it after you staged |
| 📸 | **Headless screenshots** | Captures a dashboard with local Chrome over the DevTools protocol, with no npm dependencies |
| 🤖 | **AI-agent ready** | A Claude Code skill makes the agent follow the loop: never write to live, validate, stage, wait for approval |

## Tools

| File | Purpose |
|---|---|
| [`tools/grafana_api.py`](tools/grafana_api.py) | Minimal stdlib API client: `api()`, `get_dashboard()`, `run_sql()`. Reads `GRAFANA_URL` and `GRAFANA_TOKEN` from the environment or `.env` |
| [`tools/preview.py`](tools/preview.py) | `stage(dash, note)` for scripts; CLI `status`, `promote` and `discard`. Prints a human diff (panels, queries, options, variables) |
| [`tools/validate_sql.py`](tools/validate_sql.py) | Runs every `rawSql` of a model through `/api/ds/query` for several variable cases and reports errors, timings and row counts |
| [`tools/check_panels.mjs`](tools/check_panels.mjs) | Runs ECharts and Business Text panel code offline on sample frames **and on empty frames** |
| [`tools/screenshot.mjs`](tools/screenshot.mjs) | Headless-Chrome screenshot of a dashboard. Optional network and JS-error debugging |

## Quick start

```bash
cd grafana-dashboard-workflow   # after cloning this repository
cp .env.example .env      # fill GRAFANA_URL, GRAFANA_TOKEN, DASHBOARD_UID
```

The token should be a **service-account token**. Use the **Viewer** role for `validate_sql`,
`check_panels` and `screenshot`, and **Editor** only on the folders you stage and promote into.

Requirements: Python 3.9+ (standard library only), and Node 22+ for the `.mjs` tools.

## A change script

```python
# tools/my_change.py
import copy
from grafana_api import get_dashboard
from preview import stage, UID

live = get_dashboard(UID)["dashboard"]
dash = copy.deepcopy(live)
for p in dash["panels"]:
    if p["title"] == "Orders by hour":
        p["fieldConfig"]["defaults"]["unit"] = "short"
stage(dash, "Orders by hour: short unit")
```

```bash
python tools/my_change.py                               # pushes [PREVIEW] and prints the link and the diff
python tools/validate_sql.py staging/candidate.json cases.json
node tools/check_panels.mjs staging/candidate.json samples.json
python tools/preview.py promote                         # or: discard
```

Example inputs: [`examples/cases.example.json`](examples/cases.example.json) (variable cases for SQL
validation) and [`examples/samples.example.json`](examples/samples.example.json) (synthetic frames for
the panel checker).

## Rules that keep this safe

- **Never save to live directly.** Stage, send the preview link, wait for approval, promote.
- **Validate SQL for more than one case:** today, a past day, and a narrow filter. Many bugs only show up with a filter, or on a closed day.
- **Test panel JS on empty data.** A new day, an empty filter or a slow query all produce empty frames.
- Keep the token in `.env`, which is git-ignored. Never in code, MCP config files that get committed, or screenshots.
- `backups/` and `staging/` hold real dashboard JSON, including queries and who saved them. They are git-ignored for that reason.

## Use with Claude Code and other AI agents

[`.claude/skills/grafana-dashboard-workflow/SKILL.md`](.claude/skills/grafana-dashboard-workflow/SKILL.md)
makes Claude follow the loop above: never write to live, validate, check, stage, wait for approval,
promote. Pair it with the official Grafana agent skills and the Grafana MCP server (read-only); see
[docs/references.md](docs/references.md).

## FAQ

### Which Grafana versions and data sources does it work with?

Any Grafana version with the dashboard HTTP API (`/api/dashboards/uid`, `/api/dashboards/db`) and
`/api/ds/query`, which covers Grafana 8 and later. SQL validation works with SQL data sources that use
`rawSql`: Microsoft SQL Server, PostgreSQL and MySQL. Staging and promoting work with any data source.

### How is this different from the Grafana MCP server?

The [Grafana MCP server](https://github.com/grafana/mcp-grafana) lets an agent read and query Grafana.
This repo adds the guard rails for **writing**: a preview copy, human approval and a version check
before anything reaches the live dashboard. Run the MCP server with `--disable-write` and let every
write go through `stage()` and `promote`.

### What happens if someone edits the dashboard while my change is staged?

`promote` compares the live version with the version you staged from. If they differ, it aborts and
names who saved last. Re-run your change script on the new live version and stage again.

### Do I need Grafana provisioning, Terraform or Grizzly?

No. Those tools manage dashboards from files in a repo. This workflow is for teams that keep editing
dashboards in the Grafana UI and also want scripts or an AI agent to make safe changes to the same
dashboards.

### Which panel plugins does the JavaScript checker understand?

[Business Text](https://grafana.com/grafana/plugins/marcusolsson-dynamictext-panel/)
(`marcusolsson-dynamictext-panel`) and [Apache ECharts](https://grafana.com/grafana/plugins/volkovlabs-echarts-panel/)
(`volkovlabs-echarts-panel`). Built-in panels have no custom JavaScript, so they need no check.

## Repository structure

```
grafana-dashboard-workflow/
├── .claude/skills/grafana-dashboard-workflow/SKILL.md   # Claude Code skill
├── docs/references.md                                   # official docs, MCP server, agent skills
├── examples/                                            # cases and samples templates
├── tools/                                               # API client, preview, validators, screenshot
└── .env.example                                         # GRAFANA_URL, GRAFANA_TOKEN, DASHBOARD_UID
```

## Related projects

- **Grafana ECharts Design Kit** (sibling repo): KPI cards, cumulative-vs-target trends, bullets and donuts built with Business Text and Apache ECharts. Check its panels with this repo's `check_panels.mjs`

## Contributing

Ideas, bug reports and improvements are welcome. Open an issue or send a pull request.

## License

Released under the [MIT License](LICENSE).
