import type {
  AgentCreationProposal,
  CapabilityBinding,
  EmployeeAgentProfile,
  RiskPolicy,
  RoleTemplate
} from "./personnel.ts";

export interface CreateAgentProposalInput {
  requestedBy: "ceo" | "boss";
  roleTemplate: RoleTemplate;
  employeeName: string;
  prompt: string;
  capabilities?: Partial<CapabilityBinding>;
  riskPolicy?: Partial<RiskPolicy>;
  modelProviderId?: string;
  modelName?: string;
  rationale: string;
  expectedUseCases: string[];
  risks?: string[];
}

export function createAgentCreationProposal(input: CreateAgentProposalInput): AgentCreationProposal {
  const capabilities: CapabilityBinding = {
    tools: input.capabilities?.tools ?? input.roleTemplate.defaultCapabilities.tools,
    mcpServers: input.capabilities?.mcpServers ?? input.roleTemplate.defaultCapabilities.mcpServers,
    skills: input.capabilities?.skills ?? input.roleTemplate.defaultCapabilities.skills,
    plugins: input.capabilities?.plugins ?? input.roleTemplate.defaultCapabilities.plugins
  };

  const riskPolicy: RiskPolicy = {
    defaultMode: input.riskPolicy?.defaultMode ?? input.roleTemplate.riskPolicy.defaultMode,
    requiresBossApprovalFor:
      input.riskPolicy?.requiresBossApprovalFor ??
      input.roleTemplate.riskPolicy.requiresBossApprovalFor
  };

  const proposedEmployee: Omit<EmployeeAgentProfile, "status" | "approvedBy"> = {
    id: createStableId(input.employeeName),
    roleTemplateId: input.roleTemplate.id,
    displayName: input.employeeName,
    prompt: input.prompt,
    capabilities,
    riskPolicy,
    modelProviderId: input.modelProviderId ?? "openai",
    modelName: input.modelName ?? "gpt-4.1",
    createdBy: "hr"
  };

  return {
    id: `proposal_${proposedEmployee.id}`,
    proposedBy: "hr",
    requestedBy: input.requestedBy,
    status: "pending_boss_approval",
    targetRoleTemplate: input.roleTemplate,
    proposedEmployee,
    rationale: input.rationale,
    expectedUseCases: input.expectedUseCases,
    risks: input.risks ?? [],
    bossApprovalRequired: true
  };
}

export function approveAgentProposal(proposal: AgentCreationProposal): EmployeeAgentProfile {
  return {
    ...proposal.proposedEmployee,
    status: "active",
    approvedBy: "boss"
  };
}

function createStableId(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (slug.length > 0) {
    return slug;
  }

  return `agent_${hashToBase36(value)}`;
}

function hashToBase36(value: string): string {
  let hash = 2166136261;

  for (const char of value) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
}
