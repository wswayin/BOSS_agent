import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import { CEOOrchestrator } from "../src/orchestrator/ceoOrchestrator.ts";
import type { AgentRunnerFactory, TaskRunPlan } from "../src/orchestrator/events.ts";
import { SQLiteTaskRunStore } from "../src/persistence/sqliteTaskRunStore.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { ModelStep } from "../src/runtime/events.ts";
import { ScriptedModelAdapter } from "../src/runtime/fakeModelAdapter.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};
const dbDir = await mkdtemp(join(tmpdir(), "boss-agent-sqlite-"));
const dbPath = join(dbDir, "task-runs.sqlite");

try {
  const plan = createPersistencePlan();
  const ceoAgent = createSystemAgent("ceo");
  const developerAgent = createSystemAgent("developer");
  const script: ModelStep[] = [
    {
      type: "tool_call",
      summary: "Developer requests command execution.",
      request: {
        id: "persist_cmd_1",
        toolName: "command.request",
        arguments: {
          command: "npm.cmd run verify"
        },
        reason: "Verification is needed after restart."
      }
    },
    {
      type: "final",
      content: "Persisted task resumed after approval."
    }
  ];

  const firstOrchestrator = createOrchestrator([ceoAgent, developerAgent], script);
  const pausedResult = await firstOrchestrator.runPlan(plan);
  assert(pausedResult.status === "awaiting_approval", "Initial run should pause for approval.");

  const firstStore = new SQLiteTaskRunStore({ filename: dbPath });
  firstStore.saveTaskRunResult(plan, pausedResult);
  firstStore.close();

  const secondStore = new SQLiteTaskRunStore({ filename: dbPath });
  const loadedPaused = secondStore.loadTaskRunRecord(plan.id);
  assert(loadedPaused, "Paused task run should load from SQLite.");
  assert(loadedPaused.result.status === "awaiting_approval", "Loaded task run should still be awaiting approval.");
  assert(loadedPaused.result.pendingApproval?.toolCall.toolName === "command.request", "Loaded pending approval should be command.request.");
  assert(loadedPaused.eventCount === pausedResult.events.length, "Persisted event count should match paused result.");

  const secondOrchestrator = createOrchestrator([ceoAgent, developerAgent], script);
  const resumedResult = await secondOrchestrator.resumeAfterApproval(loadedPaused.plan, loadedPaused.result, {
    approved: true,
    decidedBy: "boss",
    reason: "Approved after SQLite reload."
  });
  assert(resumedResult.status === "completed", "Reloaded task should complete after approval.");

  secondStore.saveTaskRunResult(plan, resumedResult);
  secondStore.close();

  const finalStore = new SQLiteTaskRunStore({ filename: dbPath });
  const loadedFinal = finalStore.loadTaskRunRecord(plan.id);
  assert(loadedFinal, "Final task run should load from SQLite.");
  assert(loadedFinal.result.status === "completed", "Final loaded task run should be completed.");
  assert(loadedFinal.result.events.some((event) => event.type === "task_run.resumed"), "Final loaded events should include task_run.resumed.");
  assert(loadedFinal.agentRunCount === resumedResult.agentRunResults.length, "Agent run result count should round-trip.");
  assert(finalStore.listTaskRunIds().includes(plan.id), "Task run id should appear in listTaskRunIds().");
  finalStore.close();

  console.log("SQLite persistence smoke passed.");
} finally {
  await rm(dbDir, { recursive: true, force: true });
}

function createOrchestrator(agents: EmployeeAgentProfile[], script: ModelStep[]): CEOOrchestrator {
  return new CEOOrchestrator({
    agents,
    approvalMode: "auto",
    budget: {
      maxModelTurns: 4,
      maxToolCalls: 3,
      maxRuntimeMs: 10_000
    },
    maxConcurrentWorkItems: 1,
    runnerFactory: createRunnerFactory(script)
  });
}

function createRunnerFactory(script: ModelStep[]): AgentRunnerFactory {
  return ({ agent }) =>
    new AgentRunHarness({
      model: new ScriptedModelAdapter(
        "fake-persistence-model",
        agent.roleTemplateId === "ceo" ? [{ type: "final", content: "CEO intake completed." }] : script
      ),
      tools: createInMemoryTools()
    });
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

function createPersistencePlan(): TaskRunPlan {
  return {
    id: "task_persistence_resume",
    title: "Persist and resume approval",
    goal: "Prove a paused task can be saved to SQLite, loaded, approved, resumed, and saved again.",
    stages: [
      {
        id: "stage_ceo_intake",
        title: "CEO Intake",
        goal: "Receive the persistence request before dispatch.",
        workItems: [
          {
            id: "wi_ceo_intake",
            title: "Route persistence request",
            goal: "Acknowledge the request before Developer work.",
            acceptanceCriteria: ["CEO intake completes before command approval work."],
            assignedRoleId: "ceo",
            inputSummary: "Boss wants approval persistence verified.",
            artifactRefs: []
          }
        ]
      },
      {
        id: "stage_persist",
        title: "Persist",
        goal: "Request approval and persist the pause.",
        workItems: [
          {
            id: "wi_persist_command",
            title: "Request verify command",
            goal: "Ask for command approval and resume after reload.",
            acceptanceCriteria: ["Pause is persisted.", "Resume completes after reload."],
            assignedRoleId: "developer",
            inputSummary: "Need to persist and resume an approval request.",
            artifactRefs: []
          }
        ]
      }
    ]
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
