import type { ArtifactRef, EmployeeAgentProfile } from "../domain/personnel.ts";
import type { AgentRunResult, ApprovalDecision, WorkItem } from "../runtime/events.ts";
import type {
  CEOOrchestratorOptions,
  PendingApproval,
  StagePlan,
  TaskRunEvent,
  TaskRunPlan,
  TaskRunResult
} from "./events.ts";
import { TaskBoard } from "./taskBoard.ts";

interface WorkDispatchResult {
  events: TaskRunEvent[];
  result?: AgentRunResult;
  pendingApproval?: PendingApproval;
  failedMessage?: string;
}

export class CEOOrchestrator {
  private readonly agents: Map<string, EmployeeAgentProfile>;
  private readonly options: CEOOrchestratorOptions;
  private readonly now: () => string;

  constructor(options: CEOOrchestratorOptions) {
    this.options = options;
    this.agents = new Map(options.agents.map((agent) => [agent.roleTemplateId, agent]));
    this.now = options.now ?? (() => new Date().toISOString());
  }

  async runPlan(plan: TaskRunPlan): Promise<TaskRunResult> {
    const board = new TaskBoard(plan.stages);
    const events: TaskRunEvent[] = [
      {
        type: "task_run.started",
        taskRunId: plan.id,
        title: plan.title,
        timestamp: this.now()
      },
      {
        type: "ceo.plan_created",
        taskRunId: plan.id,
        stageCount: plan.stages.length,
        workItemCount: plan.stages.reduce((count, stage) => count + stage.workItems.length, 0),
        timestamp: this.now()
      }
    ];
    const agentRunResults: AgentRunResult[] = [];
    const artifactRefs: ArtifactRef[] = [];

    return this.continuePlan(plan, board, events, agentRunResults, artifactRefs);
  }

  async resumeAfterApproval(
    plan: TaskRunPlan,
    previousResult: TaskRunResult,
    decision: ApprovalDecision
  ): Promise<TaskRunResult> {
    if (previousResult.status !== "awaiting_approval" || !previousResult.pendingApproval) {
      return {
        ...previousResult,
        status: "failed",
        events: [
          ...previousResult.events,
          {
            type: "task_run.failed",
            taskRunId: plan.id,
            message: "Cannot resume a task run that is not awaiting approval.",
            timestamp: this.now()
          }
        ]
      };
    }

    const pending = previousResult.pendingApproval;
    const board = new TaskBoard(plan.stages, previousResult.board);
    const events = [
      ...previousResult.events,
      {
        type: "task_run.resumed",
        taskRunId: plan.id,
        fromRunId: pending.runId,
        timestamp: this.now()
      } satisfies TaskRunEvent
    ];
    const agentRunResults = previousResult.agentRunResults.filter((result) => result.runId !== pending.runId);
    const artifactRefs = [...previousResult.artifactRefs];
    const workItem = board.getItem(pending.workItemId)?.workItem;
    const agent = [...this.agents.values()].find((candidate) => candidate.id === pending.agentId);
    const stage = plan.stages.find((candidate) => candidate.id === pending.stageId);
    const previousAgentRun = previousResult.agentRunResults.find((result) => result.runId === pending.runId);

    if (!workItem || !agent || !stage || !previousAgentRun) {
      events.push({
        type: "task_run.failed",
        taskRunId: plan.id,
        message: "Cannot resume because the pending work context is incomplete.",
        timestamp: this.now()
      });

      return {
        taskRunId: plan.id,
        status: "failed",
        events,
        agentRunResults,
        board: board.snapshot(),
        artifactRefs
      };
    }

    const runner = this.options.runnerFactory({
      taskRunId: plan.id,
      stageId: pending.stageId,
      runId: pending.runId,
      agent,
      workItem
    });

    if (!runner.resumeAfterApproval) {
      events.push({
        type: "task_run.failed",
        taskRunId: plan.id,
        message: "The selected runner does not support approval resume.",
        timestamp: this.now()
      });

      return {
        taskRunId: plan.id,
        status: "failed",
        events,
        agentRunResults,
        board: board.snapshot(),
        artifactRefs
      };
    }

    const resumedAgentRun = await runner.resumeAfterApproval(
      {
        runId: pending.runId,
        agent,
        workItem,
        approvalMode: this.options.approvalMode,
        budget: this.options.budget,
        contextSummary: buildContextSummary(plan, stage, workItem),
        artifactRefs: []
      },
      previousAgentRun.events,
      decision
    );
    agentRunResults.push(resumedAgentRun);

    events.push({
      type: "work.approval_resolved",
      taskRunId: plan.id,
      stageId: pending.stageId,
      workItemId: pending.workItemId,
      agentId: pending.agentId,
      runId: pending.runId,
      approved: decision.approved,
      timestamp: this.now()
    });

    if (resumedAgentRun.status === "completed") {
      board.markCompleted(workItem.id, resumedAgentRun.output, resumedAgentRun.artifactRefs);
      artifactRefs.push(...resumedAgentRun.artifactRefs);
      events.push({
        type: "work.completed",
        taskRunId: plan.id,
        stageId: pending.stageId,
        workItemId: pending.workItemId,
        agentId: pending.agentId,
        runId: pending.runId,
        artifactRefs: resumedAgentRun.artifactRefs,
        timestamp: this.now()
      });

      return this.continuePlan(plan, board, events, agentRunResults, artifactRefs);
    }

    if (resumedAgentRun.status === "awaiting_approval" && resumedAgentRun.pendingApproval) {
      board.markAwaitingApproval(workItem.id, resumedAgentRun.artifactRefs);
      const nextPending: PendingApproval = {
        stageId: pending.stageId,
        workItemId: pending.workItemId,
        agentId: pending.agentId,
        runId: pending.runId,
        toolCall: resumedAgentRun.pendingApproval
      };

      events.push({
        type: "work.awaiting_approval",
        taskRunId: plan.id,
        stageId: pending.stageId,
        workItemId: pending.workItemId,
        agentId: pending.agentId,
        runId: pending.runId,
        toolCall: resumedAgentRun.pendingApproval,
        timestamp: this.now()
      });
      events.push({
        type: "task_run.paused",
        taskRunId: plan.id,
        status: "awaiting_approval",
        reason: `Work item ${pending.workItemId} is waiting for Boss approval.`,
        timestamp: this.now()
      });

      return {
        taskRunId: plan.id,
        status: "awaiting_approval",
        events,
        agentRunResults,
        board: board.snapshot(),
        artifactRefs,
        pendingApproval: nextPending
      };
    }

    const message = `Resumed agent run ended with status: ${resumedAgentRun.status}`;
    board.markFailed(workItem.id, message);
    events.push({
      type: "work.failed",
      taskRunId: plan.id,
      stageId: pending.stageId,
      workItemId: pending.workItemId,
      agentId: pending.agentId,
      runId: pending.runId,
      message,
      timestamp: this.now()
    });
    events.push({
      type: "task_run.failed",
      taskRunId: plan.id,
      message,
      timestamp: this.now()
    });

    return {
      taskRunId: plan.id,
      status: "failed",
      events,
      agentRunResults,
      board: board.snapshot(),
      artifactRefs
    };
  }

  private async continuePlan(
    plan: TaskRunPlan,
    board: TaskBoard,
    events: TaskRunEvent[],
    agentRunResults: AgentRunResult[],
    artifactRefs: ArtifactRef[]
  ): Promise<TaskRunResult> {
    for (const stage of plan.stages) {
      if (board.getStageItems(stage.id).every((item) => item.status === "completed")) {
        if (!hasStageCompleted(events, stage.id)) {
          events.push({
            type: "stage.completed",
            taskRunId: plan.id,
            stageId: stage.id,
            timestamp: this.now()
          });
        }

        continue;
      }

      if (!hasStageStarted(events, stage.id)) {
        events.push({
          type: "stage.started",
          taskRunId: plan.id,
          stageId: stage.id,
          title: stage.title,
          timestamp: this.now()
        });
      }

      const stageItems = board.getStageItems(stage.id).filter((item) => item.status !== "completed");
      for (const batch of chunk(stageItems.map((item) => item.workItem), this.options.maxConcurrentWorkItems)) {
        const dispatchResults = await Promise.all(
          batch.map((workItem) => this.dispatchWorkItem(plan, stage, workItem, board))
        );

        for (const dispatch of dispatchResults) {
          events.push(...dispatch.events);

          if (dispatch.result) {
            agentRunResults.push(dispatch.result);
            artifactRefs.push(...dispatch.result.artifactRefs);
          }

          if (dispatch.pendingApproval) {
            events.push({
              type: "task_run.paused",
              taskRunId: plan.id,
              status: "awaiting_approval",
              reason: `Work item ${dispatch.pendingApproval.workItemId} is waiting for Boss approval.`,
              timestamp: this.now()
            });

            return {
              taskRunId: plan.id,
              status: "awaiting_approval",
              events,
              agentRunResults,
              board: board.snapshot(),
              artifactRefs,
              pendingApproval: dispatch.pendingApproval
            };
          }

          if (dispatch.failedMessage) {
            events.push({
              type: "task_run.failed",
              taskRunId: plan.id,
              message: dispatch.failedMessage,
              timestamp: this.now()
            });

            return {
              taskRunId: plan.id,
              status: "failed",
              events,
              agentRunResults,
              board: board.snapshot(),
              artifactRefs
            };
          }
        }
      }

      events.push({
        type: "stage.completed",
        taskRunId: plan.id,
        stageId: stage.id,
        timestamp: this.now()
      });
    }

    events.push({
      type: "task_run.completed",
      taskRunId: plan.id,
      artifactRefs,
      timestamp: this.now()
    });

    return {
      taskRunId: plan.id,
      status: "completed",
      events,
      agentRunResults,
      board: board.snapshot(),
      artifactRefs
    };
  }

  private async dispatchWorkItem(
    plan: TaskRunPlan,
    stage: StagePlan,
    workItem: WorkItem,
    board: TaskBoard
  ): Promise<WorkDispatchResult> {
    const agent = this.agents.get(workItem.assignedRoleId);
    const runId = stableRunId(plan.id, workItem.id);
    const events: TaskRunEvent[] = [];

    if (!agent || agent.status !== "active") {
      const message = `No active agent found for role: ${workItem.assignedRoleId}`;
      board.markFailed(workItem.id, message);
      events.push({
        type: "work.failed",
        taskRunId: plan.id,
        stageId: stage.id,
        workItemId: workItem.id,
        message,
        timestamp: this.now()
      });

      return {
        events,
        failedMessage: message
      };
    }

    board.assign(workItem.id, agent.id, runId);
    board.markRunning(workItem.id);
    events.push({
      type: "work.assigned",
      taskRunId: plan.id,
      stageId: stage.id,
      workItemId: workItem.id,
      agentId: agent.id,
      runId,
      timestamp: this.now()
    });

    const runner = this.options.runnerFactory({
      taskRunId: plan.id,
      stageId: stage.id,
      runId,
      agent,
      workItem
    });

    const result = await runner.run({
      runId,
      agent,
      workItem,
      approvalMode: this.options.approvalMode,
      budget: this.options.budget,
      contextSummary: buildContextSummary(plan, stage, workItem),
      artifactRefs: []
    });

    if (result.status === "completed") {
      board.markCompleted(workItem.id, result.output, result.artifactRefs);
      events.push({
        type: "work.completed",
        taskRunId: plan.id,
        stageId: stage.id,
        workItemId: workItem.id,
        agentId: agent.id,
        runId,
        artifactRefs: result.artifactRefs,
        timestamp: this.now()
      });

      return { events, result };
    }

    if (result.status === "awaiting_approval" && result.pendingApproval) {
      board.markAwaitingApproval(workItem.id, result.artifactRefs);
      const pendingApproval: PendingApproval = {
        stageId: stage.id,
        workItemId: workItem.id,
        agentId: agent.id,
        runId,
        toolCall: result.pendingApproval
      };

      events.push({
        type: "work.awaiting_approval",
        taskRunId: plan.id,
        stageId: stage.id,
        workItemId: workItem.id,
        agentId: agent.id,
        runId,
        toolCall: result.pendingApproval,
        timestamp: this.now()
      });

      return { events, result, pendingApproval };
    }

    const message = `Agent run ended with status: ${result.status}`;
    board.markFailed(workItem.id, message);
    events.push({
      type: "work.failed",
      taskRunId: plan.id,
      stageId: stage.id,
      workItemId: workItem.id,
      agentId: agent.id,
      runId,
      message,
      timestamp: this.now()
    });

    return {
      events,
      result,
      failedMessage: message
    };
  }
}

function buildContextSummary(plan: TaskRunPlan, stage: StagePlan, workItem: WorkItem): string {
  return [
    `Task: ${plan.title}`,
    `Task goal: ${plan.goal}`,
    `Stage: ${stage.title}`,
    `Stage goal: ${stage.goal}`,
    `Work item: ${workItem.title}`,
    `Work goal: ${workItem.goal}`,
    `Input: ${workItem.inputSummary}`
  ].join("\n");
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunkSize = Math.max(1, size);
  const batches: T[][] = [];

  for (let index = 0; index < items.length; index += chunkSize) {
    batches.push(items.slice(index, index + chunkSize));
  }

  return batches;
}

function stableRunId(taskRunId: string, workItemId: string): string {
  return `run_${safeId(taskRunId)}_${safeId(workItemId)}`;
}

function safeId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function hasStageStarted(events: TaskRunEvent[], stageId: string): boolean {
  return events.some((event) => event.type === "stage.started" && event.stageId === stageId);
}

function hasStageCompleted(events: TaskRunEvent[], stageId: string): boolean {
  return events.some((event) => event.type === "stage.completed" && event.stageId === stageId);
}
