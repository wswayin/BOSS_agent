import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  createDesktopEmployee,
  createDesktopTaskRunSnapshot,
  createDesktopWorkspaceSnapshot,
  resolveDesktopEmployeeApproval,
  updateDesktopEmployeeModel,
  updateDesktopModelProvider
} from "../electron/desktopWorkspace.ts";

const dbDir = await mkdtemp(join(tmpdir(), "boss-agent-desktop-workspace-"));
const previousProviderConfigKey = process.env.DESKTOP_PROVIDER_CONFIG_KEY;

try {
  process.env.DESKTOP_PROVIDER_CONFIG_KEY = "desktop-provider-config-secret";

  const firstSnapshot = createDesktopWorkspaceSnapshot({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.000Z"
  });

  assert(
    firstSnapshot.company.structure === "Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR",
    "Desktop workspace should load the role structure without Agent suffixes."
  );
  assert(firstSnapshot.employeeProfiles.length === 5, "Desktop workspace should seed default employees.");
  assert(
    firstSnapshot.employeeProfiles.every((employee) => !/\bAgent$/i.test(employee.displayName)),
    "Default employee display names should not use an Agent suffix."
  );
  assert(
    firstSnapshot.employeeProfiles.every((employee) => employee.modelProviderId === "openai" && employee.modelName === "gpt-4.1"),
    "Default employees should initialize with a default model configuration."
  );
  assert(firstSnapshot.taskRuns.length === 0, "Fresh desktop task-run database should start empty.");
  assert(!firstSnapshot.liveProviderExecutionEnabled, "Desktop live provider execution should default to off.");
  assert(
    firstSnapshot.liveProviderExecutionStatus.source === "off",
    "Desktop live provider status should identify the default off source."
  );
  assert(
    firstSnapshot.modelProviders.every((provider) => typeof provider.credentialAvailable === "boolean"),
    "Desktop workspace should expose provider credential availability without exposing values."
  );

  const updatedProviderSnapshot = updateDesktopModelProvider({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.500Z",
    provider: {
      providerId: "openai",
      displayName: "OpenAI",
      enabled: true,
      baseUrl: "http://127.0.0.1:9999/v1",
      defaultModel: "desktop-config-smoke",
      apiKeyEnvName: "DESKTOP_PROVIDER_CONFIG_KEY"
    }
  });
  const updatedOpenAIProvider = updatedProviderSnapshot.modelProviders.find((provider) => provider.providerId === "openai");
  assert(updatedOpenAIProvider?.enabled, "Desktop provider update should enable the selected provider.");
  assert(
    updatedOpenAIProvider.baseUrl === "http://127.0.0.1:9999/v1",
    "Desktop provider update should persist the base URL."
  );
  assert(
    updatedOpenAIProvider.apiKeyRef === "env://DESKTOP_PROVIDER_CONFIG_KEY",
    "Desktop provider update should persist only an env credential reference."
  );
  assert(
    updatedOpenAIProvider.credentialAvailable,
    "Desktop provider update should expose env-var credential availability after reload."
  );
  assert(
    updatedProviderSnapshot.liveProviderExecutionStatus.readyProviderCount >= 1,
    "Desktop live provider status should count runnable providers."
  );
  assert(
    !JSON.stringify(updatedOpenAIProvider).includes("sk-"),
    "Desktop provider snapshot should not include raw API key values."
  );
  assertThrows(
    () =>
      updateDesktopModelProvider({
        dbDir,
        projectRoot: process.cwd(),
        provider: {
          providerId: "unsafe-http",
          enabled: true,
          baseUrl: "http://example.com/v1",
          defaultModel: "unsafe"
        }
      }),
    "Remote cleartext provider URLs should be rejected."
  );
  assertThrows(
    () =>
      updateDesktopModelProvider({
        dbDir,
        projectRoot: process.cwd(),
        provider: {
          providerId: "unsafe-scheme",
          enabled: true,
          baseUrl: "file:///tmp/provider",
          defaultModel: "unsafe"
        }
      }),
    "Non-HTTP provider URL schemes should be rejected."
  );

  const bossEmployeeSnapshot = createDesktopEmployee({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.550Z",
    employee: {
      displayName: "Boss Created Developer",
      roleTemplateId: "developer",
      createdBy: "boss",
      modelProviderId: "openai",
      modelName: "desktop-config-smoke"
    }
  });
  const bossCreatedEmployee = bossEmployeeSnapshot.employeeProfiles.find(
    (employee) => employee.displayName === "Boss Created Developer"
  );
  assert(bossCreatedEmployee?.status === "active", "Boss-created employees should be active immediately.");
  assert(bossCreatedEmployee.approvedBy === "boss", "Boss-created employees should be Boss-approved.");

  const hrEmployeeSnapshot = createDesktopEmployee({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.560Z",
    employee: {
      displayName: "HR Draft Reviewer",
      roleTemplateId: "qa_delivery",
      createdBy: "hr",
      modelProviderId: "anthropic",
      modelName: "desktop-hr-draft-smoke"
    }
  });
  const hrDraftEmployee = hrEmployeeSnapshot.employeeProfiles.find((employee) => employee.displayName === "HR Draft Reviewer");
  assert(hrDraftEmployee?.status === "draft", "HR-created employees should remain draft proposals.");
  assert(hrDraftEmployee.approvedBy === undefined, "HR-created draft employees should not be auto-approved.");

  const approvedHrSnapshot = resolveDesktopEmployeeApproval({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.565Z",
    employee: {
      employeeId: hrDraftEmployee.id,
      approved: true
    }
  });
  const approvedHrEmployee = approvedHrSnapshot.employeeProfiles.find((employee) => employee.id === hrDraftEmployee.id);
  assert(approvedHrEmployee?.status === "active", "Boss approval should activate an HR draft employee.");
  assert(approvedHrEmployee.approvedBy === "boss", "Approved HR employees should record Boss approval.");

  const rejectedDraftSnapshot = createDesktopEmployee({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.566Z",
    employee: {
      displayName: "HR Rejected Reviewer",
      roleTemplateId: "qa_delivery",
      createdBy: "hr"
    }
  });
  const rejectedDraft = rejectedDraftSnapshot.employeeProfiles.find((employee) => employee.displayName === "HR Rejected Reviewer");
  const rejectedHrSnapshot = resolveDesktopEmployeeApproval({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.567Z",
    employee: {
      employeeId: rejectedDraft.id,
      approved: false
    }
  });
  assert(
    rejectedHrSnapshot.employeeProfiles.find((employee) => employee.id === rejectedDraft.id)?.status === "disabled",
    "Boss rejection should persist the HR draft as disabled."
  );

  const employeeModelSnapshot = updateDesktopEmployeeModel({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.570Z",
    employee: {
      employeeId: bossCreatedEmployee.id,
      modelProviderId: "anthropic",
      modelName: "desktop-employee-model-smoke"
    }
  });
  const updatedBossEmployee = employeeModelSnapshot.employeeProfiles.find(
    (employee) => employee.id === bossCreatedEmployee.id
  );
  assert(
    updatedBossEmployee?.modelProviderId === "anthropic" &&
      updatedBossEmployee.modelName === "desktop-employee-model-smoke",
    "Employee model updates should persist to the registry snapshot."
  );

  setWinCredProvider(firstSnapshot.registryDbPath);
  const winCredSnapshot = createDesktopWorkspaceSnapshot({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.625Z"
  });
  const winCredProvider = winCredSnapshot.modelProviders.find((provider) => provider.providerId === "anthropic");
  assert(winCredProvider?.credentialSource === "wincred", "Desktop snapshot should annotate wincred credential source.");
  assert(
    winCredProvider.credentialTargetName === "BOSS Agent/Desktop Smoke",
    "Desktop snapshot should expose only the wincred target name."
  );
  assert(
    winCredProvider.apiKeyRef === "wincred://BOSS%20Agent%2FDesktop%20Smoke",
    "Desktop snapshot should preserve wincred credential references."
  );

  const preservedWinCredSnapshot = updateDesktopModelProvider({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.650Z",
    provider: {
      providerId: "anthropic",
      displayName: "Claude",
      enabled: true,
      baseUrl: "https://api.anthropic.com",
      defaultModel: "desktop-wincred-smoke"
    }
  });
  const preservedWinCredProvider = preservedWinCredSnapshot.modelProviders.find((provider) => provider.providerId === "anthropic");
  assert(
    preservedWinCredProvider?.apiKeyRef === "wincred://BOSS%20Agent%2FDesktop%20Smoke",
    "Desktop provider update should preserve an existing wincred credential reference when no env var is provided."
  );

  const liveSessionSnapshot = createDesktopWorkspaceSnapshot({
    dbDir,
    projectRoot: process.cwd(),
    liveProviderExecutionSessionEnabled: true,
    now: () => "2026-06-27T12:00:00.750Z"
  });
  assert(liveSessionSnapshot.liveProviderExecutionEnabled, "Session opt-in should enable live provider execution.");
  assert(
    liveSessionSnapshot.liveProviderExecutionStatus.source === "session",
    "Session opt-in should be reflected as the live execution source."
  );
  assert(
    liveSessionSnapshot.liveProviderExecutionStatus.selectedProviderReady,
    "Session opt-in status should retain provider readiness details."
  );

  const taskDb = new DatabaseSync(firstSnapshot.taskRunDbPath);
  taskDb
    .prepare(
      `
      INSERT INTO task_runs (
        task_run_id,
        status,
        plan_json,
        pending_approval_json,
        artifact_refs_json,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
    )
    .run(
      "task_desktop_smoke",
      "completed",
      JSON.stringify({
        id: "task_desktop_smoke",
        title: "Desktop persistence smoke",
        goal: "Verify desktop workspace snapshot reads task-run persistence.",
        stages: []
      }),
      null,
      JSON.stringify([]),
      "2026-06-27T12:00:00.000Z",
      "2026-06-27T12:00:00.000Z"
    );
  taskDb.close();

  const secondSnapshot = createDesktopWorkspaceSnapshot({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:01.000Z"
  });

  assert(secondSnapshot.taskRuns.length === 1, "Desktop workspace should list persisted task runs.");
  assert(
    secondSnapshot.taskRuns[0].title === "Desktop persistence smoke",
    "Desktop task-run summary should use the persisted plan title."
  );
  const selectedTaskSnapshot = createDesktopTaskRunSnapshot({
    dbDir,
    projectRoot: process.cwd(),
    taskRunId: "task_desktop_smoke",
    now: () => "2026-06-27T12:00:01.100Z"
  });
  assert(
    selectedTaskSnapshot.activeTaskRun?.id === "task_desktop_smoke",
    "Desktop workspace should load a requested historical task run by id."
  );

  console.log("Desktop workspace smoke passed.");
} finally {
  restoreEnv("DESKTOP_PROVIDER_CONFIG_KEY", previousProviderConfigKey);
  await rm(dbDir, { recursive: true, force: true });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertThrows(action: () => unknown, message: string): void {
  try {
    action();
  } catch {
    return;
  }

  throw new Error(message);
}

function restoreEnv(name: string, previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = previous;
  }
}

function setWinCredProvider(registryDbPath: string): void {
  const db = new DatabaseSync(registryDbPath);

  try {
    const provider = {
      providerId: "anthropic",
      displayName: "Claude",
      enabled: true,
      baseUrl: "https://api.anthropic.com",
      defaultModel: "desktop-wincred-smoke",
      apiKeyRef: "wincred://BOSS%20Agent%2FDesktop%20Smoke"
    };

    db.prepare(
      `
      UPDATE model_provider_settings
      SET enabled = 1,
          provider_json = ?,
          updated_at = ?
      WHERE provider_id = 'anthropic'
    `
    ).run(JSON.stringify(provider), "2026-06-27T12:00:00.600Z");
  } finally {
    db.close();
  }
}
