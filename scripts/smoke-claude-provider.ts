import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import type { ModelProviderSetting } from "../src/domain/registry.ts";
import { ClaudeMessagesModelAdapter } from "../src/model-providers/claudeMessagesAdapter.ts";
import { MockJsonTransport } from "../src/model-providers/jsonTransport.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { AgentRunContext } from "../src/runtime/events.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";
import { EnvCredentialResolver } from "../src/security/credentialResolver.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};
const previousKey = process.env.ANTHROPIC_API_KEY;
process.env.ANTHROPIC_API_KEY = "mock-anthropic-secret";

try {
  const developerAgent = createSystemAgent("developer");
  const provider: ModelProviderSetting = {
    providerId: "anthropic",
    displayName: "Claude",
    enabled: true,
    baseUrl: "https://api.anthropic.com/",
    defaultModel: "claude-sonnet-4-5",
    apiKeyEnvName: "ANTHROPIC_API_KEY",
    apiKeyRef: "env://ANTHROPIC_API_KEY"
  };
  const transport = new MockJsonTransport([
    {
      content: [
        {
          type: "tool_use",
          id: "claude_tool_1",
          name: "document.write_markdown",
          input: {
            title: "Claude Provider Smoke",
            body: "Generated through Claude Messages adapter mapping."
          }
        }
      ]
    },
    {
      content: [
        {
          type: "text",
          text: "Claude Messages adapter completed the work item."
        }
      ]
    }
  ]);
  const adapter = new ClaudeMessagesModelAdapter({
    provider,
    transport,
    credentialResolver: new EnvCredentialResolver()
  });
  const harness = new AgentRunHarness({
    model: adapter,
    tools: createInMemoryTools()
  });

  const result = await harness.run(createContext(developerAgent));
  assert(result.status === "completed", "Harness should complete with Claude adapter.");
  assert(result.events.some((event) => event.type === "tool.completed"), "Claude adapter run should complete a tool call.");
  assert(result.events.some((event) => event.type === "artifact.created"), "Claude adapter run should create an artifact.");
  assert(transport.requests.length === 2, "Claude adapter should make two mock transport requests.");
  assert(
    transport.requests.every((request) => request.url === "https://api.anthropic.com/v1/messages"),
    "Claude adapter should normalize Anthropic base URL."
  );
  assert(
    transport.requests.every((request) => request.headers["x-api-key"] === "mock-anthropic-secret"),
    "Claude adapter should pass x-api-key to transport without persisting it."
  );
  assert(
    transport.requests.every((request) => request.headers["anthropic-version"] === "2023-06-01"),
    "Claude adapter should include anthropic-version header."
  );

  const firstBody = transport.requests[0].body as {
    model?: string;
    system?: string;
    tools?: Array<{ name?: string }>;
    messages?: Array<{ role?: string; content?: Array<{ type?: string }> }>;
  };
  assert(firstBody.model === "claude-sonnet-4-5", "Claude adapter should use provider default model.");
  assert(firstBody.system === developerAgent.prompt, "Claude adapter should put agent prompt into top-level system.");
  assert(
    firstBody.tools?.some((tool) => tool.name === "document.write_markdown"),
    "Claude adapter request should include available tool definitions."
  );
  assert(firstBody.messages?.[0]?.role === "user", "Claude adapter should start with a user message.");

  const secondBody = transport.requests[1].body as {
    messages?: Array<{ role?: string; content?: Array<{ type?: string; tool_use_id?: string }> }>;
  };
  const runtimeToolCall = result.events.find((event) => event.type === "tool.requested");
  assert(runtimeToolCall?.type === "tool.requested", "Harness should expose a runtime-owned Claude tool request.");
  assert(
    secondBody.messages?.some((message) =>
      message.content?.some((block) => block.type === "tool_result" && block.tool_use_id === runtimeToolCall.toolCall.id)
    ),
    "Second Claude request should include the prior tool_result block under the runtime-owned ID."
  );
  assert(runtimeToolCall.toolCall.externalCallId === "claude_tool_1", "External Claude tool IDs should remain available for audit.");

  console.log("Claude provider adapter smoke passed.");
} finally {
  if (previousKey === undefined) {
    delete process.env.ANTHROPIC_API_KEY;
  } else {
    process.env.ANTHROPIC_API_KEY = previousKey;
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
    runId: "run_claude_provider_smoke",
    agent,
    approvalMode: "auto",
    budget: {
      maxModelTurns: 4,
      maxToolCalls: 3,
      maxRuntimeMs: 10_000
    },
    contextSummary: "Smoke test context for Claude Messages provider mapping.",
    artifactRefs: [],
    workItem: {
      id: "wi_claude_provider_smoke",
      title: "Create Claude provider smoke artifact",
      goal: "Exercise Claude request/response mapping through AgentRunHarness.",
      acceptanceCriteria: ["Claude requests a tool.", "Tool result is sent back.", "Final answer completes."],
      assignedRoleId: "developer",
      inputSummary: "Use mock Claude transport.",
      artifactRefs: []
    }
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
