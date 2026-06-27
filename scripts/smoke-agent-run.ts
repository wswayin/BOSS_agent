import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import { ScriptedModelAdapter } from "../src/runtime/fakeModelAdapter.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";
import type { AgentRunContext, ModelStep } from "../src/runtime/events.ts";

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

const auditRun = await runAuditMode(developerAgent);
assert(auditRun.status === "awaiting_approval", "Audit mode run should pause for approval.");
assert(
  auditRun.events.some((event) => event.type === "approval.requested"),
  "Audit mode run should emit approval.requested."
);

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
          toolCallId: "tool_1",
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

async function runAuditMode(agent: EmployeeAgentProfile) {
  const script: ModelStep[] = [
    {
      type: "tool_call",
      summary: "The agent will request a command through the permission path.",
      request: {
        id: "tool_2",
        toolName: "command.request",
        arguments: {
          toolCallId: "tool_2",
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
