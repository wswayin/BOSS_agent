# Electron Desktop Shell

## Purpose

The Electron shell is the first user-facing desktop surface for BOSS Agent.

It presents the operational workbench for the Boss:

- employee area and role status
- Boss command intake
- staged task plan and timeline
- approval review
- provider summary
- provider configuration for URL/model/env-var key reference
- artifact list
- runtime event stream
- English and Chinese UI switching

## Boundary

In scope:

- Electron main process and preload bridge
- React + Vite renderer
- app-level SQLite initialization for registry and task-run databases
- read-only workspace snapshot IPC for employee profiles, provider settings, and task-run summaries
- provider settings update IPC for enablement, base URL, default model, and env-var key reference
- persisted command submission through deterministic `ceoPlanner`, `CEOOrchestrator`, fake model runners, in-memory tools, and `SQLiteTaskRunStore`
- optional persisted command submission through enabled registry model providers when `BOSS_DESKTOP_USE_LIVE_PROVIDER=1`
- persisted approval resume/reject through `CEOOrchestrator.resumeAfterApproval()`
- local UI state for panel switching, stage selection, and language switching
- production build through Vite plus Electron TypeScript compile
- Electron smoke capture for desktop, Chinese locale, interaction, and mobile responsive states

Out of scope:

- storing raw API keys
- in-app toggling of `BOSS_DESKTOP_USE_LIVE_PROVIDER`
- executing real command approvals
- Windows installer packaging
- live provider-backed execution by default

## Files

- `electron/main.ts`
- `electron/preload.ts`
- `electron/desktopWorkspace.ts`
- `electron/desktopTaskRuntime.ts`
- `src/renderer/App.tsx`
- `src/renderer/data.ts`
- `src/renderer/styles.css`
- `scripts/smoke-desktop-task-runtime.ts`
- `scripts/smoke-electron-shell.cjs`
- `docs/assets/electron-shell-concept.png`
- `docs/assets/electron-shell-electron-desktop.png`
- `docs/assets/electron-shell-electron-zh.png`
- `docs/assets/electron-shell-electron-interaction.png`
- `docs/assets/electron-shell-electron-mobile.png`
- `docs/assets/electron-shell-electron-provider-config.png`

## Commands

Run the renderer in a browser:

```bash
npm.cmd run dev:renderer
```

Run the desktop shell in development:

```bash
npm.cmd run desktop:dev
```

Build renderer and Electron main/preload:

```bash
npm.cmd run build
```

Run the Electron shell smoke:

```bash
npm.cmd run smoke:electron-shell
```

## Verification

The Electron smoke test:

- loads `dist/index.html` through Electron
- asserts the task plan and approvals are rendered
- switches to Chinese and verifies Chinese labels
- submits a command and resolves an approval
- switches to the provider panel
- verifies provider configuration controls through a mock preload snapshot
- checks mobile width has no horizontal overflow
- writes screenshots to `docs/assets`

The smoke test is intentionally separate from core `npm.cmd run verify` so backend deterministic verification stays fast.

The desktop workspace smoke test initializes temporary registry/task-run SQLite files and verifies the snapshot bridge data shape:

```bash
npm.cmd run smoke:desktop-workspace
```

The desktop task runtime smoke test starts a persisted task run, verifies it pauses on `command.request`, approves it, and verifies the completed state is saved back to SQLite:

```bash
npm.cmd run smoke:desktop-task-runtime
```

The same smoke also enables a temporary local OpenAI-compatible provider in the registry and verifies the desktop runtime uses provider-backed execution when `BOSS_DESKTOP_USE_LIVE_PROVIDER=1`.
