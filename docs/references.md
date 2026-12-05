# References

These are curated for an AI agent working on Grafana. Open them on demand; don't load them all up front.

## Official

| Resource | Link | Use it for |
|---|---|---|
| Grafana agent skills (official, Agent Skills format) | https://github.com/grafana/skills | `dashboarding`, `grafana-oss` and `assistant-mcp` skills. Install with `npx skills add grafana/skills`, or copy the folders into `.claude/skills/`. Read each SKILL.md first |
| Grafana MCP server | https://github.com/grafana/mcp-grafana | Lets an agent search dashboards, read panels, query datasources and more. Run it with `--disable-write` for read-only use, and pair it with this repo's preview loop for writes |
| Dashboard JSON model | https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/view-dashboard-json-model/ | The fields of `panels`, `templating`, `gridPos` and `fieldConfig` |
| Dashboard HTTP API | https://grafana.com/docs/grafana/latest/developers/http_api/dashboard/ | get, save, delete, versions |
| Data source query API (`/api/ds/query`) | https://grafana.com/docs/grafana/latest/developers/http_api/data_source/ | Running panel queries from scripts |
| MSSQL data source: macros and variables | https://grafana.com/docs/grafana/latest/datasources/mssql/ | `$__timeFilter`, `$__timeGroup`, multi-value variable formatting |
| Variable formatting options | https://grafana.com/docs/grafana/latest/dashboards/variables/variable-syntax/ | `${var:raw}`, `${var:sqlstring}`, `${var:csv}` |

## Plugins used by the Grafana ECharts Design Kit

- Business Text (`marcusolsson-dynamictext-panel`): https://grafana.com/grafana/plugins/marcusolsson-dynamictext-panel/
- Apache ECharts (`volkovlabs-echarts-panel`): https://grafana.com/grafana/plugins/volkovlabs-echarts-panel/
- ECharts option reference: https://echarts.apache.org/en/option.html

## Community skills

Review these before installing.
- `grafana-dashboards` (wshobson/agents): https://tessl.io/registry/skills/github/wshobson/agents/grafana-dashboards
- `make-grafana-dashboards` (javiermolinar): https://tessl.io/registry/skills/github/javiermolinar/grafana-dashboard-skill/make-grafana-dashboards
