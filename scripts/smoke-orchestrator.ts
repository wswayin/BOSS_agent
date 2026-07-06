import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import { CEOOrchestrator } from "../src/orchestrator/ceoOrchestrator.ts";
import type { AgentRunnerFactory, TaskRunPlan } from "../src/orchestrator/events.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { ModelStep } from "../src/runtime/events.ts";
import { ScriptedModelAdapter } from "../src/runtime/fakeModelAdapter.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};

const agents = ["product_manager", "developer", "qa_delivery"].map(createSystemAgent);

const completionPlan = createCompletionPlan();
const completionOrchestrator = new CEOOrchestrator({
  agents,
  approvalMode: "auto",
  budget: {
    maxModelTurns: 4,
    maxToolCalls: 3,
    maxRuntimeMs: 10_000
  },
  maxConcurrentWorkItems: 2,
  runnerFactory: createRunnerFactory(
    new Map<string, ModelStep[]>([
      [
        "wi_requirements",
        [
          createMarkdownStep("pm_tool_1", "Requirements Brief"),
          {
            type: "final",
            content: "Requirements and acceptance criteria are ready."
          }
        ]
      ],
      [
        "wi_implementation",
        [
          createMarkdownStep("dev_tool_1", "Implementation Notes"),
          {
            type: "final",
            content: "Implementation notes are ready."
          }
        ]
      ],
      [
        "wi_quality_delivery",
        [
          createMarkdownStep("qa_tool_1", "QA Delivery Summary"),
          {
            type: "final",
            content: "QA and delivery package are ready."
          }
        ]
      ]
    ])
  )
});

const completionResult = await completionOrchestrator.runPlan(completionPlan);
assert(completionResult.status === "completed", "Completion plan should finish.");
assert(
  completionResult.events.some((event) => event.type === "ceo.plan_created"),
  "Completion plan should emit CEO plan-created event."
);
assert(
  completionResult.events.some((event) => event.type === "stage.completed" && event.stageId === "stage_delivery"),
  "Completion plan should complete the delivery stage."
);
assert(
  completionResult.board.items.every((item) => item.status === "completed"),
  "All completion plan work items should be completed."
);

const approvalPlan = createApprovalPlan();
const approvalOrchestrator = new CEOOrchestrator({
  agents,
  approvalMode: "auto",
  budget: {
    maxModelTurns: 4,
    maxToolCalls: 3,
    maxRuntimeMs: 10_000
  },
  maxConcurrentWorkItems: 2,
  runnerFactory: createRunnerFactory(
    new Map<string, ModelStep[]>([
      [
        "wi_run_command",
        [
          {
            type: "tool_call",
            summary: "Developer requests command execution.",
            request: {
              id: "cmd_tool_1",
              toolName: "command.request",
              arguments: {
                toolCallId: "cmd_tool_1",
                command: "npm.cmd run verify"
              },
              reason: "Verification command is needed for this work item."
            }
          }
        ]
      ]
    ])
  )
});

const approvalResult = await approvalOrchestrator.runPlan(approvalPlan);
assert(approvalResult.status === "awaiting_approval", "High-risk tool plan should pause.");
assert(approvalResult.pendingApproval?.toolCall.toolName === "command.request", "Pending approval should be for command.request.");
assert(
  approvalResult.events.some((event) => event.type === "task_run.paused"),
  "Approval plan should emit task_run.paused."
);

console.log("CEO orchestrator smoke passed.");

function createSystemAgent(roleId: string): EmployeeAgentProfile {
  const role = registry.roleTemplates.find((candidate) => candidate.id === roleId);
  if (!role) {
    throw new Error(`Missing role template: ${roleId}`);
  }

  return {
    id: `${roleId}_default`,
    roleTemplateId: roleId,
    displayName: role.displayName,
    prompt: role.mission,
    capabilities: role.defaultCapabilities,
    riskPolicy: role.riskPolicy,
    status: "active",
    createdBy: "system",
    approvedBy: "boss"
  };
}

function createRunnerFactory(scripts: Map<string, ModelStep[]>): AgentRunnerFactory {
  return ({ workItem }) =>
    new AgentRunHarness({
      model: new ScriptedModelAdapter(
        `fake-model-${workItem.id}`,
        scripts.get(workItem.id) ?? [
          {
            type: "final",
            content: `No scripted work was required for ${workItem.title}.`
          }
        ]
      ),
      tools: createInMemoryTools()
    });
}

function createMarkdownStep(toolCallId: string, title: string): ModelStep {
  return {
    type: "tool_call",
    summary: `Create Markdown artifact: ${title}`,
    request: {
      id: toolCallId,
      toolName: "document.write_markdown",
      arguments: {
        toolCallId,
        title,
        body: `Generated artifact for ${title}.`
      },
      reason: "The work item requires a written artifact."
    }
  };
}

function createCompletionPlan(): TaskRunPlan {
  return {
    id: "task_smoke_complete",
    title: "Prepare a small product delivery",
    goal: "Exercise CEO orchestration across planning, implementation, and QA delivery.",
    stages: [
      {
        id: "stage_planning",
        title: "Planning",
        goal: "Define requirements and acceptance criteria.",
        workItems: [
          {
            id: "wi_requirements",
            title: "Write requirements brief",
            goal: "Create requirements and acceptance criteria.",
            acceptanceCriteria: ["Requirements are summarized.", "Acceptance criteria are explicit."],
            assignedRoleId: "product_manager",
            inputSummary: "Boss wants a small delivery plan.",
            artifactRefs: []
          }
        ]
      },
      {
        id: "stage_build",
        title: "Build",
        goal: "Prepare implementation notes.",
        workItems: [
          {
            id: "wi_implementation",
            title: "Write implementation notes",
            goal: "Describe how the work will be implemented.",
            acceptanceCriteria: ["Implementation approach is documented."],
            assignedRoleId: "developer",
            inputSummary: "Use the requirements brief as context.",
            artifactRefs: []
          }
        ]
      },
      {
        id: "stage_delivery",
        title: "QA & Delivery",
        goal: "Review and prepare the delivery summary.",
        workItems: [
          {
            id: "wi_quality_delivery",
            title: "Prepare QA delivery package",
            goal: "Review work and summarize delivery readiness.",
            acceptanceCriteria: ["Quality result is stated.", "Delivery package is summarized."],
            assignedRoleId: "qa_delivery",
            inputSummary: "Review planning and implementation artifacts.",
            artifactRefs: []
          }
        ]
      }
    ]
  };
}

function createApprovalPlan(): TaskRunPlan {
  return {
    id: "task_smoke_approval",
    title: "Run verification command",
    goal: "Exercise task-level pause when a high-risk tool is requested.",
    stages: [
      {
        id: "stage_verify",
        title: "Verification",
        goal: "Request command execution.",
        workItems: [
          {
            id: "wi_run_command",
            title: "Request verify command",
            goal: "Ask to run the project verify command.",
            acceptanceCriteria: ["Command request is routed through approval."],
            assignedRoleId: "developer",
            inputSummary: "Need to verify the repository.",
            artifactRefs: []
          }
        ]
      }
    ]
  };
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
