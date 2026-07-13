import type { RiskLevel } from "../domain/personnel.ts";
import type { AgentRunContext, ToolCallRequest, ToolDefinition } from "../runtime/events.ts";

export type PermissionDecisionStatus = "allow" | "requires_approval" | "deny";

export interface PermissionEvaluationInput {
  context: AgentRunContext;
  toolCall: ToolCallRequest;
  tool: ToolDefinition;
}

export interface PermissionDecision {
  status: PermissionDecisionStatus;
  riskLevel: RiskLevel;
  reason: string;
}

export interface PermissionEngine {
  evaluate: (input: PermissionEvaluationInput) => PermissionDecision;
}

export function createDefaultPermissionEngine(): PermissionEngine {
  return {
    evaluate({ context, toolCall, tool }) {
      if (!context.agent.capabilities.tools.includes(toolCall.toolName)) {
        return {
          status: "deny",
          riskLevel: tool.riskLevel,
          reason: `Agent ${context.agent.id} is not granted tool ${toolCall.toolName}.`
        };
      }

      if (tool.riskLevel === "blocked") {
        return {
          status: "deny",
          riskLevel: tool.riskLevel,
          reason: "Blocked-risk tools cannot be approved or executed."
        };
      }

      if (context.approvalMode === "audit") {
        return {
          status: "requires_approval",
          riskLevel: tool.riskLevel,
          reason: "The run is in audit mode."
        };
      }

      if (tool.requiresApproval) {
        return {
          status: "requires_approval",
          riskLevel: tool.riskLevel,
          reason: "The tool requires approval."
        };
      }

      if (tool.riskLevel === "high") {
        return {
          status: "requires_approval",
          riskLevel: tool.riskLevel,
          reason: `The tool risk level is ${tool.riskLevel}.`
        };
      }

      if (context.agent.riskPolicy.requiresBossApprovalFor.includes(toolCall.toolName)) {
        return {
          status: "requires_approval",
          riskLevel: tool.riskLevel,
          reason: "The agent risk policy requires Boss approval."
        };
      }

      return {
        status: "allow",
        riskLevel: tool.riskLevel,
        reason: "The tool is allowed by the default permission policy."
      };
    }
  };
}
