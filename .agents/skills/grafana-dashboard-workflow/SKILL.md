---
name: grafana-dashboard-workflow
description: Safely change a Grafana classic dashboard (panels, queries, variables, styling), from an exported JSON file or on a live server. Prepare an edited copy locally, test panel JavaScript on sample and empty data, validate every SQL query through /api/ds/query, stage a separate [PREVIEW] dashboard, and promote with a version guard only after the user approves.
---

# Grafana dashboard workflow

The repository root is three folders above this skill (it holds `AGENTS.md` and `tools/workflow.mjs`). Run every command from that root and follow [AGENTS.md](../../../AGENTS.md): it is the single source of truth for every AI tool. This skill is the short task checklist. It needs the whole repository, so don't copy this folder on its own.

## Never

- Never save to the live dashboard directly: no ad hoc HTTP calls, no MCP write tools, no `overwrite: true`.
- Never print, log or commit `GRAFANA_TOKEN`, and never ask for it in a chat. Never share files from `work/` or `backups/`: they hold real queries and user names.

## Steps

1. **Choose the mode** (files only, connected or continuation) as described in AGENTS.md. If essentials are missing, use [templates/REQUEST.md](../../../templates/REQUEST.md) and ask for them together.
2. **Get the base.** `node tools/workflow.mjs inspect <dashboard.json>`. When connected: `fetch <uid>` writes `work/base.json`; copy it to `work/edited.json` and edit only the copy.
3. **Edit the copy.** Find panels by stable id, nested rows included. Read [docs/data-contracts.md](../../../docs/data-contracts.md) before changing SQL, aliases, units or panel code.
4. **Prepare.** `prepare <base.json> <edited.json> "change note"` writes `work/candidate.json` and prints the diff. Nothing has reached the server yet.
5. **Check.** Read [docs/validation.md](../../../docs/validation.md). Write synthetic samples for every custom panel, and SQL cases for the open, closed and filtered periods. Then run `check <samples.json> --cases <cases.json>` (or `--offline` for files only, which leaves SQL pending).
6. **Stage**, if the task authorizes a remote preview. Read [docs/connected-workflow.md](../../../docs/connected-workflow.md) first. `stage` creates a unique `[PREVIEW]` dashboard. Share its URL, the candidate hash, the diff and every check that is still pending, then **wait**.
7. **Promote or discard.** Once the user approves this preview, run `promote --approved` (it backs up live and saves with `overwrite: false`). If the user rejects it, run `discard`. If a guard trips, fetch again, reapply the edit and validate again; never force.
8. **Hand off.** For file-only work, export importable JSON with `node tools/export_candidate.mjs work/candidate.json work/dashboard.import.json`. Keep `work/HANDOFF.md` (from [templates/HANDOFF.md](../../../templates/HANDOFF.md)) up to date when the work continues later.
