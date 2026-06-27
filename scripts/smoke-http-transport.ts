import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { AddressInfo } from "node:net";
import type { EmployeeAgentProfile, RoleTemplate } from "../src/domain/personnel.ts";
import type { ModelProviderSetting } from "../src/domain/registry.ts";
import { FetchJsonTransport } from "../src/model-providers/jsonTransport.ts";
import { OpenAICompatibleModelAdapter } from "../src/model-providers/openAICompatibleAdapter.ts";
import { AgentRunHarness } from "../src/runtime/agentRunHarness.ts";
import type { AgentRunContext } from "../src/runtime/events.ts";
import { createInMemoryTools } from "../src/runtime/inMemoryTools.ts";
import { EnvCredentialResolver } from "../src/security/credentialResolver.ts";

const registryPath = resolve(process.cwd(), "config/default-agents.json");
const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
  roleTemplates: RoleTemplate[];
};
const previousKey = process.env.LOCAL_TRANSPORT_API_KEY;
process.env.LOCAL_TRANSPORT_API_KEY = "local-transport-secret";

const serverState = {
  requestCount: 0,
  sawBearer: false,
  sawToolDefinition: false,
  sawToolResult: false
};

const server = createServer(async (request, response) => {
  if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not_found" }));
    return;
  }

  const body = JSON.parse(await readRequestBody(request)) as {
    tools?: Array<{ function?: { name?: string } }>;
    messages?: Array<{ role?: string; tool_call_id?: string }>;
  };
  serverState.requestCount += 1;
  serverState.sawBearer ||= request.headers.authorization === "Bearer local-transport-secret";
  serverState.sawToolDefinition ||= Boolean(body.tools?.some((tool) => tool.function?.name === "document.write_markdown"));
  serverState.sawToolResult ||= Boolean(
    body.messages?.some((message) => message.role === "tool" && message.tool_call_id === "http_transport_tool")
  );

  response.writeHead(200, { "content-type": "application/json" });

  if (serverState.requestCount === 1) {
    response.end(
      JSON.stringify({
        choices: [
          {
            message: {
              tool_calls: [
                {
                  id: "http_transport_tool",
                  type: "function",
                  function: {
                    name: "document.write_markdown",
                    arguments: JSON.stringify({
                      toolCallId: "http_transport_tool",
                      title: "HTTP Transport Smoke",
                      body: "Generated through FetchJsonTransport."
                    })
                  }
                }
              ]
            }
          }
        ]
      })
    );
    return;
  }

  response.end(
    JSON.stringify({
      choices: [
        {
          message: {
            content: "FetchJsonTransport completed the work item."
          }
        }
      ]
    })
  );
});

await new Promise<void>((resolveListen) => {
  server.listen(0, "127.0.0.1", () => resolveListen());
});

try {
  const address = server.address() as AddressInfo;
  const provider: ModelProviderSetting = {
    providerId: "local_openai_compatible",
    displayName: "Local OpenAI-Compatible Test Server",
    enabled: true,
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    defaultModel: "local-test-model",
    apiKeyEnvName: "LOCAL_TRANSPORT_API_KEY",
    apiKeyRef: "env://LOCAL_TRANSPORT_API_KEY"
  };
  const adapter = new OpenAICompatibleModelAdapter({
    provider,
    transport: new FetchJsonTransport({ timeoutMs: 5_000 }),
    credentialResolver: new EnvCredentialResolver()
  });
  const harness = new AgentRunHarness({
    model: adapter,
    tools: createInMemoryTools()
  });

  const result = await harness.run(createContext(createSystemAgent("developer")));
  assert(result.status === "completed", "Fetch transport run should complete.");
  assert(serverState.requestCount === 2, "Local server should receive two requests.");
  assert(serverState.sawBearer, "Local server should receive bearer auth header.");
  assert(serverState.sawToolDefinition, "Local server should receive tool definition.");
  assert(serverState.sawToolResult, "Local server should receive tool result on the second request.");

  console.log("HTTP transport smoke passed.");
} finally {
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));

  if (previousKey === undefined) {
    delete process.env.LOCAL_TRANSPORT_API_KEY;
  } else {
    process.env.LOCAL_TRANSPORT_API_KEY = previousKey;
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
    runId: "run_http_transport_smoke",
    agent,
    approvalMode: "auto",
    budget: {
      maxModelTurns: 4,
      maxToolCalls: 3,
      maxRuntimeMs: 10_000
    },
    contextSummary: "Smoke test context for local HTTP transport.",
    artifactRefs: [],
    workItem: {
      id: "wi_http_transport_smoke",
      title: "Create HTTP transport smoke artifact",
      goal: "Exercise FetchJsonTransport through OpenAI-compatible adapter.",
      acceptanceCriteria: ["Local HTTP server receives provider request.", "Tool result is sent back.", "Final answer completes."],
      assignedRoleId: "developer",
      inputSummary: "Use local mock HTTP server.",
      artifactRefs: []
    }
  };
}

function readRequestBody(request: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
