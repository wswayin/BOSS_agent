import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDesktopWorkspaceSnapshot, type DesktopWorkspaceSnapshot } from "./desktopWorkspace.js";

export interface DesktopTaskRunStartInput {
  dbDir: string;
  projectRoot: string;
  goal: string;
  liveProviderExecutionSessionEnabled?: boolean;
  runtimeRoot?: string;
  now?: () => string;
}

export interface DesktopTaskRunApprovalInput {
  dbDir: string;
  projectRoot: string;
  taskRunId?: string;
  approved: boolean;
  reason?: string;
  liveProviderExecutionSessionEnabled?: boolean;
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
  createCEOPlanFromBossGoalWithModel: (
    request: Record<string, unknown>,
    options: Record<string, unknown>
  ) => Promise<RuntimePlanningResult>;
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

interface RuntimeEmployeeProfile {
  id: string;
  roleTemplateId: string;
  displayName: string;
  status: string;
  modelProviderId?: string;
  modelName?: string;
}

interface RuntimePlanningResult {
  plan: RuntimeTaskRunPlan;
  validationIssues: Array<{ severity: "error" | "warning"; message: string }>;
  draftSource?: "model" | "deterministic_fallback";
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let runtimeModulesPromise: Promise<RuntimeModules> | undefined;

export async function startDesktopTaskRun(input: DesktopTaskRunStartInput): Promise<DesktopWorkspaceSnapshot> {
  const goal = input.goal.trim();
  if (!goal) {
    throw new Error("Boss command is required.");
  }

  const snapshot = createDesktopWorkspaceSnapshot(input);
  const runtime = await loadRuntimeModules(input.runtimeRoot);
  const planningModel = createRequiredDesktopPlanningModel(runtime, snapshot);
  const planningResult = await createDesktopPlanningResult(runtime, snapshot, goal, planningModel, input.now).catch((error: unknown) => {
    throw new Error(`CEO 模型规划失败：${errorMessage(error)}`);
  });

  if (runtime.hasBlockingPlanIssues(planningResult.validationIssues)) {
    throw new Error(
      `CEO plan validation failed: ${planningResult.validationIssues
        .filter((issue) => issue.severity === "error")
        .map((issue) => issue.message)
        .join("; ")}`
    );
  }

  const orchestrator = createOrchestrator(runtime, snapshot, input.now);
  const result = await orchestrator.runPlan(planningResult.plan).catch((error: unknown) => {
    throw new Error(`员工模型执行失败：${errorMessage(error)}`);
  });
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

    const orchestrator = createOrchestrator(runtime, snapshot, input.now);
    const result = await orchestrator
      .resumeAfterApproval(record.plan, record.result, {
        approved: input.approved,
        decidedBy: "boss",
        reason: input.reason ?? (input.approved ? "Approved from desktop UI." : "Rejected from desktop UI.")
      })
      .catch((error: unknown) => {
        throw new Error(`审批恢复后的模型执行失败：${errorMessage(error)}`);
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
  now?: () => string
) {
  const activeEmployees = snapshot.employeeProfiles.filter((employee) => employee.status === "active");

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
    runnerFactory: ({
      agent,
      workItem
    }: {
      agent: RuntimeEmployeeProfile;
      workItem: { id: string; title: string; assignedRoleId: string };
    }) =>
      new runtime.AgentRunHarness({
        model: createRequiredDesktopEmployeeLiveModel(runtime, snapshot, agent),
        tools: runtime.createInMemoryTools(),
        now
      })
  });
}

async function createDesktopPlanningResult(
  runtime: RuntimeModules,
  snapshot: DesktopWorkspaceSnapshot,
  goal: string,
  liveModel: Record<string, unknown>,
  now?: () => string
): Promise<RuntimePlanningResult> {
  const request = {
    id: `task_${Date.now().toString(36)}_${safeId(goal).slice(0, 28)}`,
    title: deriveTitle(goal),
    goal
  };
  const options = {
    availableRoleIds: [snapshot.company.ceoRoleId, ...snapshot.company.employeeRoleIds]
  };

  return runtime.createCEOPlanFromBossGoalWithModel(request, {
    ...options,
    model: liveModel,
    allowDeterministicFallback: false,
    now
  });
}

function createRequiredDesktopPlanningModel(
  runtime: RuntimeModules,
  snapshot: DesktopWorkspaceSnapshot
): Record<string, unknown> {
  if (!snapshot.liveProviderExecutionEnabled) {
    throw new Error(
      "模型执行未启用：请先配置可运行的模型服务并启用本次会话执行。Model execution is not enabled."
    );
  }

  const resolution = runtime.resolveProviderBackedModelAdapter({
    providers: snapshot.modelProviders,
    preferredProviderId: snapshot.liveProviderExecutionStatus.preferredProviderId,
    timeoutMs: snapshot.liveProviderExecutionStatus.timeoutMs
  });

  if (!resolution.ok) {
    throw new Error(`模型服务不可运行：${resolution.reason}`);
  }

  return resolution.adapter;
}

function createRequiredDesktopEmployeeLiveModel(
  runtime: RuntimeModules,
  snapshot: DesktopWorkspaceSnapshot,
  employee: RuntimeEmployeeProfile
): Record<string, unknown> {
  if (!snapshot.liveProviderExecutionEnabled) {
    throw new Error(
      `模型执行未启用：员工 ${employee.displayName} 无法运行模型。请先配置可运行的模型服务。Model execution is not enabled.`
    );
  }

  const preferredProviderId = normalizedOptional(employee.modelProviderId) ?? snapshot.liveProviderExecutionStatus.preferredProviderId;
  const providers = applyEmployeeModelPreference(snapshot.modelProviders, preferredProviderId, employee.modelName);
  const resolution = runtime.resolveProviderBackedModelAdapter({
    providers,
    preferredProviderId,
    timeoutMs: snapshot.liveProviderExecutionStatus.timeoutMs
  });

  if (!resolution.ok) {
    throw new Error(
      `员工模型不可运行：${employee.displayName} 的模型配置无法使用。${resolution.reason}`
    );
  }

  return resolution.adapter;
}

function applyEmployeeModelPreference(
  providers: RuntimeModelProviderSetting[],
  preferredProviderId: string | undefined,
  modelName: string | undefined
): RuntimeModelProviderSetting[] {
  const normalizedModelName = normalizedOptional(modelName);
  if (!preferredProviderId || !normalizedModelName) {
    return providers;
  }

  return providers.map((provider) =>
    provider.providerId === preferredProviderId ? { ...provider, defaultModel: normalizedModelName } : provider
  );
}

async function loadRuntimeModules(runtimeRoot?: string): Promise<RuntimeModules> {
  if (!runtimeModulesPromise) {
    runtimeModulesPromise = importRuntimeModules(runtimeRoot ?? defaultRuntimeRoot());
  }

  return runtimeModulesPromise;
}

function defaultRuntimeRoot(): string {
  const bundledRoot = path.join(__dirname, "..", "dist-desktop-runtime");
  const unpackedRoot = bundledRoot.replace(`${path.sep}app.asar${path.sep}`, `${path.sep}app.asar.unpacked${path.sep}`);

  return unpackedRoot !== bundledRoot && existsSync(unpackedRoot) ? unpackedRoot : bundledRoot;
}

async function importRuntimeModules(runtimeRoot: string): Promise<RuntimeModules> {
  const requiredEntry = path.join(runtimeRoot, "orchestrator", "ceoOrchestrator.js");
  if (!existsSync(requiredEntry)) {
    throw new Error(`Desktop runtime build is missing. Run npm.cmd run build:desktop-runtime. Missing: ${requiredEntry}`);
  }

  const [orchestrator, planner, harness, tools, persistence, modelProviders] = await Promise.all([
    import(pathToFileURL(path.join(runtimeRoot, "orchestrator", "ceoOrchestrator.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "orchestrator", "ceoPlanner.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "runtime", "agentRunHarness.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "runtime", "inMemoryTools.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "persistence", "sqliteTaskRunStore.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "model-providers", "providerRuntime.js")).href)
  ]);

  return {
    AgentRunHarness: harness.AgentRunHarness,
    CEOOrchestrator: orchestrator.CEOOrchestrator,
    resolveProviderBackedModelAdapter: modelProviders.resolveProviderBackedModelAdapter,
    SQLiteTaskRunStore: persistence.SQLiteTaskRunStore,
    createCEOPlanFromBossGoalWithModel: planner.createCEOPlanFromBossGoalWithModel,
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

function deriveTitle(goal: string): string {
  const normalized = goal.replace(/\s+/g, " ").trim();
  if (normalized.length <= 72) {
    return normalized;
  }

  return `${normalized.slice(0, 69).trim()}...`;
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

function normalizedOptional(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
