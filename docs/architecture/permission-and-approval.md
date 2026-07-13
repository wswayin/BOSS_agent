# Permission And Approval Runtime

## Purpose

The permission layer decides whether a tool call can run, must pause for Boss approval, or must be denied.

The policy implementation is deterministic and local. Electron exposes persisted approval review and approve/reject actions, but approved `command.request` calls still do not execute host shell commands.

## Default Policy

`createDefaultPermissionEngine()` evaluates each tool call:

- deny if the agent profile does not grant the requested tool
- require approval in `audit` mode
- require approval for tools marked `requiresApproval`
- deny `blocked` risk tools
- require approval for `high` risk tools
- require approval when the agent risk policy names the tool
- allow otherwise

## Resume Flow

```text
AgentRunHarness.run()
  -> approval.requested
  -> agent_run.paused
  -> Boss decision
  -> AgentRunHarness.resumeAfterApproval()
  -> approval.resolved
  -> tool.completed or agent_run.failed(policy_denied)
  -> model continues
```

At the task level:

```text
CEOOrchestrator.runPlan()
  -> task_run.paused
  -> Boss decision
  -> CEOOrchestrator.resumeAfterApproval()
  -> work.approval_resolved
  -> remaining stages continue
```

## Current Boundaries

- `AgentRunHarness` and `CEOOrchestrator` resume in memory; the desktop runtime persists their paused results and recreates the orchestrator/runner on approval.
- Task events, board snapshots, agent-run results, pending approvals, and artifact references are persisted in SQLite.
- The desktop renderer shows pending approvals and calls the preload bridge to approve or reject them.
- Approval is single-slot and task-scoped in V1. Work dispatch is sequential so the runtime cannot create multiple concurrent approvals that the persisted shape cannot represent.
- Permission and capability policy is checked again before an approved tool call executes.
- Real Shell commands are not executed by `command.request`; the production workspace tool records an approved proposal only. The UI labels it as record-only. `inMemoryTools` is limited to deterministic smoke tests.

## Current Files

- `src/security/permissionEngine.ts`
- `src/runtime/agentRunHarness.ts`
- `src/orchestrator/ceoOrchestrator.ts`
- `scripts/smoke-approval-resume.ts`

Run:

```bash
npm.cmd run smoke:approval-resume
```
