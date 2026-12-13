# Schema v2 dashboards and native tabs (Grafana 12/13)

`tools/workflow.mjs` changes **classic** dashboard JSON through `/api/dashboards/*`. Grafana 12 and 13 can also store a dashboard as a **schema v2** resource (the `dashboardNewLayouts` feature), which is what gives you native tabs and nested row/tab layouts. The workflow doesn't write v2 yet: when a dashboard is v2, stop and say so (AGENTS.md). This page records what an adapter, or a person doing the change by hand with the user's approval, needs to know. It was learned on Grafana 13.3 with a service account that has per-dashboard permissions only.

## Recognising a v2 dashboard

- The v2 API lives at `/apis/dashboard.grafana.app/v2beta1/namespaces/<namespace>/dashboards/<uid>` (namespace `default` for organization 1 on a single-tenant install). It returns `{ apiVersion, kind: "Dashboard", metadata, spec }`.
- Once a dashboard is saved as v2, the legacy `GET /api/dashboards/uid/<uid>` may no longer return its panels. Keep the last classic export as a backup if you still build from it.
- In `spec`, panels are `elements` keyed `panel-<id>`, and the `layout` says where they go. `model()` in `tools/common.mjs` rejects this shape on purpose.

## Layout with tabs

A common page is a header that stays on top and tabs under it. Build the layout from the classic `gridPos` of each panel:

```json
{ "kind": "RowsLayout", "spec": { "rows": [
  { "kind": "RowsLayoutRow", "spec": { "title": "Header", "collapse": false, "hideHeader": true,
    "layout": { "kind": "GridLayout", "spec": { "items": [
      { "kind": "GridLayoutItem", "spec": { "x": 0, "y": 0, "width": 24, "height": 2,
        "element": { "kind": "ElementReference", "name": "panel-1" } } } ] } } } },
  { "kind": "RowsLayoutRow", "spec": { "title": "Views", "collapse": false, "hideHeader": true,
    "layout": { "kind": "TabsLayout", "spec": { "tabs": [
      { "kind": "TabsLayoutTab", "spec": { "title": "Hourly",    "layout": { "kind": "GridLayout", "spec": { "items": [] } } } },
      { "kind": "TabsLayoutTab", "spec": { "title": "15-minute", "layout": { "kind": "GridLayout", "spec": { "items": [] } } } } ] } } } } ] } }
```

- The URL of a tab is `?<RowTitle>-dtab=<TabTitle>`, for example `?Views-dtab=15-minute`. Keep row and tab titles stable: links and bookmarks use them.
- Every `ElementReference` must exist in `spec.elements`. Check this before saving; a missing element is an empty slot.
- `-- Dashboard --` panels and Business Text / ECharts code work as in classic dashboards. Check every tab in the preview: a panel on a tab you never open is easy to miss.

## Converting classic panels without writing v2 by hand

Let Grafana do the conversion: save the classic model under a scratch uid with `POST /api/dashboards/db`, read it back from the v2 endpoint, take its `elements` and variables, replace `layout` with the tabs layout above, and delete the scratch dashboard. Verify that every expected `panel-<id>` is present.

## Saving

- `PUT /apis/.../dashboards/<uid>` with `metadata.name = <uid>`, `metadata.resourceVersion` = the version you read (optimistic concurrency: a stale value fails, which is what you want) and the folder in `metadata.annotations["grafana.app/folder"]`. A save message goes in `metadata.annotations["grafana.app/message"]`.
- `metadata.generation` increases on every change. Record it with the base and compare it before promoting, the same way the classic workflow compares `version`.
- Back up both the v2 resource and the last classic export before replacing a live dashboard.

## Service-account permissions (the trap)

With per-dashboard permissions only, **creating** a dashboard through the v2 endpoint (POST) left a dashboard the account could neither read nor delete: an orphan that needed an admin. Creating it through the legacy API grants the creator admin on it. So:

1. Create the preview with `POST /api/dashboards/db` (`{ "dashboard": { "uid": "<preview-uid>", "title": "...", "panels": [] }, "overwrite": false }`).
2. Read it from the v2 endpoint to get its `resourceVersion`.
3. `PUT` the v2 spec over it.

Delete a v2 preview with the legacy `DELETE /api/dashboards/uid/<uid>`; fall back to `DELETE` on the v2 endpoint if that fails.
