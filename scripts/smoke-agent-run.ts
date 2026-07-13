import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import { ScriptedModelAdapter } from "../src/runtime/fakeModelAdapter.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";
import type { AgentRunContext, AgentRunEvent, ModelAdapter, ModelStep, ToolDefinition } from "../src/runtime/events.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};

const developerRole = registry.roleTemplates.find((role) => role.id === "developer");
if (!developerRole) {
  throw new Error("Developer role template was not found.");
}

const developerAgent: EmployeeAgentProfile = {
  id: "developer_default",
  roleTemplateId: "developer",
  displayName: "Developer",
  prompt: developerRole.mission,
  capabilities: developerRole.defaultCapabilities,
  riskPolicy: developerRole.riskPolicy,
  status: "active",
  createdBy: "system",
  approvedBy: "boss"
};

const autoRun = await runAutoMode(developerAgent);
assert(autoRun.status === "completed", "Auto mode run should complete.");
assert(
  autoRun.events.some((event) => event.type === "artifact.created"),
  "Auto mode run should create an artifact event."
);
const autoRequested = autoRun.events.find((event) => event.type === "tool.requested");
const autoCompleted = autoRun.events.find((event) => event.type === "tool.completed");
assert(autoRequested?.type === "tool.requested", "Auto mode should record the normalized tool request.");
assert(autoCompleted?.type === "tool.completed", "Auto mode should record the tool result.");
assert(autoRequested.toolCall.externalCallId === "tool_1", "Provider tool-call IDs should be retained only as external audit IDs.");
assert(autoRequested.toolCall.id !== "tool_1", "Runtime tool-call IDs must not be controlled by the provider.");
assert(autoCompleted.result.toolCallId === autoRequested.toolCall.id, "Tool results should use the runtime-owned tool-call ID.");

const auditRun = await runAuditMode(developerAgent);
assert(auditRun.status === "awaiting_approval", "Audit mode run should pause for approval.");
assert(
  auditRun.events.some((event) => event.type === "approval.requested"),
  "Audit mode run should emit approval.requested."
);

await verifyStructuredFailures(developerAgent);
await verifyRuntimeTimeouts(developerAgent);
await verifyBlockedToolsAreDenied(developerAgent);

console.log("AgentRun harness smoke passed.");

async function runAutoMode(agent: EmployeeAgentProfile) {
  const script: ModelStep[] = [
    {
      type: "tool_call",
      summary: "The agent will prepare a Markdown delivery artifact.",
      request: {
        id: "tool_1",
        toolName: "document.write_markdown",
        arguments: {
          title: "Runtime Harness Smoke Report",
          body: "Smoke output for the AgentRunHarness."
        },
        reason: "The work item requires a written artifact."
      }
    },
    {
      type: "final",
      content: "Created the runtime harness smoke report."
    }
  ];

  const harness = new AgentRunHarness({
    model: new ScriptedModelAdapter("fake-scripted-model", script),
    tools: createInMemoryTools()
  });

  return harness.run(createContext(agent, "auto"));
}

async function verifyStructuredFailures(agent: EmployeeAgentProfile): Promise<void> {
  const providerFailure = await new AgentRunHarness({
    model: {
      id: "throwing-provider",
      async nextStep() {
        throw new Error("provider unavailable");
      }
    },
    tools: []
  }).run(createContext(agent, "auto"));
  assertFailureKind(providerFailure.events, "provider_error", "Provider exceptions should become provider_error events.");

  const blankFinal = await new AgentRunHarness({
    model: new ScriptedModelAdapter("blank-final-provider", [{ type: "final", content: "   " }]),
    tools: []
  }).run(createContext(agent, "auto"));
  assertFailureKind(blankFinal.events, "schema_error", "Blank final responses should become schema_error events.");

  const throwingTool: ToolDefinition = {
    name: "workspace.read",
    description: "Throw during the smoke test.",
    riskLevel: "low",
    requiresApproval: false,
    inputSchema: { type: "object", properties: {}, additionalProperties: true },
    async execute() {
      throw new Error("workspace read failed");
    }
  };
  const toolFailure = await new AgentRunHarness({
    model: new ScriptedModelAdapter("tool-failure-provider", [createToolStep("throwing_tool", "workspace.read")]),
    tools: [throwingTool]
  }).run(createContext(agent, "auto"));
  assertFailureKind(toolFailure.events, "tool_error", "Tool exceptions should become tool_error events.");

  const invalidToolInput = await new AgentRunHarness({
    model: new ScriptedModelAdapter("invalid-tool-input", [
      {
        type: "tool_call",
        summary: "Request a command with missing arguments.",
        request: { id: "invalid_command", toolName: "command.request", arguments: {}, reason: "Exercise schema validation." }
      }
    ]),
    tools: createInMemoryTools()
  }).run(createContext(agent, "auto"));
  assertFailureKind(invalidToolInput.events, "schema_error", "Missing required tool arguments should fail before approval or execution.");
}

async function verifyRuntimeTimeouts(agent: EmployeeAgentProfile): Promise<void> {
  const delayedModel: ModelAdapter = {
    id: "delayed-provider",
    async nextStep() {
      await delay(20);
      return { type: "final", content: "Too late." };
    }
  };
  const modelContext = createContext(agent, "auto");
  modelContext.budget.maxRuntimeMs = 1;
  const modelTimeout = await new AgentRunHarness({ model: delayedModel, tools: [] }).run(modelContext);
  assertFailureKind(modelTimeout.events, "timeout", "Runtime should be rechecked after a model call.");

  const delayedTool: ToolDefinition = {
    name: "workspace.read",
    description: "Complete after the runtime budget.",
    riskLevel: "low",
    requiresApproval: false,
    inputSchema: { type: "object", properties: {}, additionalProperties: true },
    async execute() {
      await delay(20);
      return {
        toolCallId: "wrong_tool_call_id",
        ok: true,
        summary: "Late tool result."
      };
    }
  };
  const toolContext = createContext(agent, "auto");
  toolContext.budget.maxRuntimeMs = 1;
  const toolTimeout = await new AgentRunHarness({
    model: new ScriptedModelAdapter("delayed-tool-provider", [createToolStep("late_tool", "workspace.read")]),
    tools: [delayedTool]
  }).run(toolContext);
  assertFailureKind(toolTimeout.events, "timeout", "Runtime should be rechecked after a tool call.");
}

async function verifyBlockedToolsAreDenied(agent: EmployeeAgentProfile): Promise<void> {
  let executed = false;
  const blockedTool: ToolDefinition = {
    name: "workspace.read",
    description: "A blocked-risk smoke tool.",
    riskLevel: "blocked",
    requiresApproval: true,
    inputSchema: { type: "object", properties: {}, additionalProperties: true },
    async execute() {
      executed = true;
      return {
        toolCallId: "blocked_tool",
        ok: true,
        summary: "This result should never be reached."
      };
    }
  };
  const blockedRun = await new AgentRunHarness({
    model: new ScriptedModelAdapter("blocked-tool-provider", [createToolStep("blocked_tool", "workspace.read")]),
    tools: [blockedTool]
  }).run(createContext(agent, "auto"));
  assertFailureKind(blockedRun.events, "policy_denied", "Blocked-risk tools should be denied.");
  assert(!executed, "Blocked-risk tools must not execute.");
}

function createToolStep(id: string, toolName: string): ModelStep {
  return {
    type: "tool_call",
    summary: `Request ${toolName}.`,
    request: {
      id,
      toolName,
      arguments: {},
      reason: "Exercise the runtime smoke path."
    }
  };
}

function assertFailureKind(
  events: AgentRunEvent[],
  errorKind: "provider_error" | "tool_error" | "policy_denied" | "schema_error" | "timeout",
  message: string
): void {
  assert(
    events.some((event) => event.type === "agent_run.failed" && event.errorKind === errorKind),
    message
  );
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

async function runAuditMode(agent: EmployeeAgentProfile) {
  const script: ModelStep[] = [
    {
      type: "tool_call",
      summary: "The agent will request a command through the permission path.",
      request: {
        id: "tool_2",
        toolName: "command.request",
        arguments: {
          command: "npm test"
        },
        reason: "The work item asks for verification."
      }
    }
  ];

  const harness = new AgentRunHarness({
    model: new ScriptedModelAdapter("fake-scripted-model", script),
    tools: createInMemoryTools()
  });

  return harness.run(createContext(agent, "audit"));
}

function createContext(agent: EmployeeAgentProfile, approvalMode: "auto" | "audit"): AgentRunContext {
  return {
    runId: `run_${approvalMode}`,
    agent,
    approvalMode,
    budget: {
      maxModelTurns: 4,
      maxToolCalls: 3,
      maxRuntimeMs: 10_000
    },
    contextSummary: "Smoke test context for one Developer work item.",
    artifactRefs: [],
    workItem: {
      id: `work_${approvalMode}`,
      title: "Build runtime harness smoke artifact",
      goal: "Exercise one AgentRun with a fake model and in-memory tools.",
      acceptanceCriteria: [
        "The run emits structured events.",
        "The run can create artifact references.",
        "Audit mode pauses for approval."
      ],
      assignedRoleId: "developer",
      inputSummary: "Create a smoke artifact and prove approval pause behavior.",
      artifactRefs: []
    }
  };
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
