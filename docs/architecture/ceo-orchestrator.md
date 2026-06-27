# CEO Orchestrator And Task Board

## Purpose

`CEOOrchestrator` is the first multi-agent coordination layer.

It accepts a CEO-approved `TaskRunPlan`, runs stages in order, dispatches each `WorkItem` to the matching employee agent, and calls `AgentRunHarness` for actual single-agent execution. A plan may be created by `ceoPlanner`, but orchestration starts only after a plan already exists.

## Boundary

In scope:

- stage-by-stage execution
- stage-local limited concurrency
- work assignment by `assignedRoleId`
- task board status updates
- task-level pause on approval
- task-level failure and completion summaries

Out of scope:

- natural-language parsing, which is handled by `ceoPlanner` before orchestration
- persistent storage
- UI waiting loops
- approval resume
- real model provider selection

## Execution Flow

```text
TaskRunPlan
  <- ceoPlanner validates a BossTaskRequest into this shape
  -> TaskBoard initialized
  -> stage.started
  -> work.assigned
  -> AgentRunHarness.run()
  -> work.completed / work.awaiting_approval / work.failed
  -> stage.completed
  -> task_run.completed / task_run.paused / task_run.failed
```

## Current Files

- `src/orchestrator/events.ts`
- `src/orchestrator/ceoPlanner.ts`
- `src/orchestrator/taskBoard.ts`
- `src/orchestrator/ceoOrchestrator.ts`
- `scripts/smoke-ceo-planner.ts`
- `scripts/smoke-orchestrator.ts`

## Current Smoke Coverage

- a three-stage plan completes through Product Manager, Developer, and QA & Delivery
- a Boss natural-language goal is converted into a validated `TaskRunPlan`
- HR planning keeps new agent or capability requests as Boss-approved proposals
- task board items are marked completed
- a high-risk command request pauses the task at `awaiting_approval`
- `task_run.paused` is emitted when an AgentRun pauses for approval

Run:

```bash
npm.cmd run smoke:orchestrator
npm.cmd run smoke:ceo-planner
```
