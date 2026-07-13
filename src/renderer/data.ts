import type { DesktopWorkspaceSnapshot } from "../../electron/desktopWorkspace";

export type Locale = "en" | "zh";
export type AgentStatus = "active" | "waiting" | "approval" | "disabled";
export type StageState = "completed" | "running" | "awaiting_approval" | "queued" | "failed";

export interface AgentNode {
  id: string;
  name: string;
  role: string;
  status: AgentStatus;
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
  risk: "low" | "medium" | "high";
  request: string;
  reason?: string;
  recordOnly?: boolean;
  taskRunId?: string;
}

export interface ArtifactItem {
  id: string;
  title: string;
  kind: string;
  owner: string;
  state: "ready" | "draft" | "review";
  path?: string;
  hash?: string;
}

export type WorkspaceSnapshot = DesktopWorkspaceSnapshot;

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
    status: {
      completed: "Completed",
      running: "Running",
      awaiting_approval: "Awaiting approval",
      queued: "Queued",
      failed: "Failed"
    },
    artifactState: {
      ready: "ready",
      draft: "draft",
      review: "review"
    },
    risk: {
      low: "low",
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
    status: {
      completed: "已完成",
      running: "运行中",
      awaiting_approval: "等待审批",
      queued: "排队中",
      failed: "失败"
    },
    artifactState: {
      ready: "就绪",
      draft: "草稿",
      review: "评审"
    },
    risk: {
      low: "低",
      high: "高",
      medium: "中"
    }
  }
} as const;

export function createWorkspaceData(locale: Locale, snapshot?: WorkspaceSnapshot) {
  const activeTaskRun = snapshot?.activeTaskRun;

  return {
    agents: snapshot ? localizeAgents(locale, snapshot) : [],
    stages: activeTaskRun && snapshot ? stagesFromTaskRun(locale, snapshot, activeTaskRun) : [],
    approvals: activeTaskRun && snapshot ? approvalsFromTaskRun(locale, snapshot, activeTaskRun) : [],
    artifacts: localizeArtifacts(locale, snapshot)
  };
}

function localizeAgents(locale: Locale, snapshot?: WorkspaceSnapshot): AgentNode[] {
  return snapshot ? agentsFromSnapshot(locale, snapshot) : [];
}

function localizeArtifacts(locale: Locale, snapshot?: WorkspaceSnapshot): ArtifactItem[] {
  return (
    snapshot?.activeTaskRun?.artifactRefs.map((artifact) => ({
      id: artifact.id,
      title: artifact.title,
      kind: artifact.kind,
      owner: locale === "zh" ? "当前任务运行" : "Current task run",
      state: artifact.path ? "ready" as const : "review" as const,
      path: artifact.path,
      hash: artifact.hash
    })) ?? []
  );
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
      owner: assignedEmployeeName(locale, snapshot, workItem.assignedAgentId, workItem.assignedRoleId),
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
  const recordOnly = pending.toolCall.toolName === "command.request";
  const request = summarizeToolArguments(pending.toolCall.toolName, pending.toolCall.arguments);
  const risk = pending.toolCall.riskLevel;

  return [
    {
      id: `approval-${taskRun.id}-${pending.toolCall.id}`,
      taskRunId: taskRun.id,
      title:
        recordOnly
          ? locale === "zh"
            ? "记录命令提案（不会执行）"
            : "Record command proposal (not executed)"
          : locale === "zh"
            ? "审批工具请求"
            : "Approve tool request",
      owner: assignedEmployeeName(locale, snapshot, pending.agentId, workItem?.assignedRoleId ?? "developer"),
      risk: risk === "low" || risk === "medium" || risk === "high" ? risk : recordOnly ? "high" : "medium",
      request,
      reason: pending.toolCall.reason,
      recordOnly
    }
  ];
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


function summarizeToolArguments(toolName: string, args: Record<string, unknown>): string {
  if (toolName === "command.request" && typeof args.command === "string") return args.command;
  if (toolName === "workspace.read" && typeof args.path === "string") return `path: ${args.path}`;
  if (toolName === "document.write_markdown") {
    const title = typeof args.title === "string" ? args.title : "-";
    const body = typeof args.body === "string" ? args.body : "";
    return `title: ${title}\nbody: ${body.slice(0, 240)}${body.length > 240 ? "…" : ""}`;
  }
  return JSON.stringify(args, null, 2) || toolName;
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
        name:
          employee.createdBy === "system" || employee.id.endsWith("_default")
            ? roleDisplayName(locale, employee.roleTemplateId, employee.displayName)
            : employee.displayName,
        role: roleDescriptor(locale, employee.roleTemplateId, role.category),
        status: employeeStatus(employee.status),
        createdBy: employee.createdBy,
        modelProviderId: employee.modelProviderId,
        modelName: employee.modelName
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

function assignedEmployeeName(locale: Locale, snapshot: WorkspaceSnapshot, employeeId: string | undefined, roleId: string): string {
  const employee = employeeId ? snapshot.employeeProfiles.find((candidate) => candidate.id === employeeId) : undefined;
  const roleName = roleDisplayName(locale, roleId, roleTemplateName(snapshot, roleId));
  if (!employee) return roleName;
  if (employee.createdBy === "system" || employee.id.endsWith("_default")) return roleName;
  return locale === "en" ? employee.displayName.replace(/\s+Agent$/i, "") : employee.displayName;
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

function employeeStatus(status: WorkspaceSnapshot["employeeProfiles"][number]["status"] | undefined): AgentStatus {
  if (status === "disabled") {
    return "disabled";
  }
  if (status === "draft") {
    return "waiting";
  }
  return "active";
}
