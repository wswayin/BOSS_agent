# AgentRun Runtime Harness

## Purpose

`AgentRunHarness` executes one employee agent against one `WorkItem`.

It does not manage CEO planning, task-board scheduling, multi-agent orchestration, persistence, or UI. Those responsibilities are implemented by the current orchestrator and Electron layers.

## Boundary

Inputs:

- `EmployeeAgentProfile`
- `WorkItem`
- context summary and artifact references
- approval mode
- model adapter
- allowed tool definitions
- runtime budget

Outputs:

- append-only `AgentRunEvent[]`
- final output, pending approval, artifacts, or structured failure

## Runtime Rules

- The event stream is the observable source of truth for one run.
- UI should display step-level events, not raw token streams.
- Tools are looked up by declared name and execute through `ToolDefinition`.
- In `audit` mode, the harness pauses before tool execution and emits `approval.requested`.
- High-risk tools and tools marked `requiresApproval` also pause, even in `auto` mode.
- Budget limits include model turns, tool calls, and max runtime.
- Runtime-owned tool-call identity overrides any tool-returned fallback ID.
- Provider/model tool-call IDs are retained only as `externalCallId`; the harness generates the internal approval/result ID.
- Every tool exposes a JSON input schema, and required/type/length/unknown-field validation runs before permission evaluation or execution.
- Blank model final output is a schema failure.
- Provider and tool exceptions become structured failures, and the runtime limit is checked again after awaited model/tool work.

## Current Implementation

Implemented files:

- `src/runtime/events.ts`
- `src/runtime/agentRunHarness.ts`
- `src/runtime/fakeModelAdapter.ts`
- `src/runtime/inMemoryTools.ts`
- `scripts/smoke-agent-run.ts`

Current smoke coverage:

- auto mode completes a fake Developer run
- a Markdown artifact event is created
- audit mode pauses and emits `approval.requested`
- provider tool-call IDs survive the tool-result round trip
- blank output, provider/tool exceptions, blocked tools, and slow calls fail closed

`src/runtime/inMemoryTools.ts` remains a deterministic smoke/demo implementation. It is not a production workspace or shell toolset.

Desktop production runs use `src/runtime/workspaceTools.ts`: project-root-contained reads, real Markdown artifacts with hashes, and record-only command proposals.

Run:

```bash
npm.cmd run smoke:agent-run
```
