import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDesktopWorkspaceSnapshot, type DesktopWorkspaceSnapshot } from "./desktopWorkspace.js";

export interface DesktopTaskRunStartInput {
  dbDir: string;
  projectRoot: string;
  goal: string;
  runtimeRoot?: string;
  now?: () => string;
}

export interface DesktopTaskRunApprovalInput {
  dbDir: string;
  projectRoot: string;
  taskRunId?: string;
  approved: boolean;
  reason?: string;
  runtimeRoot?: string;
  now?: () => string;
}

interface RuntimeModules {
  AgentRunHarness: new (options: Record<string, unknown>) => AgentRunner;
  CEOOrchestrator: new (options: Record<string, unknown>) => {
    runPlan: (plan: RuntimeTaskRunPlan) => Promise<RuntimeTaskRunResult>;
    resumeAfterApproval: (
      plan: RuntimeTaskRunPlan,
      previousResult: RuntimeTaskRunResult,
      decision: { approved: boolean; decidedBy: "boss"; reason?: string }
    ) => Promise<RuntimeTaskRunResult>;
  };
  ScriptedModelAdapter: new (id: string, script: RuntimeModelStep[]) => Record<string, unknown>;
  resolveProviderBackedModelAdapter: (options: {
    providers: RuntimeModelProviderSetting[];
    preferredProviderId?: string;
    timeoutMs?: number;
  }) =>
    | {
        ok: true;
        provider: RuntimeModelProviderSetting;
        adapter: Record<string, unknown>;
      }
    | {
        ok: false;
        reason: string;
      };
  SQLiteTaskRunStore: new (options: { filename: string; now?: () => string }) => {
    saveTaskRunResult: (plan: RuntimeTaskRunPlan, result: RuntimeTaskRunResult) => void;
    loadTaskRunRecord: (taskRunId: string) => { plan: RuntimeTaskRunPlan; result: RuntimeTaskRunResult } | undefined;
    close: () => void;
  };
  createCEOPlanFromBossGoal: (
    request: Record<string, unknown>,
    options: Record<string, unknown>
  ) => {
    plan: RuntimeTaskRunPlan;
    validationIssues: Array<{ severity: "error" | "warning"; message: string }>;
  };
  createInMemoryTools: () => unknown[];
  hasBlockingPlanIssues: (issues: Array<{ severity: "error" | "warning" }>) => boolean;
}

interface AgentRunner {
  run: (context: Record<string, unknown>) => Promise<RuntimeTaskRunResult>;
  resumeAfterApproval?: (
    context: Record<string, unknown>,
    previousEvents: unknown[],
    decision: { approved: boolean; decidedBy: "boss"; reason?: string }
  ) => Promise<RuntimeTaskRunResult>;
}

interface RuntimeTaskRunPlan {
  id: string;
  title: string;
  goal: string;
  stages: Array<{
    id: string;
    title: string;
    goal: string;
    workItems: Array<{
      id: string;
      title: string;
      goal: string;
      assignedRoleId: string;
    }>;
  }>;
}

interface RuntimeTaskRunResult {
  taskRunId: string;
  status: string;
  events: unknown[];
}

type RuntimeModelStep =
  | {
      type: "tool_call";
      summary: string;
      request: {
        id: string;
        toolName: string;
        arguments: Record<string, unknown>;
        reason: string;
      };
    }
  | {
      type: "final";
      content: string;
    };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let runtimeModulesPromise: Promise<RuntimeModules> | undefined;

export async function startDesktopTaskRun(input: DesktopTaskRunStartInput): Promise<DesktopWorkspaceSnapshot> {
  const goal = input.goal.trim();
  if (!goal) {
    throw new Error("Boss command is required.");
  }

  const snapshot = createDesktopWorkspaceSnapshot(input);
  const runtime = await loadRuntimeModules(input.runtimeRoot);
  const planningResult = runtime.createCEOPlanFromBossGoal(
    {
      id: `task_${Date.now().toString(36)}_${safeId(goal).slice(0, 28)}`,
      title: deriveTitle(goal),
      goal
    },
    {
      availableRoleIds: snapshot.company.employeeRoleIds
    }
  );

  if (runtime.hasBlockingPlanIssues(planningResult.validationIssues)) {
    throw new Error(
      `CEO plan validation failed: ${planningResult.validationIssues
        .filter((issue) => issue.severity === "error")
        .map((issue) => issue.message)
        .join("; ")}`
    );
  }

  const orchestrator = createOrchestrator(runtime, snapshot, goal, input.now);
  const result = await orchestrator.runPlan(planningResult.plan);
  const store = new runtime.SQLiteTaskRunStore({ filename: snapshot.taskRunDbPath, now: input.now });

  try {
    store.saveTaskRunResult(planningResult.plan, result);
  } finally {
    store.close();
  }

  return createDesktopWorkspaceSnapshot(input);
}

export async function resolveDesktopTaskApproval(input: DesktopTaskRunApprovalInput): Promise<DesktopWorkspaceSnapshot> {
  const snapshot = createDesktopWorkspaceSnapshot(input);
  const taskRunId = input.taskRunId ?? snapshot.activeTaskRun?.id;

  if (!taskRunId) {
    throw new Error("No task run is available for approval resolution.");
  }

  const runtime = await loadRuntimeModules(input.runtimeRoot);
  const store = new runtime.SQLiteTaskRunStore({ filename: snapshot.taskRunDbPath, now: input.now });

  try {
    const record = store.loadTaskRunRecord(taskRunId);
    if (!record) {
      throw new Error(`Task run not found: ${taskRunId}`);
    }

    const orchestrator = createOrchestrator(runtime, snapshot, record.plan.goal, input.now);
    const result = await orchestrator.resumeAfterApproval(record.plan, record.result, {
      approved: input.approved,
      decidedBy: "boss",
      reason: input.reason ?? (input.approved ? "Approved from desktop UI." : "Rejected from desktop UI.")
    });
    store.saveTaskRunResult(record.plan, result);
  } finally {
    store.close();
  }

  return createDesktopWorkspaceSnapshot(input);
}

function createOrchestrator(
  runtime: RuntimeModules,
  snapshot: DesktopWorkspaceSnapshot,
  commandText: string,
  now?: () => string
) {
  const activeEmployees = snapshot.employeeProfiles.filter((employee) => employee.status === "active");
  const liveModel = createDesktopLiveModel(runtime, snapshot);

  return new runtime.CEOOrchestrator({
    agents: activeEmployees,
    approvalMode: snapshot.runtimeSettings.defaultApprovalMode,
    budget: {
      maxModelTurns: snapshot.runtimeSettings.maxModelTurns,
      maxToolCalls: snapshot.runtimeSettings.maxToolCalls,
      maxRuntimeMs: snapshot.runtimeSettings.maxRuntimeMs
    },
    maxConcurrentWorkItems: snapshot.runtimeSettings.maxConcurrentWorkItems,
    now,
    runnerFactory: ({ workItem }: { workItem: { id: string; title: string; assignedRoleId: string } }) =>
      new runtime.AgentRunHarness({
        model:
          liveModel ??
          new runtime.ScriptedModelAdapter(
            `desktop-script-${workItem.id}`,
            createScriptForWorkItem(workItem.assignedRoleId, workItem.title, commandText)
          ),
        tools: runtime.createInMemoryTools(),
        now
      })
  });
}

function createDesktopLiveModel(
  runtime: RuntimeModules,
  snapshot: DesktopWorkspaceSnapshot
): Record<string, unknown> | undefined {
  if (!isTruthyEnv(process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER)) {
    return undefined;
  }

  const resolution = runtime.resolveProviderBackedModelAdapter({
    providers: snapshot.modelProviders,
    preferredProviderId: emptyToUndefined(process.env.BOSS_DESKTOP_MODEL_PROVIDER_ID),
    timeoutMs: parsePositiveInteger(process.env.BOSS_DESKTOP_LIVE_PROVIDER_TIMEOUT_MS, 30_000)
  });

  if (!resolution.ok) {
    throw new Error(`Desktop live provider is enabled, but no model provider can run. ${resolution.reason}`);
  }

  return resolution.adapter;
}

function createScriptForWorkItem(roleId: string, workItemTitle: string, commandText: string): RuntimeModelStep[] {
  if (roleId === "developer") {
    const toolCallId = `cmd_${safeId(workItemTitle).slice(0, 32) || "desktop"}`;

    return [
      {
        type: "tool_call",
        summary: "Developer requests permission-controlled command handling.",
        request: {
          id: toolCallId,
          toolName: "command.request",
          arguments: {
            toolCallId,
            command: suggestedCommand(commandText)
          },
          reason: "The Boss command requires the permission system before command execution can be recorded."
        }
      },
      {
        type: "final",
        content: "Developer recorded the approved command request without executing a real shell command."
      }
    ];
  }

  if (roleId === "qa_delivery") {
    return [
      {
        type: "final",
        content: "QA & Delivery reviewed the task state and prepared the delivery summary."
      }
    ];
  }

  if (roleId === "hr") {
    return [
      {
        type: "final",
        content: "HR prepared an auditable role or capability proposal without activating a new employee."
      }
    ];
  }

  return [
    {
      type: "final",
      content: "Product Manager clarified requirements, acceptance criteria, and execution risks."
    }
  ];
}

async function loadRuntimeModules(runtimeRoot?: string): Promise<RuntimeModules> {
  if (!runtimeModulesPromise) {
    runtimeModulesPromise = importRuntimeModules(runtimeRoot ?? path.join(__dirname, "..", "dist-desktop-runtime"));
  }

  return runtimeModulesPromise;
}

async function importRuntimeModules(runtimeRoot: string): Promise<RuntimeModules> {
  const requiredEntry = path.join(runtimeRoot, "orchestrator", "ceoOrchestrator.js");
  if (!existsSync(requiredEntry)) {
    throw new Error(`Desktop runtime build is missing. Run npm.cmd run build:desktop-runtime. Missing: ${requiredEntry}`);
  }

  const [orchestrator, planner, harness, fakeModel, tools, persistence, modelProviders] = await Promise.all([
    import(pathToFileURL(path.join(runtimeRoot, "orchestrator", "ceoOrchestrator.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "orchestrator", "ceoPlanner.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "runtime", "agentRunHarness.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "runtime", "fakeModelAdapter.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "runtime", "inMemoryTools.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "persistence", "sqliteTaskRunStore.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "model-providers", "providerRuntime.js")).href)
  ]);

  return {
    AgentRunHarness: harness.AgentRunHarness,
    CEOOrchestrator: orchestrator.CEOOrchestrator,
    ScriptedModelAdapter: fakeModel.ScriptedModelAdapter,
    resolveProviderBackedModelAdapter: modelProviders.resolveProviderBackedModelAdapter,
    SQLiteTaskRunStore: persistence.SQLiteTaskRunStore,
    createCEOPlanFromBossGoal: planner.createCEOPlanFromBossGoal,
    createInMemoryTools: tools.createInMemoryTools,
    hasBlockingPlanIssues: planner.hasBlockingPlanIssues
  };
}

interface RuntimeModelProviderSetting {
  providerId: string;
  displayName: string;
  enabled: boolean;
  baseUrl?: string;
  defaultModel?: string;
  apiKeyEnvName?: string;
  apiKeyRef?: string;
}

function suggestedCommand(commandText: string): string {
  const normalized = commandText.trim();
  if (/npm\.cmd\s+run\s+\w+/i.test(normalized)) {
    return normalized;
  }

  return "npm.cmd run verify";
}

function deriveTitle(goal: string): string {
  const normalized = goal.replace(/\s+/g, " ").trim();
  if (normalized.length <= 72) {
    return normalized;
  }

  return `${normalized.slice(0, 69).trim()}...`;
}

function isTruthyEnv(value: string | undefined): boolean {
  return value ? ["1", "true", "yes", "on"].includes(value.trim().toLowerCase()) : false;
}

function emptyToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parsePositiveInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error("BOSS_DESKTOP_LIVE_PROVIDER_TIMEOUT_MS must be a positive integer.");
  }

  return parsed;
}

function safeId(value: string): string {
  return (
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "task"
  );
}
