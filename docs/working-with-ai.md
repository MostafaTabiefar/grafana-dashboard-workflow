# Working with AI tools

Every AI tool reads the same instructions: [AGENTS.md](../AGENTS.md). The tool-specific files only point to it, so the rules can't drift apart. Open the repository root as the workspace (or upload the bundle, for chat apps) and describe the change you want.

| Tool | What it reads | How to start |
|---|---|---|
| **Claude Code** | `CLAUDE.md` (imports AGENTS.md) and the skill in `.claude/skills/grafana-dashboard-workflow/` | Open the folder and ask, or type `/grafana-dashboard-workflow` |
| **OpenAI Codex** (CLI, IDE, cloud) | `AGENTS.md` and the skill in `.agents/skills/grafana-dashboard-workflow/` | Open the folder and ask, or mention `$grafana-dashboard-workflow` |
| **Gemini CLI** | `GEMINI.md` (imports AGENTS.md) | Open the folder and ask |
| **Cursor** | `.cursor/rules/grafana-dashboard-workflow.mdc` (always applied) | Open the folder and ask in Agent mode |
| **GitHub Copilot** | `.github/copilot-instructions.md` and `AGENTS.md` | Ask in Copilot Chat or agent mode |
| **Other agents** (Aider, Windsurf, Zed, Jules, …) | `AGENTS.md` | Point the agent at `AGENTS.md` if it doesn't read it by itself |
| **Chat apps** (ChatGPT, Claude.ai, Gemini) and API or local models | `ai/context-lite.md` or `ai/context-full.md` | Upload one file, see below |

The two skill copies are identical; `tests/ai.test.mjs` fails if they drift apart.

## Example request in a coding agent

```text
Follow AGENTS.md. Read work/base.json, set the unit of panel 2 to "short" and keep every
other setting. Prepare the candidate, run the offline checks and tell me what is still pending.
Work on local files only for now.
```

For a connected change, configure `.env` yourself first (never paste the token into the chat), then ask the agent to fetch, prepare, check and stage. It must stop after `stage` and wait for your approval of the preview before it runs `promote --approved`.

## Chat apps without the repository

A chat app can't run the tools against your Grafana and doesn't install skills from attachments. Give it the instructions as one file instead:

| File | Contains | Use it when |
|---|---|---|
| `ai/context-lite.md` | AGENTS.md, validation limits, data contracts, connected workflow, templates | The model has a short context, or you only need advice and JSON edits |
| `ai/context-full.md` | Everything in lite plus the source of every tool | The model should run the tools in its own sandbox, or explain them exactly |

Upload the file together with your dashboard export (remove anything confidential first) and write:

```text
This file holds the instructions for my Grafana dashboard workflow. Follow its AGENTS.md section.
Use the attached dashboard export. Make the change in a copy, run whatever checks you can, and list
every check you could not run as pending. Give me the edited JSON and the exact commands to run
locally. Change: [describe the change]
```

The model then prepares the edited JSON and the commands. Run `prepare`, `check`, `stage` and `promote` yourself on a machine that has `.env`.

You can also use either file as the system prompt for an API or a local model.

## Rebuilding the bundle

The bundle files are generated from `AGENTS.md`, `docs/`, `templates/` and `tools/`. After changing any of them:

```bash
node tools/build_ai_bundle.mjs           # writes ai/context-lite.md and ai/context-full.md
node tools/build_ai_bundle.mjs --check   # exit 1 if they are out of date (the tests run this too)
```

## Continuing in a new session or another model

Keep `work/HANDOFF.md` (from [templates/HANDOFF.md](../templates/HANDOFF.md)) up to date. A new session, or a different model, reads it together with `node tools/workflow.mjs status` and continues from the recorded state. Approval given in an earlier session covers only the preview it was given for.
