# Dashboard change request

Required to begin meaningful work:

- Goal and acceptance criteria (which panel/query/variable should behave differently).
- Dashboard export or, with an authorized connection, live UID.
- Stable panel IDs or unambiguous titles.

Include only what matters for the requested change:

- File-only / remote preview / promote after review; any authorization already given.
- Grafana version, classic vs schema v2, datasource type and plugin versions.
- Query aliases, units, null/zero meaning, timezone and date semantics.
- Relevant variable values and expected results; use synthetic samples for custom code.
- Existing style reference or screenshots with private data removed.
- Current `work/HANDOFF.md` when resuming.

Never include a token. Configure `.env` locally for connected execution.
