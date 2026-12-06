# Data contracts

- Find panels recursively by stable ID; titles may repeat and collapsed rows contain nested panels.
- SQL aliases, frame order, transformations, overrides and templates form an interface. Inspect consumers before renaming fields or changing result grain.
- Treat zero, null and missing rows separately. Partial-day actuals may intentionally have null future values while targets continue.
- Preserve units, decimals, currency and ratio scale (0–1 versus 0–100). Keep numeric fields numeric for charts.
- Preserve timezone and understand date-variable, server-date and UTC boundaries. Test a closed period and a narrow filter.
- Retain datasource UIDs, variable definitions, All/multi-select behavior, links, library references and `-- Dashboard --` panel dependencies unless explicitly changing them. Shared library edits are a separate task.
- Check installed plugin versions before assuming context or option fields. The harness covers only code fields documented in [validation.md](validation.md).
- Follow the supplied style reference. The sibling Grafana ECharts Design Kit is optional input, not a dependency; read relevant supplied files when requested.
