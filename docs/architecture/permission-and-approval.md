# Permission And Approval Runtime

## Purpose

The permission layer decides whether a tool call can run, must pause for Boss approval, or must be denied.

The current implementation is deterministic and local. It does not show UI, store approvals, or execute real shell commands.

## Default Policy

`createDefaultPermissionEngine()` evaluates each tool call:

- deny if the agent profile does not grant the requested tool
- require approval in `audit` mode
- require approval for tools marked `requiresApproval`
- require approval for `high` or `blocked` risk tools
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

- Resume is in-memory only.
- Events are not persisted yet.
- Real shell commands are not executed by `command.request`; the in-memory tool only records an approved request.
- UI approval panels are future work.

## Current Files

- `src/security/permissionEngine.ts`
- `src/runtime/agentRunHarness.ts`
- `src/orchestrator/ceoOrchestrator.ts`
- `scripts/smoke-approval-resume.ts`

Run:

```bash
npm.cmd run smoke:approval-resume
```
