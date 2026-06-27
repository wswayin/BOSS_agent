import type { ArtifactRef } from "../domain/personnel.ts";
import { createDefaultPermissionEngine, type PermissionEngine } from "../security/permissionEngine.ts";
import type {
  ApprovalDecision,
  AgentRunContext,
  AgentRunEvent,
  AgentRunResult,
  ModelAdapter,
  ToolCallRequest,
  ToolDefinition,
  ToolResult
} from "./events.ts";

export interface AgentRunHarnessOptions {
  model: ModelAdapter;
  tools: ToolDefinition[];
  permissionEngine?: PermissionEngine;
  now?: () => string;
}

export class AgentRunHarness {
  private readonly model: ModelAdapter;
  private readonly tools: Map<string, ToolDefinition>;
  private readonly permissionEngine: PermissionEngine;
  private readonly now: () => string;

  constructor(options: AgentRunHarnessOptions) {
    this.model = options.model;
    this.tools = new Map(options.tools.map((tool) => [tool.name, tool]));
    this.permissionEngine = options.permissionEngine ?? createDefaultPermissionEngine();
    this.now = options.now ?? (() => new Date().toISOString());
  }

  async run(context: AgentRunContext): Promise<AgentRunResult> {
    const events: AgentRunEvent[] = [
      {
        type: "agent_run.started",
        runId: context.runId,
        agentId: context.agent.id,
        workItemId: context.workItem.id,
        timestamp: this.now()
      }
    ];
    return this.continueLoop(context, events, Date.now());
  }

  async resumeAfterApproval(
    context: AgentRunContext,
    previousEvents: AgentRunEvent[],
    decision: ApprovalDecision
  ): Promise<AgentRunResult> {
    const events = [...previousEvents];
    const pendingApproval = findLastPendingApproval(events);

    if (!pendingApproval) {
      return fail(context.runId, "failed", "policy_denied", "No pending approval was found.", events, collectArtifacts(context, events), this.now);
    }

    events.push({
      type: "approval.resolved",
      runId: context.runId,
      toolCall: pendingApproval.toolCall,
      approved: decision.approved,
      decidedBy: decision.decidedBy,
      reason: decision.reason,
      timestamp: this.now()
    });

    if (!decision.approved) {
      return fail(
        context.runId,
        "failed",
        "policy_denied",
        decision.reason ?? "Boss rejected the pending tool call.",
        events,
        collectArtifacts(context, events),
        this.now
      );
    }

    const toolResult = await this.executeApprovedTool(context, pendingApproval.toolCall, events);
    if (toolResult.status !== "completed") {
      return toolResult;
    }

    return this.continueLoop(context, events, Date.now());
  }

  private async continueLoop(
    context: AgentRunContext,
    events: AgentRunEvent[],
    startedAt: number
  ): Promise<AgentRunResult> {
    const artifactRefs = collectArtifacts(context, events);
    const toolResults = collectToolResults(events);
    const firstTurn = countModelRequests(events) + 1;

    for (let turn = firstTurn; turn <= context.budget.maxModelTurns; turn += 1) {
      if (Date.now() - startedAt > context.budget.maxRuntimeMs) {
        return fail(context.runId, "budget_exceeded", "timeout", "AgentRun exceeded max runtime.", events, artifactRefs, this.now);
      }

      events.push({
        type: "model.requested",
        runId: context.runId,
        turn,
        providerId: this.model.id,
        inputSummary: context.contextSummary,
        timestamp: this.now()
      });

      const step = await this.model.nextStep({ context, events, toolResults, tools: [...this.tools.values()] });

      if (step.type === "final") {
        const finalArtifacts = [...artifactRefs, ...(step.artifactRefs ?? [])];
        events.push({
          type: "agent_run.completed",
          runId: context.runId,
          output: step.content,
          artifactRefs: finalArtifacts,
          timestamp: this.now()
        });

        return {
          runId: context.runId,
          status: "completed",
          events,
          artifactRefs: finalArtifacts,
          output: step.content
        };
      }

      events.push({
        type: "model.step",
        runId: context.runId,
        turn,
        summary: step.summary,
        timestamp: this.now()
      });

      const tool = this.tools.get(step.request.toolName);
      if (!tool) {
        return fail(
          context.runId,
          "failed",
          "tool_error",
          `Tool is not registered: ${step.request.toolName}`,
          events,
          artifactRefs,
          this.now
        );
      }

      events.push({
        type: "tool.requested",
        runId: context.runId,
        toolCall: step.request,
        riskLevel: tool.riskLevel,
        timestamp: this.now()
      });

      const permission = this.permissionEngine.evaluate({ context, toolCall: step.request, tool });
      if (permission.status === "deny") {
        return fail(context.runId, "failed", "policy_denied", permission.reason, events, artifactRefs, this.now);
      }

      if (permission.status === "requires_approval") {
        events.push({
          type: "approval.requested",
          runId: context.runId,
          toolCall: step.request,
          riskLevel: permission.riskLevel,
          reason: permission.reason,
          timestamp: this.now()
        });
        events.push({
          type: "agent_run.paused",
          runId: context.runId,
          status: "awaiting_approval",
          reason: `Waiting for Boss approval before running ${tool.name}.`,
          timestamp: this.now()
        });

        return {
          runId: context.runId,
          status: "awaiting_approval",
          events,
          artifactRefs,
          pendingApproval: step.request
        };
      }

      const toolResult = await this.executeApprovedTool(context, step.request, events);
      if (!isCompletedToolExecution(toolResult)) {
        return toolResult;
      }

      toolResults.push(toolResult.result);
      artifactRefs.push(...(toolResult.result.artifactRefs ?? []));
    }

    return fail(
      context.runId,
      "budget_exceeded",
      "budget_exceeded",
      "AgentRun exceeded max model turns.",
      events,
      artifactRefs,
      this.now
    );
  }

  private async executeApprovedTool(
    context: AgentRunContext,
    request: ToolCallRequest,
    events: AgentRunEvent[]
  ): Promise<{ status: "completed"; result: ToolResult } | AgentRunResult> {
    const tool = this.tools.get(request.toolName);
    const artifactRefs = collectArtifacts(context, events);
    const toolResults = collectToolResults(events);

    if (!tool) {
      return fail(
        context.runId,
        "failed",
        "tool_error",
        `Tool is not registered: ${request.toolName}`,
        events,
        artifactRefs,
        this.now
      );
    }

    if (toolResults.length >= context.budget.maxToolCalls) {
      return fail(
        context.runId,
        "budget_exceeded",
        "budget_exceeded",
        "AgentRun exceeded max tool calls.",
        events,
        artifactRefs,
        this.now
      );
    }

    const result = await tool.execute(request.arguments, context);

    events.push({
      type: "tool.completed",
      runId: context.runId,
      result,
      timestamp: this.now()
    });

    for (const artifact of result.artifactRefs ?? []) {
      events.push({
        type: "artifact.created",
        runId: context.runId,
        artifact,
        sourceToolCallId: result.toolCallId,
        timestamp: this.now()
      });
    }

    return {
      status: "completed",
      result
    };
  }
}

function isCompletedToolExecution(
  value: { status: "completed"; result: ToolResult } | AgentRunResult
): value is { status: "completed"; result: ToolResult } {
  return "result" in value;
}

function fail(
  runId: string,
  status: "failed" | "budget_exceeded" | "cancelled",
  errorKind: "provider_error" | "tool_error" | "policy_denied" | "schema_error" | "timeout" | "cancelled" | "budget_exceeded",
  message: string,
  events: AgentRunEvent[],
  artifactRefs: ArtifactRef[],
  now: () => string
): AgentRunResult {
  events.push({
    type: "agent_run.failed",
    runId,
    status,
    errorKind,
    message,
    timestamp: now()
  });

  return {
    runId,
    status,
    events,
    artifactRefs
  };
}

function collectArtifacts(context: AgentRunContext, events: AgentRunEvent[]): ArtifactRef[] {
  const artifacts = [...context.artifactRefs, ...context.workItem.artifactRefs];

  for (const event of events) {
    if (event.type === "artifact.created") {
      artifacts.push(event.artifact);
    }
  }

  return artifacts;
}

function collectToolResults(events: AgentRunEvent[]): ToolResult[] {
  return events.filter((event) => event.type === "tool.completed").map((event) => event.result);
}

function countModelRequests(events: AgentRunEvent[]): number {
  return events.filter((event) => event.type === "model.requested").length;
}

function findLastPendingApproval(events: AgentRunEvent[]): Extract<AgentRunEvent, { type: "approval.requested" }> | undefined {
  const requested = [...events].reverse().find((event) => event.type === "approval.requested");
  if (!requested || requested.type !== "approval.requested") {
    return undefined;
  }

  const resolved = [...events].reverse().find(
    (event) => event.type === "approval.resolved" && event.toolCall.id === requested.toolCall.id
  );

  return resolved ? undefined : requested;
}
