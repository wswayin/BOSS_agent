import type {
  ApprovalMode,
  ArtifactRef,
  EmployeeAgentProfile,
  RiskLevel
} from "../domain/personnel.ts";

export type AgentRunStatus =
  | "preparing"
  | "model_calling"
  | "tool_requested"
  | "awaiting_approval"
  | "tool_running"
  | "summarizing"
  | "completed"
  | "failed"
  | "cancelled"
  | "budget_exceeded";

export type AgentRunErrorKind =
  | "provider_error"
  | "tool_error"
  | "policy_denied"
  | "schema_error"
  | "timeout"
  | "cancelled"
  | "budget_exceeded";

export interface WorkItem {
  id: string;
  title: string;
  goal: string;
  acceptanceCriteria: string[];
  assignedRoleId: string;
  inputSummary: string;
  artifactRefs: ArtifactRef[];
}

export interface AgentRunBudget {
  maxModelTurns: number;
  maxToolCalls: number;
  maxRuntimeMs: number;
}

export interface AgentRunContext {
  runId: string;
  agent: EmployeeAgentProfile;
  workItem: WorkItem;
  approvalMode: ApprovalMode;
  budget: AgentRunBudget;
  contextSummary: string;
  artifactRefs: ArtifactRef[];
}

export interface ToolCallRequest {
  id: string;
  externalCallId?: string;
  toolName: string;
  arguments: Record<string, unknown>;
  reason: string;
  riskLevel?: RiskLevel;
}

export interface ToolResult {
  toolCallId: string;
  ok: boolean;
  summary: string;
  data?: Record<string, unknown>;
  artifactRefs?: ArtifactRef[];
}

export interface ApprovalDecision {
  approved: boolean;
  decidedBy: "boss";
  reason?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  inputSchema: ToolInputSchema;
  execute: (args: Record<string, unknown>, context: AgentRunContext) => Promise<ToolResult>;
}

export interface ToolInputSchema {
  type: "object";
  properties: Record<
    string,
    {
      type: "string";
      description?: string;
      minLength?: number;
      maxLength?: number;
    }
  >;
  required?: string[];
  additionalProperties: boolean;
}

export type ModelStep =
  | {
      type: "tool_call";
      request: ToolCallRequest;
      summary: string;
    }
  | {
      type: "final";
      content: string;
      artifactRefs?: ArtifactRef[];
    };

export interface ModelAdapter {
  id: string;
  nextStep: (input: ModelStepInput) => Promise<ModelStep>;
}

export interface ModelStepInput {
  context: AgentRunContext;
  events: AgentRunEvent[];
  toolResults: ToolResult[];
  tools: ToolDefinition[];
}

export type AgentRunEvent =
  | {
      type: "agent_run.started";
      runId: string;
      agentId: string;
      workItemId: string;
      timestamp: string;
    }
  | {
      type: "model.requested";
      runId: string;
      turn: number;
      providerId: string;
      inputSummary: string;
      timestamp: string;
    }
  | {
      type: "model.step";
      runId: string;
      turn: number;
      summary: string;
      timestamp: string;
    }
  | {
      type: "tool.requested";
      runId: string;
      toolCall: ToolCallRequest;
      riskLevel: RiskLevel;
      timestamp: string;
    }
  | {
      type: "approval.requested";
      runId: string;
      toolCall: ToolCallRequest;
      riskLevel: RiskLevel;
      reason: string;
      timestamp: string;
    }
  | {
      type: "approval.resolved";
      runId: string;
      toolCall: ToolCallRequest;
      approved: boolean;
      decidedBy: "boss";
      reason?: string;
      timestamp: string;
    }
  | {
      type: "tool.completed";
      runId: string;
      result: ToolResult;
      timestamp: string;
    }
  | {
      type: "artifact.created";
      runId: string;
      artifact: ArtifactRef;
      sourceToolCallId?: string;
      timestamp: string;
    }
  | {
      type: "agent_run.completed";
      runId: string;
      output: string;
      artifactRefs: ArtifactRef[];
      timestamp: string;
    }
  | {
      type: "agent_run.paused";
      runId: string;
      status: "awaiting_approval";
      reason: string;
      timestamp: string;
    }
  | {
      type: "agent_run.failed";
      runId: string;
      status: "failed" | "budget_exceeded" | "cancelled";
      errorKind: AgentRunErrorKind;
      message: string;
      timestamp: string;
    };

export interface AgentRunResult {
  runId: string;
  status: AgentRunStatus;
  events: AgentRunEvent[];
  artifactRefs: ArtifactRef[];
  output?: string;
  pendingApproval?: ToolCallRequest;
}
