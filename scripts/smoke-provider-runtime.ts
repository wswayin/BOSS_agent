import type { EmployeeAgentProfile } from "../src/domain/personnel.ts";
import type { ModelProviderSetting } from "../src/domain/registry.ts";
import { MockJsonTransport } from "../src/model-providers/jsonTransport.ts";
import {
  inspectProviderRuntimeAvailability,
  resolveProviderAdapterKind,
  resolveProviderBackedModelAdapter
} from "../src/model-providers/providerRuntime.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { AgentRunContext } from "../src/runtime/events.ts";
import { WindowsCredentialResolver } from "../src/security/credentialResolver.ts";

const previousOpenAIKey = process.env.PROVIDER_RUNTIME_OPENAI_KEY;
const previousClaudeKey = process.env.PROVIDER_RUNTIME_CLAUDE_KEY;
process.env.PROVIDER_RUNTIME_OPENAI_KEY = "mock-openai-runtime-secret";
process.env.PROVIDER_RUNTIME_CLAUDE_KEY = "mock-claude-runtime-secret";

try {
  await verifyOpenAICompatibleFactory();
  await verifyClaudeFactory();
  await verifyWindowsCredentialFactory();
  verifyUnavailableProviders();

  console.log("Provider runtime smoke passed.");
} finally {
  restoreEnv("PROVIDER_RUNTIME_OPENAI_KEY", previousOpenAIKey);
  restoreEnv("PROVIDER_RUNTIME_CLAUDE_KEY", previousClaudeKey);
}

async function verifyOpenAICompatibleFactory(): Promise<void> {
  const transport = new MockJsonTransport([
    {
      choices: [
        {
          message: {
            content: "OpenAI-compatible provider runtime completed."
          }
        }
      ]
    }
  ]);
  const provider: ModelProviderSetting = {
    providerId: "custom_gateway",
    displayName: "Custom Gateway",
    enabled: true,
    baseUrl: "https://gateway.example.test/v1/",
    defaultModel: "gateway-model",
    apiKeyEnvName: "PROVIDER_RUNTIME_OPENAI_KEY",
    apiKeyRef: "env://PROVIDER_RUNTIME_OPENAI_KEY"
  };
  const resolution = resolveProviderBackedModelAdapter({
    providers: [
      {
        providerId: "openai",
        displayName: "OpenAI",
        enabled: false,
        defaultModel: "gpt-4.1",
        apiKeyEnvName: "OPENAI_API_KEY"
      },
      provider
    ],
    transport
  });

  assert(resolution.ok, "Enabled OpenAI-compatible provider should resolve.");
  assert(resolution.provider.providerId === "custom_gateway", "Factory should select the enabled custom provider.");

  const harness = new AgentRunHarness({
    model: resolution.adapter,
    tools: []
  });
  const result = await harness.run(createContext("run_provider_runtime_openai"));

  assert(result.status === "completed", "OpenAI-compatible factory adapter should complete a run.");
  assert(transport.requests.length === 1, "OpenAI-compatible factory adapter should use injected transport.");
  assert(
    transport.requests[0].url === "https://gateway.example.test/v1/chat/completions",
    "OpenAI-compatible factory adapter should normalize the provider URL."
  );
  assert(
    transport.requests[0].headers.authorization === "Bearer mock-openai-runtime-secret",
    "OpenAI-compatible factory adapter should resolve env credentials at request time."
  );
}

async function verifyClaudeFactory(): Promise<void> {
  const transport = new MockJsonTransport([
    {
      content: [
        {
          type: "text",
          text: "Claude provider runtime completed."
        }
      ]
    }
  ]);
  const provider: ModelProviderSetting = {
    providerId: "anthropic",
    displayName: "Claude",
    enabled: true,
    baseUrl: "https://api.anthropic.com/",
    defaultModel: "claude-sonnet-4-5",
    apiKeyEnvName: "PROVIDER_RUNTIME_CLAUDE_KEY",
    apiKeyRef: "env://PROVIDER_RUNTIME_CLAUDE_KEY"
  };
  const resolution = resolveProviderBackedModelAdapter({
    providers: [provider],
    preferredProviderId: "anthropic",
    transport
  });

  assert(resolution.ok, "Enabled Claude provider should resolve.");
  assert(resolveProviderAdapterKind(provider) === "claude_messages", "Anthropic provider should use Claude Messages adapter.");

  const harness = new AgentRunHarness({
    model: resolution.adapter,
    tools: []
  });
  const result = await harness.run(createContext("run_provider_runtime_claude"));

  assert(result.status === "completed", "Claude factory adapter should complete a run.");
  assert(transport.requests.length === 1, "Claude factory adapter should use injected transport.");
  assert(transport.requests[0].url === "https://api.anthropic.com/v1/messages", "Claude factory adapter should normalize URL.");
  assert(
    transport.requests[0].headers["x-api-key"] === "mock-claude-runtime-secret",
    "Claude factory adapter should resolve env credentials at request time."
  );
}

async function verifyWindowsCredentialFactory(): Promise<void> {
  const transport = new MockJsonTransport([
    {
      choices: [
        {
          message: {
            content: "Windows Credential Manager provider runtime completed."
          }
        }
      ]
    }
  ]);
  const provider: ModelProviderSetting = {
    providerId: "wincred_gateway",
    displayName: "WinCred Gateway",
    enabled: true,
    baseUrl: "https://wincred-gateway.example.test/v1",
    defaultModel: "wincred-model",
    apiKeyRef: "wincred://BOSS%20Agent%2FProvider%20Runtime%20Smoke"
  };
  const credentialResolver = new WindowsCredentialResolver({
    platform: "win32",
    readCredential: (targetName) =>
      targetName === "BOSS Agent/Provider Runtime Smoke" ? "mock-wincred-runtime-secret" : undefined
  });
  const availability = inspectProviderRuntimeAvailability(provider, credentialResolver);
  assert(availability.credentialOk, "Windows Credential Manager credential should be reported as available.");
  assert(availability.credentialSource === "wincred", "Windows credential availability should expose wincred source.");
  assert(
    availability.credentialTargetName === "BOSS Agent/Provider Runtime Smoke",
    "Windows credential availability should expose the target name only."
  );

  const resolution = resolveProviderBackedModelAdapter({
    providers: [provider],
    transport,
    credentialResolver
  });

  assert(resolution.ok, "Enabled wincred provider should resolve.");

  const harness = new AgentRunHarness({
    model: resolution.adapter,
    tools: []
  });
  const result = await harness.run(createContext("run_provider_runtime_wincred"));

  assert(result.status === "completed", "WinCred factory adapter should complete a run.");
  assert(
    transport.requests[0].headers.authorization === "Bearer mock-wincred-runtime-secret",
    "WinCred factory adapter should resolve the credential at request time."
  );
}

function verifyUnavailableProviders(): void {
  const disabled = inspectProviderRuntimeAvailability({
    providerId: "openai",
    displayName: "OpenAI",
    enabled: false,
    defaultModel: "gpt-4.1",
    apiKeyEnvName: "PROVIDER_RUNTIME_OPENAI_KEY"
  });
  assert(!disabled.enabled, "Disabled provider should be reported as disabled.");
  assert(disabled.reason === "Provider is disabled.", "Disabled provider should have a deterministic reason.");

  const missingCredential = resolveProviderBackedModelAdapter({
    providers: [
      {
        providerId: "custom_missing_key",
        displayName: "Custom Missing Key",
        enabled: true,
        defaultModel: "custom-model",
        apiKeyEnvName: "PROVIDER_RUNTIME_MISSING_KEY"
      }
    ]
  });
  assert(!missingCredential.ok, "Missing provider credential should not resolve.");
  assert(
    missingCredential.reason.includes("Environment variable is not set."),
    "Missing provider credential should explain that the env var is unset."
  );
  assert(
    !missingCredential.reason.includes("mock-openai-runtime-secret"),
    "Unavailable reason must not include credential values."
  );

  const missingWinCred = resolveProviderBackedModelAdapter({
    providers: [
      {
        providerId: "missing_wincred",
        displayName: "Missing WinCred",
        enabled: true,
        defaultModel: "custom-model",
        apiKeyRef: "wincred://BOSS%20Agent%2FMissing"
      }
    ],
    credentialResolver: new WindowsCredentialResolver({
      platform: "win32",
      readCredential: () => undefined
    })
  });
  assert(!missingWinCred.ok, "Missing wincred provider credential should not resolve.");
  assert(
    missingWinCred.reason.includes("Windows Credential Manager entry is not available."),
    "Missing wincred provider credential should explain that the target is unavailable."
  );
  assert(
    !missingWinCred.reason.includes("mock-wincred-runtime-secret"),
    "WinCred unavailable reason must not include credential values."
  );

  const disabledOnly = resolveProviderBackedModelAdapter({
    providers: [
      {
        providerId: "openai",
        displayName: "OpenAI",
        enabled: false,
        defaultModel: "gpt-4.1",
        apiKeyEnvName: "PROVIDER_RUNTIME_OPENAI_KEY"
      }
    ]
  });
  assert(!disabledOnly.ok, "Disabled-only provider list should not resolve.");
  assert(disabledOnly.reason === "No model providers are enabled.", "Disabled-only provider list should have a stable reason.");
}

function createContext(runId: string): AgentRunContext {
  return {
    runId,
    agent: createAgent(),
    approvalMode: "auto",
    budget: {
      maxModelTurns: 1,
      maxToolCalls: 0,
      maxRuntimeMs: 10_000
    },
    contextSummary: "Smoke test context for provider runtime factory.",
    artifactRefs: [],
    workItem: {
      id: `${runId}_work_item`,
      title: "Verify provider runtime factory",
      goal: "Complete without using tools.",
      acceptanceCriteria: ["The selected provider returns a final answer."],
      assignedRoleId: "developer",
      inputSummary: "Use mock provider transport.",
      artifactRefs: []
    }
  };
}

function createAgent(): EmployeeAgentProfile {
  return {
    id: "developer_default",
    roleTemplateId: "developer",
    displayName: "Developer",
    prompt: "Complete the assigned work item without requesting tools.",
    capabilities: {
      tools: [],
      mcpServers: [],
      skills: [],
      plugins: []
    },
    riskPolicy: {
      defaultMode: "auto",
      requiresBossApprovalFor: []
    },
    status: "active",
    createdBy: "system",
    approvedBy: "boss"
  };
}

function restoreEnv(name: string, previous: string | undefined): void {
  if (previous === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = previous;
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
