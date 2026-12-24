<div align="center">

# Grafana Dashboard Workflow

**Edit live Grafana dashboards from scripts or any AI agent without breaking them: test panel JavaScript on empty data, validate every SQL query, stage a `[PREVIEW]` copy and promote it only after a human approves it.**

[![Grafana](https://img.shields.io/badge/Grafana-HTTP%20API-F46800?logo=grafana&logoColor=white)](https://grafana.com/docs/grafana/latest/developers/http_api/dashboard/)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B%2C%20no%20dependencies-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![AGENTS.md](https://img.shields.io/badge/AGENTS.md-Claude%20%C2%B7%20Codex%20%C2%B7%20Gemini%20%C2%B7%20Cursor%20%C2%B7%20Copilot-6E56CF)](docs/working-with-ai.md)
[![Tests](https://img.shields.io/badge/tests-30%20passing-2EA44F)](tests/workflow.test.mjs)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**English** · [فارسی](README.fa.md)

<img src="assets/social-preview.png" alt="Grafana dashboard workflow: prepare a candidate, check panel JavaScript and SQL, stage a preview dashboard, human approval, then promote with a version guard" width="900">

</div>

---

## Why this workflow?

Editing a live Grafana dashboard through `POST /api/dashboards/db` is easy, and that is the problem.
One script or one AI agent edit can break a panel that a whole team looks at, or silently overwrite a
colleague's changes. This repo is a small **dashboards-as-code** loop that makes every change safe:

```
fetch/export ─► edit a copy ─► prepare ─► check ─────────► stage [PREVIEW] ─► human review ─► promote --approved
                                (local)    (panel JS on      (unique uid,                       (version guard,
                                            empty data +      hash-bound)                        backup first)
                                            SQL cases)
```

Nothing is ever saved straight to the live dashboard. `promote` refuses when the live dashboard, its
folder, the preview or the Grafana instance changed after you prepared, so nobody's edits are
overwritten.

## Features

| | Feature | Description |
|---|---|---|
| 🤖 | **Works with any AI tool** | One [`AGENTS.md`](AGENTS.md) for Claude Code, OpenAI Codex / ChatGPT, Gemini CLI, Cursor and GitHub Copilot, plus a single-file bundle for chat apps |
| 📄 | **Files-only mode** | Edit an exported dashboard JSON with no server access, run the local checks and get importable JSON |
| 🧩 | **Offline panel JS checks** | Runs Apache ECharts `getOption` and Business Text `afterRender` code on sample rows, zero rows and no frames, nested rows included; flags exceptions, `undefined`, `NaN` and template fields the query doesn't return |
| 🧪 | **SQL validation** | Runs every panel query through `/api/ds/query` for several exact variable cases and reports timings and row counts, never row values |
| 👀 | **Hash-bound preview** | Stages a unique `[PREVIEW]` dashboard bound to the instance, organization, base and candidate hash, and prints a readable diff |
| 🔒 | **Version guard** | `promote --approved` re-checks live and preview, backs up live and saves with `overwrite: false` |
| 📸 | **Headless screenshots** | Captures a dashboard with local Chrome over the DevTools protocol |

## Quick start: try it offline

```bash
cd grafana-dashboard-workflow   # after cloning this repository
node tools/workflow.mjs inspect examples/dashboard.example.json
node tools/workflow.mjs prepare examples/dashboard.example.json examples/edited.example.json "Demo: short unit"
node tools/workflow.mjs check examples/samples.example.json --offline
node tools/workflow.mjs status
node tools/export_candidate.mjs work/candidate.json work/dashboard.import.json
```

The only requirement is **Node.js 22+**; there are no packages to install. The examples are synthetic.
Private files (`work/`, `backups/`, `.env`) are git-ignored.

## Connected workflow

**ECharts prerequisite:** connected checks, staging and promotion verify `volkovlabs-echarts-panel` (Business Charts) whenever the dashboard uses it. If it is missing or cannot be verified, the command stops with installation instructions. Run `node tools/workflow.mjs plugins work/edited.json` to check early. File-only checks mark server installation pending. See [plugin setup](docs/plugin-setup.md) for UI, CLI and container guidance.

```bash
cp .env.example .env                                         # GRAFANA_URL, GRAFANA_TOKEN (service account)
node tools/workflow.mjs fetch my-dashboard-uid               # read-only -> work/base.json
cp work/base.json work/edited.json                           # edit the copy (by hand, script or AI agent)
node tools/workflow.mjs prepare work/base.json work/edited.json "Orders by hour: short unit"
node tools/workflow.mjs check work/samples.json --cases work/cases.json
node tools/workflow.mjs stage                                # prints the preview URL and the diff
node tools/workflow.mjs promote --approved                   # after a human approved that preview; or: discard
```

Use a **service-account token**. Reading and query validation need Viewer access; staging needs write
access to the preview folder, and promoting needs write access to the live dashboard. See
[docs/connected-workflow.md](docs/connected-workflow.md) for permissions and failure recovery, and
[docs/validation.md](docs/validation.md) for the samples and SQL case formats.

## Tools

| File | Purpose |
|---|---|
| [`tools/workflow.mjs`](tools/workflow.mjs) | `inspect`, `fetch`, `prepare`, `check`, `stage`, `status`, `promote --approved`, `discard`, with a lock file |
| [`tools/check_panels.mjs`](tools/check_panels.mjs) | Offline ECharts and Business Text checks on sample, zero-row and no-frame data |
| [`tools/validate_sql.mjs`](tools/validate_sql.mjs) | Runs every `rawSql` through `/api/ds/query` for each case |
| [`tools/export_candidate.mjs`](tools/export_candidate.mjs) | Writes the importable dashboard JSON from a candidate |
| [`tools/screenshot.mjs`](tools/screenshot.mjs) | Headless-Chrome screenshot of a dashboard, with optional network and JS-error debugging, and a capture after a reload (`SHOT_RELOAD`) |
| [`tools/split.mjs`](tools/split.mjs) | Unpacks every SQL query and panel script of a dashboard copy into plain files, and packs your edits back with conflict detection |
| [`tools/build_ai_bundle.mjs`](tools/build_ai_bundle.mjs) | Packs the instructions into `ai/context-lite.md` and `ai/context-full.md` for chat apps |

## Use with AI tools

| Tool | Reads |
|---|---|
| Claude Code | `CLAUDE.md` → `AGENTS.md`, skill in `.claude/skills/` |
| OpenAI Codex | `AGENTS.md`, skill in `.agents/skills/` |
| Gemini CLI | `GEMINI.md` → `AGENTS.md` |
| Cursor | `.cursor/rules/` → `AGENTS.md` |
| GitHub Copilot | `.github/copilot-instructions.md` → `AGENTS.md` |
| ChatGPT, Claude.ai, Gemini apps, API and local models | `ai/context-lite.md` or `ai/context-full.md`, uploaded or used as the system prompt |

Every tool gets the same rules: never write to live directly, validate, stage, wait for approval,
promote. Setup, example prompts and the chat-app workflow are in
[docs/working-with-ai.md](docs/working-with-ai.md). Pair the workflow with the official Grafana agent
skills and the Grafana MCP server in read-only mode; see [docs/references.md](docs/references.md).

## Rules that keep this safe

- **Never save to live directly.** Prepare, check, stage, share the preview, wait for approval, promote.
- **Validate SQL for more than one case:** an open period, a closed period and a narrow filter. Many bugs only show up with a filter, or on a closed day.
- **Test panel JS on empty data.** A new day, an empty filter or a slow query all produce empty frames.
- **Never force past a guard.** If live changed, fetch again, reapply the edit and validate again.
- Keep the token in `.env`, never in code, chats, committed MCP config files or screenshots. `work/` and `backups/` hold real dashboard JSON and are git-ignored.

## FAQ

### Which AI tools does it work with?

Any tool that reads `AGENTS.md`, which includes OpenAI Codex, GitHub Copilot, Cursor, Gemini CLI
(through `GEMINI.md`) and Claude Code (through `CLAUDE.md`). Claude Code and Codex also get a skill.
Chat apps such as ChatGPT, Claude.ai and Gemini get the same instructions as one uploaded file.

### Can I use it from ChatGPT or another chat app?

Yes, for preparing changes. Upload `ai/context-full.md` with your dashboard export. The model edits the
JSON, runs what it can in its sandbox and gives you the commands. It can't reach your Grafana, so you
run `check`, `stage` and `promote` yourself on a machine with `.env`.

### Which Grafana versions and data sources does it work with?

Grafana versions that serve the classic dashboard model through `/api/dashboards/uid` and
`/api/dashboards/db`, plus `/api/ds/query`. Schema v2 dashboards and the newer `/apis/` API are not
supported yet; [docs/schema-v2-and-tabs.md](docs/schema-v2-and-tabs.md) explains what a v2 change involves. SQL validation covers data sources that use `rawSql` (Microsoft SQL Server, PostgreSQL,
MySQL). Preview and promotion work with any data source.

### How is this different from the Grafana MCP server?

The [Grafana MCP server](https://github.com/grafana/mcp-grafana) lets an agent read and query Grafana.
This repo adds the guard rails for **writing**: a preview copy, human approval and version checks
before anything reaches the live dashboard. Run the MCP server with `--disable-write` and let every
write go through `tools/workflow.mjs`.

### What happens if someone edits the dashboard while my change is staged?

`promote` compares the live dashboard, its folder and the preview with what you staged. If anything
changed, it stops. Fetch the new live version, reapply your edit, check and stage again.

### Do I need Grafana provisioning, Terraform or Grizzly?

No. Those tools manage dashboards from files in a repo. This workflow is for teams that keep editing
dashboards in the Grafana UI and also want scripts or an AI agent to make safe changes to the same
dashboards.

### Which panel plugins does the JavaScript checker understand?

[Business Text](https://grafana.com/grafana/plugins/marcusolsson-dynamictext-panel/)
(`marcusolsson-dynamictext-panel`) and [Apache ECharts](https://grafana.com/grafana/plugins/volkovlabs-echarts-panel/)
(`volkovlabs-echarts-panel`). Built-in panels have no custom JavaScript; check them in the preview.

## Repository structure

```
grafana-dashboard-workflow/
├── AGENTS.md                        # instructions for every AI tool (single source of truth)
├── CLAUDE.md  GEMINI.md             # pointers to AGENTS.md
├── .claude/skills/  .agents/skills/ # the same skill for Claude Code and Codex
├── .cursor/rules/  .github/         # Cursor and Copilot pointers
├── ai/                              # generated single-file context for chat apps
├── docs/                            # validation, connected workflow, data contracts, AI tools, references
├── templates/                       # request and handoff templates
├── examples/                        # synthetic dashboard, edit, samples and SQL cases
├── tests/                           # offline tests with a fake Grafana API
└── tools/                           # workflow CLI, checkers, screenshot, bundle builder
```

## Related projects

- **Grafana ECharts Design Kit** (sibling repo): KPI cards, cumulative-vs-target trends, bullets and donuts built with Business Text and Apache ECharts. Check its panels with this repo's `check_panels.mjs`

## Contributing

Ideas, bug reports and improvements are welcome. Open an issue or send a pull request. Run
`node --test tests/*.test.mjs` before sending a change.

## Install the agent skill

```bash
npx skills add MostafaTabiefar/grafana-dashboard-workflow
```

This adds the skill to Claude Code, Codex, Cursor, Gemini CLI or another agent through the open [skills CLI](https://skills.sh). The skill uses this repository's tools and docs, so also clone the repository (`git clone https://github.com/MostafaTabiefar/grafana-dashboard-workflow`) and open your agent in that folder.

## License

Released under the [MIT License](LICENSE).
