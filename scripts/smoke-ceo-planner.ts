import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { AgentRoleId, RegistrySeed } from "../src/domain/index.ts";
import {
  createCEOPlanFromBossGoal,
  hasBlockingPlanIssues,
  validateTaskRunPlan
} from "../src/orchestrator/ceoPlanner.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as RegistrySeed;
const executionRoleIds = registry.organization.employeeRoleIds as AgentRoleId[];

const implementationPlan = createCEOPlanFromBossGoal(
  {
    title: "Add deterministic CEO planning",
    goal: "Build TypeScript code that converts a Boss goal into a staged task plan and verify it.",
    constraints: ["Keep AgentRunHarness focused on one agent and one work item."]
  },
  {
    availableRoleIds: executionRoleIds
  }
);

assert(!hasBlockingPlanIssues(implementationPlan.validationIssues), "Implementation plan should be runnable.");
assert(
  implementationPlan.plan.stages.map((stage) => stage.id).join(",") ===
    "stage_planning,stage_build,stage_delivery",
  "Implementation plan should include planning, build, and delivery stages."
);
assert(
  implementationPlan.plan.stages.some((stage) =>
    stage.workItems.some((workItem) => workItem.assignedRoleId === "developer")
  ),
  "Implementation plan should assign build work to Developer."
);
assert(
  implementationPlan.signals.needsSoftwareVerification,
  "Implementation plan should infer software verification."
);

const hrPlan = createCEOPlanFromBossGoal(
  {
    goal: "Create a new agent role with a plugin and MCP server for research tasks."
  },
  {
    availableRoleIds: executionRoleIds
  }
);

assert(!hasBlockingPlanIssues(hrPlan.validationIssues), "HR plan should be runnable.");
assert(
  hrPlan.plan.stages.map((stage) => stage.id).join(",") ===
    "stage_planning,stage_governance,stage_build,stage_delivery",
  "HR plan with implementation wording should include governance and build stages."
);
assert(
  hrPlan.plan.stages.some((stage) =>
    stage.workItems.some((workItem) => workItem.assignedRoleId === "hr")
  ),
  "HR plan should assign proposal work to HR."
);
assert(
  hrPlan.plan.stages
    .flatMap((stage) => stage.workItems)
    .find((workItem) => workItem.assignedRoleId === "hr")
    ?.acceptanceCriteria.some((criterion) => criterion.includes("No active employee agent")),
  "HR work must not register an active employee directly."
);

const planningOnly = createCEOPlanFromBossGoal(
  {
    goal: "Research the architecture options and prepare a requirements brief."
  },
  {
    availableRoleIds: executionRoleIds,
    includeImplementation: false
  }
);

assert(!hasBlockingPlanIssues(planningOnly.validationIssues), "Planning-only plan should be runnable.");
assert(
  planningOnly.plan.stages.map((stage) => stage.id).join(",") === "stage_planning,stage_delivery",
  "Planning-only plan should include planning and delivery review."
);

const restrictedIssues = validateTaskRunPlan(implementationPlan.plan, {
  availableRoleIds: ["product_manager"]
});
assert(
  restrictedIssues.some((issue) => issue.severity === "error" && issue.message.includes("developer")),
  "Validation should reject unavailable execution roles."
);

console.log("CEO planner smoke passed.");

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
