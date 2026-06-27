# BOSS Agent

BOSS Agent is a planned Windows desktop agent system where the user acts as the Boss and delegates work through a configurable company of agents.

V1 organization:

```text
Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR
```

Read `PROJECT_PROGRESS.md` before continuing implementation. It is the handoff and project status source of truth.

## Current Verification

```bash
npm.cmd run verify
```

## Current Scope

- Personnel architecture seed registry
- HR-created agent proposals
- Combined QA & Delivery role with separate internal interfaces
- Progress and handoff documentation
- AgentRun runtime harness with approval pause/resume
- CEO planning and staged orchestration
- Permission policy and deterministic in-memory tools
- SQLite persistence for task runs and registry data
- OpenAI-compatible and Claude model adapter skeletons
- Fetch-based JSON transport with local smoke coverage
- Provider runtime factory for enabled registry providers with env-var credential checks
- Electron + React desktop shell with English/Chinese UI switching
- Desktop SQLite workspace snapshot for registry and task-run persistence
- Desktop provider configuration UI for base URL, default model, enablement, and env-var key references
- Desktop command submission and approval resume backed by deterministic orchestration plus SQLite
- Optional desktop task execution through enabled model providers behind `BOSS_DESKTOP_USE_LIVE_PROVIDER=1`

Windows packaging is not implemented yet.

## Desktop Shell

Run the renderer only:

```bash
npm.cmd run dev:renderer
```

Run the Electron desktop shell:

```bash
npm.cmd run desktop:dev
```

Build and smoke-test the desktop shell:

```bash
npm.cmd run smoke:electron-shell
```

## Optional Live Provider Smoke

Custom OpenAI-compatible endpoints can be checked with:

```bash
npm.cmd run smoke:live-openai-compatible
```

The command skips unless `BOSS_RUN_LIVE_PROVIDER_SMOKE=1`, `CUSTOM_OPENAI_BASE_URL`, `CUSTOM_OPENAI_MODEL`, and the configured key environment variable are set. Do not put real keys in chat or committed files.

Desktop task runs use deterministic local scripts by default. The Provider panel can enable a provider and save its base URL, model, and API-key environment variable name. To opt into provider-backed desktop execution, set the configured API-key environment variable and run the desktop shell with:

```bash
BOSS_DESKTOP_USE_LIVE_PROVIDER=1
```
