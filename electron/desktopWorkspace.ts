import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface DesktopWorkspaceOptions {
  dbDir: string;
  projectRoot: string;
  now?: () => string;
}

export interface DesktopWorkspaceSnapshot {
  registryDbPath: string;
  taskRunDbPath: string;
  liveProviderExecutionEnabled: boolean;
  company: CompanyProfile;
  roleTemplates: RoleTemplate[];
  employeeProfiles: EmployeeProfile[];
  runtimeSettings: RuntimeSettings;
  modelProviders: ModelProviderSetting[];
  taskRuns: DesktopTaskRunSummary[];
  activeTaskRun?: DesktopActiveTaskRun;
}

export interface DesktopModelProviderUpdate {
  providerId: string;
  displayName?: string;
  enabled: boolean;
  baseUrl?: string;
  defaultModel?: string;
  apiKeyEnvName?: string;
}

interface RegistrySeed {
  version: number;
  organization: {
    name: string;
    structure: string;
    bossRoleId: string;
    ceoRoleId: string;
    employeeRoleIds: string[];
  };
  approvalRules: {
    bossApproves: string[];
    ceoMayApprove: string[];
  };
  roleTemplates: RoleTemplate[];
}

interface RoleTemplate {
  id: string;
  displayName: string;
  category: string;
  reportsTo: string;
  mission: string;
  responsibilities: string[];
  defaultInterfaces: string[];
  requiredOutputFields?: string[];
  defaultCapabilities: CapabilityBinding;
  riskPolicy: RiskPolicy;
}

interface CapabilityBinding {
  tools: string[];
  mcpServers: string[];
  skills: string[];
  plugins: string[];
}

interface RiskPolicy {
  defaultMode: "auto" | "audit";
  requiresBossApprovalFor: string[];
}

interface CompanyProfile {
  id: string;
  name: string;
  structure: string;
  bossRoleId: string;
  ceoRoleId: string;
  employeeRoleIds: string[];
  approvalRules: RegistrySeed["approvalRules"];
}

interface EmployeeProfile {
  id: string;
  roleTemplateId: string;
  displayName: string;
  prompt: string;
  capabilities: CapabilityBinding;
  riskPolicy: RiskPolicy;
  status: "draft" | "active" | "disabled";
  createdBy: "system" | "hr" | "boss";
  approvedBy?: "boss";
}

interface RuntimeSettings {
  defaultApprovalMode: "auto" | "audit";
  maxConcurrentWorkItems: number;
  maxModelTurns: number;
  maxToolCalls: number;
  maxRuntimeMs: number;
}

export interface ModelProviderSetting {
  providerId: string;
  displayName: string;
  enabled: boolean;
  baseUrl?: string;
  defaultModel?: string;
  apiKeyEnvName?: string;
  apiKeyRef?: string;
  adapterKind?: "openai_compatible" | "claude_messages";
  credentialEnvName?: string;
  credentialAvailable?: boolean;
}

export interface DesktopTaskRunSummary {
  id: string;
  title: string;
  status: string;
  pendingApproval: boolean;
  artifactCount: number;
  eventCount: number;
  updatedAt: string;
}

export interface DesktopActiveTaskRun {
  id: string;
  title: string;
  goal: string;
  status: string;
  stages: DesktopTaskRunStage[];
  pendingApproval?: DesktopPendingApproval;
  artifactRefs: DesktopArtifactRef[];
  events: DesktopTaskRunEvent[];
  updatedAt: string;
}

export interface DesktopTaskRunStage {
  id: string;
  title: string;
  goal: string;
  workItems: DesktopTaskRunWorkItem[];
}

export interface DesktopTaskRunWorkItem {
  id: string;
  title: string;
  goal: string;
  assignedRoleId: string;
  status: string;
  acceptanceCriteria: string[];
  output?: string;
  error?: string;
  artifactRefs: DesktopArtifactRef[];
}

export interface DesktopPendingApproval {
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
}

export interface DesktopArtifactRef {
  id: string;
  kind: string;
  path?: string;
  title: string;
  hash?: string;
}

export interface DesktopTaskRunEvent {
  type: string;
  timestamp: string;
  [key: string]: unknown;
}

interface CompanyRow {
  company_id: string;
  name: string;
  structure: string;
  boss_role_id: string;
  ceo_role_id: string;
  employee_role_ids_json: string;
  approval_rules_json: string;
}

interface JsonRow {
  value: string;
}

interface EmployeeRow {
  employee_id: string;
  employee_profile_json: string;
}

interface TaskRunRow {
  task_run_id: string;
  status: string;
  plan_json: string;
  pending_approval_json: string | null;
  artifact_refs_json: string;
  updated_at: string;
  event_count: number;
}

interface ActiveTaskRunRow extends TaskRunRow {
  board_json: string | null;
}

interface TaskEventRow {
  event_json: string;
}

export function createDesktopWorkspaceSnapshot(options: DesktopWorkspaceOptions): DesktopWorkspaceSnapshot {
  mkdirSync(options.dbDir, { recursive: true });

  const registryDbPath = path.join(options.dbDir, "registry.sqlite");
  const taskRunDbPath = path.join(options.dbDir, "task-runs.sqlite");
  const seed = readRegistrySeed(options.projectRoot);
  const registry = new DesktopRegistryDatabase(registryDbPath, options.now);
  const taskRuns = new DesktopTaskRunDatabase(taskRunDbPath);

  try {
    registry.syncSeed(seed);
    return {
      registryDbPath,
      taskRunDbPath,
      liveProviderExecutionEnabled: isTruthyEnv(process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER),
      ...registry.loadSnapshot(),
      taskRuns: taskRuns.listTaskRuns(),
      activeTaskRun: taskRuns.loadActiveTaskRun()
    };
  } finally {
    registry.close();
    taskRuns.close();
  }
}

export function updateDesktopModelProvider(
  options: DesktopWorkspaceOptions & { provider: DesktopModelProviderUpdate }
): DesktopWorkspaceSnapshot {
  mkdirSync(options.dbDir, { recursive: true });

  const registryDbPath = path.join(options.dbDir, "registry.sqlite");
  const taskRunDbPath = path.join(options.dbDir, "task-runs.sqlite");
  const seed = readRegistrySeed(options.projectRoot);
  const registry = new DesktopRegistryDatabase(registryDbPath, options.now);
  const taskRuns = new DesktopTaskRunDatabase(taskRunDbPath);

  try {
    registry.syncSeed(seed);
    registry.updateModelProvider(options.provider);

    return {
      registryDbPath,
      taskRunDbPath,
      liveProviderExecutionEnabled: isTruthyEnv(process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER),
      ...registry.loadSnapshot(),
      taskRuns: taskRuns.listTaskRuns(),
      activeTaskRun: taskRuns.loadActiveTaskRun()
    };
  } finally {
    registry.close();
    taskRuns.close();
  }
}

function readRegistrySeed(projectRoot: string): RegistrySeed {
  const candidates = [
    path.join(projectRoot, "config", "default-agents.json"),
    path.join(path.dirname(projectRoot), "config", "default-agents.json"),
    path.join(process.cwd(), "config", "default-agents.json")
  ];
  const seedPath = candidates.find((candidate) => existsSync(candidate));

  if (!seedPath) {
    throw new Error("Unable to find config/default-agents.json for desktop workspace initialization.");
  }

  return JSON.parse(readFileSync(seedPath, "utf8")) as RegistrySeed;
}

class DesktopRegistryDatabase {
  private readonly db: DatabaseSync;
  private readonly now: () => string;

  constructor(filename: string, now = () => new Date().toISOString()) {
    this.db = new DatabaseSync(filename);
    this.now = now;
    this.initialize();
  }

  syncSeed(seed: RegistrySeed): void {
    const company = createCompanyProfile(seed);
    const runtimeSettings = this.loadRuntimeSettings() ?? createDefaultRuntimeSettings();
    const modelProviders = this.listModelProviders();
    const providersToSave = modelProviders.length > 0 ? modelProviders : createDefaultModelProviders();

    this.transaction(() => {
      this.saveCompanyProfile(company);

      for (const roleTemplate of seed.roleTemplates) {
        this.saveRoleTemplate(roleTemplate);
        this.saveDefaultEmployeeProfile(roleTemplate);
      }

      this.saveRuntimeSettings(runtimeSettings);

      for (const provider of providersToSave) {
        this.saveModelProvider(provider);
      }
    });
  }

  loadSnapshot(): Omit<
    DesktopWorkspaceSnapshot,
    "registryDbPath" | "taskRunDbPath" | "liveProviderExecutionEnabled" | "taskRuns" | "activeTaskRun"
  > {
    const company = this.loadCompanyProfile();
    const runtimeSettings = this.loadRuntimeSettings();

    if (!company || !runtimeSettings) {
      throw new Error("Desktop registry database was not initialized.");
    }

    return {
      company,
      roleTemplates: this.listRoleTemplates(),
      employeeProfiles: this.listEmployeeProfiles(),
      runtimeSettings,
      modelProviders: this.listModelProviders()
    };
  }

  close(): void {
    this.db.close();
  }

  updateModelProvider(input: DesktopModelProviderUpdate): void {
    if (!input.providerId.trim()) {
      throw new Error("Model provider id is required.");
    }

    const existing = this.listModelProviders().find((provider) => provider.providerId === input.providerId);
    const apiKeyEnvName = normalizedOptional(input.apiKeyEnvName ?? existing?.apiKeyEnvName ?? existing?.apiKeyRef);
    const provider: ModelProviderSetting = {
      providerId: input.providerId,
      displayName: normalizedOptional(input.displayName) ?? existing?.displayName ?? input.providerId,
      enabled: input.enabled,
      baseUrl: normalizedOptional(input.baseUrl),
      defaultModel: normalizedOptional(input.defaultModel),
      apiKeyEnvName,
      apiKeyRef: apiKeyEnvName ? `env://${stripEnvPrefix(apiKeyEnvName)}` : undefined
    };

    if (!provider.baseUrl && existing?.baseUrl) {
      provider.baseUrl = existing.baseUrl;
    }
    if (!provider.defaultModel && existing?.defaultModel) {
      provider.defaultModel = existing.defaultModel;
    }

    this.saveModelProvider(provider);
  }

  private saveCompanyProfile(company: CompanyProfile): void {
    const timestamp = this.now();
    this.db
      .prepare(
        `
        INSERT INTO company_profiles (
          company_id,
          name,
          structure,
          boss_role_id,
          ceo_role_id,
          employee_role_ids_json,
          approval_rules_json,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(company_id) DO UPDATE SET
          name = excluded.name,
          structure = excluded.structure,
          boss_role_id = excluded.boss_role_id,
          ceo_role_id = excluded.ceo_role_id,
          employee_role_ids_json = excluded.employee_role_ids_json,
          approval_rules_json = excluded.approval_rules_json,
          updated_at = excluded.updated_at
      `
      )
      .run(
        company.id,
        company.name,
        company.structure,
        company.bossRoleId,
        company.ceoRoleId,
        JSON.stringify(company.employeeRoleIds),
        JSON.stringify(company.approvalRules),
        timestamp,
        timestamp
      );
  }

  private loadCompanyProfile(): CompanyProfile | undefined {
    const row = this.db
      .prepare(
        `
        SELECT
          company_id,
          name,
          structure,
          boss_role_id,
          ceo_role_id,
          employee_role_ids_json,
          approval_rules_json
        FROM company_profiles
        WHERE company_id = 'default_company'
      `
      )
      .get() as CompanyRow | undefined;

    if (!row) {
      return undefined;
    }

    return {
      id: row.company_id,
      name: row.name,
      structure: row.structure,
      bossRoleId: row.boss_role_id,
      ceoRoleId: row.ceo_role_id,
      employeeRoleIds: JSON.parse(row.employee_role_ids_json) as string[],
      approvalRules: JSON.parse(row.approval_rules_json) as CompanyProfile["approvalRules"]
    };
  }

  private saveRoleTemplate(roleTemplate: RoleTemplate): void {
    const timestamp = this.now();
    this.db
      .prepare(
        `
        INSERT INTO role_templates (
          role_template_id,
          display_name,
          category,
          role_template_json,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(role_template_id) DO UPDATE SET
          display_name = excluded.display_name,
          category = excluded.category,
          role_template_json = excluded.role_template_json,
          updated_at = excluded.updated_at
      `
      )
      .run(roleTemplate.id, roleTemplate.displayName, roleTemplate.category, JSON.stringify(roleTemplate), timestamp, timestamp);
  }

  private listRoleTemplates(): RoleTemplate[] {
    const rows = this.db
      .prepare("SELECT role_template_json AS value FROM role_templates ORDER BY role_template_id ASC")
      .all() as unknown as JsonRow[];

    return rows.map((row) => JSON.parse(row.value) as RoleTemplate);
  }

  private saveDefaultEmployeeProfile(roleTemplate: RoleTemplate): void {
    const employeeId = `${roleTemplate.id}_default`;
    const existing = this.loadEmployeeProfile(employeeId);

    if (existing && existing.createdBy !== "system") {
      return;
    }

    const employeeProfile: EmployeeProfile = {
      id: employeeId,
      roleTemplateId: roleTemplate.id,
      displayName: roleTemplate.displayName,
      prompt: roleTemplate.mission,
      capabilities: roleTemplate.defaultCapabilities,
      riskPolicy: roleTemplate.riskPolicy,
      status: existing?.status ?? "active",
      createdBy: "system",
      approvedBy: "boss"
    };
    this.saveEmployeeProfile(employeeProfile);
  }

  private saveEmployeeProfile(employeeProfile: EmployeeProfile): void {
    const timestamp = this.now();
    this.db
      .prepare(
        `
        INSERT INTO employee_profiles (
          employee_id,
          role_template_id,
          display_name,
          status,
          employee_profile_json,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(employee_id) DO UPDATE SET
          role_template_id = excluded.role_template_id,
          display_name = excluded.display_name,
          status = excluded.status,
          employee_profile_json = excluded.employee_profile_json,
          updated_at = excluded.updated_at
      `
      )
      .run(
        employeeProfile.id,
        employeeProfile.roleTemplateId,
        employeeProfile.displayName,
        employeeProfile.status,
        JSON.stringify(employeeProfile),
        timestamp,
        timestamp
      );
  }

  private loadEmployeeProfile(employeeId: string): EmployeeProfile | undefined {
    const row = this.db
      .prepare("SELECT employee_profile_json FROM employee_profiles WHERE employee_id = ?")
      .get(employeeId) as EmployeeRow | undefined;

    return row ? (JSON.parse(row.employee_profile_json) as EmployeeProfile) : undefined;
  }

  private listEmployeeProfiles(): EmployeeProfile[] {
    const rows = this.db
      .prepare("SELECT employee_profile_json AS value FROM employee_profiles ORDER BY employee_id ASC")
      .all() as unknown as JsonRow[];

    return rows.map((row) => JSON.parse(row.value) as EmployeeProfile);
  }

  private saveRuntimeSettings(settings: RuntimeSettings): void {
    this.db
      .prepare(
        `
        INSERT INTO runtime_settings (
          settings_id,
          settings_json,
          updated_at
        )
        VALUES ('default', ?, ?)
        ON CONFLICT(settings_id) DO UPDATE SET
          settings_json = excluded.settings_json,
          updated_at = excluded.updated_at
      `
      )
      .run(JSON.stringify(settings), this.now());
  }

  private loadRuntimeSettings(): RuntimeSettings | undefined {
    const row = this.db
      .prepare("SELECT settings_json AS value FROM runtime_settings WHERE settings_id = 'default'")
      .get() as JsonRow | undefined;

    return row ? (JSON.parse(row.value) as RuntimeSettings) : undefined;
  }

  private saveModelProvider(provider: ModelProviderSetting): void {
    const persistedProvider = stripProviderRuntimeStatus(provider);
    this.db
      .prepare(
        `
        INSERT INTO model_provider_settings (
          provider_id,
          display_name,
          enabled,
          provider_json,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(provider_id) DO UPDATE SET
          display_name = excluded.display_name,
          enabled = excluded.enabled,
          provider_json = excluded.provider_json,
          updated_at = excluded.updated_at
      `
      )
      .run(
        persistedProvider.providerId,
        persistedProvider.displayName,
        persistedProvider.enabled ? 1 : 0,
        JSON.stringify(persistedProvider),
        this.now()
      );
  }

  private listModelProviders(): ModelProviderSetting[] {
    const rows = this.db
      .prepare("SELECT provider_json AS value FROM model_provider_settings ORDER BY provider_id ASC")
      .all() as unknown as JsonRow[];

    return rows.map((row) => withProviderRuntimeStatus(JSON.parse(row.value) as ModelProviderSetting));
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS company_profiles (
        company_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        structure TEXT NOT NULL,
        boss_role_id TEXT NOT NULL,
        ceo_role_id TEXT NOT NULL,
        employee_role_ids_json TEXT NOT NULL,
        approval_rules_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS role_templates (
        role_template_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        category TEXT NOT NULL,
        role_template_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS employee_profiles (
        employee_id TEXT PRIMARY KEY,
        role_template_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        employee_profile_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_employee_profiles_role_status
        ON employee_profiles(role_template_id, status);

      CREATE TABLE IF NOT EXISTS runtime_settings (
        settings_id TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS model_provider_settings (
        provider_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        enabled INTEGER NOT NULL,
        provider_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private transaction(action: () => void): void {
    this.db.exec("BEGIN IMMEDIATE");

    try {
      action();
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
}

class DesktopTaskRunDatabase {
  private readonly db: DatabaseSync;

  constructor(filename: string) {
    this.db = new DatabaseSync(filename);
    this.initialize();
  }

  listTaskRuns(): DesktopTaskRunSummary[] {
    const rows = this.db
      .prepare(
        `
        SELECT
          task_runs.task_run_id,
          task_runs.status,
          task_runs.plan_json,
          task_runs.pending_approval_json,
          task_runs.artifact_refs_json,
          task_runs.updated_at,
          COUNT(task_events.id) AS event_count
        FROM task_runs
        LEFT JOIN task_events ON task_events.task_run_id = task_runs.task_run_id
        GROUP BY task_runs.task_run_id
        ORDER BY task_runs.updated_at DESC
        LIMIT 10
      `
      )
      .all() as unknown as TaskRunRow[];

    return rows.map((row) => {
      const plan = JSON.parse(row.plan_json) as { title?: string };
      const artifactRefs = JSON.parse(row.artifact_refs_json) as unknown[];

      return {
        id: row.task_run_id,
        title: plan.title ?? row.task_run_id,
        status: row.status,
        pendingApproval: Boolean(row.pending_approval_json),
        artifactCount: artifactRefs.length,
        eventCount: row.event_count,
        updatedAt: row.updated_at
      };
    });
  }

  loadActiveTaskRun(): DesktopActiveTaskRun | undefined {
    const row = this.db
      .prepare(
        `
        SELECT
          task_runs.task_run_id,
          task_runs.status,
          task_runs.plan_json,
          task_runs.pending_approval_json,
          task_runs.artifact_refs_json,
          task_runs.updated_at,
          task_snapshots.board_json,
          (
            SELECT COUNT(*)
            FROM task_events
            WHERE task_events.task_run_id = task_runs.task_run_id
          ) AS event_count
        FROM task_runs
        LEFT JOIN task_snapshots ON task_snapshots.task_run_id = task_runs.task_run_id
        ORDER BY task_runs.updated_at DESC
        LIMIT 1
      `
      )
      .get() as ActiveTaskRunRow | undefined;

    if (!row) {
      return undefined;
    }

    const plan = JSON.parse(row.plan_json) as {
      id: string;
      title: string;
      goal: string;
      stages: Array<{
        id: string;
        title: string;
        goal: string;
        workItems: Array<{
          id: string;
          title: string;
          goal: string;
          assignedRoleId: string;
          acceptanceCriteria: string[];
          artifactRefs: DesktopArtifactRef[];
        }>;
      }>;
    };
    const board = row.board_json
      ? (JSON.parse(row.board_json) as {
          items: Array<{
            workItem: { id: string };
            status: string;
            output?: string;
            error?: string;
            artifactRefs: DesktopArtifactRef[];
          }>;
        })
      : { items: [] };
    const boardByWorkItemId = new Map(board.items.map((item) => [item.workItem.id, item]));
    const eventRows = this.db
      .prepare("SELECT event_json FROM task_events WHERE task_run_id = ? ORDER BY sequence ASC")
      .all(row.task_run_id) as unknown as TaskEventRow[];
    const pendingApproval = row.pending_approval_json
      ? (JSON.parse(row.pending_approval_json) as DesktopPendingApproval)
      : undefined;

    return {
      id: row.task_run_id,
      title: plan.title,
      goal: plan.goal,
      status: row.status,
      stages: plan.stages.map((stage) => ({
        id: stage.id,
        title: stage.title,
        goal: stage.goal,
        workItems: stage.workItems.map((workItem) => {
          const boardItem = boardByWorkItemId.get(workItem.id);

          return {
            id: workItem.id,
            title: workItem.title,
            goal: workItem.goal,
            assignedRoleId: workItem.assignedRoleId,
            status: boardItem?.status ?? "queued",
            acceptanceCriteria: workItem.acceptanceCriteria,
            output: boardItem?.output,
            error: boardItem?.error,
            artifactRefs: boardItem?.artifactRefs ?? workItem.artifactRefs ?? []
          };
        })
      })),
      pendingApproval,
      artifactRefs: JSON.parse(row.artifact_refs_json) as DesktopArtifactRef[],
      events: eventRows.map((eventRow) => JSON.parse(eventRow.event_json) as DesktopTaskRunEvent),
      updatedAt: row.updated_at
    };
  }

  close(): void {
    this.db.close();
  }

  private initialize(): void {
    this.db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS task_runs (
        task_run_id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        pending_approval_json TEXT,
        artifact_refs_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS task_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_run_id TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        event_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(task_run_id, sequence),
        FOREIGN KEY(task_run_id) REFERENCES task_runs(task_run_id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_task_events_task_run_sequence
        ON task_events(task_run_id, sequence);

      CREATE TABLE IF NOT EXISTS agent_run_results (
        task_run_id TEXT NOT NULL,
        run_id TEXT NOT NULL,
        status TEXT NOT NULL,
        result_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY(task_run_id, run_id),
        FOREIGN KEY(task_run_id) REFERENCES task_runs(task_run_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS task_snapshots (
        task_run_id TEXT PRIMARY KEY,
        board_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(task_run_id) REFERENCES task_runs(task_run_id) ON DELETE CASCADE
      );
    `);
  }
}

function createCompanyProfile(seed: RegistrySeed): CompanyProfile {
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

function createDefaultRuntimeSettings(): RuntimeSettings {
  return {
    defaultApprovalMode: "audit",
    maxConcurrentWorkItems: 2,
    maxModelTurns: 4,
    maxToolCalls: 3,
    maxRuntimeMs: 10_000
  };
}

function createDefaultModelProviders(): ModelProviderSetting[] {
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

function withProviderRuntimeStatus(provider: ModelProviderSetting): ModelProviderSetting {
  const credentialEnvName = normalizedOptional(provider.apiKeyEnvName ?? provider.apiKeyRef);

  return {
    ...provider,
    adapterKind: providerAdapterKind(provider),
    credentialEnvName: credentialEnvName ? stripEnvPrefix(credentialEnvName) : undefined,
    credentialAvailable: credentialEnvName ? Boolean(process.env[stripEnvPrefix(credentialEnvName)]) : false
  };
}

function stripProviderRuntimeStatus(provider: ModelProviderSetting): ModelProviderSetting {
  return {
    providerId: provider.providerId,
    displayName: provider.displayName,
    enabled: provider.enabled,
    baseUrl: provider.baseUrl,
    defaultModel: provider.defaultModel,
    apiKeyEnvName: provider.apiKeyEnvName,
    apiKeyRef: provider.apiKeyRef
  };
}

function providerAdapterKind(provider: ModelProviderSetting): "openai_compatible" | "claude_messages" {
  const identity = `${provider.providerId} ${provider.displayName}`.toLowerCase();
  return identity.includes("anthropic") || identity.includes("claude") ? "claude_messages" : "openai_compatible";
}

function normalizedOptional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function stripEnvPrefix(value: string): string {
  return value.startsWith("env://") ? value.slice("env://".length) : value;
}

function isTruthyEnv(value: string | undefined): boolean {
  return value ? ["1", "true", "yes", "on"].includes(value.trim().toLowerCase()) : false;
}
