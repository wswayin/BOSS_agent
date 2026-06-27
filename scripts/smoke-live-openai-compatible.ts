import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import type { ModelProviderSetting } from "../src/domain/registry.ts";
import { OpenAICompatibleModelAdapter } from "../src/model-providers/openAICompatibleAdapter.ts";
import { FetchJsonTransport } from "../src/model-providers/jsonTransport.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { AgentRunContext } from "../src/runtime/events.ts";
import { EnvCredentialResolver } from "../src/security/credentialResolver.ts";

const RUN_FLAG_ENV = "BOSS_RUN_LIVE_PROVIDER_SMOKE";
const BASE_URL_ENV = "CUSTOM_OPENAI_BASE_URL";
const MODEL_ENV = "CUSTOM_OPENAI_MODEL";
const API_KEY_ENV_NAME_ENV = "CUSTOM_OPENAI_API_KEY_ENV";
const DEFAULT_API_KEY_ENV = "CUSTOM_OPENAI_API_KEY";
const TIMEOUT_ENV = "CUSTOM_OPENAI_TIMEOUT_MS";

await loadLocalEnvFiles([".env.local", ".env"]);

if (process.env[RUN_FLAG_ENV] !== "1") {
  console.log(
    `Live OpenAI-compatible smoke skipped. Set ${RUN_FLAG_ENV}=1, ${BASE_URL_ENV}, ${MODEL_ENV}, and ${DEFAULT_API_KEY_ENV} to run it.`
  );
  process.exit(0);
}

const baseUrl = requireEnv(BASE_URL_ENV);
const model = requireEnv(MODEL_ENV);
const apiKeyEnvName = process.env[API_KEY_ENV_NAME_ENV]?.trim() || DEFAULT_API_KEY_ENV;
const timeoutMs = parsePositiveInteger(process.env[TIMEOUT_ENV], 30_000);

if (!process.env[apiKeyEnvName]) {
  throw new Error(`Missing API key environment variable: ${apiKeyEnvName}`);
}

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};
const provider: ModelProviderSetting = {
  providerId: "custom_openai_compatible_live",
  displayName: "Custom OpenAI-compatible Provider",
  enabled: true,
  baseUrl,
  defaultModel: model,
  apiKeyEnvName,
  apiKeyRef: `env://${apiKeyEnvName}`
};
const adapter = new OpenAICompatibleModelAdapter({
  provider,
  transport: new FetchJsonTransport({ timeoutMs }),
  credentialResolver: new EnvCredentialResolver()
});
const harness = new AgentRunHarness({
  model: adapter,
  tools: []
});

const result = await harness.run(createContext(createSystemAgent("developer")));

assert(result.status === "completed", `Live smoke should complete, received status: ${result.status}`);
assert(
  result.events.some((event) => event.type === "model.requested"),
  "Live smoke should make one model request."
);

console.log("Live OpenAI-compatible smoke passed.");

function createSystemAgent(roleId: string): EmployeeAgentProfile {
  const role = registry.roleTemplates.find((candidate) => candidate.id === roleId);
  if (!role) {
    throw new Error(`Missing role template: ${roleId}`);
  }

  return {
    id: `${roleId}_default`,
    roleTemplateId: roleId,
    displayName: role.displayName,
    prompt: [
      role.mission,
      "For this health check, do not request tools. Return one concise sentence confirming the provider is reachable."
    ].join("\n"),
    capabilities: role.defaultCapabilities,
    riskPolicy: role.riskPolicy,
    status: "active",
    createdBy: "system",
    approvedBy: "boss"
  };
}

function createContext(agent: EmployeeAgentProfile): AgentRunContext {
  return {
    runId: "run_live_openai_compatible_smoke",
    agent,
    approvalMode: "auto",
    budget: {
      maxModelTurns: 1,
      maxToolCalls: 0,
      maxRuntimeMs: 60_000
    },
    contextSummary: "Live smoke test for a custom OpenAI-compatible model provider.",
    artifactRefs: [],
    workItem: {
      id: "wi_live_openai_compatible_smoke",
      title: "Check live OpenAI-compatible provider",
      goal: "Return one short health-check response without using tools.",
      acceptanceCriteria: ["The model returns a final response.", "No tool call is requested."],
      assignedRoleId: "developer",
      inputSummary: "The Boss explicitly opted into a live provider smoke test.",
      artifactRefs: []
    }
  };
}

async function loadLocalEnvFiles(paths: string[]): Promise<void> {
  for (const path of paths) {
    try {
      const content = await readFile(resolve(process.cwd(), path), "utf8");
      applyEnvFile(content);
    } catch (error) {
      if (!isFileMissing(error)) {
        throw error;
      }
    }
  }
}

function applyEnvFile(content: string): void {
  for (const line of content.split(/\r?\n/)) {
    const parsed = parseEnvLine(line);
    if (!parsed || process.env[parsed.key] !== undefined) {
      continue;
    }

    process.env[parsed.key] = parsed.value;
  }
}

function parseEnvLine(line: string): { key: string; value: string } | undefined {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) {
    return undefined;
  }

  const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed);
  if (!match) {
    return undefined;
  }

  return {
    key: match[1],
    value: parseEnvValue(match[2])
  };
}

function parseEnvValue(rawValue: string): string {
  let value = rawValue.trim();
  const quote = value[0];
  const isQuoted = (quote === '"' || quote === "'") && value.endsWith(quote);

  if (isQuoted) {
    value = value.slice(1, -1);
    return quote === '"' ? value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, "\t") : value;
  }

  return value.replace(/\s+#.*$/, "").trim();
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function parsePositiveInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${TIMEOUT_ENV} must be a positive integer.`);
  }

  return parsed;
}

function isFileMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
