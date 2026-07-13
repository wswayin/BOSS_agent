import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import { CEOOrchestrator } from "../src/orchestrator/ceoOrchestrator.ts";
import type { AgentRunnerFactory, TaskRunPlan } from "../src/orchestrator/events.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { AgentRunContext, ModelStep } from "../src/runtime/events.ts";
import { ScriptedModelAdapter } from "../src/runtime/fakeModelAdapter.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};
const ceoAgent = createSystemAgent("ceo");
const developerAgent = createSystemAgent("developer");

const approveScript: ModelStep[] = [
  createCommandStep("cmd_tool_approve"),
  {
    type: "final",
    content: "Verification command request was approved and recorded."
  }
];

const initialHarness = createHarness(approveScript);
const initialRun = await initialHarness.run(createContext("run_agent_resume", "auto"));
assert(initialRun.status === "awaiting_approval", "Initial AgentRun should pause for approval.");

const resumedHarness = createHarness(approveScript);
const resumedRun = await resumedHarness.resumeAfterApproval(
  createContext("run_agent_resume", "auto"),
  initialRun.events,
  {
    approved: true,
    decidedBy: "boss",
    reason: "Approved smoke verification command request."
  }
);
assert(resumedRun.status === "completed", "Approved AgentRun should complete after resume.");
assert(
  resumedRun.events.some((event) => event.type === "approval.resolved" && event.approved),
  "Approved AgentRun should record approval.resolved."
);
assert(
  resumedRun.events.some((event) => event.type === "tool.completed"),
  "Approved AgentRun should execute the pending tool after approval."
);

const rejectRun = await createHarness(approveScript).run(createContext("run_agent_reject", "auto"));
const rejected = await createHarness(approveScript).resumeAfterApproval(
  createContext("run_agent_reject", "auto"),
  rejectRun.events,
  {
    approved: false,
    decidedBy: "boss",
    reason: "Rejected command request in smoke test."
  }
);
assert(rejected.status === "failed", "Rejected AgentRun should fail.");
assert(
  rejected.events.some((event) => event.type === "agent_run.failed" && event.errorKind === "policy_denied"),
  "Rejected AgentRun should fail with policy_denied."
);

const staleApprovalRun = await createHarness(approveScript).run(createContext("run_agent_stale_approval", "auto"));
assert(staleApprovalRun.status === "awaiting_approval", "Policy recheck smoke should first pause for approval.");
const revokedContext = createContext("run_agent_stale_approval", "auto");
revokedContext.agent = {
  ...revokedContext.agent,
  capabilities: {
    ...revokedContext.agent.capabilities,
    tools: revokedContext.agent.capabilities.tools.filter((toolName) => toolName !== "command.request")
  }
};
const staleApprovalResult = await createHarness(approveScript).resumeAfterApproval(
  revokedContext,
  staleApprovalRun.events,
  {
    approved: true,
    decidedBy: "boss",
    reason: "Approval was granted after the capability was revoked."
  }
);
assert(staleApprovalResult.status === "failed", "A stale approval should fail after policy changes.");
assert(
  staleApprovalResult.events.some(
    (event) => event.type === "agent_run.failed" && event.errorKind === "policy_denied"
  ),
  "Approval resume should re-evaluate current capabilities and policy."
);
assert(
  !staleApprovalResult.events.some((event) => event.type === "tool.completed"),
  "A tool must not run when approval is no longer valid."
);

const orchestratorPlan = createApprovalResumePlan();
const orchestrator = new CEOOrchestrator({
  agents: [ceoAgent, developerAgent],
  approvalMode: "auto",
  budget: {
    maxModelTurns: 4,
    maxToolCalls: 3,
    maxRuntimeMs: 10_000
  },
  maxConcurrentWorkItems: 1,
  runnerFactory: createRunnerFactory(approveScript)
});

const pausedTask = await orchestrator.runPlan(orchestratorPlan);
assert(pausedTask.status === "awaiting_approval", "Orchestrator should pause before resume.");

const resumedTask = await orchestrator.resumeAfterApproval(orchestratorPlan, pausedTask, {
  approved: true,
  decidedBy: "boss",
  reason: "Boss approved orchestrator smoke command request."
});
assert(resumedTask.status === "completed", "Orchestrator should complete after approval resume.");
assert(
  resumedTask.events.some((event) => event.type === "task_run.resumed"),
  "Orchestrator resume should emit task_run.resumed."
);
assert(
  resumedTask.events.some((event) => event.type === "work.approval_resolved" && event.approved),
  "Orchestrator resume should emit work.approval_resolved."
);

console.log("Approval resume smoke passed.");

function createHarness(script: ModelStep[]): AgentRunHarness {
  return new AgentRunHarness({
    model: new ScriptedModelAdapter("fake-resume-model", script),
    tools: createInMemoryTools()
  });
}

function createContext(runId: string, approvalMode: "auto" | "audit"): AgentRunContext {
  return {
    runId,
    agent: developerAgent,
    approvalMode,
    budget: {
      maxModelTurns: 4,
      maxToolCalls: 3,
      maxRuntimeMs: 10_000
    },
    contextSummary: "Smoke test context for approval resume.",
    artifactRefs: [],
    workItem: {
      id: `work_${runId}`,
      title: "Request command approval",
      goal: "Pause for approval, then resume.",
      acceptanceCriteria: ["Approval is recorded.", "The run continues after approval."],
      assignedRoleId: "developer",
      inputSummary: "Need to request command execution.",
      artifactRefs: []
    }
  };
}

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

function createRunnerFactory(script: ModelStep[]): AgentRunnerFactory {
  return ({ workItem }) =>
    createHarness(
      workItem.assignedRoleId === "ceo"
        ? [
            {
              type: "final",
              content: "CEO accepted the task and delegated verification."
            }
          ]
        : script
    );
}

function createCommandStep(toolCallId: string): ModelStep {
  return {
    type: "tool_call",
    summary: "Developer requests command execution.",
    request: {
      id: toolCallId,
      toolName: "command.request",
      arguments: {
        command: "npm.cmd run verify"
      },
      reason: "Verification command is needed for this work item."
    }
  };
}

function createApprovalResumePlan(): TaskRunPlan {
  return {
    id: "task_resume_approval",
    title: "Resume after command approval",
    goal: "Exercise task-level approval resume.",
    stages: [
      {
        id: "stage_ceo_intake",
        title: "CEO Intake",
        goal: "Accept and route the Boss request before employee dispatch.",
        workItems: [
          {
            id: "wi_ceo_intake",
            title: "Accept verification request",
            goal: "Confirm the task and delegate verification.",
            acceptanceCriteria: ["CEO responds before Developer execution."],
            assignedRoleId: "ceo",
            inputSummary: "Boss requested repository verification.",
            artifactRefs: []
          }
        ]
      },
      {
        id: "stage_resume",
        title: "Resume",
        goal: "Request and approve one high-risk tool.",
        workItems: [
          {
            id: "wi_resume_command",
            title: "Request verify command",
            goal: "Ask for command approval and resume.",
            acceptanceCriteria: ["Approval is required.", "Task completes after approval."],
            assignedRoleId: "developer",
            inputSummary: "Need to verify after Boss approval.",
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
