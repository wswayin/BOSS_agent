import type { AgentRoleId, ArtifactRef } from "../domain/personnel.ts";
import type { WorkItem } from "../runtime/events.ts";
import type { StagePlan, TaskRunPlan } from "./events.ts";

const DEFAULT_EXECUTION_ROLE_IDS: AgentRoleId[] = ["product_manager", "developer", "qa_delivery", "hr"];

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
  "write"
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
  "strategy"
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
  "staff"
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
  "verify"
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

export interface CEOPlanSignals {
  planningOnly: boolean;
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
  const stages: StagePlan[] = [
    createPlanningStage(goal, inputSummary, sourceArtifacts, signals)
  ];

  if (signals.needsHRProposal) {
    stages.push(createHRProposalStage(goal, inputSummary, sourceArtifacts));
  }

  if (signals.needsImplementation) {
    stages.push(createImplementationStage(goal, inputSummary, sourceArtifacts, signals));
  }

  if (options.includeQA ?? true) {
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

export function validateTaskRunPlan(
  plan: TaskRunPlan,
  options: CEOPlanValidationOptions = {}
): CEOPlanValidationIssue[] {
  const issues: CEOPlanValidationIssue[] = [];
  const roleIds = new Set(options.availableRoleIds ?? DEFAULT_EXECUTION_ROLE_IDS);
  const stageIds = new Set<string>();
  const workItemIds = new Set<string>();

  requireText(plan.id, "plan.id", issues);
  requireText(plan.title, "plan.title", issues);
  requireText(plan.goal, "plan.goal", issues);

  if (plan.stages.length === 0) {
    issues.push({
      severity: "error",
      path: "plan.stages",
      message: "TaskRunPlan must contain at least one stage."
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
  const planningOnly = hasPlanningOnlySignal && !hasImplementationSignal && !needsHRProposal;
  const needsImplementation = options.includeImplementation ?? (!planningOnly && (hasImplementationSignal || !needsHRProposal));

  return {
    planningOnly,
    needsImplementation,
    needsHRProposal,
    needsSoftwareVerification: includesAny(normalizedGoal, SOFTWARE_VERIFICATION_KEYWORDS)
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

  if (workItemIds.has(workItem.id)) {
    issues.push({
      severity: "error",
      path: `${path}.id`,
      message: `Duplicate work item id: ${workItem.id}`
    });
  }
  workItemIds.add(workItem.id);

  if (!availableRoleIds.has(workItem.assignedRoleId)) {
    issues.push({
      severity: "error",
      path: `${path}.assignedRoleId`,
      message: `No available execution role for: ${workItem.assignedRoleId}`
    });
  }

  if (workItem.acceptanceCriteria.length === 0) {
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

function requireText(value: string, path: string, issues: CEOPlanValidationIssue[]): void {
  if (!value.trim()) {
    issues.push({
      severity: "error",
      path,
      message: "Value must be a non-empty string."
    });
  }
}

function hasAssignedRole(plan: TaskRunPlan, roleId: AgentRoleId): boolean {
  return plan.stages.some((stage) => stage.workItems.some((workItem) => workItem.assignedRoleId === roleId));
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
