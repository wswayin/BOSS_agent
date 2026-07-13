import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import type { ModelProviderSetting } from "../src/domain/registry.ts";
import { OpenAICompatibleModelAdapter } from "../src/model-providers/openAICompatibleAdapter.ts";
import { MockJsonTransport } from "../src/model-providers/jsonTransport.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { AgentRunContext } from "../src/runtime/events.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";
import { EnvCredentialResolver } from "../src/security/credentialResolver.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};
const previousKey = process.env.CUSTOM_OPENAI_API_KEY;
process.env.CUSTOM_OPENAI_API_KEY = "mock-provider-secret";

try {
  const developerAgent = createSystemAgent("developer");
  const provider: ModelProviderSetting = {
    providerId: "custom_openai_compatible",
    displayName: "Custom Gateway",
    enabled: true,
    baseUrl: "https://llm-gateway.example.test/v1/",
    defaultModel: "custom-chat-model",
    apiKeyEnvName: "CUSTOM_OPENAI_API_KEY",
    apiKeyRef: "env://CUSTOM_OPENAI_API_KEY"
  };
  const transport = new MockJsonTransport([
    {
      choices: [
        {
          message: {
            tool_calls: [
              {
                id: "call_write_markdown",
                type: "function",
                function: {
                  name: "document.write_markdown",
                  arguments: JSON.stringify({
                    title: "Model Provider Smoke",
                    body: "Generated through OpenAI-compatible adapter mapping."
                  })
                }
              }
            ]
          }
        }
      ]
    },
    {
      choices: [
        {
          message: {
            content: "OpenAI-compatible adapter completed the work item."
          }
        }
      ]
    }
  ]);
  const adapter = new OpenAICompatibleModelAdapter({
    provider,
    transport,
    credentialResolver: new EnvCredentialResolver()
  });
  const harness = new AgentRunHarness({
    model: adapter,
    tools: createInMemoryTools()
  });

  const result = await harness.run(createContext(developerAgent));
  assert(result.status === "completed", "Harness should complete with OpenAI-compatible adapter.");
  assert(result.events.some((event) => event.type === "tool.completed"), "Adapter-driven run should complete a tool call.");
  assert(result.events.some((event) => event.type === "artifact.created"), "Adapter-driven run should create an artifact.");
  assert(transport.requests.length === 2, "Adapter should make two mock transport requests.");
  assert(
    transport.requests.every((request) => request.url === "https://llm-gateway.example.test/v1/chat/completions"),
    "Adapter should use normalized custom base URL."
  );
  assert(
    transport.requests.every((request) => request.headers.authorization === "Bearer mock-provider-secret"),
    "Adapter should pass bearer token to transport without persisting it."
  );

  const firstBody = transport.requests[0].body as {
    model?: string;
    tools?: Array<{ function?: { name?: string } }>;
  };
  assert(firstBody.model === "custom-chat-model", "Adapter should use provider default model.");
  assert(
    firstBody.tools?.some((tool) => tool.function?.name === "document.write_markdown"),
    "Adapter request should include available tool definitions."
  );

  const secondBody = transport.requests[1].body as {
    messages?: Array<{ role?: string; tool_call_id?: string }>;
  };
  const runtimeToolCall = result.events.find((event) => event.type === "tool.requested");
  assert(runtimeToolCall?.type === "tool.requested", "Harness should expose a runtime-owned tool request.");
  assert(
    secondBody.messages?.some((message) => message.role === "tool" && message.tool_call_id === runtimeToolCall.toolCall.id),
    "Second adapter request should include the prior tool result under the runtime-owned ID."
  );
  assert(runtimeToolCall.toolCall.externalCallId === "call_write_markdown", "External provider IDs should remain available for audit.");

  console.log("Model provider adapter smoke passed.");
} finally {
  if (previousKey === undefined) {
    delete process.env.CUSTOM_OPENAI_API_KEY;
  } else {
    process.env.CUSTOM_OPENAI_API_KEY = previousKey;
  }
}

function createSystemAgent(roleId: string): EmployeeAgentProfile {
  const role = registry.roleTemplates.find((candidate) => candidate.id === roleId);
  if (!role) {
    throw new Error(`Missing role template: ${roleId}`);
  }

  return {
    id: `${roleId}_default`,
    roleTemplateId: roleId,
    displayName: role.displayName,
    prompt: role.mission,
    capabilities: role.defaultCapabilities,
    riskPolicy: role.riskPolicy,
    status: "active",
    createdBy: "system",
    approvedBy: "boss"
  };
}

function createContext(agent: EmployeeAgentProfile): AgentRunContext {
  return {
    runId: "run_model_provider_smoke",
    agent,
    approvalMode: "auto",
    budget: {
      maxModelTurns: 4,
      maxToolCalls: 3,
      maxRuntimeMs: 10_000
    },
    contextSummary: "Smoke test context for OpenAI-compatible provider mapping.",
    artifactRefs: [],
    workItem: {
      id: "wi_model_provider_smoke",
      title: "Create model provider smoke artifact",
      goal: "Exercise provider request/response mapping through AgentRunHarness.",
      acceptanceCriteria: ["Model requests a tool.", "Tool result is sent back.", "Final answer completes."],
      assignedRoleId: "developer",
      inputSummary: "Use mock provider transport.",
      artifactRefs: []
    }
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
