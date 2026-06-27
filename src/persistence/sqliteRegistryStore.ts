import { DatabaseSync } from "node:sqlite";
import type { EmployeeAgentProfile, RoleTemplate } from "../domain/personnel.ts";
import {
  createCompanyProfileFromSeed,
  createDefaultEmployeeProfiles,
  createDefaultModelProviders,
  createDefaultRuntimeSettings,
  type CompanyProfile,
  type ModelProviderSetting,
  type RegistrySeed,
  type RegistrySnapshot,
  type RuntimeSettings
} from "../domain/registry.ts";

export interface SQLiteRegistryStoreOptions {
  filename: string;
  now?: () => string;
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

interface RoleTemplateRow {
  role_template_json: string;
}

interface EmployeeProfileRow {
  employee_profile_json: string;
}

interface RuntimeSettingsRow {
  settings_json: string;
}

interface ModelProviderRow {
  provider_json: string;
}

export class SQLiteRegistryStore {
  private readonly db: DatabaseSync;
  private readonly now: () => string;

  constructor(options: SQLiteRegistryStoreOptions) {
    this.db = new DatabaseSync(options.filename);
    this.now = options.now ?? (() => new Date().toISOString());
    this.initialize();
  }

  seedFromRegistry(seed: RegistrySeed): RegistrySnapshot {
    const company = createCompanyProfileFromSeed(seed);
    const employeeProfiles = createDefaultEmployeeProfiles(seed.roleTemplates);
    const runtimeSettings = createDefaultRuntimeSettings();
    const modelProviders = createDefaultModelProviders();

    this.transaction(() => {
      this.saveCompanyProfile(company);

      for (const roleTemplate of seed.roleTemplates) {
        this.saveRoleTemplate(roleTemplate);
      }

      for (const employeeProfile of employeeProfiles) {
        this.saveEmployeeProfile(employeeProfile);
      }

      this.saveRuntimeSettings(runtimeSettings);

      for (const provider of modelProviders) {
        this.saveModelProvider(provider);
      }
    });

    return {
      company,
      roleTemplates: seed.roleTemplates,
      employeeProfiles,
      runtimeSettings,
      modelProviders
    };
  }

  saveCompanyProfile(company: CompanyProfile): void {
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

  loadCompanyProfile(companyId = "default_company"): CompanyProfile | undefined {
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
        WHERE company_id = ?
      `
      )
      .get(companyId) as CompanyRow | undefined;

    if (!row) {
      return undefined;
    }

    return {
      id: row.company_id,
      name: row.name,
      structure: row.structure,
      bossRoleId: row.boss_role_id,
      ceoRoleId: row.ceo_role_id,
      employeeRoleIds: JSON.parse(row.employee_role_ids_json),
      approvalRules: JSON.parse(row.approval_rules_json)
    };
  }

  saveRoleTemplate(roleTemplate: RoleTemplate): void {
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
      .run(
        roleTemplate.id,
        roleTemplate.displayName,
        roleTemplate.category,
        JSON.stringify(roleTemplate),
        timestamp,
        timestamp
      );
  }

  listRoleTemplates(): RoleTemplate[] {
    const rows = this.db
      .prepare("SELECT role_template_json FROM role_templates ORDER BY role_template_id ASC")
      .all() as unknown as RoleTemplateRow[];

    return rows.map((row) => JSON.parse(row.role_template_json) as RoleTemplate);
  }

  getRoleTemplate(roleTemplateId: string): RoleTemplate | undefined {
    const row = this.db
      .prepare("SELECT role_template_json FROM role_templates WHERE role_template_id = ?")
      .get(roleTemplateId) as RoleTemplateRow | undefined;

    return row ? (JSON.parse(row.role_template_json) as RoleTemplate) : undefined;
  }

  saveEmployeeProfile(employeeProfile: EmployeeAgentProfile): void {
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

  listEmployeeProfiles(): EmployeeAgentProfile[] {
    const rows = this.db
      .prepare("SELECT employee_profile_json FROM employee_profiles ORDER BY employee_id ASC")
      .all() as unknown as EmployeeProfileRow[];

    return rows.map((row) => JSON.parse(row.employee_profile_json) as EmployeeAgentProfile);
  }

  listActiveEmployeeProfiles(): EmployeeAgentProfile[] {
    const rows = this.db
      .prepare("SELECT employee_profile_json FROM employee_profiles WHERE status = 'active' ORDER BY employee_id ASC")
      .all() as unknown as EmployeeProfileRow[];

    return rows.map((row) => JSON.parse(row.employee_profile_json) as EmployeeAgentProfile);
  }

  getEmployeeProfile(employeeId: string): EmployeeAgentProfile | undefined {
    const row = this.db
      .prepare("SELECT employee_profile_json FROM employee_profiles WHERE employee_id = ?")
      .get(employeeId) as EmployeeProfileRow | undefined;

    return row ? (JSON.parse(row.employee_profile_json) as EmployeeAgentProfile) : undefined;
  }

  saveRuntimeSettings(settings: RuntimeSettings): void {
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

  loadRuntimeSettings(): RuntimeSettings | undefined {
    const row = this.db
      .prepare("SELECT settings_json FROM runtime_settings WHERE settings_id = 'default'")
      .get() as RuntimeSettingsRow | undefined;

    return row ? (JSON.parse(row.settings_json) as RuntimeSettings) : undefined;
  }

  saveModelProvider(provider: ModelProviderSetting): void {
    const timestamp = this.now();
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
      .run(provider.providerId, provider.displayName, provider.enabled ? 1 : 0, JSON.stringify(provider), timestamp);
  }

  listModelProviders(): ModelProviderSetting[] {
    const rows = this.db
      .prepare("SELECT provider_json FROM model_provider_settings ORDER BY provider_id ASC")
      .all() as unknown as ModelProviderRow[];

    return rows.map((row) => JSON.parse(row.provider_json) as ModelProviderSetting);
  }

  loadSnapshot(companyId = "default_company"): RegistrySnapshot | undefined {
    const company = this.loadCompanyProfile(companyId);
    const runtimeSettings = this.loadRuntimeSettings();

    if (!company || !runtimeSettings) {
      return undefined;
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
