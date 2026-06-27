# SQLite Persistence

## Purpose

SQLite persistence stores task-run state so a paused approval flow can be restored after process restart.

The current store is intentionally small and synchronous because it runs inside local smoke tests and the planned desktop main process.

## Stored Data

`SQLiteTaskRunStore` creates four tables:

- `task_runs`: task id, status, serialized `TaskRunPlan`, pending approval, artifact references, timestamps
- `task_events`: append-style task events with deterministic sequence numbers
- `agent_run_results`: serialized `AgentRunResult` records keyed by task and run id
- `task_snapshots`: current `TaskBoardSnapshot` for fast UI/state restore

## Save And Load Flow

```text
CEOOrchestrator.runPlan()
  -> TaskRunResult(awaiting_approval)
  -> SQLiteTaskRunStore.saveTaskRunResult()
  -> process can restart
  -> SQLiteTaskRunStore.loadTaskRunRecord()
  -> CEOOrchestrator.resumeAfterApproval()
  -> TaskRunResult(completed)
  -> SQLiteTaskRunStore.saveTaskRunResult()
```

## Current Boundaries

- Uses Node's built-in `node:sqlite` module.
- Smoke tests run with `--no-warnings` because `node:sqlite` is experimental in the current Node runtime.
- Persistence is implemented for task run plans, task events, board snapshots, pending approvals, artifacts, and agent run results.
- Company profiles, role templates, employee profiles, and settings are still loaded from JSON seed files and are not persisted yet.

## Current Files

- `src/persistence/sqliteTaskRunStore.ts`
- `scripts/smoke-persistence.ts`

Run:

```bash
npm.cmd run smoke:persistence
```
