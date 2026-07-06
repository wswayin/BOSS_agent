import type { ApprovalMode, ArtifactRef, EmployeeAgentProfile } from "../domain/personnel.ts";
import type {
  ApprovalDecision,
  AgentRunBudget,
  AgentRunContext,
  AgentRunResult,
  ToolCallRequest,
  WorkItem
} from "../runtime/events.ts";

export type TaskRunStatus =
  | "created"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

export type StageRunStatus = "queued" | "running" | "completed" | "failed" | "blocked";

export type WorkItemStatus =
  | "queued"
  | "assigned"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed";

export interface StagePlan {
  id: string;
  title: string;
  goal: string;
  workItems: WorkItem[];
}

export interface TaskRunPlan {
  id: string;
  title: string;
  goal: string;
  stages: StagePlan[];
}

export interface TaskBoardItem {
  stageId: string;
  workItem: WorkItem;
  status: WorkItemStatus;
  assignedAgentId?: string;
  runId?: string;
  output?: string;
  artifactRefs: ArtifactRef[];
  error?: string;
}

export interface TaskBoardSnapshot {
  items: TaskBoardItem[];
}

export interface PendingApproval {
  stageId: string;
  workItemId: string;
  agentId: string;
  runId: string;
  toolCall: ToolCallRequest;
}

export type TaskRunEvent =
  | {
      type: "task_run.started";
      taskRunId: string;
      title: string;
      timestamp: string;
    }
  | {
      type: "ceo.plan_created";
      taskRunId: string;
      stageCount: number;
      workItemCount: number;
      timestamp: string;
    }
  | {
      type: "stage.started";
      taskRunId: string;
      stageId: string;
      title: string;
      timestamp: string;
    }
  | {
      type: "work.assigned";
      taskRunId: string;
      stageId: string;
      workItemId: string;
      agentId: string;
      runId: string;
      timestamp: string;
    }
  | {
      type: "work.completed";
      taskRunId: string;
      stageId: string;
      workItemId: string;
      agentId: string;
      runId: string;
      artifactRefs: ArtifactRef[];
      timestamp: string;
    }
  | {
      type: "work.awaiting_approval";
      taskRunId: string;
      stageId: string;
      workItemId: string;
      agentId: string;
      runId: string;
      toolCall: ToolCallRequest;
      timestamp: string;
    }
  | {
      type: "work.approval_resolved";
      taskRunId: string;
      stageId: string;
      workItemId: string;
      agentId: string;
      runId: string;
      approved: boolean;
      timestamp: string;
    }
  | {
      type: "work.failed";
      taskRunId: string;
      stageId: string;
      workItemId: string;
      agentId?: string;
      runId?: string;
      message: string;
      timestamp: string;
    }
  | {
      type: "stage.completed";
      taskRunId: string;
      stageId: string;
      timestamp: string;
    }
  | {
      type: "task_run.completed";
      taskRunId: string;
      artifactRefs: ArtifactRef[];
      timestamp: string;
    }
  | {
      type: "task_run.paused";
      taskRunId: string;
      status: "awaiting_approval";
      reason: string;
      timestamp: string;
    }
  | {
      type: "task_run.resumed";
      taskRunId: string;
      fromRunId: string;
      timestamp: string;
    }
  | {
      type: "task_run.failed";
      taskRunId: string;
      message: string;
      timestamp: string;
    };

export interface AgentRunner {
  run: (context: AgentRunContext) => Promise<AgentRunResult>;
  resumeAfterApproval?: (
    context: AgentRunContext,
    previousEvents: AgentRunResult["events"],
    decision: ApprovalDecision
  ) => Promise<AgentRunResult>;
}

export interface AgentRunnerFactoryInput {
  taskRunId: string;
  stageId: string;
  runId: string;
  agent: EmployeeAgentProfile;
  workItem: WorkItem;
}

export type AgentRunnerFactory = (input: AgentRunnerFactoryInput) => AgentRunner;

export interface CEOOrchestratorOptions {
  agents: EmployeeAgentProfile[];
  runnerFactory: AgentRunnerFactory;
  approvalMode: ApprovalMode;
  budget: AgentRunBudget;
  maxConcurrentWorkItems: number;
  now?: () => string;
}

export interface TaskRunResult {
  taskRunId: string;
  status: TaskRunStatus;
  events: TaskRunEvent[];
  agentRunResults: AgentRunResult[];
  board: TaskBoardSnapshot;
  artifactRefs: ArtifactRef[];
  pendingApproval?: PendingApproval;
}
