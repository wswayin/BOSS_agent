import type { ApprovalMode, EmployeeAgentProfile, RoleTemplate } from "./personnel.ts";

export interface OrganizationSeed {
  name: string;
  structure: string;
  bossRoleId: string;
  ceoRoleId: string;
  employeeRoleIds: string[];
}

export interface ApprovalRules {
  bossApproves: string[];
  ceoMayApprove: string[];
}

export interface CompanyProfile {
  id: string;
  name: string;
  structure: string;
  bossRoleId: string;
  ceoRoleId: string;
  employeeRoleIds: string[];
  approvalRules: ApprovalRules;
}

export interface ModelProviderSetting {
  providerId: "openai" | "anthropic" | string;
  displayName: string;
  enabled: boolean;
  baseUrl?: string;
  defaultModel?: string;
  apiKeyEnvName?: string;
  apiKeyRef?: string;
}

export interface RuntimeSettings {
  defaultApprovalMode: ApprovalMode;
  maxConcurrentWorkItems: number;
  maxModelTurns: number;
  maxToolCalls: number;
  maxRuntimeMs: number;
}

export interface RegistrySeed {
  version: number;
  organization: OrganizationSeed;
  approvalRules: ApprovalRules;
  roleTemplates: RoleTemplate[];
}

export interface RegistrySnapshot {
  company: CompanyProfile;
  roleTemplates: RoleTemplate[];
  employeeProfiles: EmployeeAgentProfile[];
  runtimeSettings: RuntimeSettings;
  modelProviders: ModelProviderSetting[];
}

export function createCompanyProfileFromSeed(seed: RegistrySeed): CompanyProfile {
  return {
    id: "default_company",
    name: seed.organization.name,
    structure: seed.organization.structure,
    bossRoleId: seed.organization.bossRoleId,
    ceoRoleId: seed.organization.ceoRoleId,
    employeeRoleIds: seed.organization.employeeRoleIds,
    approvalRules: seed.approvalRules
  };
}

export function createDefaultEmployeeProfiles(roleTemplates: RoleTemplate[]): EmployeeAgentProfile[] {
  return roleTemplates.map((role) => ({
    id: `${role.id}_default`,
    roleTemplateId: role.id,
    displayName: role.displayName,
    prompt: role.mission,
    capabilities: role.defaultCapabilities,
    riskPolicy: role.riskPolicy,
    modelProviderId: "openai",
    modelName: "gpt-4.1",
    status: "active",
    createdBy: "system",
    approvedBy: "boss"
  }));
}

export function createDefaultRuntimeSettings(): RuntimeSettings {
  return {
    defaultApprovalMode: "audit",
    maxConcurrentWorkItems: 2,
    maxModelTurns: 4,
    maxToolCalls: 3,
    maxRuntimeMs: 10_000
  };
}

export function createDefaultModelProviders(): ModelProviderSetting[] {
  return [
    {
      providerId: "openai",
      displayName: "OpenAI",
      enabled: false,
      baseUrl: "https://api.openai.com/v1",
      apiKeyEnvName: "OPENAI_API_KEY",
      defaultModel: "gpt-4.1"
    },
    {
      providerId: "anthropic",
      displayName: "Claude",
      enabled: false,
      baseUrl: "https://api.anthropic.com",
      apiKeyEnvName: "ANTHROPIC_API_KEY",
      defaultModel: "claude-sonnet-4-5"
    }
  ];
}
