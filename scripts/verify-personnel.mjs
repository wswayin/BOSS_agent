import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const progressPath = resolve(root, "PROJECT_PROGRESS.md");
const registryPath = resolve(root, "config/default-agents.json");

const requiredProgressSections = [
  "## Current Status",
  "## Product Decisions",
  "## Architecture Snapshot",
  "## Completed",
  "## Final Verification",
  "## Next Steps",
  "## Handoff Notes",
  "## Commands & Verification",
  "## Risks & Open Questions"
];

const requiredRoleIds = ["ceo", "product_manager", "developer", "qa_delivery", "hr"];
const requiredQaDeliveryFields = [
  "acceptanceResult",
  "issues",
  "riskLevel",
  "deliveryRecommendation",
  "deliverySummary",
  "artifactRefs"
];

const progress = await readFile(progressPath, "utf8");
const registry = JSON.parse(await readFile(registryPath, "utf8"));

for (const section of requiredProgressSections) {
  assert(progress.includes(section), `PROJECT_PROGRESS.md is missing ${section}`);
}

assert(Array.isArray(registry.roleTemplates), "default-agents.json must include roleTemplates");

const roleIds = new Set(registry.roleTemplates.map((role) => role.id));
for (const roleId of requiredRoleIds) {
  assert(roleIds.has(roleId), `Missing required role template: ${roleId}`);
}

assert(
  registry.organization?.structure === "Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR",
  "Organization structure does not match the V1 personnel architecture"
);

for (const role of registry.roleTemplates) {
  assert(!/\bAgent$/i.test(role.displayName), `Role display name should not use an Agent suffix: ${role.displayName}`);
}

const qaDelivery = registry.roleTemplates.find((role) => role.id === "qa_delivery");
assert(qaDelivery, "Missing QA & Delivery role");
assert(
  qaDelivery.defaultInterfaces.includes("qualityReview") &&
    qaDelivery.defaultInterfaces.includes("prepareDelivery"),
  "QA & Delivery must keep qualityReview and prepareDelivery as separate interfaces"
);

for (const field of requiredQaDeliveryFields) {
  assert(
    qaDelivery.requiredOutputFields.includes(field),
    `QA & Delivery is missing required output field: ${field}`
  );
}

const hr = registry.roleTemplates.find((role) => role.id === "hr");
assert(hr, "Missing HR role");
assert(
  hr.defaultInterfaces.includes("createAgentCreationProposal"),
  "HR must create AgentCreationProposal records"
);
assert(
  hr.riskPolicy.requiresBossApprovalFor.includes("new_agent_registration"),
  "HR-created agents must require Boss approval before registration"
);

console.log("Personnel architecture verification passed.");

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}
