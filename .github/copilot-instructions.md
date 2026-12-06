# Copilot instructions

Before making any change, read `AGENTS.md` at the repository root and follow it. It is the single source of truth for every AI tool in this repository.

The essentials, in case you can only see this file:
- Never save to a live Grafana dashboard directly. Prepare, check, stage a `[PREVIEW]`, and promote only after the user approves: `node tools/workflow.mjs --help`.
- Test with `node --test tests/*.test.mjs` after changing workflow code.
- Keep the token in `.env`. Keep real dashboards in `work/` and `backups/`. Use synthetic data in `examples/`.
