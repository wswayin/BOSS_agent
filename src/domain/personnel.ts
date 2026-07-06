export type AgentRoleId =
  | "boss"
  | "ceo"
  | "product_manager"
  | "developer"
  | "qa_delivery"
  | "hr"
  | string;

export type AgentCategory =
  | "leadership"
  | "planning"
  | "execution"
  | "review_delivery"
  | "governance"
  | string;

export type ApprovalMode = "auto" | "audit";

export type RiskLevel = "low" | "medium" | "high" | "blocked";

export interface CapabilityBinding {
  tools: string[];
  mcpServers: string[];
  skills: string[];
  plugins: string[];
}

export interface RiskPolicy {
  defaultMode: ApprovalMode;
  requiresBossApprovalFor: string[];
}

export interface RoleTemplate {
  id: AgentRoleId;
  displayName: string;
  category: AgentCategory;
  reportsTo: AgentRoleId;
  mission: string;
  responsibilities: string[];
  defaultInterfaces: string[];
  requiredOutputFields?: string[];
  defaultCapabilities: CapabilityBinding;
  riskPolicy: RiskPolicy;
}

export interface EmployeeAgentProfile {
  id: string;
  roleTemplateId: AgentRoleId;
  displayName: string;
  prompt: string;
  capabilities: CapabilityBinding;
  riskPolicy: RiskPolicy;
  modelProviderId?: string;
  modelName?: string;
  status: "draft" | "active" | "disabled";
  createdBy: "system" | "hr" | "boss";
  approvedBy?: "boss";
}

export interface AgentCreationProposal {
  id: string;
  proposedBy: "hr";
  requestedBy: "ceo" | "boss";
  status: "draft" | "pending_boss_approval" | "approved" | "rejected";
  targetRoleTemplate: RoleTemplate;
  proposedEmployee: Omit<EmployeeAgentProfile, "status" | "approvedBy">;
  rationale: string;
  expectedUseCases: string[];
  risks: string[];
  bossApprovalRequired: true;
}

export interface ArtifactRef {
  id: string;
  kind: "markdown" | "docx" | "xlsx" | "code" | "folder" | "other";
  path?: string;
  title: string;
  hash?: string;
}

export interface QualityReviewInput {
  workItemId: string;
  acceptanceCriteria: string[];
  artifactRefs: ArtifactRef[];
  notes?: string;
}

export interface QualityReviewResult {
  acceptanceResult: "pass" | "partial" | "fail";
  issues: string[];
  riskLevel: RiskLevel;
  deliveryRecommendation: "deliver" | "deliver_with_risks" | "hold";
  artifactRefs: ArtifactRef[];
}

export interface DeliveryPackage {
  deliverySummary: string;
  artifactRefs: ArtifactRef[];
  riskLevel: RiskLevel;
  openIssues: string[];
  recommendation: QualityReviewResult["deliveryRecommendation"];
}

export const DEFAULT_ROLE_ORDER: AgentRoleId[] = [
  "boss",
  "ceo",
  "product_manager",
  "developer",
  "qa_delivery",
  "hr"
];

export const REQUIRED_QA_DELIVERY_OUTPUT_FIELDS = [
  "acceptanceResult",
  "issues",
  "riskLevel",
  "deliveryRecommendation",
  "deliverySummary",
  "artifactRefs"
] as const;

export function requiresBossApproval(policy: RiskPolicy, capabilityOrAction: string): boolean {
  return policy.requiresBossApprovalFor.includes(capabilityOrAction);
}
