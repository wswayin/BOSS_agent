# SQLite Persistence

## Purpose

SQLite persistence stores task-run state so a paused approval flow can be restored after process restart.

The current store is intentionally small and synchronous. It is used by local smoke tests and the Electron desktop main/runtime path.

## Stored Data

`SQLiteTaskRunStore` creates four tables:

- `task_runs`: task id, status, serialized `TaskRunPlan`, pending approval, artifact references, timestamps
- `task_events`: ordered task events with deterministic sequence numbers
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
- Desktop task execution writes a `running` checkpoint before employee orchestration and writes a structured failed checkpoint when planning or execution raises an error.
- `SQLiteRegistryStore` and the Electron desktop workspace database persist company profiles, role templates, employee profiles, runtime settings, and provider settings. The JSON file remains the seed, not the live user-data store.
- `SQLiteTaskRunStore.saveTaskRunResult()` currently replaces the stored event/result set for a task with the supplied snapshot. The API is append-shaped to callers, but the storage mutation is not yet a true immutable event log.
- Schema versioning, migrations, compare-and-swap leases, and orphaned-run recovery remain follow-up work.

## Current Files

- `src/persistence/sqliteTaskRunStore.ts`
- `scripts/smoke-persistence.ts`

Run:

```bash
npm.cmd run smoke:persistence
```
