import type { ModelProviderSetting } from "../domain/registry.ts";
import type { CredentialResolver } from "../security/credentialResolver.ts";
import type {
  AgentRunEvent,
  ModelAdapter,
  ModelStep,
  ModelStepInput,
  ToolCallRequest,
  ToolDefinition,
  ToolResult
} from "../runtime/events.ts";
import type { JsonTransport } from "./jsonTransport.ts";

export interface OpenAICompatibleAdapterOptions {
  provider: ModelProviderSetting;
  transport: JsonTransport;
  credentialResolver: CredentialResolver;
}

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        type?: string;
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
  }>;
}

export class OpenAICompatibleModelAdapter implements ModelAdapter {
  readonly id: string;
  private readonly provider: ModelProviderSetting;
  private readonly transport: JsonTransport;
  private readonly credentialResolver: CredentialResolver;

  constructor(options: OpenAICompatibleAdapterOptions) {
    this.provider = options.provider;
    this.transport = options.transport;
    this.credentialResolver = options.credentialResolver;
    this.id = `${options.provider.providerId}:${options.provider.defaultModel ?? "default"}`;
  }

  async nextStep(input: ModelStepInput): Promise<ModelStep> {
    const credential = this.credentialResolver.resolve(this.provider);
    const response = (await this.transport.postJson({
      url: `${normalizeBaseUrl(this.provider.baseUrl)}/chat/completions`,
      headers: {
        authorization: `Bearer ${credential.value}`,
        "content-type": "application/json"
      },
      body: buildChatCompletionRequest(this.provider, input)
    })) as ChatCompletionResponse;

    return parseChatCompletionResponse(response);
  }
}

export function buildChatCompletionRequest(provider: ModelProviderSetting, input: ModelStepInput): Record<string, unknown> {
  const request: Record<string, unknown> = {
    model: provider.defaultModel,
    messages: buildMessages(input)
  };

  if (input.tools.length > 0) {
    request.tools = input.tools.map(toOpenAIToolDefinition);
    request.tool_choice = "auto";
  }

  return request;
}

function buildMessages(input: ModelStepInput): ChatMessage[] {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: input.context.agent.prompt
    },
    {
      role: "user",
      content: [
        input.context.contextSummary,
        "",
        `Work item: ${input.context.workItem.title}`,
        `Goal: ${input.context.workItem.goal}`,
        `Acceptance criteria: ${input.context.workItem.acceptanceCriteria.join("; ")}`
      ].join("\n")
    }
  ];

  for (const event of input.events) {
    if (event.type === "tool.requested") {
      messages.push({
        role: "assistant",
        content: null,
        tool_calls: [toAssistantToolCall(event.toolCall)]
      });
    }

    if (event.type === "tool.completed") {
      messages.push(toToolResultMessage(event.result));
    }
  }

  return messages;
}

function toOpenAIToolDefinition(tool: ToolDefinition): Record<string, unknown> {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: "object",
        additionalProperties: true
      }
    }
  };
}

function toAssistantToolCall(toolCall: ToolCallRequest): NonNullable<ChatMessage["tool_calls"]>[number] {
  return {
    id: toolCall.id,
    type: "function",
    function: {
      name: toolCall.toolName,
      arguments: JSON.stringify(toolCall.arguments)
    }
  };
}

function toToolResultMessage(result: ToolResult): ChatMessage {
  return {
    role: "tool",
    tool_call_id: result.toolCallId,
    content: JSON.stringify({
      ok: result.ok,
      summary: result.summary,
      data: result.data,
      artifactRefs: result.artifactRefs
    })
  };
}

function parseChatCompletionResponse(response: ChatCompletionResponse): ModelStep {
  const message = response.choices?.[0]?.message;
  if (!message) {
    throw new Error("OpenAI-compatible response did not contain choices[0].message.");
  }

  const toolCall = message.tool_calls?.[0];
  if (toolCall?.function?.name) {
    return {
      type: "tool_call",
      summary: `Model requested tool: ${toolCall.function.name}`,
      request: {
        id: toolCall.id ?? `tool_${Date.now()}`,
        toolName: toolCall.function.name,
        arguments: parseToolArguments(toolCall.function.arguments ?? "{}"),
        reason: `Model requested ${toolCall.function.name}.`
      }
    };
  }

  return {
    type: "final",
    content: message.content ?? ""
  };
}

function parseToolArguments(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return isRecord(parsed) ? parsed : { value: parsed };
  } catch {
    return {
      _raw: value
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeBaseUrl(baseUrl: string | undefined): string {
  return (baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");
}
