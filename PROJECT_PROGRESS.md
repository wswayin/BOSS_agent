# BOSS Agent Project Progress

## Current Status
Initialized the project repository with the V1 personnel architecture, AgentRun runtime harness, deterministic CEO planner, CEO orchestrator smoke path, approval resume, SQLite persistence, custom model provider configuration, OpenAI-compatible/Claude model adapters, fetch-based JSON transport, provider-backed model adapter selection, an opt-in custom live provider smoke command, a bilingual Electron + React desktop shell, a desktop SQLite workspace snapshot bridge, desktop provider configuration UI, persisted desktop task-run start/approval resume, opt-in desktop provider-backed task execution, and a Git repository on `main`.

- Stage: personnel architecture, runtime harness, deterministic CEO planning, CEO orchestrator, permission policy, approval resume, SQLite persistence, provider configuration, model adapter runtime selection, opt-in live provider smoke, desktop shell, desktop workspace snapshot, desktop provider configuration UI, role display-name cleanup, persisted desktop task-run lifecycle, opt-in desktop provider-backed execution, and Git repository setup
- Overall completion: personnel architecture complete; AgentRunHarness smoke path complete; deterministic CEO planner smoke path complete; CEOOrchestrator smoke path complete; approval resume complete; task-run SQLite persistence complete; registry SQLite persistence complete; custom provider URL/key-reference configuration complete; OpenAI-compatible adapter smoke path complete; Claude adapter smoke path complete; fetch transport local smoke path complete; provider runtime factory complete; custom OpenAI-compatible live smoke command complete; Electron + React desktop shell complete; English/Chinese renderer toggle complete; desktop SQLite workspace snapshot complete; desktop provider configuration UI complete; default role display-name cleanup complete; Employee Area UI copy complete; desktop command submission persistence complete; desktop approval resume persistence complete; opt-in desktop provider-backed execution complete; Git repository initialized with an initial commit
- Last updated: 2026-06-27 23:05 +08:00

## Product Decisions
- V1 combines QA and Delivery into one `QA & Delivery` role.
- The organization structure is `Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR`.
- Default user-facing role display names must not use an `Agent` suffix. Use `CEO`, `Product Manager`, `Developer`, `QA & Delivery`, and `HR`.
- The desktop role/sidebar area is the Employee Area (`员工区` in Chinese), not an "agent area" or generic organization area.
- The user is always the Boss and is the only actor that can approve new agent registration and new high-risk capabilities.
- `HR` creates `AgentCreationProposal` records, not active agents. A proposal must be approved before it becomes an `EmployeeAgentProfile`.
- Capabilities are declarative and auditable: prompts, tools, MCP servers, skills, and plugins are recorded as configuration.
- `Developer` covers both document/solution development and software development. Code writing and command execution require the permission system.
- `PROJECT_PROGRESS.md` is the first file future agents or developers must read before continuing work.
- `AgentRunHarness` executes exactly one employee agent against one `WorkItem`. CEO planning, task-board scheduling, and multi-agent orchestration remain outside this module.
- Runtime events are step-level and append-only. Token-level streaming is not implemented in V1.
- In `audit` mode, or when a high-risk/approval-required tool is requested, the harness pauses and emits `approval.requested` instead of executing the tool.
- V1 natural-language CEO planning is deterministic and heuristic. It produces a validated `TaskRunPlan` without calling a live model provider.
- `ceoPlanner` owns Boss-goal-to-plan drafting and validation. `CEOOrchestrator` still only executes an already-created plan.
- `CEOOrchestrator` accepts a prebuilt or `ceoPlanner`-generated `TaskRunPlan`; live CEO model planning is still future work.
- `CEOOrchestrator` runs stages in order and supports limited concurrency inside each stage.
- `TaskBoard` is an in-memory status view for current work items; persisted task state is future work.
- `PermissionEngine` owns tool-call allow/approve/deny decisions; this logic should not be reimplemented in UI or tools.
- Approval resume is implemented in memory for both `AgentRunHarness` and `CEOOrchestrator`.
- `SQLiteTaskRunStore` persists task-run plans, task events, agent run results, task board snapshots, pending approvals, and artifact references.
- `SQLiteRegistryStore` persists company profile, role templates, employee profiles, runtime settings, and model provider settings.
- Model provider settings store credential references only; raw API keys must not be written into SQLite.
- Model provider settings support custom `baseUrl`, `apiKeyEnvName`, and `apiKeyRef` values for OpenAI-compatible gateways or local providers.
- `OpenAICompatibleModelAdapter` maps runtime context/tools to Chat Completions-compatible requests through an injected transport.
- `ClaudeMessagesModelAdapter` maps runtime context/tools to Anthropic Messages-compatible requests through the same injected transport boundary.
- Provider adapter smoke tests use `MockJsonTransport`; no real network request or real API key is required.
- `FetchJsonTransport` provides real POST JSON transport with timeout and safe errors; smoke tests use a local `127.0.0.1` mock server, not external provider endpoints.
- Live custom OpenAI-compatible smoke testing is opt-in through `BOSS_RUN_LIVE_PROVIDER_SMOKE=1`; default verification must remain offline-safe.
- The desktop renderer supports English and Chinese switching for primary UI, seeded workbench data, approvals, artifacts, provider copy, and event descriptions.
- Desktop command submission now starts a deterministic persisted task run through `ceoPlanner`, `CEOOrchestrator`, fake model runners, in-memory tools, and `SQLiteTaskRunStore`.
- Desktop approval buttons resume or reject the persisted task run through `CEOOrchestrator.resumeAfterApproval()`.
- Desktop `command.request` approvals still do not execute real shell commands; the in-memory tool records the approved request only.
- Desktop Provider panel can save provider enablement, base URL, default model, and API-key environment variable name through SQLite-backed IPC.
- Desktop task execution uses deterministic scripted model runners by default; setting `BOSS_DESKTOP_USE_LIVE_PROVIDER=1` opts into enabled registry model providers through the provider runtime factory.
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
  - `src/orchestrator/ceoPlanner.ts` validates plan shape, unique IDs, role availability, acceptance criteria, and QA coverage.
  - `docs/architecture/ceo-planning.md` documents planner scope, stage defaults, validation, and orchestration handoff.
- Model providers:
  - `src/model-providers/openAICompatibleAdapter.ts` maps BOSS runtime state to OpenAI-compatible Chat Completions request/response shapes.
  - `src/model-providers/claudeMessagesAdapter.ts` maps BOSS runtime state to Claude Messages request/response shapes.
  - `src/model-providers/jsonTransport.ts` defines injectable JSON transport, `MockJsonTransport`, `FetchJsonTransport`, and safe transport errors.
  - `src/model-providers/providerRuntime.ts` selects enabled registry providers, verifies env-var credentials, and constructs OpenAI-compatible or Claude model adapters.
  - `docs/architecture/model-provider-adapters.md` documents provider adapter boundaries.
  - `scripts/smoke-live-openai-compatible.ts` checks a custom OpenAI-compatible endpoint only when explicitly enabled with environment variables.
- Permission and approval:
  - `src/security/permissionEngine.ts` defines deterministic default permission policy.
  - `src/security/credentialResolver.ts` resolves provider keys from environment variables without storing or printing raw secrets.
  - `docs/architecture/permission-and-approval.md` documents approval pause and resume behavior.
- CEO orchestration:
  - `src/orchestrator/events.ts` defines `TaskRunPlan`, `StagePlan`, task events, task board snapshots, and runner factory contracts.
  - `src/orchestrator/taskBoard.ts` tracks queued, assigned, running, awaiting approval, completed, and failed work items in memory.
  - `src/orchestrator/ceoOrchestrator.ts` dispatches staged work to `AgentRunHarness`, stops on approval, resumes after approval, and aggregates artifacts.
- Desktop shell:
  - `electron/main.ts` creates the desktop BrowserWindow with preload isolation.
  - `electron/preload.ts` exposes a small runtime-info bridge.
  - `electron/desktopWorkspace.ts` initializes app-level registry/task-run SQLite files, returns workspace snapshots, annotates provider credential availability, and saves model provider updates.
  - `electron/desktopTaskRuntime.ts` starts persisted deterministic task runs, optionally creates provider-backed model adapters when explicitly enabled, and resumes approvals through compiled desktop runtime modules.
  - `electron/preload.ts` exposes runtime info, `getWorkspaceSnapshot()`, `updateModelProvider()`, `startTaskRun()`, and `resolveTaskApproval()` through the preload bridge.
  - `src/renderer/App.tsx` implements the workbench UI, provider configuration controls, persisted command submission/approval interactions, and persisted workspace snapshot loading with no-preload fallback.
  - `src/renderer/data.ts` contains bilingual seeded UI/workbench data plus persisted snapshot mapping for the Employee Area, active task plan, approvals, artifacts, and task events.
  - `src/renderer/styles.css` defines the responsive desktop shell layout.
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
  - `scripts/smoke-ceo-planner.ts` verifies deterministic Boss-goal-to-TaskRunPlan drafting, HR proposal handling, planning-only mode, and unavailable-role validation.
  - `scripts/smoke-orchestrator.ts` verifies staged CEO orchestration and task-level approval pause.
  - `scripts/smoke-approval-resume.ts` verifies approved and rejected resume paths at agent-run and task-run levels.
  - `scripts/smoke-persistence.ts` verifies SQLite save/load and approval resume after reloading a paused task run.
  - `scripts/smoke-registry-persistence.ts` verifies default registry seed, settings/provider round-trip, approved HR-created employee persistence, and custom provider URL/key-reference persistence.
  - `scripts/smoke-model-provider.ts` verifies OpenAI-compatible adapter mapping with mock transport through `AgentRunHarness`.
  - `scripts/smoke-claude-provider.ts` verifies Claude Messages adapter mapping with mock transport through `AgentRunHarness`.
  - `scripts/smoke-http-transport.ts` verifies `FetchJsonTransport` through a local HTTP server and OpenAI-compatible adapter.
  - `scripts/smoke-provider-runtime.ts` verifies registry provider selection, env credential checks, OpenAI-compatible/Claude adapter creation, disabled-provider handling, and missing-key safe errors.
  - `scripts/smoke-live-openai-compatible.ts` skips by default and can run a one-turn health check against a custom OpenAI-compatible endpoint when explicitly enabled.
  - `scripts/smoke-desktop-workspace.ts` verifies app-level desktop SQLite initialization, no-`Agent` role display names, provider configuration updates, and task-run summary reads.
  - `scripts/smoke-desktop-task-runtime.ts` verifies persisted desktop task-run start, approval pause, approval resume, and final SQLite reload state.
  - `scripts/smoke-electron-shell.cjs` verifies Electron renderer load, English/Chinese toggle, command submission, approval resolution, provider panel, screenshots, and mobile overflow.
- Current runtime status:
  - Provider configuration UI exists, but no in-app toggle for `BOSS_DESKTOP_USE_LIVE_PROVIDER` or packaged desktop app has been implemented yet.
  - A fake model adapter and in-memory tools exist for local runtime and orchestrator smoke tests.
  - SQLite stores and provider adapters exist with mock/local smoke coverage.
  - Provider-backed model adapter selection exists and is covered by mock/local smoke tests.
  - Electron main initializes app-level SQLite registry/task-run files and the renderer reads a persisted snapshot for employee/provider/task-run summary state.
  - Electron command submission creates and persists a deterministic `CEOOrchestrator` task run.
  - Electron approval buttons resume/reject the persisted task run and refresh the renderer from SQLite.
  - Electron Provider panel saves provider settings to SQLite and shows env-var credential availability without exposing raw key values.
  - Electron task execution uses deterministic fake model runners by default and can opt into enabled registry model providers with `BOSS_DESKTOP_USE_LIVE_PROVIDER=1`.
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
- Added desktop task runtime opt-in provider-backed execution through `BOSS_DESKTOP_USE_LIVE_PROVIDER=1`.
- Extended desktop task runtime smoke coverage with a local OpenAI-compatible provider server.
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

## In Progress
- Project architecture skeleton.
- Next implementation area should be adding a safe in-app live execution toggle/status flow, live CEO model planning behind the deterministic validation boundary, or richer persisted UI screens for task history, HR proposals, and artifact delivery.

## Next Steps
- Add a safe in-app live execution toggle/status flow for `BOSS_DESKTOP_USE_LIVE_PROVIDER`.
- Add live CEO model planning behind the deterministic planner's validation boundary.
- Add optional Windows Credential Manager integration; current credential resolver supports environment variables.
- Add persisted UI screens for task history, organization chart, HR proposals, approval review, task timeline, and artifact delivery.
- Add a GitHub remote and push `main` once the target repository URL is available.

## Handoff Notes
- Start by reading this file, then inspect `config/default-agents.json` and `src/domain/personnel.ts`.
- Treat `config/default-agents.json` as the V1 seed registry, not as final user data storage.
- Keep default user-facing role display names without an `Agent` suffix. The default labels are `CEO`, `Product Manager`, `Developer`, `QA & Delivery`, and `HR`.
- Keep the desktop sidebar role area labeled Employee Area / `员工区`.
- Keep QA and Delivery as one role in V1, but do not merge their internal interfaces. Future work should still call `qualityReview()` before `prepareDelivery()`.
- Do not let HR register agents directly. HR can only produce proposals that require Boss approval.
- Keep capability additions auditable. New tools, MCP servers, skills, or plugins need source, risk, and approval metadata.
- `AgentRunHarness` is intentionally narrow. Do not add CEO planning, task-board dispatch, or UI waiting loops into it.
- `ceoPlanner` should stay responsible for Boss-goal-to-plan drafting and validation; `CEOOrchestrator` should stay responsible for dispatching already-created plans.
- `CEOOrchestrator` should stay above the harness. It can dispatch and aggregate, but it should not directly execute tools.
- Approval resume currently relies on events and recreated fake model adapters. Keep that behavior deterministic when adding real provider adapters.
- Do not execute real shell commands through `command.request` until the permission engine, workspace sandbox, and UI approval surface are implemented.
- `node:sqlite` is currently used to avoid dependencies; smoke scripts suppress its experimental warning with `--no-warnings`.
- Registry persistence derives default active employees from role templates; HR-created employees must still come from approved proposals.
- Users can configure custom model provider URLs and env var names; never ask for or record raw API keys in chat, SQLite, docs, or logs.
- Desktop Provider panel accepts only env var names for credentials. Do not add raw-key input fields.
- Use `CUSTOM_OPENAI_BASE_URL`, `CUSTOM_OPENAI_MODEL`, and `CUSTOM_OPENAI_API_KEY` or `CUSTOM_OPENAI_API_KEY_ENV` for custom live provider smoke tests.
- Use fake providers or `MockJsonTransport` for deterministic runtime tests; do not require live API access in core smoke tests.
- `FetchJsonTransport` exists for runtime use, but core `npm.cmd run verify` must remain safe and deterministic by using local/mock endpoints only.
- `providerRuntime` is the model-provider selection boundary. Keep provider selection out of `AgentRunHarness` and `CEOOrchestrator`.
- `scripts/smoke-live-openai-compatible.ts` is intentionally outside the default verify chain and skips unless `BOSS_RUN_LIVE_PROVIDER_SMOKE=1`.
- Desktop provider-backed execution is intentionally opt-in through `BOSS_DESKTOP_USE_LIVE_PROVIDER=1`; default desktop task runs must remain deterministic and offline-safe.
- Provider configuration UI can enable a provider, but live desktop execution still requires the external `BOSS_DESKTOP_USE_LIVE_PROVIDER=1` environment flag.
- `electron/desktopWorkspace.ts` stores desktop SQLite files under `app.getPath("userData")/data` and syncs default seed role templates/system employees on startup.
- `electron/desktopTaskRuntime.ts` dynamically imports compiled modules from `dist-desktop-runtime`; run `npm.cmd run build:desktop-runtime` or `npm.cmd run build` before exercising desktop task runtime outside Electron.
- Default desktop task runs use deterministic fake model scripts: Product Manager/QA/HR complete with final text, Developer requests `command.request`, and approval records the command request without executing it.
- Opt-in desktop provider-backed task runs still use in-memory tools; `command.request` approvals still only record the approved request.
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
electron scripts/smoke-electron-shell.cjs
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

## Risks & Open Questions
- The permission engine is implemented as deterministic in-process policy and desktop approval buttons can resume persisted task runs; full approval history/review screens are still future work.
- OpenAI-compatible and Claude request/response mappings are implemented with real fetch transport available; provider runtime selection is implemented; live custom OpenAI-compatible smoke exists but is intentionally outside default verification.
- MCP, skills, and plugins are represented as capability identifiers only. Installation, loading, and sandboxing are future work.
- Task-run and registry data are persisted in smoke tests and initialized by the Electron desktop workspace snapshot. Renderer command submission and approval actions now mutate persisted task runs.
- Approval resume can reload a paused task-run result from SQLite in smoke tests and through the desktop task runtime; richer restart UX and task selection are still future work.
- CEO planning is deterministic and heuristic. Live CEO model planning and advanced decomposition are not implemented yet.
- Electron shell is present, reads registry/task-run summaries from desktop SQLite, can configure provider metadata, and can start/resume deterministic persisted task runs. It can opt into provider-backed task execution by environment flag, but there is no in-app live execution toggle yet.
- Electron packaging and Windows EXE generation are not started.
