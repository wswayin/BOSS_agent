# BOSS Agent Project Progress

## Current Status
Initialized the project repository with the V1 personnel architecture, AgentRun runtime harness, deterministic and model-backed CEO planning boundaries, mandatory CEO intake before formal employee dispatch, CEO orchestrator smoke path, visible CEO plan-created events, direct CEO response routing for greetings/lightweight conversation, approval resume, SQLite persistence, custom model provider configuration, OpenAI-compatible/Claude model adapters, fetch-based JSON transport, provider-backed model adapter selection, env-var and optional Windows Credential Manager credential resolution, an opt-in custom live provider smoke command, a bilingual Electron + React desktop shell, a desktop SQLite workspace snapshot bridge, desktop provider configuration UI, desktop live execution status/toggle flow, persisted desktop task-run start/approval resume, required desktop provider-backed task execution with per-employee model dispatch and no offline scripted fallback, read-only persisted workspace views, desktop employee creation/model configuration, a Codex-style first screen with project-grouped real conversation history and an empty state when no persisted task runs exist, progressive-disclosure desktop settings, refined light desktop UI styling with original BOSS Agent iconography, default-Chinese desktop workbench with task table/timeline plan view behind project history, Chinese Electron native menu labels, Electron 42 runtime compatibility for `node:sqlite`, Windows unpacked Electron Builder packaging with `app.asar`, custom app icon, unsigned installer artifact verification, release manifest generation, and a Git repository on `main`.

- Stage: personnel architecture, runtime harness, deterministic and model-backed CEO planning, mandatory CEO intake, direct CEO conversation response, CEO orchestrator, permission policy, approval resume, SQLite persistence, provider configuration, credential resolution, model adapter runtime selection, opt-in live provider smoke, desktop shell, desktop workspace snapshot, Codex-style first screen, desktop provider configuration UI, desktop live execution status/toggle flow, role display-name cleanup, persisted desktop task-run lifecycle, required desktop provider-backed execution, persisted workspace views, desktop employee management, progressive settings UX, Electron runtime compatibility, Windows unpacked packaging, and Git repository setup
- Overall completion: personnel architecture complete; AgentRunHarness smoke path complete; deterministic CEO planner smoke path complete including mandatory CEO intake and Chinese greeting routing; model-backed CEO planner smoke path complete; CEOOrchestrator smoke path complete with visible `ceo.plan_created` events; approval resume complete; task-run SQLite persistence complete; registry SQLite persistence complete; custom provider URL/key-reference configuration complete; env-var credential resolution complete; optional Windows Credential Manager credential resolution complete; OpenAI-compatible adapter smoke path complete; Claude adapter smoke path complete; fetch transport local smoke path complete; provider runtime factory complete; custom OpenAI-compatible live smoke command complete; Electron + React desktop shell complete; English/Chinese renderer toggle complete with Chinese as the default first screen; Chinese native Electron menu labels complete; desktop SQLite workspace snapshot complete; desktop first screen now uses a Codex-like two-pane layout with left navigation and project-grouped conversation history backed only by persisted task runs; fake/seeded conversation rows are removed; the bottom settings entry opens a real settings workspace with General, employee/model, and provider/plugin settings; desktop provider configuration UI complete; desktop live execution status/toggle flow complete; default role display-name cleanup complete; Employee Area UI copy complete; light desktop UI redesign complete with original BOSS Agent iconography; desktop plan workbench table/timeline landing remains available from project history; desktop command submission persistence complete; desktop approval resume persistence complete; desktop task execution now requires a runnable model provider and surfaces missing-model/provider failures; direct desktop CEO response for greetings complete; provider-backed planning/execution complete with per-employee work-item model dispatch; read-only persisted workspace views complete; Boss removed from Employee Area listing; Boss-direct employee creation, HR draft creation, and per-employee model persistence complete; employee/provider settings now default to compact summaries with explicit disclosure controls; Electron 42 `node:sqlite` runtime compatibility confirmed; Windows unpacked Electron Builder packaging configured with `app.asar`, `asarUnpack`, Windows EPERM fallback, custom app icon, unsigned installer artifact smoke, and release manifest generation verified through packaged EXE/installer smoke and manifest generation; Git repository initialized with an initial commit
- Last updated: 2026-07-06 23:23 +08:00

## Product Decisions
- V1 combines QA and Delivery into one `QA & Delivery` role.
- The organization structure is `Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR`.
- Default user-facing role display names must not use an `Agent` suffix. Use `CEO`, `Product Manager`, `Developer`, `QA & Delivery`, and `HR`.
- The desktop role/sidebar area is the Employee Area (`员工区` in Chinese), not an "agent area" or generic organization area.
- The desktop UI can borrow modern light desktop layout principles, but BOSS Agent must use original iconography and must not copy Marvis/Codex/VS Code logos, mascots, or product icons.
- Boss is the user, not an employee/agent record, and must not appear in the Employee Area list.
- Boss can directly create an active employee; HR can create a draft employee/proposal path that still requires Boss approval before active use.
- Each employee profile carries a default model provider/model name setting; desktop users can select an employee and edit that employee's model configuration without entering raw API keys.
- Desktop settings should use progressive disclosure: summarize employee/provider state first, then expand employee model, employee creation, live execution, or provider configuration controls only when the user asks for them.
- The desktop first screen should stay simple and Codex-like: left rail for `新项目`, `员工图`, `插件库`, `日程`, project-grouped conversation history below, and a large empty new-session prompt on the right. Dense plan tables, employee forms, Provider forms, approvals, and delivery views belong behind explicit navigation.
- The first-screen conversation history must not invent sample conversations or runtime-event pseudo-history. Show persisted task runs only; if none exist, show the empty-history message.
- The user is always the Boss and is the only actor that can approve new agent registration and new high-risk capabilities.
- `HR` creates `AgentCreationProposal` records, not active agents. A proposal must be approved before it becomes an `EmployeeAgentProfile`.
- Capabilities are declarative and auditable: prompts, tools, MCP servers, skills, and plugins are recorded as configuration.
- `Developer` covers both document/solution development and software development. Code writing and command execution require the permission system.
- `PROJECT_PROGRESS.md` is the first file future agents or developers must read before continuing work.
- `AgentRunHarness` executes exactly one employee agent against one `WorkItem`. CEO planning, task-board scheduling, and multi-agent orchestration remain outside this module.
- Runtime events are step-level and append-only. Token-level streaming is not implemented in V1.
- In `audit` mode, or when a high-risk/approval-required tool is requested, the harness pauses and emits `approval.requested` instead of executing the tool.
- Default V1 natural-language CEO planning is deterministic and heuristic. Opt-in model-backed planning can draft a `TaskRunPlan` JSON object, but it is only accepted after `validateTaskRunPlan()` succeeds.
- Every accepted formal task plan must start with a CEO-assigned intake work item (`stage_ceo_intake`) before Product Manager, Developer, QA & Delivery, or HR work is dispatched.
- Greetings and lightweight conversation such as `打招呼`, `你好`, or `hello` route to a direct CEO response stage (`stage_ceo_response`) and must not create Developer work or `command.request` approvals.
- `ceoPlanner` owns Boss-goal-to-plan drafting and validation. `CEOOrchestrator` still only executes an already-created plan.
- `CEOOrchestrator` accepts a prebuilt or `ceoPlanner`-generated `TaskRunPlan`; it does not call live model providers directly.
- `CEOOrchestrator` emits `ceo.plan_created` immediately after `task_run.started` so the desktop UI can show CEO planning before employee dispatch.
- `CEOOrchestrator` runs stages in order and supports limited concurrency inside each stage.
- `TaskBoard` is an in-memory status view for current work items; persisted task state is future work.
- `PermissionEngine` owns tool-call allow/approve/deny decisions; this logic should not be reimplemented in UI or tools.
- Approval resume is implemented in memory for both `AgentRunHarness` and `CEOOrchestrator`.
- `SQLiteTaskRunStore` persists task-run plans, task events, agent run results, task board snapshots, pending approvals, and artifact references.
- `SQLiteRegistryStore` persists company profile, role templates, employee profiles, runtime settings, and model provider settings.
- Model provider settings store credential references only; raw API keys must not be written into SQLite.
- Model provider settings support custom `baseUrl`, `apiKeyEnvName`, and `apiKeyRef` values for OpenAI-compatible gateways or local providers.
- `apiKeyRef` supports `env://NAME` and optional `wincred://TARGET` references. Windows Credential Manager values are read at runtime only and must not be printed, logged, or persisted.
- `OpenAICompatibleModelAdapter` maps runtime context/tools to Chat Completions-compatible requests through an injected transport.
- `ClaudeMessagesModelAdapter` maps runtime context/tools to Anthropic Messages-compatible requests through the same injected transport boundary.
- Provider adapter smoke tests use `MockJsonTransport`; no real network request or real API key is required.
- `FetchJsonTransport` provides real POST JSON transport with timeout and safe errors; smoke tests use a local `127.0.0.1` mock server, not external provider endpoints.
- Live custom OpenAI-compatible smoke testing is opt-in through `BOSS_RUN_LIVE_PROVIDER_SMOKE=1`; default verification must remain offline-safe.
- The desktop renderer supports English and Chinese switching for primary UI, seeded workbench data, approvals, artifacts, provider copy, and event descriptions.
- The Electron native application menu uses Chinese labels (`文件`, `编辑`, `视图`, `窗口`, `帮助`) because it is controlled by the main process, not the renderer locale toggle.
- Desktop command submission requires model execution. If no runnable provider is enabled, credentials are unavailable, the CEO model plan is invalid, or a provider request fails, the desktop UI surfaces an error instead of using offline scripted fallback.
- Desktop command submission starts a persisted task run through model-backed CEO planning, `CEOOrchestrator`, provider-backed employee execution, in-memory tools, and `SQLiteTaskRunStore`.
- Desktop command submission for greeting/lightweight conversation still routes to CEO first, but the CEO response is produced by the configured model provider.
- Desktop approval buttons resume or reject the persisted task run through `CEOOrchestrator.resumeAfterApproval()`.
- Desktop `command.request` approvals still do not execute real shell commands; the in-memory tool records the approved request only.
- Desktop Provider panel can save provider enablement, base URL, default model, and API-key environment variable name through SQLite-backed IPC.
- Desktop task execution uses enabled registry model providers through the provider runtime factory; offline scripted model fallback is not allowed for user task runs.
- Desktop runtime attempts model-backed CEO plan drafting with the selected provider and validates the model draft. Invalid model plans fail the task instead of falling back to deterministic planning.
- Provider-backed work-item execution uses the assigned employee's saved `modelProviderId`/`modelName` preference when constructing that employee's model adapter.
- The Provider panel live execution toggle is session-only. It is not persisted, does not store raw keys, and can only be enabled when the selected provider is enabled, has a default model, and its configured credential reference is available.
- Persisted workspace History, Organization, and Delivery screens are read-only views over the desktop snapshot. They do not create HR proposals, execute external delivery, or bypass approval rules.
- Electron packaging targets an unsigned Windows unpacked app at `out/win-unpacked/BOSS Agent.exe`, an unsigned NSIS installer at `out/BOSS-Agent-Setup-0.1.0.exe`, and a release manifest at `out/release-manifest.json`; release signing, auto-update, and publishing remain future work.
- Electron Builder uses `app.asar` for packaged app resources and `asarUnpack` for `dist-desktop-runtime` because the desktop task runtime dynamically imports compiled backend modules.
- Packaged EXE smoke testing must use a temporary `userData` directory and must not store or print raw provider credentials.
- The Git repository is initialized on branch `main` with initial commit `385a128`; `.gitignore` excludes dependencies, build output, logs, and local env files while keeping `.env.example`.

## Architecture Snapshot
- Personnel source of truth:
  - `config/default-agents.json` contains the default organization and role templates.
  - `src/domain/personnel.ts` defines the TypeScript domain contracts.
  - `src/domain/registry.ts` defines company, registry, runtime settings, provider URL, and credential-reference contracts.
  - `src/domain/hr.ts` defines HR proposal creation helpers.
  - `src/domain/qaDelivery.ts` keeps `qualityReview()` and `prepareDelivery()` separate for future role splitting.
- Runtime harness:
  - `src/runtime/events.ts` defines `WorkItem`, `AgentRunContext`, `AgentRunEvent`, model adapter, tool definition, and result contracts.
  - `src/runtime/agentRunHarness.ts` runs one agent, emits events, enforces simple budgets, and pauses on approval.
  - `src/runtime/agentRunHarness.ts` also resumes a paused run after a Boss approval decision.
  - `src/runtime/fakeModelAdapter.ts` provides deterministic scripted model steps for smoke testing.
  - `src/runtime/inMemoryTools.ts` provides no-dependency test tools for Markdown artifacts, workspace read, and command requests.
- CEO planning:
  - `src/orchestrator/ceoPlanner.ts` converts a Boss natural-language goal into a deterministic `TaskRunPlan`.
  - `src/orchestrator/ceoPlanner.ts` can optionally request a model-drafted `TaskRunPlan` JSON object and accept it only after validation succeeds.
  - `src/orchestrator/ceoPlanner.ts` validates plan shape, unique IDs, role availability, acceptance criteria, and QA coverage.
  - `docs/architecture/ceo-planning.md` documents planner scope, stage defaults, validation, and orchestration handoff.
- Model providers:
  - `src/model-providers/openAICompatibleAdapter.ts` maps BOSS runtime state to OpenAI-compatible Chat Completions request/response shapes.
  - `src/model-providers/claudeMessagesAdapter.ts` maps BOSS runtime state to Claude Messages request/response shapes.
  - `src/model-providers/jsonTransport.ts` defines injectable JSON transport, `MockJsonTransport`, `FetchJsonTransport`, and safe transport errors.
  - `src/model-providers/providerRuntime.ts` selects enabled registry providers, verifies env-var or Windows Credential Manager credentials, and constructs OpenAI-compatible or Claude model adapters.
  - `docs/architecture/model-provider-adapters.md` documents provider adapter boundaries.
  - `scripts/smoke-live-openai-compatible.ts` checks a custom OpenAI-compatible endpoint only when explicitly enabled with environment variables.
- Permission and approval:
  - `src/security/permissionEngine.ts` defines deterministic default permission policy.
  - `src/security/credentialResolver.ts` resolves provider keys from environment variables or optional Windows Credential Manager targets without storing or printing raw secrets.
  - `docs/architecture/permission-and-approval.md` documents approval pause and resume behavior.
- CEO orchestration:
  - `src/orchestrator/events.ts` defines `TaskRunPlan`, `StagePlan`, task events, task board snapshots, and runner factory contracts.
  - `src/orchestrator/taskBoard.ts` tracks queued, assigned, running, awaiting approval, completed, and failed work items in memory.
  - `src/orchestrator/ceoOrchestrator.ts` dispatches staged work to `AgentRunHarness`, stops on approval, resumes after approval, and aggregates artifacts.
- Desktop shell:
  - `electron/main.ts` creates the desktop BrowserWindow with preload isolation and installs the Chinese native application menu.
  - `electron/preload.ts` exposes a small runtime-info bridge.
  - `electron/desktopWorkspace.ts` initializes app-level registry/task-run SQLite files, returns workspace snapshots, annotates provider credential availability/live execution readiness, saves model provider updates, creates Boss/HR employee records, and saves per-employee model settings.
  - `electron/desktopTaskRuntime.ts` starts persisted deterministic task runs, optionally uses provider-backed adapters for CEO plan drafting and work-item execution when explicitly enabled by env or session state, and resumes approvals through compiled desktop runtime modules.
  - `electron/preload.ts` exposes runtime info, `getWorkspaceSnapshot()`, `updateModelProvider()`, `createEmployee()`, `updateEmployeeModel()`, `setLiveProviderExecution()`, `startTaskRun()`, and `resolveTaskApproval()` through the preload bridge.
  - `src/renderer/App.tsx` implements the workbench UI, provider configuration controls, live execution readiness/session toggle controls, employee creation/model configuration, persisted command submission/approval interactions, read-only persisted workspace views, and persisted workspace snapshot loading with no-preload fallback.
  - `src/renderer/data.ts` contains bilingual seeded UI/workbench data plus persisted snapshot mapping for the Employee Area, employee model fields, active task plan, approvals, artifacts, and task events.
  - `src/renderer/styles.css` defines the responsive light desktop shell layout.
  - `package.json` contains Electron Builder configuration for unsigned Windows unpacked packaging, `app.asar` plus `asarUnpack`, custom app icon wiring, and NSIS installer generation.
  - `docs/architecture/electron-shell.md` documents shell scope, commands, screenshots, and smoke coverage.
- Persistence:
  - `src/persistence/sqliteTaskRunStore.ts` stores task runs, task events, agent run results, and task board snapshots in SQLite.
  - `src/persistence/sqliteRegistryStore.ts` stores company profile, role templates, employee profiles, runtime settings, and model provider settings in SQLite.
  - `docs/architecture/sqlite-persistence.md` documents the persistence schema and restart recovery flow.
  - `docs/architecture/registry-persistence.md` documents seed-to-registry persistence and HR-created employee storage.
  - `docs/architecture/model-provider-config.md` documents custom provider URL and key reference behavior.
- Verification:
  - `scripts/verify-personnel.mjs` checks the progress document, role registry, required roles, and QA/Delivery contract.
  - `scripts/smoke-agent-run.ts` verifies auto-mode completion, artifact events, and audit-mode approval pause.
  - `scripts/smoke-ceo-planner.ts` verifies deterministic Boss-goal-to-TaskRunPlan drafting, mandatory CEO intake before employee dispatch, Chinese greeting-to-CEO-response routing, HR proposal handling, planning-only mode, unavailable-role validation, accepted model drafts, and invalid-model fallback.
  - `scripts/smoke-orchestrator.ts` verifies staged CEO orchestration, visible CEO plan-created events, and task-level approval pause.
  - `scripts/smoke-approval-resume.ts` verifies approved and rejected resume paths at agent-run and task-run levels.
  - `scripts/smoke-persistence.ts` verifies SQLite save/load and approval resume after reloading a paused task run.
  - `scripts/smoke-registry-persistence.ts` verifies default registry seed, settings/provider round-trip, approved HR-created employee persistence, and custom provider URL/key-reference persistence.
  - `scripts/smoke-model-provider.ts` verifies OpenAI-compatible adapter mapping with mock transport through `AgentRunHarness`.
  - `scripts/smoke-claude-provider.ts` verifies Claude Messages adapter mapping with mock transport through `AgentRunHarness`.
  - `scripts/smoke-http-transport.ts` verifies `FetchJsonTransport` through a local HTTP server and OpenAI-compatible adapter.
  - `scripts/smoke-provider-runtime.ts` verifies registry provider selection, env/wincred credential checks, OpenAI-compatible/Claude adapter creation, disabled-provider handling, and missing-key safe errors.
  - `scripts/smoke-live-openai-compatible.ts` skips by default and can run a one-turn health check against a custom OpenAI-compatible endpoint when explicitly enabled.
  - `scripts/smoke-desktop-workspace.ts` verifies app-level desktop SQLite initialization, no-`Agent` role display names, default employee model initialization, Boss-created active employees, HR-created draft employees, employee model updates, provider configuration updates, live execution readiness snapshots, and task-run summary reads.
  - `scripts/smoke-desktop-task-runtime.ts` verifies missing-model failure, provider-backed persisted desktop task-run start, CEO intake before desktop dispatch, approval pause, approval resume, ordinary implementation completion without command approval, Chinese greeting completion without command approval, final SQLite reload state, env live-provider planning/execution, session-toggle live-provider planning/execution, and per-employee model dispatch for provider-backed work items.
  - `scripts/smoke-electron-runtime.cjs` verifies the Electron runtime version and `node:sqlite` availability.
  - `scripts/smoke-electron-shell.cjs` verifies Electron renderer load, English/Chinese toggle, Employee Area without Boss, employee model editing, HR draft creation, command submission, approval resolution, persisted workspace view switching, provider panel, live execution session toggle, screenshots, and mobile overflow.
  - `scripts/smoke-packaged-electron.cjs` starts the unpacked Windows EXE with hidden packaged smoke mode and verifies renderer, preload, packaged runtime info, default roles, provider seed loading, Chinese native menu labels, `app.asar`, unpacked runtime modules, packaged icon assets, and packaged resource paths.
  - `scripts/smoke-win-installer-artifact.cjs` verifies the unsigned NSIS installer artifact, checks PE headers and size, and writes a SHA256 checksum file next to the installer.
  - `scripts/generate-release-manifest.cjs` verifies the installer checksum, checks required `app.asar` entries, records build/Git metadata, and writes artifact hashes to `out/release-manifest.json`.
- Current runtime status:
  - Provider configuration UI includes live execution status and a safe session-only toggle; unsigned Windows unpacked desktop app generation is configured and verified through `npm.cmd run package:win:dir`.
  - A fake model adapter and in-memory tools exist for local runtime and orchestrator smoke tests.
  - SQLite stores and provider adapters exist with mock/local smoke coverage.
  - Provider-backed model adapter selection exists and is covered by mock/local smoke tests.
  - Credential resolution supports env vars by default and optional Windows Credential Manager targets through `wincred://...` registry references.
  - Electron main initializes app-level SQLite registry/task-run files and the renderer reads a persisted snapshot for employee/provider/task-run summary state.
  - Electron command submission creates and persists a deterministic `CEOOrchestrator` task run.
  - Electron approval buttons resume/reject the persisted task run and refresh the renderer from SQLite.
  - Electron Provider panel saves provider settings to SQLite, shows credential-reference availability without exposing raw key values, and can arm live provider execution for the current desktop session after readiness checks.
  - Electron Employee Area excludes Boss from employee records, can create active Boss-owned employees, can create HR draft employee proposals, can persist model provider/model name per employee, and provider-backed work-item execution uses those employee model preferences.
  - Electron renderer has read-only persisted workspace views for task history, organization chart, HR proposal governance status, approval review, task timeline, and artifact delivery.
  - Electron task execution requires enabled registry model providers for CEO planning and work-item execution. Missing models, unavailable credentials, provider request failures, and invalid CEO model plans must be reported to the UI.
  - No secrets or API keys are stored in the repository.

## Completed
- Created the root handoff document `PROJECT_PROGRESS.md`.
- Added the default personnel registry with CEO, Product Manager, Developer, QA & Delivery, and HR.
- Added TypeScript domain contracts for role templates, employee profiles, HR proposals, QA review, and delivery package outputs.
- Added deterministic helper functions for HR proposal creation and QA/Delivery interface boundaries.
- Added a dependency-free verification script and npm script.
- Added `AgentRunHarness` for one employee agent and one work item.
- Added event contracts for model requests, tool requests, approvals, artifacts, completion, and structured failures.
- Added a scripted fake model adapter and in-memory tools for deterministic runtime testing.
- Added runtime harness architecture documentation.
- Added a smoke test command for the AgentRun harness.
- Added `CEOOrchestrator` for staged work dispatch and task-level aggregation.
- Added `TaskBoard` for in-memory work item status tracking.
- Added orchestrator architecture documentation.
- Added orchestrator smoke test command.
- Added `PermissionEngine` with deterministic default allow/approval/deny policy.
- Added `AgentRunHarness.resumeAfterApproval()` for Boss approval decisions.
- Added `CEOOrchestrator.resumeAfterApproval()` for task-level in-memory approval resume.
- Added approval resume smoke tests.
- Added permission and approval architecture documentation.
- Added `SQLiteTaskRunStore` using Node's built-in `node:sqlite`.
- Added SQLite persistence smoke test covering paused-task save, reload, approval resume, final save, and final reload.
- Added SQLite persistence architecture documentation.
- Added registry domain contracts for company profile, approval rules, runtime settings, provider settings, and registry snapshots.
- Added `SQLiteRegistryStore` for company, role templates, employee profiles, runtime settings, and model provider settings.
- Added registry persistence smoke test covering default seed, DB reopen, HR-created approved employee, settings update, and provider credential reference storage.
- Added registry persistence architecture documentation.
- Added model provider fields for `baseUrl`, `apiKeyEnvName`, and `apiKeyRef`.
- Added `EnvCredentialResolver` for env-var based credential lookup without logging or persisting raw keys.
- Added optional `WindowsCredentialResolver` and default composite credential resolution for `wincred://...` provider references.
- Added `.env.example` with OpenAI, Anthropic, and custom OpenAI-compatible endpoint placeholders.
- Added model provider configuration architecture documentation.
- Added `OpenAICompatibleModelAdapter` for Chat Completions-compatible request/response mapping.
- Added injectable `JsonTransport` and `MockJsonTransport`.
- Added model provider adapter smoke test covering tool call mapping, tool result messages, custom base URL normalization, and final response handling.
- Added model provider adapter architecture documentation.
- Added `ClaudeMessagesModelAdapter` for Anthropic Messages-compatible request/response mapping.
- Added Claude provider smoke test covering `tool_use`, `tool_result`, top-level `system`, Anthropic headers, base URL normalization, and final text handling.
- Added `FetchJsonTransport` with POST JSON, timeout handling, and safe errors that do not include request headers/body or credentials.
- Added local HTTP transport smoke test covering bearer header forwarding, tool definitions, tool result round-trip, and final output through `AgentRunHarness`.
- Added deterministic `ceoPlanner` for Boss natural-language goal to `TaskRunPlan` drafting.
- Added planner validation for required fields, duplicate IDs, unavailable roles, acceptance criteria, and QA coverage warnings.
- Added opt-in model-backed CEO plan drafting that accepts only validated JSON `TaskRunPlan` output and falls back to deterministic planning by default.
- Added CEO planner architecture documentation.
- Added CEO planner smoke test and wired it into `npm.cmd run verify`.
- Updated README current scope and verification command.
- Added opt-in live custom OpenAI-compatible provider smoke command.
- Added `.env.example` entries for custom provider base URL, model, key env name, timeout, and opt-in flag.
- Updated provider docs and README with live smoke usage and secret-handling guidance.
- Updated OpenAI-compatible request mapping to omit tool fields when no tools are available.
- Added Electron + React + Vite desktop shell.
- Added Electron main process, preload bridge, Vite config, TypeScript configs, and CSP.
- Added workbench UI for organization, command intake, task plan, approvals, provider summary, artifacts, and runtime events.
- Added English/Chinese renderer toggle and bilingual seeded desktop data.
- Added Electron shell architecture documentation and generated concept/render screenshots.
- Added Electron shell smoke test covering renderer load, language toggle, command event, approval resolution, provider panel, screenshots, and mobile overflow.
- Removed `Agent` suffixes from default role display names and added personnel verification to prevent suffix regressions.
- Renamed the renderer organization/sidebar copy to Employee Area (`员工区`) and updated seeded English/Chinese role labels.
- Added `electron/desktopWorkspace.ts` for app-level registry/task-run SQLite initialization and read-only workspace snapshots.
- Added preload/main IPC for `getWorkspaceSnapshot()` and renderer snapshot loading with browser/smoke fallback.
- Added desktop workspace smoke coverage and included it in `npm.cmd run verify`.
- Added `tsconfig.desktop-runtime.json` to compile shared backend runtime modules for Electron main-process dynamic imports.
- Added `electron/desktopTaskRuntime.ts` for deterministic desktop command submission, CEO planning, task orchestration, SQLite save, approval resume/reject, and snapshot refresh.
- Added preload/main IPC for `startTaskRun()` and `resolveTaskApproval()`.
- Updated renderer command intake and approval buttons to call persisted Electron APIs when available, while keeping browser/smoke fallback behavior.
- Updated renderer plan, approval, artifact, provider, and event surfaces to reflect the active persisted task run.
- Added desktop task runtime smoke coverage and included it in `npm.cmd run verify`.
- Added `providerRuntime` for enabled registry provider selection, credential availability checks, and adapter creation.
- Added provider runtime smoke coverage and included it in `npm.cmd run verify`.
- Extended provider runtime smoke coverage for Windows Credential Manager references through an injected fake credential reader.
- Added desktop task runtime opt-in provider-backed execution through `BOSS_DESKTOP_USE_LIVE_PROVIDER=1`.
- Extended desktop task runtime smoke coverage with a local OpenAI-compatible provider server.
- Added desktop live execution status snapshots with env/session source, selected-provider readiness, ready-provider counts, and blocking reasons.
- Added desktop workspace credential status support for existing `wincred://...` provider references without exposing raw values.
- Added main/preload IPC for a session-only `setLiveProviderExecution()` flow with provider readiness checks.
- Added Provider panel live execution status and session toggle UI.
- Extended desktop workspace, desktop task runtime, and Electron shell smoke coverage for live execution readiness and session-toggle provider-backed planning/execution.
- Removed a raw-looking custom provider key value from `.env.example` and replaced it with an empty placeholder.
- Initialized this folder as a Git repository on branch `main`.
- Updated `.gitignore` to exclude Electron and desktop-runtime build outputs.
- Added `.gitattributes` to normalize text files to LF and keep image assets binary.
- Created initial Git commit `385a128` (`Initial BOSS Agent project`).
- Added desktop provider configuration IPC and preload bridge support.
- Added Provider panel controls for enablement, base URL, default model, and API-key environment variable name.
- Added provider runtime status display for adapter kind, credential env name, credential availability, and live execution flag.
- Extended desktop workspace smoke coverage for provider update persistence.
- Extended Electron shell smoke coverage and screenshot capture for Provider configuration UI.
- Added read-only persisted workspace views for task history, organization chart, HR proposal governance status, approval review, task timeline, and artifact delivery.
- Extended Electron shell smoke coverage and screenshot capture for persisted workspace History, Organization, and Delivery screens.
- Upgraded Electron to `^42.5.0` so the packaged main process runtime uses Node 24 and supports `node:sqlite`.
- Added Electron runtime smoke coverage for Electron/Node version and `node:sqlite` availability.
- Added Electron Builder configuration and npm scripts for Windows unpacked EXE generation and optional NSIS installer generation.
- Added hidden packaged smoke mode in the Electron main process and an external packaged EXE smoke script.
- Verified `npm.cmd run package:win:dir`, which generated `out/win-unpacked/BOSS Agent.exe` and passed packaged EXE smoke with `packaged=true`, 5 default roles, and 2 seeded providers.
- Re-ran `npm.cmd run verify` after packaging changes; all deterministic verification and desktop task runtime smoke tests passed.
- Added `scripts/package-win-dir.cjs` and wired `package:win:dir:run` through it so Windows unpacked packaging can recover from transient Electron Builder `win-unpacked.tmp` rename `EPERM` failures by finishing the unpacked app directory and rerunning packaged smoke.
- Re-ran `npm.cmd run package:win:dir`; Electron Builder hit the Windows rename `EPERM`, the wrapper copied the unpacked directory fallback to `out/win-unpacked/BOSS Agent.exe`, and packaged EXE smoke passed.
- Re-ran `npm.cmd run verify`; all deterministic verification and desktop task runtime smoke tests passed after the employee-management and packaging-wrapper changes.
- Removed Boss from the Employee Area listing while keeping Boss as the user approval authority in governance copy.
- Added per-employee model provider/model name fields, default employee model initialization, and HR proposal default model initialization.
- Added persisted desktop IPC/preload support for Boss-direct employee creation, HR draft employee creation, and employee model updates.
- Added Employee Area UI controls for selecting an employee, saving that employee's model, and creating employees through Boss-direct or HR-draft routes.
- Localized remaining provider/employee management controls and tightened scroll behavior to avoid the footer overlapping the main workspace.
- Extended desktop workspace and Electron shell smoke coverage for employee model initialization, employee creation routes, Employee Area without Boss, and employee model editing.
- Browser-validated renderer at `http://127.0.0.1:5173/` for desktop/mobile no-overflow, no console warnings/errors, Chinese navigation labels, and Employee Area without Boss.
- Updated desktop live provider execution so CEO planning still uses the selected provider, while assigned work items use each employee's configured provider/model preference.
- Extended desktop task runtime smoke coverage to verify the local provider receives the Product Manager and QA & Delivery employees' configured model names during provider-backed work-item execution.
- Re-ran `npm.cmd run verify` and `npm.cmd run package:win:dir`; the updated unpacked EXE passed packaged smoke after per-employee runtime dispatch changes.
- Added deterministic app icon generation at `scripts/generate-app-icon.cjs`, generated `assets/app-icon.ico` and `assets/app-icon.png`, wired the icon into BrowserWindow and Electron Builder, and extended packaged smoke to verify the icon asset is included.
- Re-ran `npm.cmd run package:win:dir`; the package script regenerated the icon, electron-builder no longer reported the default Electron icon fallback, and packaged EXE smoke passed.
- Enabled Electron `app.asar` packaging with `dist-desktop-runtime` unpacked through `asarUnpack`, updated packaged resource/runtime path resolution for `app.asar`, and extended the Windows EPERM package fallback to create a real `app.asar`.
- Extended packaged EXE smoke to verify `resources/app.asar`, required files inside the archive, and `resources/app.asar.unpacked/dist-desktop-runtime/orchestrator/ceoOrchestrator.js`.
- Re-ran `npm.cmd run package:win:dir` and `npm.cmd run verify`; packaged smoke passed with `resources/app.asar` and the unpacked runtime present.
- Added `scripts/smoke-win-installer-artifact.cjs`, wired `npm.cmd run package:win` to run packaged EXE smoke plus installer artifact smoke, and generated a SHA256 checksum for the unsigned NSIS installer.
- Re-ran `npm.cmd run package:win`; it generated `out/BOSS-Agent-Setup-0.1.0.exe`, `out/BOSS-Agent-Setup-0.1.0.exe.blockmap`, and `out/BOSS-Agent-Setup-0.1.0.exe.sha256`, and both packaged EXE and installer artifact smoke checks passed.
- Added `scripts/generate-release-manifest.cjs` and wired `npm.cmd run package:win` to write `out/release-manifest.json` after packaged EXE and installer artifact smoke checks pass.
- Ran `npm.cmd run release:manifest`; it verified the installer checksum, required `app.asar` entries, and recorded SHA256 hashes for the installer, blockmap, checksum file, unpacked executable, `app.asar`, and unpacked desktop runtime probe.
- Re-ran `npm.cmd run package:win`; packaged EXE smoke, installer artifact smoke, and release manifest generation all passed with refreshed unsigned installer artifacts.
- Re-ran `npm.cmd run verify` and `git diff --check`; both passed after release manifest wiring.
- Restyled the desktop renderer toward a lighter modern desktop layout: softer shell background, lighter sidebars, quieter panels, tighter controls, and fixed the Employee Area overlap by preventing sidebar sections from flex-shrinking over one another.
- Added a Chinese Electron native application menu in `electron/main.ts` and extended packaged EXE smoke to verify the top-level labels are `文件`, `编辑`, `视图`, `窗口`, and `帮助`.
- Kept the icon direction original: the UI uses BOSS Agent's own mark and generic function icons, not copied Marvis/Codex/VS Code brand icons or mascots.
- Re-ran `npm.cmd run smoke:electron-shell`; desktop, Chinese, interaction, mobile, persisted workspace, employee management, and provider configuration smoke checks passed with refreshed screenshots.
- Re-ran `npm.cmd run package:win:dir`; the packaged EXE smoke passed and reported Chinese native menu labels.
- Re-ran `npm.cmd run verify`; all deterministic verification and desktop task runtime smoke checks passed after the UI/menu changes.
- Extended `scripts/package-win-dir.cjs` with `--installer` mode so full `npm.cmd run package:win` can recover from the same Windows `win-unpacked.tmp` rename `EPERM` by finishing the unpacked fallback and building the NSIS installer from `--prepackaged out/win-unpacked`.
- Re-ran `npm.cmd run package:win`; Electron Builder hit the rename `EPERM`, the wrapper completed the fallback, built `out/BOSS-Agent-Setup-0.1.0.exe`, verified packaged EXE/menu labels, verified the installer artifact, and regenerated `out/release-manifest.json`.
- Re-ran `npm.cmd run verify`; all deterministic verification and desktop task runtime smoke checks passed after the installer fallback enhancement.
- Switched the renderer default first screen to Chinese while keeping the English toggle path available for smoke and development.
- Landed the plan view as a denser workbench: task table, progress column, selected-stage highlighting, and compact timeline bars now share the first workspace screen.
- Updated Electron shell smoke coverage so Chinese default rendering, English toggle-dependent flows, persisted workspace screens, employee management, provider configuration, and mobile overflow checks all pass with refreshed screenshots.
- Browser-validated the local renderer at `http://127.0.0.1:5173/` for Chinese default content, task table/timeline presence, organization tab switching, no horizontal overflow, and clean console logs.
- Updated packaged EXE smoke readiness checks for the new Chinese default first screen while preserving English workbench checks.
- Re-ran `npm.cmd run package:win`; packaged EXE smoke passed with `packaged=true`, 5 roles, 2 model providers, and Chinese native menu labels, installer artifact smoke passed, and `out/release-manifest.json` was regenerated.
- Re-ran `npm.cmd run verify` and `git diff --check`; both passed after the frontend landing and packaged-smoke update.
- Reworked `README.md` into a GitHub-ready bilingual document with top-level Chinese/English links, per-language tables of contents, packaging commands, provider notes, security guidance, and release-roadmap sections.
- Localized the persisted Organization view so Chinese mode translates the company structure, default employee names, role labels, role missions, employee status/source labels, and approval mode instead of leaking English snapshot fields.
- Extended Electron shell smoke coverage to verify the Chinese Organization view does not show English default role names from persisted role templates.
- Added deterministic Chinese/English greeting detection in `ceoPlanner` so `打招呼`, `你好`, `hello`, and similar lightweight conversation route to a direct CEO response instead of Developer command approval.
- Added `stage_ceo_response`; greeting task runs still complete without `command.request` pending approvals, but desktop execution now requires provider-backed model output.
- Added `ceo.plan_created` task-run events and renderer event labels/details so CEO planning is visible before employee dispatch.
- Updated `docs/architecture/ceo-planning.md` and extended CEO planner, orchestrator, and desktop task runtime smoke coverage for the greeting path and visible CEO planning event.
- Re-ran `npm.cmd run package:win`; packaged EXE smoke, installer artifact smoke, and release manifest generation passed. New installer SHA256: `29d9bf32aa14f5149e449ec0e5188180da7ad8c9c0811c81d2f1d69bdf93fc13`.
- Changed deterministic formal task planning so every non-greeting plan starts with `stage_ceo_intake` assigned to CEO before any employee dispatch.
- Removed the desktop offline scripted model fallback from user task execution. Missing model execution now fails immediately, CEO model planning uses `allowDeterministicFallback: false`, and employee model request failures surface as task-start/resume errors.
- Extended smoke coverage for missing-model failure, CEO-first formal planning, and provider-backed ordinary desktop implementation runs that must not request command approval.
- Re-ran `npm.cmd run package:win` after removing desktop offline scripted fallback; packaged EXE smoke, installer artifact smoke, and release manifest generation passed. New installer SHA256: `327763fbc030c1ec756ecc18be20548707738c5823b795d01a2b74a526db3de0`.
- Re-ran `npm.cmd run package:win` after the CEO-first dispatch fix; packaged EXE smoke, installer artifact smoke, and release manifest generation passed. New installer SHA256: `35df69bc86e304aea98caa04e46febddad773dd32cc1098f421c66218dfbafb1`.
- Reworked the desktop Employee Area settings into progressive disclosure: the sidebar now starts with a compact employee/model/source summary and exposes employee model editing or employee creation only after explicit expansion.
- Reworked the desktop Provider panel into progressive disclosure: the default panel shows provider/live-execution summary first, while live execution controls and provider list/configuration form expand separately on demand.
- Updated Electron shell smoke coverage to assert employee/provider settings are collapsed by default, then explicitly expand the model, creation, runtime, and provider-configuration sections before interacting with them.
- Re-ran `npm.cmd run smoke:electron-shell`; desktop, Chinese, interaction, mobile, persisted workspace, employee management, and provider configuration smoke checks passed with refreshed screenshots.
- Browser-validated the local renderer at `http://127.0.0.1:5173/` for default-collapsed employee/provider settings, employee model expansion, Provider panel fallback behavior, desktop/mobile no-overflow, and clean console warning/error logs.
- Re-ran `npm.cmd run verify`; all deterministic verification and desktop task runtime smoke checks passed after the progressive settings UI update.
- Replaced the default first screen with a Codex-style two-pane shell: lightweight left navigation, project-grouped conversation history, bottom settings/account row, and a large empty new-session prompt for `BOSS_agent`.
- Moved dense workbench surfaces behind explicit left navigation: project history opens the plan workbench, `员工图` opens organization/employee management, `插件库` opens Provider/plugin configuration, and `日程` opens task history, approvals, and delivery.
- Updated Electron shell smoke coverage for the new shell: default new-project prompt, Chinese navigation labels, textarea command submission, plugin-library navigation, employee graph navigation, schedule/persisted workspace checks, mobile no-overflow, and refreshed screenshots.
- Browser-validated the local renderer at `http://127.0.0.1:5173/` for the Codex-style shell, empty prompt, project history, plugin/employee navigation, default-collapsed settings, desktop/mobile no-overflow, and clean console warning/error logs.
- Re-ran `npm.cmd run smoke:electron-shell`; the redesigned first screen, secondary surfaces, employee management, Provider configuration, and mobile checks passed.
- Re-ran `npm.cmd run verify`; all deterministic verification and desktop task runtime smoke checks passed after the first-screen redesign.
- Removed the unreachable legacy three-column `app-shell` return path from `src/renderer/App.tsx`, along with its obsolete workspace-tab state/components, legacy `app-shell` layout CSS, and stale workspace-tab CSS selectors.
- Re-ran `npm.cmd run build:renderer` and `npm.cmd run smoke:electron-shell`; both passed after the first-screen cleanup and stale CSS removal.
- Re-ran `npm.cmd run verify`; all deterministic verification and desktop task runtime smoke checks passed after the unreachable UI cleanup.
- Tightened the new-session title width/line-wrapping so the Chinese first-screen prompt stays fully visible in the desktop screenshot instead of clipping at the right edge.
- Re-ran `npm.cmd run smoke:electron-shell`, inspected `docs/assets/electron-shell-electron-desktop.png`, re-ran `npm.cmd run verify`, and re-ran `git diff --check`; all passed after the title-fit fix.
- Removed hardcoded fake conversation rows and runtime-event pseudo-history from the Codex-style first screen. The sidebar history now maps only persisted `workspaceSnapshot.taskRuns` and shows `还没有历史对话` / `No conversation history yet` when no real task runs exist.
- Wired the bottom sidebar settings row to a real settings workspace with General, employee/model, and provider/plugin sections. Employee model editing, employee creation, provider configuration, and live execution controls remain behind explicit progressive disclosure.
- Updated Electron shell smoke coverage to assert zero seeded conversation rows on first load, exercise the settings entry, and capture `docs/assets/electron-shell-electron-settings.png`.
- Re-ran `npm.cmd run verify`, `npm.cmd run smoke:electron-shell`, and `git diff --check`; all passed after clearing fake history and adding the settings workspace.
- Attempted `npm.cmd run package:win:dir` to refresh `out/win-unpacked`, but Electron Builder stalled during `electron-builder --win --dir`; the packaging process was stopped and the existing packaged EXE remains stale.
- Rewrote `README.md` as a user-facing product guide, removing developer handoff/progress references, verification commands, packaging commands, smoke-test details, and release workflow notes. The README now focuses on use cases, first-run flow, interface guide, model providers, employees/approvals, privacy/safety, and FAQ in Chinese and English.
- Updated packaged Electron smoke readiness checks for the Codex-style home shell instead of the older task-plan-first workbench.
- Re-ran `npm.cmd run package:win`; Electron Builder generated a refreshed unsigned Windows unpacked EXE and unsigned NSIS installer, packaged smoke passed on the new home shell, installer artifact smoke passed, and `out/release-manifest.json` was regenerated. New installer SHA256: `706914b200827353600bc1588b7bc4ae9d63b0593f9083916f90122789a04cfa`.

## In Progress
- Source build, renderer smoke, Electron shell smoke, deterministic verification, packaged EXE smoke, installer artifact smoke, and release manifest generation are current for the fake-history/settings update.
- Release manifest generation is in place; code signing, auto-update, and publishing are waiting on certificate, update-channel, and repository requirements.

## Next Steps
- Add code signing, auto-update, and release publishing when certificate and release-channel requirements are known.
- Add a GitHub remote and push `main` once the target repository URL is available.
- Before the first public GitHub release, review README screenshots/release notes and decide whether to upload `out/BOSS-Agent-Setup-0.1.0.exe` or only source code.

## Handoff Notes
- Start by reading this file, then inspect `config/default-agents.json` and `src/domain/personnel.ts`.
- Treat `config/default-agents.json` as the V1 seed registry, not as final user data storage.
- Keep default user-facing role display names without an `Agent` suffix. The default labels are `CEO`, `Product Manager`, `Developer`, `QA & Delivery`, and `HR`.
- Keep the desktop UI iconography original to BOSS Agent. Do not copy reference app logos, mascots, or product icons when pursuing a Marvis/Codex-like clean desktop feel.
- Keep the desktop sidebar role area labeled Employee Area / `员工区`.
- Keep Boss out of Employee Area employee lists. Boss is the user and approval authority, not an `EmployeeAgentProfile`.
- Boss-created employees can be active immediately with `createdBy: "boss"` and `approvedBy: "boss"`.
- HR-created employees must remain draft/proposal records until Boss approval activates them.
- Keep `modelProviderId` and `modelName` on employee profiles. The desktop UI can edit these values, and provider-backed desktop work-item execution uses them when live execution is explicitly enabled.
- Keep QA and Delivery as one role in V1, but do not merge their internal interfaces. Future work should still call `qualityReview()` before `prepareDelivery()`.
- Do not let HR register agents directly. HR can only produce proposals that require Boss approval.
- Keep capability additions auditable. New tools, MCP servers, skills, or plugins need source, risk, and approval metadata.
- `AgentRunHarness` is intentionally narrow. Do not add CEO planning, task-board dispatch, or UI waiting loops into it.
- `ceoPlanner` should stay responsible for Boss-goal-to-plan drafting and validation; `CEOOrchestrator` should stay responsible for dispatching already-created plans.
- `CEOOrchestrator` should stay above the harness. It can dispatch and aggregate, but it should not directly execute tools.
- Model-backed CEO planning must stay behind `validateTaskRunPlan()`. Do not pass a model-drafted plan to `CEOOrchestrator` when validation has blocking errors.
- Approval resume currently relies on events and recreated fake model adapters. Keep that behavior deterministic when adding real provider adapters.
- Do not execute real shell commands through `command.request` until the permission engine, workspace sandbox, and UI approval surface are implemented.
- `node:sqlite` is currently used to avoid dependencies; smoke scripts suppress its experimental warning with `--no-warnings`.
- Registry persistence derives default active employees from role templates; HR-created employees must still come from approved proposals.
- Users can configure custom model provider URLs and credential references; never ask for or record raw API keys in chat, SQLite, docs, or logs.
- Desktop Provider panel accepts only env var names for credentials. It can preserve existing `wincred://...` references, but do not add raw-key input fields.
- Keep employee and Provider settings progressive. Do not default-expand the employee model form, employee creation form, provider list/configuration form, or live execution controls on the first screen.
- Keep the initial renderer on the Codex-style `codex-shell`. Do not restore the old default three-column app shell as the first screen; it should remain a deeper project/workbench surface.
- Keep the home sidebar conversation history real-data only. Do not add sample conversation rows or derive fake conversations from fallback runtime events.
- Use `CUSTOM_OPENAI_BASE_URL`, `CUSTOM_OPENAI_MODEL`, and `CUSTOM_OPENAI_API_KEY` or `CUSTOM_OPENAI_API_KEY_ENV` for custom live provider smoke tests.
- Use fake providers or `MockJsonTransport` for deterministic runtime tests; do not require live API access in core smoke tests.
- `FetchJsonTransport` exists for runtime use, but core `npm.cmd run verify` must remain safe and deterministic by using local/mock endpoints only.
- `providerRuntime` is the model-provider selection boundary. Keep provider selection out of `AgentRunHarness` and `CEOOrchestrator`.
- `scripts/smoke-live-openai-compatible.ts` is intentionally outside the default verify chain and skips unless `BOSS_RUN_LIVE_PROVIDER_SMOKE=1`.
- Desktop user task execution must not use offline scripted fallback. Require a runnable provider through `BOSS_DESKTOP_USE_LIVE_PROVIDER=1` or the session-only Provider panel toggle, and surface missing model/credential/request/invalid-plan failures to the UI.
- Provider configuration UI can enable a provider and arm live execution for the current desktop session only after readiness checks; it still never accepts or stores raw API keys.
- Persisted workspace views are read-only. Keep HR proposal creation, approval review actions, and external delivery actions behind explicit Boss approval flows when implementing them later.
- Windows Credential Manager integration currently reads existing generic credential targets referenced by `wincred://...`; creating/updating Credential Manager secrets from the app is not implemented.
- `electron/desktopWorkspace.ts` stores desktop SQLite files under `app.getPath("userData")/data` and syncs default seed role templates/system employees on startup.
- `electron/desktopTaskRuntime.ts` dynamically imports compiled modules from `dist-desktop-runtime`; run `npm.cmd run build:desktop-runtime` or `npm.cmd run build` before exercising desktop task runtime outside Electron.
- Default desktop task runs require provider-backed model execution: CEO receives every formal task first, greetings route to CEO response, and assigned employees run through their configured provider/model. `command.request` approvals still only record the approved request.
- Keep renderer fallback data available for browser development and smoke tests that load `dist/index.html` without preload.
- `scripts/smoke-electron-shell.cjs` is outside the default verify chain because it launches Electron and captures screenshots.
- The repository is now a Git repository on `main`; do not commit `node_modules`, `dist`, `dist-electron`, `dist-desktop-runtime`, `.env`, or `.env.local`.
- Initial commit exists: `385a128 Initial BOSS Agent project`.

## Commands & Verification
Run the current repository verification:

```bash
npm.cmd run verify
```

Expected result:

```text
Personnel architecture verification passed.
AgentRun harness smoke passed.
CEO planner smoke passed.
CEO orchestrator smoke passed.
Approval resume smoke passed.
SQLite persistence smoke passed.
Registry persistence smoke passed.
Model provider adapter smoke passed.
Claude provider adapter smoke passed.
HTTP transport smoke passed.
Provider runtime smoke passed.
Desktop workspace smoke passed.
Desktop task runtime smoke passed.
```

Individual commands:

```bash
node scripts/verify-personnel.mjs
node --experimental-strip-types scripts/smoke-agent-run.ts
node --experimental-strip-types scripts/smoke-ceo-planner.ts
node --experimental-strip-types scripts/smoke-orchestrator.ts
node --experimental-strip-types scripts/smoke-approval-resume.ts
node --no-warnings --experimental-strip-types scripts/smoke-persistence.ts
node --no-warnings --experimental-strip-types scripts/smoke-registry-persistence.ts
node --experimental-strip-types scripts/smoke-model-provider.ts
node --experimental-strip-types scripts/smoke-claude-provider.ts
node --experimental-strip-types scripts/smoke-http-transport.ts
node --experimental-strip-types scripts/smoke-provider-runtime.ts
node --no-warnings --experimental-strip-types scripts/smoke-desktop-workspace.ts
npm.cmd run smoke:desktop-task-runtime
node --experimental-strip-types scripts/smoke-live-openai-compatible.ts
npm.cmd run smoke:electron-runtime
electron scripts/smoke-electron-shell.cjs
npm.cmd run package:win:dir
npm.cmd run package:win
npm.cmd run release:manifest
```

Note: on this Windows environment, PowerShell blocks `npm.ps1`, so use `npm.cmd` instead of `npm`.

The live provider command is optional and skipped unless explicitly enabled:

```bash
npm.cmd run smoke:live-openai-compatible
```

The desktop shell smoke builds the renderer and Electron files, then captures screenshots:

```bash
npm.cmd run smoke:electron-shell
```

The Electron runtime smoke checks that packaged/runtime Electron uses a Node version with `node:sqlite` available:

```bash
npm.cmd run smoke:electron-runtime
```

The Windows unpacked packaging command builds renderer/main/runtime output, creates `out/win-unpacked/BOSS Agent.exe`, and runs the packaged EXE smoke test:

```bash
npm.cmd run package:win:dir
```

The full Windows packaging command builds the unsigned NSIS installer, runs packaged EXE smoke, verifies the installer artifact, writes the installer SHA256 file, and writes the release manifest:

```bash
npm.cmd run package:win
```

The release manifest can also be regenerated from existing `out/` artifacts:

```bash
npm.cmd run release:manifest
```

## Risks & Open Questions
- The permission engine is implemented as deterministic in-process policy and desktop approval buttons can resume persisted task runs; full approval history/review screens are still future work.
- OpenAI-compatible and Claude request/response mappings are implemented with real fetch transport available; provider runtime selection and env/wincred credential resolution are implemented; live custom OpenAI-compatible smoke exists but is intentionally outside default verification.
- MCP, skills, and plugins are represented as capability identifiers only. Installation, loading, and sandboxing are future work.
- Task-run and registry data are persisted in smoke tests and initialized by the Electron desktop workspace snapshot. Renderer command submission and approval actions now mutate persisted task runs.
- Approval resume can reload a paused task-run result from SQLite in smoke tests and through the desktop task runtime; richer restart UX and task selection are still future work.
- CEO planning is deterministic by default and can use a model-drafted plan only after validation succeeds. Advanced decomposition and richer plan repair loops are not implemented yet.
- Electron shell is present, reads registry/task-run summaries from desktop SQLite, can configure provider metadata, can arm live execution for the current session after readiness checks, and starts/resumes persisted task runs only through runnable model providers.
- Employee profiles now persist model provider/model name preferences, and desktop task execution dispatches assigned work items through each employee's configured model when model execution is enabled.
- Read-only task history, organization/governance, approval review, task timeline, and artifact delivery screens are implemented from the desktop snapshot; mutation flows for HR proposals and external delivery are still future work.
- Unsigned Windows unpacked EXE generation, custom app icon packaging, `app.asar` packaging with unpacked runtime modules, unsigned NSIS installer artifact verification, and release manifest generation are implemented; signing, auto-update, and release publishing remain future work.
