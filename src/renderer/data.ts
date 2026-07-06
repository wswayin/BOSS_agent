export type Locale = "en" | "zh";
export type AgentStatus = "active" | "waiting" | "approval" | "disabled";
export type StageState = "completed" | "running" | "awaiting_approval" | "queued" | "failed";
export type EventTone = "neutral" | "success" | "warning" | "danger";

export interface LocalizedText {
  en: string;
  zh: string;
}

export interface AgentNode {
  id: string;
  name: string;
  role: string;
  status: AgentStatus;
  summary: string;
  capabilities: string[];
  createdBy: "system" | "hr" | "boss";
  modelProviderId?: string;
  modelName?: string;
}

export interface PlanItem {
  id: string;
  title: string;
  owner: string;
  status: StageState;
  acceptance: string[];
  output: string;
}

export interface PlanStage {
  id: string;
  title: string;
  goal: string;
  state: StageState;
  items: PlanItem[];
}

export interface ApprovalItem {
  id: string;
  title: string;
  owner: string;
  risk: "medium" | "high";
  request: string;
  taskRunId?: string;
}

export interface ArtifactItem {
  id: string;
  title: string;
  kind: string;
  owner: string;
  state: "ready" | "draft" | "review";
}

export interface RuntimeEvent {
  id: string;
  time: string;
  label: string;
  detail: LocalizedText;
  tone: EventTone;
}

export interface WorkspaceSnapshot {
  registryDbPath: string;
  taskRunDbPath: string;
  company: {
    structure: string;
    bossRoleId: string;
    ceoRoleId: string;
    employeeRoleIds: string[];
  };
  roleTemplates: Array<{
    id: string;
    displayName: string;
    category: string;
    mission: string;
    defaultCapabilities: {
      tools: string[];
      mcpServers: string[];
      skills: string[];
      plugins: string[];
    };
  }>;
  employeeProfiles: Array<{
    id: string;
    roleTemplateId: string;
    displayName: string;
    status: "draft" | "active" | "disabled";
    createdBy: "system" | "hr" | "boss";
    modelProviderId?: string;
    modelName?: string;
  }>;
  runtimeSettings: {
    defaultApprovalMode: "auto" | "audit";
    maxConcurrentWorkItems: number;
    maxModelTurns: number;
    maxToolCalls: number;
    maxRuntimeMs: number;
  };
  modelProviders: Array<{
    providerId: string;
    displayName: string;
    enabled: boolean;
    baseUrl?: string;
    defaultModel?: string;
    apiKeyEnvName?: string;
    apiKeyRef?: string;
    adapterKind?: "openai_compatible" | "claude_messages";
    credentialSource?: "env" | "wincred";
    credentialName?: string;
    credentialEnvName?: string;
    credentialTargetName?: string;
    credentialAvailable?: boolean;
  }>;
  liveProviderExecutionEnabled?: boolean;
  liveProviderExecutionStatus?: {
    enabled: boolean;
    source: "environment" | "session" | "off";
    environmentEnabled: boolean;
    sessionEnabled: boolean;
    envFlagName: string;
    modelProviderEnvName: string;
    timeoutEnvName: string;
    preferredProviderId?: string;
    timeoutMs: number;
    enabledProviderCount: number;
    readyProviderCount: number;
    selectedProviderId?: string;
    selectedProviderReady: boolean;
    blockingReason?: string;
  };
  taskRuns: Array<{
    id: string;
    title: string;
    status: string;
    pendingApproval: boolean;
    artifactCount: number;
    eventCount: number;
    updatedAt: string;
  }>;
  activeTaskRun?: {
    id: string;
    title: string;
    goal: string;
    status: string;
    stages: Array<{
      id: string;
      title: string;
      goal: string;
      workItems: Array<{
        id: string;
        title: string;
        goal: string;
        assignedRoleId: string;
        status: string;
        acceptanceCriteria: string[];
        output?: string;
        error?: string;
        artifactRefs: Array<{
          id: string;
          kind: string;
          path?: string;
          title: string;
          hash?: string;
        }>;
      }>;
    }>;
    pendingApproval?: {
      stageId: string;
      workItemId: string;
      agentId: string;
      runId: string;
      toolCall: {
        id: string;
        toolName: string;
        arguments: Record<string, unknown>;
        reason: string;
      };
    };
    artifactRefs: Array<{
      id: string;
      kind: string;
      path?: string;
      title: string;
      hash?: string;
    }>;
    events: Array<{
      type: string;
      timestamp: string;
      [key: string]: unknown;
    }>;
    updatedAt: string;
  };
}

export const copy = {
  en: {
    brandSubtitle: "Desktop command center",
    organization: "Employee Area",
    command: "Command",
    bossTaskIntake: "Boss task intake",
    run: "Run",
    taskPlan: "Task Plan",
    timeline: "Timeline",
    approvals: "Approvals",
    artifacts: "Artifacts",
    provider: "Provider",
    pending: "pending",
    tracked: "tracked",
    customUrl: "custom URL",
    noPendingApprovals: "No pending approvals",
    runtimeEvents: "Runtime Events",
    mode: "Mode",
    transport: "Transport",
    audit: "Audit",
    fetchJson: "Fetch JSON",
    database: "Database",
    activeEmployees: "Employees",
    taskRuns: "Task runs",
    providerSummary: "OpenAI-compatible gateway",
    providerDetail: "Credentials resolve from env vars or preserved Windows Credential Manager references. Live smoke remains opt-in.",
    defaultCommand: "Build the Electron shell and keep approvals auditable.",
    status: {
      completed: "Completed",
      running: "Running",
      awaiting_approval: "Awaiting approval",
      queued: "Queued",
      failed: "Failed"
    },
    tone: {
      neutral: "Event",
      success: "Success",
      warning: "Approval",
      danger: "Rejected"
    },
    eventLabels: {
      "provider.smoke.skipped": "provider.smoke.skipped",
      "provider.config.updated": "provider.config.updated",
      "provider.live_execution.updated": "provider.live_execution.updated",
      "employee.created": "employee.created",
      "employee.model.updated": "employee.model.updated",
      "plan.created": "plan.created",
      "approval.requested": "approval.requested",
      "approval.resolved": "approval.resolved",
      "approval.rejected": "approval.rejected",
      "boss.command.received": "boss.command.received",
      "desktop.persistence.loaded": "desktop.persistence.loaded",
      "desktop.persistence.failed": "desktop.persistence.failed",
      "ceo.plan_created": "ceo.plan_created",
      "task_run.started": "task_run.started",
      "task_run.paused": "task_run.paused",
      "task_run.completed": "task_run.completed",
      "task_run.failed": "task_run.failed",
      "stage.started": "stage.started",
      "stage.completed": "stage.completed",
      "work.assigned": "work.assigned",
      "work.awaiting_approval": "work.awaiting_approval",
      "work.approval_resolved": "work.approval_resolved",
      "work.completed": "work.completed",
      "work.failed": "work.failed"
    },
    artifactState: {
      ready: "ready",
      draft: "draft",
      review: "review"
    },
    risk: {
      high: "high",
      medium: "medium"
    }
  },
  zh: {
    brandSubtitle: "桌面指挥中心",
    organization: "员工区",
    command: "指令",
    bossTaskIntake: "Boss 任务入口",
    run: "运行",
    taskPlan: "任务计划",
    timeline: "时间线",
    approvals: "审批",
    artifacts: "交付物",
    provider: "模型服务",
    pending: "待处理",
    tracked: "已跟踪",
    customUrl: "自定义 URL",
    noPendingApprovals: "暂无待审批项",
    runtimeEvents: "运行事件",
    mode: "模式",
    transport: "传输",
    audit: "审计",
    fetchJson: "Fetch JSON",
    database: "数据库",
    activeEmployees: "员工",
    taskRuns: "任务运行",
    providerSummary: "OpenAI 兼容网关",
    providerDetail: "凭据可从环境变量或已保留的 Windows Credential Manager 引用读取。真实 provider smoke 仍需显式启用。",
    defaultCommand: "构建 Electron 桌面壳，并保持审批流程可审计。",
    status: {
      completed: "已完成",
      running: "运行中",
      awaiting_approval: "等待审批",
      queued: "排队中",
      failed: "失败"
    },
    tone: {
      neutral: "事件",
      success: "成功",
      warning: "审批",
      danger: "已拒绝"
    },
    eventLabels: {
      "provider.smoke.skipped": "Provider smoke 已跳过",
      "provider.config.updated": "Provider 配置已更新",
      "provider.live_execution.updated": "Live 执行状态已更新",
      "employee.created": "员工已创建",
      "employee.model.updated": "员工模型已更新",
      "plan.created": "计划已创建",
      "approval.requested": "请求审批",
      "approval.resolved": "审批已完成",
      "approval.rejected": "审批已拒绝",
      "boss.command.received": "Boss 指令已接收",
      "desktop.persistence.loaded": "持久化已加载",
      "desktop.persistence.failed": "持久化加载失败",
      "ceo.plan_created": "CEO 已生成计划",
      "task_run.started": "任务已开始",
      "task_run.paused": "任务已暂停",
      "task_run.completed": "任务已完成",
      "task_run.failed": "任务失败",
      "stage.started": "阶段已开始",
      "stage.completed": "阶段已完成",
      "work.assigned": "工作已分配",
      "work.awaiting_approval": "工作等待审批",
      "work.approval_resolved": "审批已处理",
      "work.completed": "工作已完成",
      "work.failed": "工作失败"
    },
    artifactState: {
      ready: "就绪",
      draft: "草稿",
      review: "评审"
    },
    risk: {
      high: "高",
      medium: "中"
    }
  }
} as const;

export function createWorkspaceData(locale: Locale, snapshot?: WorkspaceSnapshot) {
  const activeTaskRun = snapshot?.activeTaskRun;

  return {
    agents: localizeAgents(locale, snapshot),
    stages: activeTaskRun ? stagesFromTaskRun(locale, snapshot, activeTaskRun) : snapshot ? localizeIdleStages(locale) : localizeStages(locale),
    approvals: activeTaskRun ? approvalsFromTaskRun(locale, snapshot, activeTaskRun) : snapshot ? [] : localizeApprovals(locale),
    artifacts: localizeArtifacts(locale, snapshot),
    events: activeTaskRun ? eventsFromTaskRun(activeTaskRun) : initialEvents
  };
}

export function text(value: LocalizedText, locale: Locale): string {
  return value[locale];
}

const initialEvents: RuntimeEvent[] = [
  {
    id: "event-1",
    time: "19:08",
    label: "provider.smoke.skipped",
    detail: {
      en: "Live custom provider smoke is opt-in and offline-safe by default.",
      zh: "真实自定义 provider smoke 默认跳过，保持离线验证安全。"
    },
    tone: "neutral"
  },
  {
    id: "event-2",
    time: "19:10",
    label: "plan.created",
    detail: {
      en: "CEO planner generated planning, build, and QA delivery stages.",
      zh: "CEO 规划器已生成规划、构建、QA 交付阶段。"
    },
    tone: "success"
  },
  {
    id: "event-3",
    time: "19:12",
    label: "approval.requested",
    detail: {
      en: "Developer requested command execution through PermissionEngine.",
      zh: "Developer 通过 PermissionEngine 请求执行命令。"
    },
    tone: "warning"
  }
];

function localizeAgents(locale: Locale, snapshot?: WorkspaceSnapshot): AgentNode[] {
  if (snapshot) {
    return agentsFromSnapshot(locale, snapshot);
  }

  const values = {
    en: [
      ["ceo", "CEO", "Coordinator", "Turns Boss goals into staged plans and dispatches specialist employees.", ["Planning", "Task board", "Escalation"]],
      ["product_manager", "Product Manager", "Requirements", "Clarifies scope, requirements, acceptance criteria, and risks.", ["Requirements", "Work items"]],
      ["developer", "Developer", "Implementation", "Builds artifacts and requests command execution through permissions.", ["Code", "Docs", "Commands"]],
      ["qa_delivery", "QA & Delivery", "Review and packaging", "Reviews acceptance criteria and prepares final delivery summaries.", ["Quality", "Artifacts", "Risks"]],
      ["hr", "HR", "Governance", "Creates proposals for new roles or capability changes; never activates directly.", ["Proposals", "Capabilities"]]
    ],
    zh: [
      ["ceo", "CEO", "协调者", "把 Boss 目标转成阶段计划，并调度专业员工。", ["规划", "任务板", "升级"]],
      ["product_manager", "产品经理", "需求", "澄清范围、需求、验收标准和风险。", ["需求", "工作项"]],
      ["developer", "开发", "实现", "构建交付物，并通过权限系统请求命令执行。", ["代码", "文档", "命令"]],
      ["qa_delivery", "QA & 交付", "评审与打包", "评审验收标准，并准备最终交付摘要。", ["质量", "交付物", "风险"]],
      ["hr", "HR", "治理", "为新角色或能力变更创建提案，但不会直接激活。", ["提案", "能力"]]
    ]
  }[locale];
  const statuses: AgentStatus[] = ["active", "active", "approval", "waiting", "active"];

  return values.map(([id, name, role, summary, capabilities], index) => ({
    id: id as string,
    name: name as string,
    role: role as string,
    status: statuses[index],
    summary: summary as string,
    capabilities: capabilities as string[],
    createdBy: "system",
    modelProviderId: "openai",
    modelName: "gpt-4.1"
  }));
}

function localizeStages(locale: Locale): PlanStage[] {
  if (locale === "zh") {
    return [
      {
        id: "planning",
        title: "规划",
        goal: "把 Boss 目标转成需求和验收标准。",
        state: "completed",
        items: [
          {
            id: "requirements",
            title: "需求简报",
            owner: "产品经理",
            status: "completed",
            acceptance: ["范围明确", "风险已列出", "验收标准可测试"],
            output: "需求和验收标准已准备好。"
          }
        ]
      },
      {
        id: "build",
        title: "构建",
        goal: "在已批准权限内实现请求的交付物。",
        state: "awaiting_approval",
        items: [
          {
            id: "implementation",
            title: "Electron 桌面壳脚手架",
            owner: "开发",
            status: "running",
            acceptance: ["桌面壳可打开", "Renderer 有真实状态", "命令通过审批路由"],
            output: "Renderer、主进程和 preload 边界正在实现。"
          },
          {
            id: "command-request",
            title: "验证命令请求",
            owner: "开发",
            status: "awaiting_approval",
            acceptance: ["命令不会静默执行", "Boss 可以批准或拒绝"],
            output: "等待批准运行 npm.cmd run verify。"
          }
        ]
      },
      {
        id: "delivery",
        title: "QA & 交付",
        goal: "评审交付物并准备交付包。",
        state: "queued",
        items: [
          {
            id: "qa-summary",
            title: "交付评审",
            owner: "QA & 交付",
            status: "queued",
            acceptance: ["质量结果已说明", "未解决问题已列出", "交付物已关联"],
            output: "排队等待构建工作完成。"
          }
        ]
      }
    ];
  }

  return [
    {
      id: "planning",
      title: "Planning",
      goal: "Translate the Boss goal into requirements and acceptance criteria.",
      state: "completed",
      items: [
        {
          id: "requirements",
          title: "Requirements brief",
          owner: "Product Manager",
          status: "completed",
          acceptance: ["Scope is explicit", "Risks are listed", "Acceptance criteria are testable"],
          output: "Requirements and acceptance criteria are ready."
        }
      ]
    },
    {
      id: "build",
      title: "Build",
      goal: "Implement the requested deliverable through approved permissions.",
      state: "awaiting_approval",
      items: [
        {
          id: "implementation",
          title: "Electron shell scaffold",
          owner: "Developer",
          status: "running",
          acceptance: ["Desktop shell opens", "Renderer has real states", "Commands route through approval"],
          output: "Renderer, main process, and preload boundary are in progress."
        },
        {
          id: "command-request",
          title: "Verify command request",
          owner: "Developer",
          status: "awaiting_approval",
          acceptance: ["Command is not executed silently", "Boss can approve or reject"],
          output: "Waiting for approval to run npm.cmd run verify."
        }
      ]
    },
    {
      id: "delivery",
      title: "QA & Delivery",
      goal: "Review artifacts and prepare delivery package.",
      state: "queued",
      items: [
        {
          id: "qa-summary",
          title: "Delivery review",
          owner: "QA & Delivery",
          status: "queued",
          acceptance: ["Quality result is stated", "Open issues are listed", "Artifacts are linked"],
          output: "Queued until build work completes."
        }
      ]
    }
  ];
}

function localizeIdleStages(locale: Locale): PlanStage[] {
  if (locale === "zh") {
    return [
      {
        id: "desktop_ready",
        title: "待命",
        goal: "提交 Boss 指令后会创建持久化任务运行。",
        state: "queued",
        items: [
          {
            id: "desktop_ready_item",
            title: "等待 Boss 指令",
            owner: "CEO",
            status: "queued",
            acceptance: ["指令将生成 TaskRunPlan", "任务运行会保存到 SQLite", "审批会通过 Boss 操作恢复"],
            output: "当前没有活动任务运行。"
          }
        ]
      }
    ];
  }

  return [
    {
      id: "desktop_ready",
      title: "Ready",
      goal: "Submit a Boss command to create a persisted task run.",
      state: "queued",
      items: [
        {
          id: "desktop_ready_item",
          title: "Waiting for Boss command",
          owner: "CEO",
          status: "queued",
          acceptance: ["Command creates a TaskRunPlan", "Task run saves to SQLite", "Approvals resume through Boss action"],
          output: "No active task run is currently loaded."
        }
      ]
    }
  ];
}

function localizeApprovals(locale: Locale): ApprovalItem[] {
  if (locale === "zh") {
    return [
      {
        id: "approval-command",
        title: "运行验证命令",
        owner: "开发",
        risk: "high",
        request: "npm.cmd run verify"
      },
      {
        id: "approval-provider",
        title: "使用自定义模型服务",
        owner: "CEO",
        risk: "medium",
        request: "CUSTOM_OPENAI_BASE_URL，密钥从环境变量引用"
      }
    ];
  }

  return [
    {
      id: "approval-command",
      title: "Run verification command",
      owner: "Developer",
      risk: "high",
      request: "npm.cmd run verify"
    },
    {
      id: "approval-provider",
      title: "Use custom provider",
      owner: "CEO",
      risk: "medium",
      request: "CUSTOM_OPENAI_BASE_URL with env-based key reference"
    }
  ];
}

function localizeArtifacts(locale: Locale, snapshot?: WorkspaceSnapshot): ArtifactItem[] {
  const registryState = snapshot ? "ready" : "draft";
  const activeArtifacts =
    snapshot?.activeTaskRun?.artifactRefs.map((artifact) => ({
      id: artifact.id,
      title: artifact.title,
      kind: artifact.kind,
      owner: locale === "zh" ? "任务运行" : "Task run",
      state: "ready" as const
    })) ?? [];
  const taskRunTitle =
    snapshot && snapshot.taskRuns.length > 0
      ? locale === "zh"
        ? `任务运行快照 (${snapshot.taskRuns.length})`
        : `Task run snapshots (${snapshot.taskRuns.length})`
      : locale === "zh"
        ? "任务运行数据库"
        : "Task-run database";

  if (locale === "zh") {
    return [
      { id: "artifact-plan", title: taskRunTitle, kind: "sqlite", owner: "CEO", state: registryState },
      { id: "artifact-registry", title: "Registry 快照", kind: "sqlite", owner: "HR", state: registryState },
      ...activeArtifacts,
      { id: "artifact-delivery", title: "交付包", kind: "markdown", owner: "QA & 交付", state: "draft" }
    ];
  }

  return [
    { id: "artifact-plan", title: taskRunTitle, kind: "sqlite", owner: "CEO", state: registryState },
    { id: "artifact-registry", title: "Registry snapshot", kind: "sqlite", owner: "HR", state: registryState },
    ...activeArtifacts,
    { id: "artifact-delivery", title: "Delivery package", kind: "markdown", owner: "QA & Delivery", state: "draft" }
  ];
}

function stagesFromTaskRun(
  locale: Locale,
  snapshot: WorkspaceSnapshot,
  taskRun: NonNullable<WorkspaceSnapshot["activeTaskRun"]>
): PlanStage[] {
  return taskRun.stages.map((stage) => {
    const items = stage.workItems.map((workItem) => ({
      id: workItem.id,
      title: workItem.title,
      owner: roleDisplayName(locale, workItem.assignedRoleId, roleTemplateName(snapshot, workItem.assignedRoleId)),
      status: workStatus(workItem.status),
      acceptance: workItem.acceptanceCriteria,
      output: workItem.error ?? workItem.output ?? fallbackWorkOutput(locale, workItem.status)
    }));

    return {
      id: stage.id,
      title: stage.title,
      goal: stage.goal,
      state: stageStatus(items),
      items
    };
  });
}

function approvalsFromTaskRun(
  locale: Locale,
  snapshot: WorkspaceSnapshot,
  taskRun: NonNullable<WorkspaceSnapshot["activeTaskRun"]>
): ApprovalItem[] {
  const pending = taskRun.pendingApproval;
  if (!pending) {
    return [];
  }

  const workItem = taskRun.stages
    .flatMap((stage) => stage.workItems)
    .find((candidate) => candidate.id === pending.workItemId);
  const request = commandFromToolArguments(pending.toolCall.arguments) ?? pending.toolCall.toolName;

  return [
    {
      id: `approval-${taskRun.id}-${pending.toolCall.id}`,
      taskRunId: taskRun.id,
      title:
        pending.toolCall.toolName === "command.request"
          ? locale === "zh"
            ? "审批命令请求"
            : "Approve command request"
          : locale === "zh"
            ? "审批工具请求"
            : "Approve tool request",
      owner: roleDisplayName(
        locale,
        workItem?.assignedRoleId ?? "developer",
        roleTemplateName(snapshot, workItem?.assignedRoleId ?? "developer")
      ),
      risk: pending.toolCall.toolName === "command.request" ? "high" : "medium",
      request
    }
  ];
}

function eventsFromTaskRun(taskRun: NonNullable<WorkspaceSnapshot["activeTaskRun"]>): RuntimeEvent[] {
  return [...taskRun.events].reverse().map((event, index) => ({
    id: `${taskRun.id}-${event.type}-${index}`,
    time: formatEventTime(event.timestamp),
    label: event.type,
    detail: eventDetail(event),
    tone: eventTone(event.type)
  }));
}

function roleTemplateName(snapshot: WorkspaceSnapshot, roleId: string): string {
  return snapshot.roleTemplates.find((role) => role.id === roleId)?.displayName ?? roleId;
}

function workStatus(status: string): StageState {
  if (status === "completed") {
    return "completed";
  }
  if (status === "running" || status === "assigned") {
    return "running";
  }
  if (status === "awaiting_approval") {
    return "awaiting_approval";
  }
  if (status === "failed") {
    return "failed";
  }
  return "queued";
}

function stageStatus(items: PlanItem[]): StageState {
  if (items.some((item) => item.status === "failed")) {
    return "failed";
  }
  if (items.some((item) => item.status === "awaiting_approval")) {
    return "awaiting_approval";
  }
  if (items.some((item) => item.status === "running")) {
    return "running";
  }
  if (items.length > 0 && items.every((item) => item.status === "completed")) {
    return "completed";
  }
  return "queued";
}

function fallbackWorkOutput(locale: Locale, status: string): string {
  if (status === "awaiting_approval") {
    return locale === "zh" ? "等待 Boss 审批后继续。" : "Waiting for Boss approval before continuing.";
  }
  if (status === "completed") {
    return locale === "zh" ? "工作项已完成。" : "Work item completed.";
  }
  if (status === "failed") {
    return locale === "zh" ? "工作项失败。" : "Work item failed.";
  }
  return locale === "zh" ? "等待调度。" : "Waiting for dispatch.";
}

function commandFromToolArguments(args: Record<string, unknown>): string | undefined {
  const command = args.command;
  return typeof command === "string" && command.trim() ? command : undefined;
}

function eventTone(eventType: string): EventTone {
  if (eventType.includes("failed")) {
    return "danger";
  }
  if (eventType.includes("approval") || eventType.includes("paused") || eventType.includes("awaiting")) {
    return "warning";
  }
  if (eventType.includes("completed") || eventType.includes("resolved") || eventType === "ceo.plan_created") {
    return "success";
  }
  return "neutral";
}

function eventDetail(event: { type: string; [key: string]: unknown }): LocalizedText {
  const workItemId = stringField(event.workItemId);
  const stageId = stringField(event.stageId);
  const message = stringField(event.message);
  const title = stringField(event.title);
  const reason = stringField(event.reason);
  const approved = typeof event.approved === "boolean" ? event.approved : undefined;
  const stageCount = typeof event.stageCount === "number" ? event.stageCount : undefined;
  const workItemCount = typeof event.workItemCount === "number" ? event.workItemCount : undefined;
  const toolCall = event.toolCall as { toolName?: unknown; reason?: unknown } | undefined;
  const toolName = typeof toolCall?.toolName === "string" ? toolCall.toolName : undefined;

  if (message) {
    return { en: message, zh: message };
  }
  if (event.type === "task_run.started") {
    return {
      en: `Task run started: ${title ?? ""}`.trim(),
      zh: `任务运行已开始：${title ?? ""}`.trim()
    };
  }
  if (event.type === "ceo.plan_created") {
    return {
      en: `CEO generated a plan with ${stageCount ?? 0} stage(s) and ${workItemCount ?? 0} work item(s).`,
      zh: `CEO 已生成计划：${stageCount ?? 0} 个阶段，${workItemCount ?? 0} 个工作项。`
    };
  }
  if (event.type === "task_run.paused") {
    return {
      en: reason ?? "Task run paused for Boss approval.",
      zh: reason ?? "任务运行已暂停，等待 Boss 审批。"
    };
  }
  if (event.type === "stage.started" || event.type === "stage.completed") {
    return {
      en: `${event.type}: ${stageId ?? title ?? ""}`.trim(),
      zh: `${event.type}：${stageId ?? title ?? ""}`.trim()
    };
  }
  if (event.type === "work.awaiting_approval") {
    return {
      en: `${workItemId ?? "Work item"} is waiting for ${toolName ?? "tool"} approval.`,
      zh: `${workItemId ?? "工作项"} 正在等待 ${toolName ?? "工具"} 审批。`
    };
  }
  if (event.type === "work.approval_resolved") {
    return {
      en: `${workItemId ?? "Work item"} approval ${approved ? "approved" : "rejected"}.`,
      zh: `${workItemId ?? "工作项"} 审批已${approved ? "批准" : "拒绝"}。`
    };
  }
  if (event.type === "work.completed") {
    return {
      en: `${workItemId ?? "Work item"} completed.`,
      zh: `${workItemId ?? "工作项"} 已完成。`
    };
  }

  return {
    en: `${event.type}${workItemId ? `: ${workItemId}` : ""}`,
    zh: `${event.type}${workItemId ? `：${workItemId}` : ""}`
  };
}

function stringField(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function formatEventTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return timestamp.slice(0, 5);
  }

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function agentsFromSnapshot(locale: Locale, snapshot: WorkspaceSnapshot): AgentNode[] {
  const roleTemplates = new Map(snapshot.roleTemplates.map((role) => [role.id, role]));
  const roleOrder = [
    snapshot.company.ceoRoleId,
    ...snapshot.company.employeeRoleIds
  ];
  const roleRank = new Map(roleOrder.map((roleId, index) => [roleId, index]));
  const employees = [...snapshot.employeeProfiles]
    .filter((employee) => employee.roleTemplateId !== snapshot.company.bossRoleId)
    .sort((left, right) => {
      const leftRank = roleRank.get(left.roleTemplateId) ?? 999;
      const rightRank = roleRank.get(right.roleTemplateId) ?? 999;
      return leftRank - rightRank || left.displayName.localeCompare(right.displayName);
    });

  return employees.flatMap((employee) => {
    const role = roleTemplates.get(employee.roleTemplateId);

    if (!role) {
      return [];
    }

    return [
      {
        id: employee.id.endsWith("_default") ? employee.roleTemplateId : employee.id,
        name: roleDisplayName(locale, employee.roleTemplateId, employee.displayName),
        role: roleDescriptor(locale, employee.roleTemplateId, role.category),
        status: employeeStatus(employee.status),
        summary: roleSummary(locale, employee.roleTemplateId, role.mission),
        capabilities: capabilityLabels(locale, employee.roleTemplateId, role),
        createdBy: employee.createdBy,
        modelProviderId: employee.modelProviderId ?? "openai",
        modelName: employee.modelName ?? "gpt-4.1"
      }
    ];
  });
}

function roleDisplayName(locale: Locale, roleId: string, fallback: string): string {
  const zhNames: Record<string, string> = {
    ceo: "CEO",
    product_manager: "产品经理",
    developer: "开发",
    qa_delivery: "QA & 交付",
    hr: "HR"
  };

  if (locale === "zh" && zhNames[roleId]) {
    return zhNames[roleId];
  }

  return fallback.replace(/\s+Agent$/i, "");
}

function roleDescriptor(locale: Locale, roleId: string, category = ""): string {
  const descriptors = {
    en: {
      ceo: "Coordinator",
      product_manager: "Requirements",
      developer: "Implementation",
      qa_delivery: "Review and packaging",
      hr: "Governance"
    },
    zh: {
      ceo: "协调者",
      product_manager: "需求",
      developer: "实现",
      qa_delivery: "评审与打包",
      hr: "治理"
    }
  }[locale] as Record<string, string>;

  return descriptors[roleId] ?? category.replace(/_/g, " ");
}

function roleSummary(locale: Locale, roleId: string, fallback = ""): string {
  const summaries = {
    en: {
      ceo: "Turns Boss goals into staged plans and dispatches specialist employees.",
      product_manager: "Clarifies scope, requirements, acceptance criteria, and risks.",
      developer: "Builds artifacts and requests command execution through permissions.",
      qa_delivery: "Reviews acceptance criteria and prepares final delivery summaries.",
      hr: "Creates proposals for new roles or capability changes; never activates directly."
    },
    zh: {
      ceo: "把 Boss 目标转成阶段计划，并调度专业员工。",
      product_manager: "澄清范围、需求、验收标准和风险。",
      developer: "构建交付物，并通过权限系统请求命令执行。",
      qa_delivery: "评审验收标准，并准备最终交付摘要。",
      hr: "为新角色或能力变更创建提案，但不会直接激活。"
    }
  }[locale] as Record<string, string>;

  return summaries[roleId] ?? fallback;
}

function capabilityLabels(locale: Locale, roleId: string, role?: WorkspaceSnapshot["roleTemplates"][number]): string[] {
  const defaults = {
    en: {
      ceo: ["Planning", "Task board", "Escalation"],
      product_manager: ["Requirements", "Work items"],
      developer: ["Code", "Docs", "Commands"],
      qa_delivery: ["Quality", "Artifacts", "Risks"],
      hr: ["Proposals", "Capabilities"]
    },
    zh: {
      ceo: ["规划", "任务板", "升级"],
      product_manager: ["需求", "工作项"],
      developer: ["代码", "文档", "命令"],
      qa_delivery: ["质量", "交付物", "风险"],
      hr: ["提案", "能力"]
    }
  }[locale] as Record<string, string[]>;

  if (defaults[roleId]) {
    return defaults[roleId];
  }

  return [
    ...(role?.defaultCapabilities.skills ?? []),
    ...(role?.defaultCapabilities.tools ?? [])
  ].slice(0, 3);
}

function employeeStatus(status: WorkspaceSnapshot["employeeProfiles"][number]["status"] | undefined): AgentStatus {
  if (status === "disabled") {
    return "disabled";
  }
  if (status === "draft") {
    return "waiting";
  }
  return "active";
}
