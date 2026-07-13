import type { AgentRoleId, ArtifactRef, EmployeeAgentProfile } from "../domain/personnel.ts";
import type { AgentRunEvent, ModelAdapter, ModelStepInput, WorkItem } from "../runtime/events.ts";
import type { StagePlan, TaskRunPlan } from "./events.ts";

const DEFAULT_EXECUTION_ROLE_IDS: AgentRoleId[] = ["ceo", "product_manager", "developer", "qa_delivery", "hr"];

const IMPLEMENTATION_KEYWORDS = [
  "add",
  "build",
  "code",
  "create",
  "debug",
  "deliver",
  "develop",
  "fix",
  "generate",
  "implement",
  "integrate",
  "package",
  "prototype",
  "refactor",
  "repair",
  "scaffold",
  "script",
  "update",
  "write",
  "代码",
  "创建",
  "打包",
  "调试",
  "更新",
  "构建",
  "集成",
  "开发",
  "生成",
  "实现",
  "脚本",
  "修复",
  "写",
  "验证",
  "重构"
];

const PLANNING_ONLY_KEYWORDS = [
  "analyze",
  "architecture",
  "brief",
  "plan",
  "proposal",
  "requirements",
  "research",
  "spec",
  "strategy",
  "方案",
  "分析",
  "架构",
  "计划",
  "简报",
  "需求",
  "研究",
  "规划",
  "调研",
  "策略"
];

const HR_PROPOSAL_KEYWORDS = [
  "capability",
  "capability grant",
  "create agent",
  "employee",
  "hire",
  "mcp",
  "new agent",
  "new role",
  "plugin",
  "register agent",
  "role template",
  "skill",
  "staff",
  "mcp",
  "插件",
  "创建员工",
  "技能",
  "角色",
  "能力",
  "员工",
  "新员工",
  "新角色",
  "招聘"
];

const SOFTWARE_VERIFICATION_KEYWORDS = [
  "app",
  "bug",
  "cli",
  "code",
  "command",
  "compile",
  "electron",
  "package",
  "script",
  "software",
  "test",
  "typescript",
  "verify",
  "bug",
  "代码",
  "命令",
  "应用",
  "打包",
  "测试",
  "电子",
  "编译",
  "脚本",
  "软件",
  "验证"
];

const CONVERSATION_KEYWORDS = [
  "chat",
  "greet",
  "greeting",
  "hello",
  "打招呼",
  "哈喽",
  "嗨",
  "聊天",
  "你好",
  "您好",
  "问候",
  "闲聊",
  "在吗"
];

export interface BossTaskRequest {
  id?: string;
  title?: string;
  goal: string;
  inputSummary?: string;
  constraints?: string[];
  artifactRefs?: ArtifactRef[];
}

export interface CEOPlanningOptions {
  availableRoleIds?: AgentRoleId[];
  includeImplementation?: boolean;
  includeQA?: boolean;
  includeHRProposal?: boolean;
}

export interface CEOModelPlanningOptions extends CEOPlanningOptions {
  model: ModelAdapter;
  allowDeterministicFallback?: boolean;
  now?: () => string;
}

export interface CEOPlanSignals {
  planningOnly: boolean;
  needsDirectCEOResponse: boolean;
  needsImplementation: boolean;
  needsHRProposal: boolean;
  needsSoftwareVerification: boolean;
}

export type CEOPlanValidationSeverity = "error" | "warning";

export interface CEOPlanValidationIssue {
  severity: CEOPlanValidationSeverity;
  path: string;
  message: string;
}

export interface CEOPlanValidationOptions {
  availableRoleIds?: AgentRoleId[];
}

export interface CEOPlanningResult {
  plan: TaskRunPlan;
  signals: CEOPlanSignals;
  validationIssues: CEOPlanValidationIssue[];
}

export interface CEOModelPlanningResult extends CEOPlanningResult {
  draftSource: "model" | "deterministic_fallback";
  modelProviderId: string;
  modelRawOutput?: string;
  modelDraftIssues: CEOPlanValidationIssue[];
}

export function createCEOPlanFromBossGoal(
  request: BossTaskRequest,
  options: CEOPlanningOptions = {}
): CEOPlanningResult {
  const goal = request.goal.trim();
  if (!goal) {
    throw new Error("Boss task goal is required.");
  }

  const signals = inferPlanSignals(goal, options);
  const title = cleanText(request.title) ?? deriveTitle(goal);
  const planId = cleanText(request.id) ?? `task_${safeId(title, goal)}`;
  const inputSummary = buildInputSummary({ ...request, goal });
  const sourceArtifacts = [...(request.artifactRefs ?? [])];
  const stages: StagePlan[] = signals.needsDirectCEOResponse
    ? [createCEOResponseStage(goal, inputSummary, sourceArtifacts)]
    : [
        createCEOIntakeStage(goal, inputSummary, sourceArtifacts),
        createPlanningStage(goal, inputSummary, sourceArtifacts, signals)
      ];

  if (signals.needsHRProposal) {
    stages.push(createHRProposalStage(goal, inputSummary, sourceArtifacts));
  }

  if (signals.needsImplementation) {
    stages.push(createImplementationStage(goal, inputSummary, sourceArtifacts, signals));
  }

  if (!signals.needsDirectCEOResponse && (options.includeQA ?? true)) {
    stages.push(createDeliveryStage(goal, inputSummary, sourceArtifacts));
  }

  const plan: TaskRunPlan = {
    id: planId,
    title,
    goal,
    stages
  };

  return {
    plan,
    signals,
    validationIssues: validateTaskRunPlan(plan, {
      availableRoleIds: options.availableRoleIds ?? DEFAULT_EXECUTION_ROLE_IDS
    })
  };
}

export async function createCEOPlanFromBossGoalWithModel(
  request: BossTaskRequest,
  options: CEOModelPlanningOptions
): Promise<CEOModelPlanningResult> {
  const deterministicResult = createCEOPlanFromBossGoal(request, options);
  const allowFallback = options.allowDeterministicFallback ?? true;
  const modelDraftIssues: CEOPlanValidationIssue[] = [];
  let modelRawOutput: string | undefined;

  try {
    const step = await options.model.nextStep(
      createCEOPlannerModelStepInput(request, deterministicResult.signals, options)
    );

    if (step.type !== "final") {
      modelDraftIssues.push({
        severity: "error",
        path: "model.step",
        message: "CEO model planning must return a final JSON TaskRunPlan, not a tool call."
      });
      return fallbackOrThrow(deterministicResult, options, modelDraftIssues, allowFallback);
    }

    modelRawOutput = step.content;
    const modelPlan = parseTaskRunPlanFromModelOutput(step.content);
    const validationIssues = validateTaskRunPlan(modelPlan, {
      availableRoleIds: options.availableRoleIds ?? DEFAULT_EXECUTION_ROLE_IDS
    });

    if (hasBlockingPlanIssues(validationIssues)) {
      modelDraftIssues.push(...validationIssues);
      return fallbackOrThrow(deterministicResult, options, modelDraftIssues, allowFallback, modelRawOutput);
    }

    return {
      plan: modelPlan,
      signals: deterministicResult.signals,
      validationIssues,
      draftSource: "model",
      modelProviderId: options.model.id,
      modelRawOutput,
      modelDraftIssues: validationIssues
    };
  } catch (error) {
    modelDraftIssues.push({
      severity: "error",
      path: "model.output",
      message: error instanceof Error ? error.message : String(error)
    });
    return fallbackOrThrow(deterministicResult, options, modelDraftIssues, allowFallback, modelRawOutput);
  }
}

export function validateTaskRunPlan(
  plan: TaskRunPlan,
  options: CEOPlanValidationOptions = {}
): CEOPlanValidationIssue[] {
  const issues: CEOPlanValidationIssue[] = [];
  const roleIds = new Set<AgentRoleId>(["ceo", ...(options.availableRoleIds ?? DEFAULT_EXECUTION_ROLE_IDS)]);
  const stageIds = new Set<string>();
  const workItemIds = new Set<string>();

  requireText(plan.id, "plan.id", issues);
  requireText(plan.title, "plan.title", issues);
  requireText(plan.goal, "plan.goal", issues);

  if (!Array.isArray(plan.stages)) {
    issues.push({
      severity: "error",
      path: "plan.stages",
      message: "TaskRunPlan stages must be an array."
    });
    return issues;
  }

  if (plan.stages.length === 0) {
    issues.push({
      severity: "error",
      path: "plan.stages",
      message: "TaskRunPlan must contain at least one stage."
    });
  }

  if (Array.isArray(plan.stages) && plan.stages.length > 0 && !startsWithCEOWork(plan)) {
    issues.push({
      severity: "error",
      path: "plan.stages[0].workItems",
      message: "TaskRunPlan must start with a CEO intake or response work item before employee dispatch."
    });
  }

  if (Array.isArray(plan.stages) && plan.stages.length > 0 && firstStageContainsNonCEOWork(plan)) {
    issues.push({
      severity: "error",
      path: "plan.stages[0].workItems",
      message: "The first stage is reserved for CEO intake/response work and cannot dispatch non-CEO roles concurrently."
    });
  }

  plan.stages.forEach((stage, stageIndex) => {
    const stagePath = `plan.stages[${stageIndex}]`;
    requireText(stage.id, `${stagePath}.id`, issues);
    requireText(stage.title, `${stagePath}.title`, issues);
    requireText(stage.goal, `${stagePath}.goal`, issues);

    if (stageIds.has(stage.id)) {
      issues.push({
        severity: "error",
        path: `${stagePath}.id`,
        message: `Duplicate stage id: ${stage.id}`
      });
    }
    stageIds.add(stage.id);

    if (!Array.isArray(stage.workItems)) {
      issues.push({
        severity: "error",
        path: `${stagePath}.workItems`,
        message: "Stage workItems must be an array."
      });
      return;
    }

    if (stage.workItems.length === 0) {
      issues.push({
        severity: "error",
        path: `${stagePath}.workItems`,
        message: "Each stage must contain at least one work item."
      });
    }

    stage.workItems.forEach((workItem, workItemIndex) => {
      const workItemPath = `${stagePath}.workItems[${workItemIndex}]`;
      validateWorkItem(workItem, workItemPath, roleIds, workItemIds, issues);
    });
  });

  if (!hasAssignedRole(plan, "qa_delivery")) {
    issues.push({
      severity: "warning",
      path: "plan.stages",
      message: "Plan does not include QA & Delivery review."
    });
  }

  return issues;
}

export function hasBlockingPlanIssues(issues: CEOPlanValidationIssue[]): boolean {
  return issues.some((issue) => issue.severity === "error");
}

function inferPlanSignals(goal: string, options: CEOPlanningOptions): CEOPlanSignals {
  const normalizedGoal = goal.toLowerCase();
  const hasImplementationSignal = includesAny(normalizedGoal, IMPLEMENTATION_KEYWORDS);
  const hasPlanningOnlySignal = includesAny(normalizedGoal, PLANNING_ONLY_KEYWORDS);
  const needsHRProposal = options.includeHRProposal ?? includesAny(normalizedGoal, HR_PROPOSAL_KEYWORDS);
  const hasConversationSignal = hasDirectConversationSignal(normalizedGoal);
  const needsDirectCEOResponse =
    hasConversationSignal && !hasImplementationSignal && !hasPlanningOnlySignal && !needsHRProposal;
  const planningOnly = !needsDirectCEOResponse && hasPlanningOnlySignal && !hasImplementationSignal && !needsHRProposal;
  const needsImplementation =
    options.includeImplementation ?? (!needsDirectCEOResponse && !planningOnly && (hasImplementationSignal || !needsHRProposal));

  return {
    planningOnly,
    needsDirectCEOResponse,
    needsImplementation,
    needsHRProposal,
    needsSoftwareVerification: includesAny(normalizedGoal, SOFTWARE_VERIFICATION_KEYWORDS)
  };
}

function createCEOResponseStage(goal: string, inputSummary: string, artifactRefs: ArtifactRef[]): StagePlan {
  const labels = containsCJK(goal)
    ? {
        stageTitle: "CEO 响应",
        stageGoal: "CEO 直接回应 Boss 的问候或轻量对话，不分派开发任务。",
        itemTitle: "回应 Boss",
        itemGoal: "确认 Boss 的问候，并说明后续正式任务会先由 CEO 判断和分派。",
        criteria: [
          "CEO 直接回应 Boss。",
          "不创建开发、QA 或 HR 工作项。",
          "不触发命令审批。"
        ]
      }
    : {
        stageTitle: "CEO Response",
        stageGoal: "CEO responds directly to the Boss greeting or lightweight conversation without delegation.",
        itemTitle: "Reply to Boss",
        itemGoal: "Acknowledge the Boss greeting and explain that formal tasks will be planned and dispatched by CEO first.",
        criteria: [
          "CEO responds directly to the Boss.",
          "No Developer, QA, or HR work item is created.",
          "No command approval is requested."
        ]
      };

  return {
    id: "stage_ceo_response",
    title: labels.stageTitle,
    goal: labels.stageGoal,
    workItems: [
      {
        id: "wi_ceo_response",
        title: labels.itemTitle,
        goal: labels.itemGoal,
        acceptanceCriteria: labels.criteria,
        assignedRoleId: "ceo",
        inputSummary,
        artifactRefs
      }
    ]
  };
}

function createCEOIntakeStage(goal: string, inputSummary: string, artifactRefs: ArtifactRef[]): StagePlan {
  const labels = containsCJK(goal)
    ? {
        stageTitle: "CEO 接收",
        stageGoal: "CEO 先接收 Boss 指令，判断任务类型、风险和分派路径。",
        itemTitle: "接收并分派 Boss 指令",
        itemGoal: "确认 Boss 目标，说明下一步会由 CEO 分派给合适员工。",
        criteria: [
          "CEO 先接收 Boss 指令。",
          "正式工作在 CEO 判断后再分派。",
          "不在 CEO 接收阶段触发命令审批。"
        ]
      }
    : {
        stageTitle: "CEO Intake",
        stageGoal: "CEO receives the Boss request first, then decides task type, risk, and dispatch path.",
        itemTitle: "Receive and route Boss request",
        itemGoal: "Acknowledge the Boss goal and route the next work to the right employee.",
        criteria: [
          "CEO receives the Boss request first.",
          "Formal work is dispatched only after CEO triage.",
          "No command approval is requested during CEO intake."
        ]
      };

  return {
    id: "stage_ceo_intake",
    title: labels.stageTitle,
    goal: labels.stageGoal,
    workItems: [
      {
        id: "wi_ceo_intake",
        title: labels.itemTitle,
        goal: labels.itemGoal,
        acceptanceCriteria: labels.criteria,
        assignedRoleId: "ceo",
        inputSummary,
        artifactRefs
      }
    ]
  };
}

function createPlanningStage(
  goal: string,
  inputSummary: string,
  artifactRefs: ArtifactRef[],
  signals: CEOPlanSignals
): StagePlan {
  return {
    id: "stage_planning",
    title: "Planning",
    goal: "Clarify scope, acceptance criteria, constraints, and execution risks.",
    workItems: [
      {
        id: "wi_requirements",
        title: "Write requirements and acceptance criteria",
        goal: "Turn the Boss goal into explicit requirements, acceptance criteria, and known risks.",
        acceptanceCriteria: [
          "The requested outcome is summarized in concrete terms.",
          "Acceptance criteria are explicit and testable.",
          "Risks, missing decisions, and constraints are listed.",
          signals.needsHRProposal
            ? "Capability gaps are identified without registering a new agent."
            : "Recommended execution roles are identified."
        ],
        assignedRoleId: "product_manager",
        inputSummary,
        artifactRefs
      }
    ]
  };
}

function createHRProposalStage(goal: string, inputSummary: string, artifactRefs: ArtifactRef[]): StagePlan {
  return {
    id: "stage_governance",
    title: "Governance",
    goal: "Prepare HR proposals for new roles or capabilities without activating them.",
    workItems: [
      {
        id: "wi_agent_proposal",
        title: "Draft agent or capability proposal",
        goal: "Create an auditable proposal for any requested role, tool, MCP server, skill, or plugin change.",
        acceptanceCriteria: [
          "The proposal is represented as an AgentCreationProposal or capability-change recommendation.",
          "No active employee agent is registered by HR.",
          "Boss approval requirements and capability risks are explicit."
        ],
        assignedRoleId: "hr",
        inputSummary: `${inputSummary}\nGovernance focus: ${goal}`,
        artifactRefs
      }
    ]
  };
}

function createImplementationStage(
  goal: string,
  inputSummary: string,
  artifactRefs: ArtifactRef[],
  signals: CEOPlanSignals
): StagePlan {
  const acceptanceCriteria = [
    "The implementation addresses the approved requirements and acceptance criteria.",
    "Created or modified artifacts are listed with enough context for review.",
    "Any command execution, dependency change, or workspace write follows the permission system."
  ];

  if (signals.needsSoftwareVerification) {
    acceptanceCriteria.push("Verification steps and results are documented.");
  }

  return {
    id: "stage_build",
    title: "Build",
    goal: "Create or update the requested deliverable within approved permissions.",
    workItems: [
      {
        id: "wi_implementation",
        title: "Implement deliverable",
        goal,
        acceptanceCriteria,
        assignedRoleId: "developer",
        inputSummary,
        artifactRefs
      }
    ]
  };
}

function createDeliveryStage(goal: string, inputSummary: string, artifactRefs: ArtifactRef[]): StagePlan {
  return {
    id: "stage_delivery",
    title: "QA & Delivery",
    goal: "Review work against acceptance criteria and prepare the delivery package.",
    workItems: [
      {
        id: "wi_quality_delivery",
        title: "Review and prepare delivery package",
        goal: "Run quality review before preparing the final delivery summary.",
        acceptanceCriteria: [
          "qualityReview is completed before prepareDelivery.",
          "Acceptance result, issues, risk level, and recommendation are stated.",
          "Final delivery summary references produced artifacts and open issues."
        ],
        assignedRoleId: "qa_delivery",
        inputSummary: `${inputSummary}\nDelivery focus: ${goal}`,
        artifactRefs
      }
    ]
  };
}

function validateWorkItem(
  workItem: WorkItem,
  path: string,
  availableRoleIds: Set<AgentRoleId>,
  workItemIds: Set<string>,
  issues: CEOPlanValidationIssue[]
): void {
  requireText(workItem.id, `${path}.id`, issues);
  requireText(workItem.title, `${path}.title`, issues);
  requireText(workItem.goal, `${path}.goal`, issues);
  requireText(workItem.assignedRoleId, `${path}.assignedRoleId`, issues);
  requireText(workItem.inputSummary, `${path}.inputSummary`, issues);

  if (typeof workItem.id === "string" && workItemIds.has(workItem.id)) {
    issues.push({
      severity: "error",
      path: `${path}.id`,
      message: `Duplicate work item id: ${workItem.id}`
    });
  }
  if (typeof workItem.id === "string") {
    workItemIds.add(workItem.id);
  }

  if (typeof workItem.assignedRoleId === "string" && !availableRoleIds.has(workItem.assignedRoleId)) {
    issues.push({
      severity: "error",
      path: `${path}.assignedRoleId`,
      message: `No available execution role for: ${workItem.assignedRoleId}`
    });
  }

  if (!Array.isArray(workItem.acceptanceCriteria)) {
    issues.push({
      severity: "error",
      path: `${path}.acceptanceCriteria`,
      message: "Work item acceptanceCriteria must be an array."
    });
  } else if (workItem.acceptanceCriteria.length === 0) {
    issues.push({
      severity: "error",
      path: `${path}.acceptanceCriteria`,
      message: "Work items must include acceptance criteria."
    });
  }

  if (!Array.isArray(workItem.artifactRefs)) {
    issues.push({
      severity: "error",
      path: `${path}.artifactRefs`,
      message: "Work item artifactRefs must be an array."
    });
  }
}

function requireText(value: unknown, path: string, issues: CEOPlanValidationIssue[]): void {
  if (typeof value !== "string" || !value.trim()) {
    issues.push({
      severity: "error",
      path,
      message: "Value must be a non-empty string."
    });
  }
}

function hasAssignedRole(plan: TaskRunPlan, roleId: AgentRoleId): boolean {
  return Array.isArray(plan.stages)
    ? plan.stages.some((stage) =>
        Array.isArray(stage.workItems) && stage.workItems.some((workItem) => workItem.assignedRoleId === roleId)
      )
    : false;
}

function startsWithCEOWork(plan: TaskRunPlan): boolean {
  const firstStage = Array.isArray(plan.stages) ? plan.stages[0] : undefined;
  return Array.isArray(firstStage?.workItems) && firstStage.workItems[0]?.assignedRoleId === "ceo";
}

function firstStageContainsNonCEOWork(plan: TaskRunPlan): boolean {
  const firstStage = Array.isArray(plan.stages) ? plan.stages[0] : undefined;
  return Array.isArray(firstStage?.workItems)
    ? firstStage.workItems.some((workItem) => workItem.assignedRoleId !== "ceo")
    : false;
}

function createCEOPlannerModelStepInput(
  request: BossTaskRequest,
  signals: CEOPlanSignals,
  options: CEOModelPlanningOptions
): ModelStepInput {
  const timestamp = (options.now ?? (() => new Date().toISOString()))();
  const goal = request.goal.trim();
  const availableRoleIds = normalizeAvailableRoleIds(options.availableRoleIds);
  const contextSummary = [
    "Draft one TaskRunPlan for the Boss goal.",
    "Return only JSON. Do not wrap it in prose.",
    "Required JSON shape: { id, title, goal, stages: [{ id, title, goal, workItems: [{ id, title, goal, acceptanceCriteria, assignedRoleId, inputSummary, artifactRefs }] }] }.",
    `Allowed assignedRoleId values: ${availableRoleIds.join(", ")}.`,
    "Every work item must include at least one acceptance criterion and artifactRefs as an array.",
    "The first stage must contain a CEO work item that receives, acknowledges, or routes the Boss request before any employee dispatch.",
    "Include QA & Delivery review unless the Boss explicitly requests planning only.",
    "HR may draft proposals, but must not activate or register employees directly.",
    `Signals: planningOnly=${signals.planningOnly}; needsDirectCEOResponse=${signals.needsDirectCEOResponse}; needsImplementation=${signals.needsImplementation}; needsHRProposal=${signals.needsHRProposal}; needsSoftwareVerification=${signals.needsSoftwareVerification}.`
  ].join("\n");
  const planningWorkItem: WorkItem = {
    id: "wi_ceo_model_planning",
    title: "Draft TaskRunPlan JSON",
    goal,
    acceptanceCriteria: [
      "The response is parseable JSON.",
      "The plan validates through validateTaskRunPlan.",
      "No unavailable execution role is assigned."
    ],
    assignedRoleId: "ceo",
    inputSummary: buildInputSummary({ ...request, goal }),
    artifactRefs: request.artifactRefs ?? []
  };
  const modelRequestedEvent: AgentRunEvent = {
    type: "model.requested",
    runId: "ceo_model_planning",
    turn: 1,
    providerId: options.model.id,
    inputSummary: contextSummary,
    timestamp
  };

  return {
    context: {
      runId: "ceo_model_planning",
      agent: createCEOPlannerAgentProfile(availableRoleIds),
      workItem: planningWorkItem,
      approvalMode: "audit",
      budget: {
        maxModelTurns: 1,
        maxToolCalls: 0,
        maxRuntimeMs: 30_000
      },
      contextSummary,
      artifactRefs: request.artifactRefs ?? []
    },
    events: [modelRequestedEvent],
    toolResults: [],
    tools: []
  };
}

function createCEOPlannerAgentProfile(availableRoleIds: AgentRoleId[]): EmployeeAgentProfile {
  return {
    id: "ceo_model_planner",
    roleTemplateId: "ceo",
    displayName: "CEO",
    prompt: [
      "You are the BOSS Agent CEO planner.",
      "Create a staged TaskRunPlan JSON object for orchestration.",
      "Respect the allowed execution roles exactly.",
      "Keep capability and employee changes as HR proposals requiring Boss approval.",
      `Allowed execution roles: ${availableRoleIds.join(", ")}.`
    ].join("\n"),
    capabilities: {
      tools: [],
      mcpServers: [],
      skills: [],
      plugins: []
    },
    riskPolicy: {
      defaultMode: "audit",
      requiresBossApprovalFor: []
    },
    status: "active",
    createdBy: "system",
    approvedBy: "boss"
  };
}

function normalizeAvailableRoleIds(roleIds: AgentRoleId[] | undefined): AgentRoleId[] {
  const values = roleIds ?? DEFAULT_EXECUTION_ROLE_IDS;
  return values.includes("ceo") ? values : ["ceo", ...values];
}

function parseTaskRunPlanFromModelOutput(output: string): TaskRunPlan {
  const json = extractJsonObject(output);
  const parsed = JSON.parse(json) as unknown;

  if (!isRecord(parsed)) {
    throw new Error("CEO model planning output must be a JSON object.");
  }

  return parsed as unknown as TaskRunPlan;
}

function extractJsonObject(output: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(output);
  const candidate = fenced?.[1] ?? output;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("CEO model planning output did not contain a JSON object.");
  }

  return candidate.slice(start, end + 1);
}

function fallbackOrThrow(
  deterministicResult: CEOPlanningResult,
  options: CEOModelPlanningOptions,
  modelDraftIssues: CEOPlanValidationIssue[],
  allowFallback: boolean,
  modelRawOutput?: string
): CEOModelPlanningResult {
  if (!allowFallback) {
    throw new Error(`CEO model planning failed validation: ${modelDraftIssues.map((issue) => issue.message).join("; ")}`);
  }

  return {
    ...deterministicResult,
    draftSource: "deterministic_fallback",
    modelProviderId: options.model.id,
    modelRawOutput,
    modelDraftIssues
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildInputSummary(request: BossTaskRequest): string {
  const summary = cleanText(request.inputSummary) ?? `Boss goal: ${request.goal}`;
  const constraints = (request.constraints ?? []).map((constraint) => constraint.trim()).filter(Boolean);

  if (constraints.length === 0) {
    return summary;
  }

  return `${summary}\nConstraints: ${constraints.join("; ")}`;
}

function deriveTitle(goal: string): string {
  const normalized = goal.replace(/\s+/g, " ").trim();
  if (normalized.length <= 72) {
    return normalized;
  }

  return `${normalized.slice(0, 69).trim()}...`;
}

function includesAny(value: string, keywords: string[]): boolean {
  return keywords.some((keyword) => value.includes(keyword));
}

function hasDirectConversationSignal(value: string): boolean {
  return includesAny(value, CONVERSATION_KEYWORDS) || /\b(hi|hey)\b/i.test(value);
}

function containsCJK(value: string): boolean {
  return /[\u3400-\u9fff]/.test(value);
}

function cleanText(value: string | undefined): string | undefined {
  const cleaned = value?.trim();
  return cleaned ? cleaned : undefined;
}

function safeId(primary: string, fallback: string): string {
  const slug = slugify(primary);
  return slug || `goal_${hashString(fallback)}`;
}

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

function hashString(value: string): string {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
}
