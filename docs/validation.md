# Validation coverage

## ECharts installation

Connected `check` verifies the ECharts Grafana panel plugin if the dashboard uses it. `stage` and `promote` recheck the destination before writing. Offline checks record plugin installation as pending and print setup guidance. Presence does not prove version compatibility or browser rendering. See [plugin setup](plugin-setup.md).

## Custom panel code

`node tools/check_panels.mjs <dashboard.json> <samples.json>` visits nested row panels. It supports `volkovlabs-echarts-panel` via `options.getOption`, and `marcusolsson-dynamictext-panel` via `options.afterRender` plus a limited template field check. Every supported panel needs explicit sample keys; columns must be equal-length arrays. Missing mappings/keys, duplicate IDs, invalid model shapes and runtime exceptions fail.

Scenarios are sample rows, the same schema with zero rows, and no frames. Returned promises are awaited. Formatter parameters are synthetic and may need richer fixtures or real-browser inspection. Nonfinite option numbers and `undefined`/`NaN` text are flagged; literal explanatory text may be a false positive. Optional undefined properties and all callback paths are not exhaustively checked.

This executes **trusted panel JavaScript with Node privileges**; it is not a sandbox. DOM stand-ins cannot verify layout, CSS, actual plugin/Grafana APIs, interactions, timers, browser compatibility or full Handlebars rendering. Investigate a missing stub API using actual browser evidence rather than silently treating an exception as a pass. Shared library content requires its resolved code and separate checks. Built-in and unsupported-plugin panels need visual inspection. Keep private samples in `work/`; committed samples are synthetic.

## SQL

`node tools/validate_sql.mjs <dashboard.json> <cases.json>` runs all `targets[].rawSql` queries, including hidden targets, through `/api/ds/query`, preserving target settings. Variable queries, non-SQL targets, transformations and dashboard datasource reuse are outside coverage. Report those limits. Output contains timings, row/frame counts, not row values, raw SQL or server error bodies. Runs over ten seconds receive a review note.

Each case supplies `variables` as **exact rendered SQL fragments**, keyed by expression including formatter: `${region:raw}` uses `region:raw`, `${region:sqlstring}` uses `region:sqlstring`, and `$region` uses `region`. No automatic quoting/format conversion is attempted. Use Query Inspector to obtain the expected rendering. Unresolved variables and datasource variables fail rather than being silently skipped. Backend `$__time...` and `$__unixEpoch...` macros remain for the datasource. Supply rendered fragments for frontend globals such as `$__from`, `$__to`, `$__interval` and `${__from:date:iso}` when used.

Map variable datasources by their literal original UID, e.g. `"datasources":{"${ds}":{"type":"mssql","uid":"actual-uid"}}`, globally or per case. Cases can override `from`/`to`. Cover current/open, past/closed and narrow-filter cases when relevant, plus All/multi-select behavior where supported. Use a real historical date from your data, not the example date.

The checker executes SQL, not a static safety analysis. Use intended read queries and read-only datasource permissions. API success does not establish correct metric definitions, units or expected totals; verify known expected results when calculations change.

## Evidence

`workflow check` records outcomes against the candidate hash. Changed candidates need revalidation. With SQL and `--offline` or no cases, SQL stays pending even if local checks complete; staging refuses. After staging, changed content requires a new preview/review. Record actual commands/results in `work/HANDOFF.md`, separating local code checks, live SQL and visual inspection. Without execution tools, provide commands and mark results pending.
