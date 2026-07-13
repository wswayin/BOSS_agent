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
import { hasBlockingPlanIssues, validateTaskRunPlan } from "./ceoPlanner.ts";
import { TaskBoard } from "./taskBoard.ts";

interface WorkDispatchResult {
  events: TaskRunEvent[];
  result?: AgentRunResult;
  pendingApproval?: PendingApproval;
  failedMessage?: string;
}

export class CEOOrchestrator {
  private readonly agents: Map<string, EmployeeAgentProfile[]>;
  private readonly options: CEOOrchestratorOptions;
  private readonly now: () => string;

  constructor(options: CEOOrchestratorOptions) {
    this.options = options;
    this.agents = new Map();
    for (const agent of [...options.agents].sort((left, right) => left.id.localeCompare(right.id))) {
      const candidates = this.agents.get(agent.roleTemplateId) ?? [];
      candidates.push(agent);
      this.agents.set(agent.roleTemplateId, candidates);
    }
    this.now = options.now ?? (() => new Date().toISOString());
  }

  async runPlan(plan: TaskRunPlan): Promise<TaskRunResult> {
    const validationIssues = validateTaskRunPlan(plan, {
      availableRoleIds: [...this.agents.entries()]
        .filter(([, candidates]) => candidates.some((candidate) => candidate.status === "active"))
        .map(([roleId]) => roleId)
    });
    const blockingIssues = validationIssues.filter((issue) => issue.severity === "error");

    if (hasBlockingPlanIssues(validationIssues)) {
      const timestamp = this.now();
      return {
        taskRunId: plan.id,
        status: "failed",
        events: [
          {
            type: "task_run.started",
            taskRunId: plan.id,
            title: plan.title,
            timestamp
          },
          {
            type: "task_run.failed",
            taskRunId: plan.id,
            message: `Task plan validation failed: ${blockingIssues.map((issue) => issue.message).join("; ")}`,
            timestamp: this.now()
          }
        ],
        agentRunResults: [],
        board: { items: [] },
        artifactRefs: []
      };
    }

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
    const agent = [...this.agents.values()].flat().find((candidate) => candidate.id === pending.agentId);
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

    const handoff = buildWorkItemHandoff(workItem, board);
    const runner = this.options.runnerFactory({
      taskRunId: plan.id,
      stageId: pending.stageId,
      runId: pending.runId,
      agent,
      workItem: handoff.workItem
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
        workItem: handoff.workItem,
        approvalMode: this.options.approvalMode,
        budget: this.options.budget,
        contextSummary: buildContextSummary(plan, stage, handoff.workItem, handoff.artifactRefs),
        artifactRefs: handoff.artifactRefs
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
      appendUniqueArtifacts(artifactRefs, resumedAgentRun.artifactRefs);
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

    const message = agentRunFailureMessage(resumedAgentRun, "Resumed agent run");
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

      // V1 deliberately dispatches sequentially. A single pending-approval slot cannot
      // represent multiple concurrent pauses without losing resumable state.
      for (const stageItem of stageItems) {
        const dispatch = await this.dispatchWorkItem(plan, stage, stageItem.workItem, board);
        events.push(...dispatch.events);

        if (dispatch.result) {
          agentRunResults.push(dispatch.result);
          appendUniqueArtifacts(artifactRefs, dispatch.result.artifactRefs);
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
    const agent = this.selectAgent(plan, workItem);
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

    const handoff = buildWorkItemHandoff(workItem, board);
    const runner = this.options.runnerFactory({
      taskRunId: plan.id,
      stageId: stage.id,
      runId,
      agent,
      workItem: handoff.workItem
    });

    const result = await runner.run({
      runId,
      agent,
      workItem: handoff.workItem,
      approvalMode: this.options.approvalMode,
      budget: this.options.budget,
      contextSummary: buildContextSummary(plan, stage, handoff.workItem, handoff.artifactRefs),
      artifactRefs: handoff.artifactRefs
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

    const message = agentRunFailureMessage(result, "Agent run");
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

  private selectAgent(plan: TaskRunPlan, workItem: WorkItem): EmployeeAgentProfile | undefined {
    const candidates = (this.agents.get(workItem.assignedRoleId) ?? []).filter((candidate) => candidate.status === "active");
    if (candidates.length === 0) {
      return undefined;
    }

    const sameRoleWorkItems = plan.stages
      .flatMap((stage) => stage.workItems)
      .filter((candidate) => candidate.assignedRoleId === workItem.assignedRoleId);
    const ordinal = sameRoleWorkItems.findIndex((candidate) => candidate.id === workItem.id);
    return candidates[(ordinal < 0 ? 0 : ordinal) % candidates.length];
  }
}

function buildContextSummary(
  plan: TaskRunPlan,
  stage: StagePlan,
  workItem: WorkItem,
  artifactRefs: ArtifactRef[] = []
): string {
  const lines = [
    `Task: ${plan.title}`,
    `Task goal: ${plan.goal}`,
    `Stage: ${stage.title}`,
    `Stage goal: ${stage.goal}`,
    `Work item: ${workItem.title}`,
    `Work goal: ${workItem.goal}`,
    `Input: ${workItem.inputSummary}`
  ];

  if (artifactRefs.length > 0) {
    lines.push(`Available upstream artifacts: ${artifactRefs.map((artifact) => artifact.title).join("; ")}`);
  }

  return lines.join("\n");
}

function buildWorkItemHandoff(workItem: WorkItem, board: TaskBoard): { workItem: WorkItem; artifactRefs: ArtifactRef[] } {
  const completedItems = board
    .getItems()
    .filter((item) => item.workItem.id !== workItem.id && item.status === "completed");
  const upstreamArtifacts: ArtifactRef[] = [];
  const outputLines: string[] = [];

  for (const item of completedItems) {
    appendUniqueArtifacts(upstreamArtifacts, item.artifactRefs);
    if (item.output?.trim()) {
      outputLines.push(`${item.workItem.title}: ${item.output.trim()}`);
    }
  }

  return {
    workItem: {
      ...workItem,
      inputSummary:
        outputLines.length > 0
          ? `${workItem.inputSummary}\n\nCompleted upstream work:\n${outputLines.join("\n")}`
          : workItem.inputSummary
    },
    artifactRefs: upstreamArtifacts
  };
}

function appendUniqueArtifacts(target: ArtifactRef[], additions: ArtifactRef[]): void {
  const knownIds = new Set(target.map((artifact) => artifact.id));
  for (const artifact of additions) {
    if (!knownIds.has(artifact.id)) {
      knownIds.add(artifact.id);
      target.push(artifact);
    }
  }
}

function agentRunFailureMessage(result: AgentRunResult, prefix: string): string {
  const failure = [...result.events].reverse().find((event) => event.type === "agent_run.failed");
  return failure?.type === "agent_run.failed"
    ? `${prefix} failed (${failure.errorKind}): ${failure.message}`
    : `${prefix} ended with status: ${result.status}`;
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
