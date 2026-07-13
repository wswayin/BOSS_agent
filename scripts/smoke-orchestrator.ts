import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import { CEOOrchestrator } from "../src/orchestrator/ceoOrchestrator.ts";
import type { AgentRunnerFactory, TaskRunPlan } from "../src/orchestrator/events.ts";
import type { AgentRunContext } from "../src/runtime/events.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { ModelStep } from "../src/runtime/events.ts";
import { ScriptedModelAdapter } from "../src/runtime/fakeModelAdapter.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};

const agents = ["ceo", "product_manager", "developer", "qa_delivery"].map(createSystemAgent);

const completionPlan = createCompletionPlan();
const observedContexts = new Map<string, AgentRunContext>();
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
    ]),
    observedContexts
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
assert(
  observedContexts.get("wi_implementation")?.workItem.inputSummary.includes("Requirements and acceptance criteria are ready."),
  "Developer work should receive the completed Product Manager output."
);
assert(
  (observedContexts.get("wi_implementation")?.artifactRefs.length ?? 0) >= 1,
  "Developer work should receive Product Manager artifacts."
);
assert(
  observedContexts.get("wi_quality_delivery")?.workItem.inputSummary.includes("Implementation notes are ready."),
  "QA & Delivery work should receive the completed Developer output."
);
assert(
  (observedContexts.get("wi_quality_delivery")?.artifactRefs.length ?? 0) >= 2,
  "QA & Delivery work should receive upstream planning and implementation artifacts."
);

const observedAssignments = new Map<string, string>();
const developerAlpha = { ...createSystemAgent("developer"), id: "developer_alpha", displayName: "Developer Alpha" };
const developerBeta = { ...createSystemAgent("developer"), id: "developer_beta", displayName: "Developer Beta" };
const multiEmployeePlan = createMultiEmployeePlan();
const multiEmployeeResult = await new CEOOrchestrator({
  agents: [...agents.filter((agent) => agent.roleTemplateId !== "developer"), developerBeta, developerAlpha],
  approvalMode: "auto",
  budget: { maxModelTurns: 4, maxToolCalls: 3, maxRuntimeMs: 10_000 },
  maxConcurrentWorkItems: 2,
  runnerFactory: createRunnerFactory(new Map(), undefined, observedAssignments)
}).runPlan(multiEmployeePlan);
assert(multiEmployeeResult.status === "completed", "Multiple employees with the same role should be routable.");
assert(
  ["wi_multi_dev_1", "wi_multi_dev_2", "wi_multi_dev_3"].map((id) => observedAssignments.get(id)).join(",") ===
    "developer_alpha,developer_beta,developer_alpha",
  "Same-role employees should receive work through stable role-ordinal round robin."
);
assert(
  multiEmployeeResult.board.items
    .filter((item) => item.workItem.assignedRoleId === "developer")
    .map((item) => item.assignedAgentId)
    .join(",") === "developer_alpha,developer_beta,developer_alpha",
  "Task-board snapshots should persist the actual same-role employee assignment."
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

const sequentialApprovalPlan = createSequentialApprovalPlan();
const sequentialApprovalOrchestrator = new CEOOrchestrator({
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
      ["wi_first_command", [createCommandStep("cmd_first")]],
      ["wi_second_command", [createCommandStep("cmd_second")]]
    ])
  )
});
const sequentialApprovalResult = await sequentialApprovalOrchestrator.runPlan(sequentialApprovalPlan);
assert(sequentialApprovalResult.status === "awaiting_approval", "Sequential approval plan should pause on the first command.");
assert(
  sequentialApprovalResult.board.items.find((item) => item.workItem.id === "wi_second_command")?.status === "queued",
  "A second work item must remain queued while the first approval is pending."
);
assert(
  !sequentialApprovalResult.events.some(
    (event) => event.type === "work.assigned" && event.workItemId === "wi_second_command"
  ),
  "Sequential V1 dispatch must not start a second approval-producing work item."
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

function createRunnerFactory(
  scripts: Map<string, ModelStep[]>,
  observedContexts?: Map<string, AgentRunContext>,
  observedAssignments?: Map<string, string>
): AgentRunnerFactory {
  return ({ workItem, agent }) => {
    const harness = new AgentRunHarness({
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

    return {
      run: (context) => {
        observedContexts?.set(workItem.id, context);
        observedAssignments?.set(workItem.id, agent.id);
        return harness.run(context);
      },
      resumeAfterApproval: (context, previousEvents, decision) =>
        harness.resumeAfterApproval(context, previousEvents, decision)
    };
  };
}

function createMarkdownStep(toolCallId: string, title: string): ModelStep {
  return {
    type: "tool_call",
    summary: `Create Markdown artifact: ${title}`,
    request: {
      id: toolCallId,
      toolName: "document.write_markdown",
      arguments: {
        title,
        body: `Generated artifact for ${title}.`
      },
      reason: "The work item requires a written artifact."
    }
  };
}

function createCommandStep(toolCallId: string): ModelStep {
  return {
    type: "tool_call",
    summary: "Request command approval.",
    request: {
      id: toolCallId,
      toolName: "command.request",
      arguments: { command: "npm.cmd run verify" },
      reason: "Verification requires approval."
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
        id: "stage_ceo_intake",
        title: "CEO Intake",
        goal: "Receive the Boss request before employee dispatch.",
        workItems: [
          {
            id: "wi_ceo_intake",
            title: "Receive Boss request",
            goal: "Acknowledge and route the Boss request.",
            acceptanceCriteria: ["CEO intake completes before specialist work."],
            assignedRoleId: "ceo",
            inputSummary: "Boss wants a small delivery plan.",
            artifactRefs: []
          }
        ]
      },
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
        id: "stage_ceo_intake",
        title: "CEO Intake",
        goal: "Receive the verification request before dispatch.",
        workItems: [
          {
            id: "wi_ceo_intake_approval",
            title: "Route verification request",
            goal: "Acknowledge and route verification work.",
            acceptanceCriteria: ["CEO intake completes before Developer work."],
            assignedRoleId: "ceo",
            inputSummary: "Boss wants repository verification.",
            artifactRefs: []
          }
        ]
      },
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

function createMultiEmployeePlan(): TaskRunPlan {
  return {
    id: "task_multi_employee_routing",
    title: "Route work across same-role employees",
    goal: "Verify deterministic employee routing without silent role overwrite.",
    stages: [
      {
        id: "stage_multi_ceo",
        title: "CEO Intake",
        goal: "Receive the task before employee dispatch.",
        workItems: [
          {
            id: "wi_multi_ceo",
            title: "Route multi-employee work",
            goal: "Prepare the stable routing sequence.",
            acceptanceCriteria: ["CEO intake completes first."],
            assignedRoleId: "ceo",
            inputSummary: "Three developer work items need assignment.",
            artifactRefs: []
          }
        ]
      },
      {
        id: "stage_multi_developers",
        title: "Implementation",
        goal: "Route sequential work across active Developers.",
        workItems: [1, 2, 3].map((index) => ({
          id: `wi_multi_dev_${index}`,
          title: `Developer work ${index}`,
          goal: `Complete developer work item ${index}.`,
          acceptanceCriteria: ["The actual employee assignment is persisted."],
          assignedRoleId: "developer",
          inputSummary: "Use stable same-role routing.",
          artifactRefs: []
        }))
      }
    ]
  };
}

function createSequentialApprovalPlan(): TaskRunPlan {
  return {
    id: "task_sequential_approvals",
    title: "Serialize approval-producing work",
    goal: "Ensure V1 does not lose concurrent pending approvals.",
    stages: [
      {
        id: "stage_ceo_intake",
        title: "CEO Intake",
        goal: "Receive the task before dispatch.",
        workItems: [
          {
            id: "wi_ceo_sequential_intake",
            title: "Route approval work",
            goal: "Route the verification requests.",
            acceptanceCriteria: ["CEO intake completes first."],
            assignedRoleId: "ceo",
            inputSummary: "Two verification actions need approval.",
            artifactRefs: []
          }
        ]
      },
      {
        id: "stage_commands",
        title: "Commands",
        goal: "Request commands without losing pending approval state.",
        workItems: [
          {
            id: "wi_first_command",
            title: "First command",
            goal: "Request the first command.",
            acceptanceCriteria: ["First command pauses for approval."],
            assignedRoleId: "developer",
            inputSummary: "First verification command.",
            artifactRefs: []
          },
          {
            id: "wi_second_command",
            title: "Second command",
            goal: "Request the second command.",
            acceptanceCriteria: ["Second command waits until the first is resolved."],
            assignedRoleId: "developer",
            inputSummary: "Second verification command.",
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
