# Connected workflow

Run commands from the repository root. `.env`, `work/` and `backups/` resolve from the repository root; command file arguments resolve from your current directory.

## Configure and prepare

Copy `.env.example` locally to `.env`. Set the Grafana base URL (including a `/grafana` subpath if present) and service-account token. Never attach the token or `.env` to chat. Reads and queries need suitable dashboard/datasource permissions; staging needs create/write access in the review folder, promotion needs live write access, and cleanup needs preview delete access. `/api/org` verifies organization identity. Authentication redirects fail rather than forwarding credentials.

```sh
node tools/workflow.mjs fetch my-dashboard-uid
```

This read-only operation writes `work/base.json` including source identity. Copy it to `work/edited.json`; edit that copy while retaining the original UID, ID, version and unrelated settings. A file-only export can also be prepared, but staging requires its original base to match live exactly.

```sh
node tools/workflow.mjs prepare work/base.json work/edited.json "Requested change"
node tools/workflow.mjs check work/samples.json --cases work/cases.json
node tools/workflow.mjs status
```

Without SQL targets, omit `--cases`. Without supported custom panels, use `examples/samples.example.json`; zero custom panels does not imply visual approval. `--offline` leaves SQL pending when present, and staging refuses pending SQL. Adapt [cases](../examples/cases.example.json) to actual variables and dates. Query checking executes SQL; use intended read queries and a suitable read-only datasource account.

### Service accounts with per-dashboard permissions

A service account is often granted rights on single dashboards rather than on their folders. Then:

- `meta.folderTitle` in `GET /api/dashboards/uid/<uid>` is empty although `meta.folderUid` is set; `GET /api/search?dashboardUIDs=<uid>` still returns the folder title.
- `GET /api/search?type=dash-db&folderUIDs=<folder>` returns nothing for a folder the account can't read, and the folder itself answers 403. Ask an admin for View on the folder (Edit to stage there) instead of guessing.
- A dashboard the account creates through `POST /api/dashboards/db` makes it that dashboard's admin, so it can read, update and delete its own previews. That is not true for every creation path: see [schema-v2-and-tabs.md](schema-v2-and-tabs.md).
- Set `PREVIEW_FOLDER_UID` to a folder where the account may create dashboards when it can't write to the live folder.

## Preview and promotion

If the candidate uses ECharts, connected `check`, `stage` and `promote` verify the Business Charts plugin on this destination before proceeding. Use `node tools/workflow.mjs plugins work/edited.json` for an early read-only check. If missing or unverified, the command prints installation guidance; follow [plugin setup](plugin-setup.md), then rerun. Plugin management may require an administrator even when dashboard writes are allowed.

Create a remote preview when authorized by the task/session:

```sh
node tools/workflow.mjs stage
```

The command checks the candidate validation hash and current live base, creates a unique `[PREVIEW]` dashboard without inheriting the live ID/version, and records its identity/content. It uses `overwrite:false`. Default folder is the live folder; set `PREVIEW_FOLDER_UID` to change that.

Share the actual URL, candidate hash, meaningful diff and check coverage. Inspect layout, tooltips, variables, refresh and representative time ranges in Grafana. If no browser is available, report visual inspection as pending. Apply existing user authorization without asking twice; if promotion is not authorized, request approval of this concrete reviewed result.

```sh
node tools/workflow.mjs promote --approved
```

The flag asserts authorization already obtained in conversation; it cannot authenticate approval. Promotion verifies instance, organization, base content/version/folder and unchanged preview content/folder. It writes a local backup and saves with the expected version and `overwrite:false`. Concurrent saves can be rejected by Grafana; no forced retry occurs. Promotion is recorded before cleanup, so cleanup failure does not trigger a second live save.

For a rejected active preview:

```sh
node tools/workflow.mjs discard
```

This deletes only the recorded, unchanged preview. Candidate evidence remains with a closed state. New preparation is allowed after promotion or discard.

## Recovery

- Live changed: discard the old unchanged preview when appropriate, fetch the new base, reapply intended edits and revalidate. Do not alter the recorded base/version to bypass the guard.
- Preview changed: inspect that exact UID and reconcile it; a new review is needed. Do not replace its stored hash merely to pass.
- Stage failed: the manifest retains the attempted preview UID with `pending:true`. Inspect that UID on the recorded server/org before retrying. If created, inspect/recover/remove that specific preview with appropriate authorization. If confirmed absent, retain a manifest copy as evidence, remove its pending preview record locally, revalidate and stage again.
- Promotion response lost: the manifest records `promotionPending` before saving and blocks repeat promotion/discard. Inspect live version/content first. An HTTP error does not prove the server did not save. Keep the backup and an evidence copy of the manifest. Reconcile its state with the observed outcome before continuing; do not clear the flag simply to retry.
- Cleanup failed after promotion: inspect and remove the recorded preview separately; do not promote again.
- Rollback: prepare a new candidate from the current live base using desired backed-up content, then validate and review it. Automatic restore is not provided.
- Unsupported schema/API: stop that operation and identify the missing adapter; do not guess during a live write.

The legacy delete endpoint has no content-version precondition. The tool checks preview content immediately before deletion, but simultaneous review-copy edits still pose a race. Local manifests are trusted state, not a tamper-proof audit or access-control mechanism; enforce server-side permissions.

State-changing CLI commands use an exclusive `work/workflow.lock`. If a process crashes, verify that no command is still running before removing a stale lock. Do not run direct library mutations concurrently. SQL evidence is bound to the validated instance/organization and candidate hash; staging rejects evidence from another destination. Read-back preview content must match the submitted payload except server-generated ID/version.
