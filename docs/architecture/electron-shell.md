# Electron Desktop Shell

## Purpose

The Electron shell is the first user-facing desktop surface for BOSS Agent.

It presents the operational workbench for the Boss:

- employee area and role status
- Boss/user approval authority shown separately from employee listings
- employee creation through Boss-direct and HR-draft paths
- per-employee model configuration
- Boss command intake
- staged task plan and real work-item status sequence
- persisted workspace views for task history, organization governance, and artifact delivery
- approval review
- provider summary
- provider configuration for URL/model/env-var key reference, with existing `wincred://...` references preserved
- artifact list
- runtime event stream
- English and Chinese UI switching
- Chinese native application menu labels

## Boundary

In scope:

- Electron main process and preload bridge
- Chinese Electron native menu setup in the main process
- React + Vite renderer
- app-level SQLite initialization for registry and task-run databases
- workspace snapshot IPC for employee profiles, provider settings, project root, task-run summaries, exact task selection, and recent task detail
- provider settings update IPC for enablement, base URL, default model, env-var key reference, and preservation of existing `wincred://...` references
- session-level live provider execution status/toggle IPC with provider readiness checks
- employee creation IPC for Boss-direct active employees and HR-created draft proposals
- Boss approve/reject IPC for HR draft employees
- per-employee model update IPC for persisted model provider/model name settings
- persisted command submission through model-backed CEO planning, `CEOOrchestrator`, provider-backed employee execution, sandboxed workspace tools, and `SQLiteTaskRunStore`
- project-folder selection IPC; selected folders become the canonical root for `workspace.read`
- production tools: project-root-limited `workspace.read`, real Markdown artifact writes under user data with SHA-256, and record-only `command.request`
- required model-provider execution for desktop task runs; missing provider configuration, unavailable credentials, invalid model plans, or provider request failures are surfaced as user-visible errors instead of using offline scripted fallback
- live CEO plan drafting through the selected provider, with per-employee provider/model preferences used for assigned work-item execution
- persisted approval resume/reject through `CEOOrchestrator.resumeAfterApproval()`
- local UI state for panel switching, stage selection, and language switching
- persisted view switching for task history, organization, approval review, task timeline, and artifact delivery; HR draft decisions and safe artifact reveal-in-folder are mutating actions
- Employee Area listing and management controls that exclude Boss from employee records
- custom application icon generation and packaged icon inclusion
- original BOSS Agent iconography only; reference product icons, logos, and mascots are not copied
- production build through Vite plus Electron TypeScript compile
- Electron renderer smoke capture for desktop, Chinese locale, interaction, and narrow responsive states
- unsigned Windows unpacked EXE packaging through Electron Builder with `app.asar`
- `asarUnpack` for `dist-desktop-runtime` because the desktop task runtime dynamically imports compiled backend modules
- packaged EXE smoke coverage for renderer load, preload bridge availability, packaged runtime info, default role labels, provider seed loading, Chinese native menu labels, and packaged resource paths
- release manifest generation for unsigned Windows artifacts, hashes, build metadata, and required `app.asar` entries

Out of scope:

- storing raw API keys
- persisted live-provider enablement by default
- executing approved host Shell commands
- patching or writing files inside the selected project folder
- release signing, auto-update, and automated installer publishing
- executing desktop task runs without a runnable model provider

## Files

- `electron/main.ts`
- `electron/preload.ts`
- `electron/preload.cts`
- `electron/desktopWorkspace.ts`
- `electron/desktopTaskRuntime.ts`
- `src/renderer/App.tsx`
- `src/renderer/components/DesktopShell.tsx`
- `src/renderer/components/CommandComposer.tsx`
- `src/renderer/components/StageSequence.tsx`
- `src/renderer/data.ts`
- `src/renderer/labels.ts`
- `src/renderer/styles.css`
- `src/runtime/workspaceTools.ts`
- `scripts/smoke-desktop-task-runtime.ts`
- `scripts/generate-app-icon.cjs`
- `scripts/smoke-electron-runtime.cjs`
- `scripts/smoke-workspace-tools.ts`
- `scripts/smoke-electron-shell.cjs`
- `scripts/smoke-packaged-electron.cjs`
- `scripts/smoke-win-installer-artifact.cjs`
- `scripts/generate-release-manifest.cjs`
- `assets/app-icon.ico`
- `assets/app-icon.png`
- `docs/assets/electron-shell-concept.png`
- `docs/assets/electron-shell-electron-desktop.png`
- `docs/assets/electron-shell-electron-zh.png`
- `docs/assets/electron-shell-electron-interaction.png`
- `docs/assets/electron-shell-electron-mobile.png`
- `docs/assets/electron-shell-electron-provider-config.png`
- `docs/assets/electron-shell-electron-workspace-screens.png`
- `docs/assets/electron-shell-electron-settings.png`
- `docs/assets/electron-shell-electron-team.png`
- `docs/assets/electron-shell-electron-task-workbench.png`
- `docs/assets/boss-agent-refactor-concept-2026-07-13.png`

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

Check the Electron runtime version and `node:sqlite` availability:

```bash
npm.cmd run smoke:electron-runtime
```

Build the unpacked Windows app and run packaged EXE smoke verification:

```bash
npm.cmd run package:win:dir
```

The unpacked executable is emitted at `out/win-unpacked/BOSS Agent.exe`.

Build the unsigned Windows NSIS installer, run packaged-app plus installer-artifact smoke verification, and write the release manifest:

```bash
npm.cmd run package:win
```

For version 0.1.1, the installer is emitted at `out/BOSS-Agent-Setup-0.1.1.exe`, `scripts/smoke-win-installer-artifact.cjs` writes `out/BOSS-Agent-Setup-0.1.1.exe.sha256`, and `scripts/generate-release-manifest.cjs` writes `out/release-manifest.json`.

On Windows, Electron Builder can intermittently fail while renaming `out/win-unpacked.tmp` to `out/win-unpacked`. The packaging wrapper handles that case for both unpacked and installer builds by finishing the unpacked fallback and, for `package:win`, building the NSIS installer from `--prepackaged out/win-unpacked`.

## Verification

The Electron renderer smoke test:

- loads `dist/index.html` through Electron
- verifies the disconnected browser fallback is explicitly read-only and does not invent approvals, events, artifacts, or successful task submission
- switches to Chinese and verifies Chinese labels
- verifies Boss is not listed as an employee
- verifies employee model editing and HR draft creation through a mock preload snapshot
- verifies Boss approval activates an HR draft and renders explicit success feedback
- exercises command submission and approval-state rendering through a mock preload contract whose snapshot changes are asserted
- filters all persisted task summaries, opens the exact selected task, and captures the Task Workbench
- switches through persisted History, Organization, Activity, and Delivery screens with a mock preload snapshot
- switches to the provider panel
- verifies provider configuration controls through a mock preload snapshot
- verifies the Provider panel live execution readiness status and session toggle
- verifies runtime Provider selection is distinct from the Provider being edited
- verifies loaded desktop Tools are distinct from declaration-only Skills/MCP/Plugins
- checks mobile width has no horizontal overflow
- writes desktop, settings, interaction, mobile, Team, Task Workbench, workspace, and Provider screenshots to `docs/assets`

This smoke is a renderer/component integration test, not proof of all real Electron main-process IPC or SQLite side effects. `npm.cmd run ci` combines deterministic checks with this shell smoke.

The packaged EXE smoke test verifies main/preload/resource integration, not full task execution, installed-app mutation, or installer installation. It starts the unpacked Windows executable with a temporary user data directory and the hidden `--boss-agent-smoke-packaged` flag, loads packaged `app.asar`, exercises the preload bridge, initializes SQLite, verifies unpacked runtime/resources/icon/default roles, and exits without showing the main window.

The same packaged EXE smoke path verifies the native Electron menu top-level labels are Chinese: `文件`, `编辑`, `视图`, `窗口`, and `帮助`.

The installer artifact smoke test does not install the app. It checks that the NSIS installer exists, validates the PE headers, enforces a minimum artifact size, and writes a SHA256 checksum file next to the installer.

The release manifest step does not sign or publish the app. It verifies the installer checksum, verifies required `app.asar` entries, records Git/build metadata, and records SHA256 hashes for the installer, blockmap, checksum file, unpacked executable, `app.asar`, and unpacked desktop runtime probe.

The desktop workspace smoke test initializes temporary registry/task-run SQLite files and verifies the snapshot bridge data shape:

```bash
npm.cmd run smoke:desktop-workspace
```

The production workspace-tool smoke verifies canonical project-root containment, path-escape rejection, read limits, real Markdown artifact files and SHA-256 values, and record-only command proposals:

```bash
npm.cmd run smoke:workspace-tools
```

The desktop task runtime smoke test first verifies that task submission fails when model execution is not enabled. It then enables a temporary local OpenAI-compatible provider, starts a persisted task run, verifies it pauses on `command.request` only when the model explicitly requests the command tool, approves it, and verifies the completed state is saved back to SQLite:

```bash
npm.cmd run smoke:desktop-task-runtime
```

The same smoke verifies provider-backed CEO planning, employee execution through assigned employees' configured model names, ordinary implementation completion without command approval, direct CEO greeting response, environment-enabled model execution, and the session-level live execution toggle.
