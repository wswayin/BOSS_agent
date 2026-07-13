import { randomUUID } from "node:crypto";
import type { ArtifactRef } from "../domain/personnel.ts";
import { createDefaultPermissionEngine, type PermissionEngine } from "../security/permissionEngine.ts";
import type {
  ApprovalDecision,
  AgentRunContext,
  AgentRunEvent,
  AgentRunResult,
  ModelAdapter,
  ModelStep,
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
    const startedAt = Date.now();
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

    const tool = this.tools.get(pendingApproval.toolCall.toolName);
    if (!tool) {
      return fail(
        context.runId,
        "failed",
        "tool_error",
        `Tool is not registered: ${pendingApproval.toolCall.toolName}`,
        events,
        collectArtifacts(context, events),
        this.now
      );
    }

    const permission = this.permissionEngine.evaluate({
      context,
      toolCall: pendingApproval.toolCall,
      tool
    });
    if (permission.status === "deny") {
      return fail(
        context.runId,
        "failed",
        "policy_denied",
        `Approval is no longer valid: ${permission.reason}`,
        events,
        collectArtifacts(context, events),
        this.now
      );
    }

    const toolResult = await this.executeApprovedTool(context, pendingApproval.toolCall, events, startedAt);
    if (toolResult.status !== "completed") {
      return toolResult;
    }

    return this.continueLoop(context, events, startedAt);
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

      let step: ModelStep;
      try {
        step = await this.model.nextStep({
          context,
          events,
          toolResults,
          tools: [...this.tools.values()].filter((tool) => context.agent.capabilities.tools.includes(tool.name))
        });
      } catch (error) {
        return fail(
          context.runId,
          "failed",
          "provider_error",
          `Model provider ${this.model.id} failed: ${errorMessage(error)}`,
          events,
          artifactRefs,
          this.now
        );
      }

      if (hasExceededRuntime(startedAt, context.budget.maxRuntimeMs)) {
        return fail(context.runId, "budget_exceeded", "timeout", "AgentRun exceeded max runtime.", events, artifactRefs, this.now);
      }

      if (step.type === "final") {
        if (typeof step.content !== "string" || step.content.trim().length === 0) {
          return fail(
            context.runId,
            "failed",
            "schema_error",
            "Model returned a blank final response.",
            events,
            artifactRefs,
            this.now
          );
        }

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

      const request: ToolCallRequest = {
        ...step.request,
        id: randomUUID(),
        externalCallId: step.request.id,
        riskLevel: tool.riskLevel
      };
      const inputError = validateToolInput(request.arguments, tool);
      if (inputError) {
        return fail(context.runId, "failed", "schema_error", inputError, events, artifactRefs, this.now);
      }

      events.push({
        type: "tool.requested",
        runId: context.runId,
        toolCall: request,
        riskLevel: tool.riskLevel,
        timestamp: this.now()
      });

      const permission = this.permissionEngine.evaluate({ context, toolCall: request, tool });
      if (permission.status === "deny") {
        return fail(context.runId, "failed", "policy_denied", permission.reason, events, artifactRefs, this.now);
      }

      if (permission.status === "requires_approval") {
        events.push({
          type: "approval.requested",
          runId: context.runId,
          toolCall: request,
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
          pendingApproval: request
        };
      }

      const toolResult = await this.executeApprovedTool(context, request, events, startedAt);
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
    events: AgentRunEvent[],
    startedAt: number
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

    let rawResult: ToolResult;
    try {
      rawResult = await tool.execute(request.arguments, context);
    } catch (error) {
      return fail(
        context.runId,
        "failed",
        "tool_error",
        `Tool ${tool.name} failed: ${errorMessage(error)}`,
        events,
        artifactRefs,
        this.now
      );
    }

    const result: ToolResult = {
      ...rawResult,
      toolCallId: request.id
    };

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

    if (hasExceededRuntime(startedAt, context.budget.maxRuntimeMs)) {
      return fail(
        context.runId,
        "budget_exceeded",
        "timeout",
        "AgentRun exceeded max runtime.",
        events,
        collectArtifacts(context, events),
        this.now
      );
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

function hasExceededRuntime(startedAt: number, maxRuntimeMs: number): boolean {
  return Date.now() - startedAt > maxRuntimeMs;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }

  return "Unknown error.";
}

function validateToolInput(args: Record<string, unknown>, tool: ToolDefinition): string | undefined {
  const schema = tool.inputSchema;
  const keys = Object.keys(args);

  if (!schema.additionalProperties) {
    const unknown = keys.find((key) => !schema.properties[key]);
    if (unknown) {
      return `Tool ${tool.name} received an unknown argument: ${unknown}`;
    }
  }

  for (const required of schema.required ?? []) {
    const value = args[required];
    if (typeof value !== "string" || value.trim().length === 0) {
      return `Tool ${tool.name} requires a non-empty string argument: ${required}`;
    }
  }

  for (const [key, value] of Object.entries(args)) {
    const property = schema.properties[key];
    if (!property) continue;
    if (typeof value !== "string") {
      return `Tool ${tool.name} argument ${key} must be a ${property.type}.`;
    }
    if (property.minLength !== undefined && value.length < property.minLength) {
      return `Tool ${tool.name} argument ${key} is shorter than ${property.minLength} character(s).`;
    }
    if (property.maxLength !== undefined && value.length > property.maxLength) {
      return `Tool ${tool.name} argument ${key} exceeds ${property.maxLength} characters.`;
    }
  }

  return undefined;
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
