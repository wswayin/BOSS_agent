import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { approveAgentProposal, createAgentCreationProposal } from "../src/domain/hr.ts";
import type { RegistrySeed } from "../src/domain/registry.ts";
import { SQLiteRegistryStore } from "../src/persistence/sqliteRegistryStore.ts";
import { EnvCredentialResolver } from "../src/security/credentialResolver.ts";

const seedPath = resolve(process.cwd(), "config/default-agents.json");
const seed = JSON.parse(await readFile(seedPath, "utf8")) as RegistrySeed;
const dbDir = await mkdtemp(join(tmpdir(), "boss-agent-registry-"));
const dbPath = join(dbDir, "registry.sqlite");

try {
  const firstStore = new SQLiteRegistryStore({ filename: dbPath });
  const seeded = firstStore.seedFromRegistry(seed);

  assert(seeded.company.name === "Default BOSS Agent Company", "Seeded company name should match default seed.");
  assert(seeded.roleTemplates.length === 5, "Seeded role templates should include five default roles.");
  assert(seeded.employeeProfiles.length === 5, "Seeded employee profiles should include five default employees.");
  assert(seeded.modelProviders.some((provider) => provider.providerId === "openai"), "OpenAI provider setting should be seeded.");
  firstStore.close();

  const secondStore = new SQLiteRegistryStore({ filename: dbPath });
  const loaded = secondStore.loadSnapshot();
  assert(loaded, "Registry snapshot should load after reopening the database.");
  assert(loaded.company.ceoRoleId === "ceo", "Loaded company should preserve CEO role id.");
  assert(loaded.roleTemplates.some((role) => role.id === "qa_delivery"), "Loaded role templates should include QA & Delivery.");
  assert(loaded.employeeProfiles.some((employee) => employee.id === "developer_default"), "Loaded employees should include default Developer.");
  assert(loaded.runtimeSettings.defaultApprovalMode === "audit", "Loaded runtime settings should default to audit mode.");

  const developerRole = secondStore.getRoleTemplate("developer");
  assert(developerRole, "Developer role template should be loadable.");

  const proposal = createAgentCreationProposal({
    requestedBy: "ceo",
    roleTemplate: developerRole,
    employeeName: "Backend Developer",
    prompt: "Build backend services inside approved workspace and permission boundaries.",
    rationale: "The company needs a specialized backend implementation employee.",
    expectedUseCases: ["API implementation", "Persistence layer implementation"],
    risks: ["May request command execution", "May request workspace writes"]
  });
  const approvedEmployee = approveAgentProposal(proposal);
  assert(
    approvedEmployee.modelProviderId === "openai" && approvedEmployee.modelName === "gpt-4.1",
    "Approved HR-created employees should carry default model configuration."
  );
  secondStore.saveEmployeeProfile(approvedEmployee);

  const updatedSettings = {
    ...loaded.runtimeSettings,
    maxConcurrentWorkItems: 3
  };
  secondStore.saveRuntimeSettings(updatedSettings);

  const openaiProvider = loaded.modelProviders.find((provider) => provider.providerId === "openai");
  assert(openaiProvider, "OpenAI provider should exist before update.");
  secondStore.saveModelProvider({
    ...openaiProvider,
    enabled: true,
    baseUrl: "https://api.openai.com/v1",
    apiKeyEnvName: "OPENAI_API_KEY",
    apiKeyRef: "wincred://boss-agent/openai"
  });
  secondStore.saveModelProvider({
    providerId: "custom_openai_compatible",
    displayName: "Custom OpenAI-Compatible",
    enabled: true,
    baseUrl: "https://llm-gateway.example.test/v1",
    defaultModel: "custom-chat-model",
    apiKeyEnvName: "CUSTOM_OPENAI_API_KEY",
    apiKeyRef: "env://CUSTOM_OPENAI_API_KEY"
  });
  secondStore.close();

  const finalStore = new SQLiteRegistryStore({ filename: dbPath });
  const finalSnapshot = finalStore.loadSnapshot();
  assert(finalSnapshot, "Final registry snapshot should load.");
  assert(
    finalSnapshot.employeeProfiles.some((employee) => employee.id === "backend_developer" && employee.approvedBy === "boss"),
    "Approved HR-created employee should persist."
  );
  assert(finalSnapshot.runtimeSettings.maxConcurrentWorkItems === 3, "Updated runtime settings should persist.");
  assert(
    finalSnapshot.modelProviders.some(
      (provider) => provider.providerId === "openai" && provider.enabled && provider.apiKeyRef === "wincred://boss-agent/openai"
    ),
    "Updated OpenAI provider reference should persist without storing a raw key."
  );
  const customProvider = finalSnapshot.modelProviders.find((provider) => provider.providerId === "custom_openai_compatible");
  assert(customProvider, "Custom OpenAI-compatible provider should persist.");
  assert(customProvider.baseUrl === "https://llm-gateway.example.test/v1", "Custom provider base URL should persist.");
  assert(customProvider.apiKeyEnvName === "CUSTOM_OPENAI_API_KEY", "Custom provider env key name should persist.");
  assert(!JSON.stringify(customProvider).includes("custom-secret-value"), "Provider settings must not contain raw API keys.");

  const previousCustomKey = process.env.CUSTOM_OPENAI_API_KEY;
  process.env.CUSTOM_OPENAI_API_KEY = "custom-secret-value";
  const resolver = new EnvCredentialResolver();
  const check = resolver.check(customProvider);
  assert(check.ok && check.envName === "CUSTOM_OPENAI_API_KEY", "Credential resolver should find the configured env var.");
  const resolved = resolver.resolve(customProvider);
  assert(resolved.envName === "CUSTOM_OPENAI_API_KEY", "Resolved credential should report env name.");
  assert(resolved.value === "custom-secret-value", "Resolved credential should read env value for runtime use.");
  if (previousCustomKey === undefined) {
    delete process.env.CUSTOM_OPENAI_API_KEY;
  } else {
    process.env.CUSTOM_OPENAI_API_KEY = previousCustomKey;
  }
  assert(finalStore.listActiveEmployeeProfiles().length === 6, "Active employee list should include the approved new employee.");
  finalStore.close();

  console.log("Registry persistence smoke passed.");
} finally {
  await rm(dbDir, { recursive: true, force: true });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
