import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { AgentRoleId, RegistrySeed } from "../src/domain/index.ts";
import {
  createCEOPlanFromBossGoal,
  createCEOPlanFromBossGoalWithModel,
  hasBlockingPlanIssues,
  validateTaskRunPlan
} from "../src/orchestrator/ceoPlanner.ts";
import { ScriptedModelAdapter } from "../src/runtime/fakeModelAdapter.ts";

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
    "stage_ceo_intake,stage_planning,stage_build,stage_delivery",
  "Implementation plan should include CEO intake, planning, build, and delivery stages."
);
assert(
  implementationPlan.plan.stages[0]?.workItems[0]?.assignedRoleId === "ceo",
  "Implementation plan should start with CEO intake."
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
    "stage_ceo_intake,stage_planning,stage_governance,stage_build,stage_delivery",
  "HR plan with implementation wording should include CEO intake, governance, and build stages."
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
  planningOnly.plan.stages.map((stage) => stage.id).join(",") === "stage_ceo_intake,stage_planning,stage_delivery",
  "Planning-only plan should include CEO intake, planning, and delivery review."
);

const greetingPlan = createCEOPlanFromBossGoal(
  {
    goal: "打招呼"
  },
  {
    availableRoleIds: executionRoleIds
  }
);

assert(!hasBlockingPlanIssues(greetingPlan.validationIssues), "Greeting plan should be runnable.");
assert(greetingPlan.signals.needsDirectCEOResponse, "Greeting plan should infer direct CEO response.");
assert(!greetingPlan.signals.needsImplementation, "Greeting plan should not require implementation.");
assert(
  greetingPlan.plan.stages.map((stage) => stage.id).join(",") === "stage_ceo_response",
  "Greeting plan should only include the CEO response stage."
);
assert(
  greetingPlan.plan.stages.every((stage) =>
    stage.workItems.every((workItem) => workItem.assignedRoleId === "ceo")
  ),
  "Greeting plan should assign the response to CEO."
);
assert(
  !greetingPlan.plan.stages.some((stage) =>
    stage.workItems.some((workItem) => workItem.assignedRoleId === "developer")
  ),
  "Greeting plan should not assign work to Developer."
);

const restrictedIssues = validateTaskRunPlan(implementationPlan.plan, {
  availableRoleIds: ["product_manager"]
});
assert(
  restrictedIssues.some((issue) => issue.severity === "error" && issue.message.includes("developer")),
  "Validation should reject unavailable execution roles."
);

const mixedFirstStagePlan = structuredClone(implementationPlan.plan);
const developerWorkItem = mixedFirstStagePlan.stages
  .flatMap((stage) => stage.workItems)
  .find((workItem) => workItem.assignedRoleId === "developer");
assert(developerWorkItem, "Implementation plan should contain Developer work for mixed-stage validation.");
mixedFirstStagePlan.stages[0].workItems.push({ ...developerWorkItem, id: "wi_illegal_concurrent_dispatch" });
const mixedFirstStageIssues = validateTaskRunPlan(mixedFirstStagePlan);
assert(
  mixedFirstStageIssues.some(
    (issue) => issue.severity === "error" && issue.message.includes("cannot dispatch non-CEO roles concurrently")
  ),
  "Validation should reject non-CEO work mixed into the first CEO stage."
);

const liveModelPlan = await createCEOPlanFromBossGoalWithModel(
  {
    title: "Live CEO planning smoke",
    goal: "Use a live CEO planning model to draft a validated plan."
  },
  {
    availableRoleIds: executionRoleIds,
    model: new ScriptedModelAdapter("mock-ceo-planner", [
      {
        type: "final",
        content: JSON.stringify({
          id: "task_live_ceo_planning",
          title: "Live CEO planning smoke",
          goal: "Use a live CEO planning model to draft a validated plan.",
          stages: [
            {
              id: "stage_model_ceo_intake",
              title: "CEO Intake",
              goal: "Receive and route the Boss request.",
              workItems: [
                {
                  id: "wi_model_ceo_intake",
                  title: "Route Boss request",
                  goal: "Acknowledge the Boss goal before dispatch.",
                  acceptanceCriteria: ["CEO intake is represented.", "Dispatch happens after CEO routing."],
                  assignedRoleId: "ceo",
                  inputSummary: "Boss goal: Use a live CEO planning model to draft a validated plan.",
                  artifactRefs: []
                }
              ]
            },
            {
              id: "stage_model_planning",
              title: "Planning",
              goal: "Clarify model-drafted requirements.",
              workItems: [
                {
                  id: "wi_model_requirements",
                  title: "Review model-drafted requirements",
                  goal: "Turn the Boss goal into concrete acceptance criteria.",
                  acceptanceCriteria: ["Requirements are clear.", "Acceptance criteria are testable."],
                  assignedRoleId: "product_manager",
                  inputSummary: "Boss goal: Use a live CEO planning model to draft a validated plan.",
                  artifactRefs: []
                }
              ]
            },
            {
              id: "stage_model_delivery",
              title: "QA & Delivery",
              goal: "Review the model-drafted plan before handoff.",
              workItems: [
                {
                  id: "wi_model_delivery",
                  title: "Review model plan",
                  goal: "Confirm the plan is ready for orchestration.",
                  acceptanceCriteria: ["The plan passes validation.", "QA review is represented."],
                  assignedRoleId: "qa_delivery",
                  inputSummary: "Boss goal: Use a live CEO planning model to draft a validated plan.",
                  artifactRefs: []
                }
              ]
            }
          ]
        })
      }
    ]),
    now: () => "2026-06-27T15:30:00.000Z"
  }
);

assert(liveModelPlan.draftSource === "model", "Valid live CEO model draft should be accepted.");
assert(liveModelPlan.plan.id === "task_live_ceo_planning", "Accepted live CEO model draft should provide the final plan.");
assert(!hasBlockingPlanIssues(liveModelPlan.validationIssues), "Accepted live CEO model draft should pass validation.");

const invalidLiveModelPlan = await createCEOPlanFromBossGoalWithModel(
  {
    title: "Invalid live CEO planning smoke",
    goal: "Use a live CEO planning model but reject unavailable roles."
  },
  {
    availableRoleIds: executionRoleIds,
    model: new ScriptedModelAdapter("mock-invalid-ceo-planner", [
      {
        type: "final",
        content: JSON.stringify({
          id: "task_invalid_live_ceo_planning",
          title: "Invalid live CEO planning smoke",
          goal: "Use a live CEO planning model but reject unavailable roles.",
          stages: [
            {
              id: "stage_invalid",
              title: "Invalid",
              goal: "Assign an unavailable role.",
              workItems: [
                {
                  id: "wi_invalid_role",
                  title: "Invalid role assignment",
                  goal: "This must not pass validation.",
                  acceptanceCriteria: ["Validation rejects this work item."],
                  assignedRoleId: "finance",
                  inputSummary: "Boss goal: invalid role test.",
                  artifactRefs: []
                }
              ]
            }
          ]
        })
      }
    ]),
    now: () => "2026-06-27T15:31:00.000Z"
  }
);

assert(
  invalidLiveModelPlan.draftSource === "deterministic_fallback",
  "Invalid live CEO model draft should fall back to deterministic planning."
);
assert(
  invalidLiveModelPlan.modelDraftIssues.some((issue) => issue.message.includes("finance")),
  "Invalid live CEO model draft should report the unavailable role."
);
assert(
  !invalidLiveModelPlan.plan.stages.some((stage) =>
    stage.workItems.some((workItem) => workItem.assignedRoleId === "finance")
  ),
  "Fallback plan must not include the invalid model role."
);

console.log("CEO planner smoke passed.");

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
