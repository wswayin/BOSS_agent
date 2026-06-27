import { DatabaseSync } from "node:sqlite";
import type { AgentRunResult } from "../runtime/events.ts";
import type {
  TaskBoardSnapshot,
  TaskRunEvent,
  TaskRunPlan,
  TaskRunResult,
  TaskRunStatus
} from "../orchestrator/events.ts";

export interface SQLiteTaskRunStoreOptions {
  filename: string;
  now?: () => string;
}

export interface PersistedTaskRunRecord {
  plan: TaskRunPlan;
  result: TaskRunResult;
  eventCount: number;
  agentRunCount: number;
}

interface TaskRunRow {
  task_run_id: string;
  status: TaskRunStatus;
  plan_json: string;
  pending_approval_json: string | null;
  artifact_refs_json: string;
}

interface TaskEventRow {
  event_json: string;
}

interface AgentRunRow {
  result_json: string;
}

interface SnapshotRow {
  board_json: string;
}

export class SQLiteTaskRunStore {
  private readonly db: DatabaseSync;
  private readonly now: () => string;

  constructor(options: SQLiteTaskRunStoreOptions) {
    this.db = new DatabaseSync(options.filename);
    this.now = options.now ?? (() => new Date().toISOString());
    this.initialize();
  }

  saveTaskRunResult(plan: TaskRunPlan, result: TaskRunResult): void {
    const timestamp = this.now();

    this.transaction(() => {
      this.db
        .prepare(
          `
          INSERT INTO task_runs (
            task_run_id,
            status,
            plan_json,
            pending_approval_json,
            artifact_refs_json,
            created_at,
            updated_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(task_run_id) DO UPDATE SET
            status = excluded.status,
            plan_json = excluded.plan_json,
            pending_approval_json = excluded.pending_approval_json,
            artifact_refs_json = excluded.artifact_refs_json,
            updated_at = excluded.updated_at
        `
        )
        .run(
          plan.id,
          result.status,
          JSON.stringify(plan),
          result.pendingApproval ? JSON.stringify(result.pendingApproval) : null,
          JSON.stringify(result.artifactRefs),
          timestamp,
          timestamp
        );

      this.db.prepare("DELETE FROM task_events WHERE task_run_id = ?").run(plan.id);
      const insertEvent = this.db.prepare(
        `
        INSERT INTO task_events (
          task_run_id,
          sequence,
          event_type,
          event_json,
          created_at
        )
        VALUES (?, ?, ?, ?, ?)
      `
      );

      result.events.forEach((event, index) => {
        insertEvent.run(plan.id, index, event.type, JSON.stringify(event), event.timestamp);
      });

      this.db.prepare("DELETE FROM agent_run_results WHERE task_run_id = ?").run(plan.id);
      const insertAgentRun = this.db.prepare(
        `
        INSERT INTO agent_run_results (
          task_run_id,
          run_id,
          status,
          result_json,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?)
      `
      );

      for (const agentRun of result.agentRunResults) {
        insertAgentRun.run(plan.id, agentRun.runId, agentRun.status, JSON.stringify(agentRun), timestamp);
      }

      this.db
        .prepare(
          `
          INSERT INTO task_snapshots (
            task_run_id,
            board_json,
            updated_at
          )
          VALUES (?, ?, ?)
          ON CONFLICT(task_run_id) DO UPDATE SET
            board_json = excluded.board_json,
            updated_at = excluded.updated_at
        `
        )
        .run(plan.id, JSON.stringify(result.board), timestamp);
    });
  }

  loadTaskRunRecord(taskRunId: string): PersistedTaskRunRecord | undefined {
    const taskRun = this.db
      .prepare("SELECT task_run_id, status, plan_json, pending_approval_json, artifact_refs_json FROM task_runs WHERE task_run_id = ?")
      .get(taskRunId) as TaskRunRow | undefined;

    if (!taskRun) {
      return undefined;
    }

    const eventRows = this.db
      .prepare("SELECT event_json FROM task_events WHERE task_run_id = ? ORDER BY sequence ASC")
      .all(taskRunId) as unknown as TaskEventRow[];
    const agentRunRows = this.db
      .prepare("SELECT result_json FROM agent_run_results WHERE task_run_id = ? ORDER BY run_id ASC")
      .all(taskRunId) as unknown as AgentRunRow[];
    const snapshot = this.db
      .prepare("SELECT board_json FROM task_snapshots WHERE task_run_id = ?")
      .get(taskRunId) as SnapshotRow | undefined;

    const plan = JSON.parse(taskRun.plan_json) as TaskRunPlan;
    const events = eventRows.map((row) => JSON.parse(row.event_json) as TaskRunEvent);
    const agentRunResults = agentRunRows.map((row) => JSON.parse(row.result_json) as AgentRunResult);
    const board = snapshot ? (JSON.parse(snapshot.board_json) as TaskBoardSnapshot) : { items: [] };
    const pendingApproval = taskRun.pending_approval_json ? JSON.parse(taskRun.pending_approval_json) : undefined;
    const artifactRefs = JSON.parse(taskRun.artifact_refs_json);

    return {
      plan,
      result: {
        taskRunId: taskRun.task_run_id,
        status: taskRun.status,
        events,
        agentRunResults,
        board,
        artifactRefs,
        pendingApproval
      },
      eventCount: events.length,
      agentRunCount: agentRunResults.length
    };
  }

  listTaskRunIds(): string[] {
    const rows = this.db.prepare("SELECT task_run_id FROM task_runs ORDER BY updated_at DESC").all() as unknown as Array<{
      task_run_id: string;
    }>;

    return rows.map((row) => row.task_run_id);
  }

  close(): void {
    this.db.close();
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS task_runs (
        task_run_id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        pending_approval_json TEXT,
        artifact_refs_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS task_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_run_id TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        event_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(task_run_id, sequence),
        FOREIGN KEY(task_run_id) REFERENCES task_runs(task_run_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_task_events_task_run_sequence
        ON task_events(task_run_id, sequence);

      CREATE TABLE IF NOT EXISTS agent_run_results (
        task_run_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        status TEXT NOT NULL,
        result_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(task_run_id, run_id),
        FOREIGN KEY(task_run_id) REFERENCES task_runs(task_run_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS task_snapshots (
        task_run_id TEXT PRIMARY KEY,
        board_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(task_run_id) REFERENCES task_runs(task_run_id) ON DELETE CASCADE
      );
    `);
  }

  private transaction(action: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");

    try {
      action();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}
