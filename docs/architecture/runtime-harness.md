# AgentRun Runtime Harness

## Purpose

`AgentRunHarness` executes one employee agent against one `WorkItem`.

It does not manage CEO planning, task-board scheduling, stage concurrency, or UI. Those responsibilities belong to the future orchestrator and Electron layers.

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

Run:

```bash
npm.cmd run smoke:agent-run
```
