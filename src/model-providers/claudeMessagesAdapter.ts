import type { ModelProviderSetting } from "../domain/registry.ts";
import type { CredentialResolver } from "../security/credentialResolver.ts";
import type {
  ModelAdapter,
  ModelStep,
  ModelStepInput,
  ToolCallRequest,
  ToolDefinition,
  ToolResult
} from "../runtime/events.ts";
import type { JsonTransport } from "./jsonTransport.ts";

export interface ClaudeMessagesAdapterOptions {
  provider: ModelProviderSetting;
  transport: JsonTransport;
  credentialResolver: CredentialResolver;
  anthropicVersion?: string;
}

type ClaudeContentBlock =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "tool_use";
      id: string;
      name: string;
      input: Record<string, unknown>;
    }
  | {
      type: "tool_result";
      tool_use_id: string;
      content: string;
      is_error?: boolean;
    };

interface ClaudeMessage {
  role: "user" | "assistant";
  content: ClaudeContentBlock[];
}

interface ClaudeMessagesResponse {
  content?: ClaudeContentBlock[];
}

export class ClaudeMessagesModelAdapter implements ModelAdapter {
  readonly id: string;
  private readonly provider: ModelProviderSetting;
  private readonly transport: JsonTransport;
  private readonly credentialResolver: CredentialResolver;
  private readonly anthropicVersion: string;

  constructor(options: ClaudeMessagesAdapterOptions) {
    this.provider = options.provider;
    this.transport = options.transport;
    this.credentialResolver = options.credentialResolver;
    this.anthropicVersion = options.anthropicVersion ?? "2023-06-01";
    this.id = `${options.provider.providerId}:${options.provider.defaultModel ?? "default"}`;
  }

  async nextStep(input: ModelStepInput): Promise<ModelStep> {
    const credential = this.credentialResolver.resolve(this.provider);
    const response = (await this.transport.postJson({
      url: `${normalizeBaseUrl(this.provider.baseUrl)}/v1/messages`,
      headers: {
        "x-api-key": credential.value,
        "anthropic-version": this.anthropicVersion,
        "content-type": "application/json"
      },
      body: buildClaudeMessagesRequest(this.provider, input)
    })) as ClaudeMessagesResponse;

    return parseClaudeMessagesResponse(response);
  }
}

export function buildClaudeMessagesRequest(provider: ModelProviderSetting, input: ModelStepInput): Record<string, unknown> {
  return {
    model: provider.defaultModel,
    max_tokens: 2048,
    system: input.context.agent.prompt,
    messages: buildClaudeMessages(input),
    tools: input.tools.map(toClaudeToolDefinition)
  };
}

function buildClaudeMessages(input: ModelStepInput): ClaudeMessage[] {
  const messages: ClaudeMessage[] = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: [
            input.context.contextSummary,
            "",
            `Work item: ${input.context.workItem.title}`,
            `Goal: ${input.context.workItem.goal}`,
            `Acceptance criteria: ${input.context.workItem.acceptanceCriteria.join("; ")}`
          ].join("\n")
        }
      ]
    }
  ];

  for (const event of input.events) {
    if (event.type === "tool.requested") {
      messages.push({
        role: "assistant",
        content: [toClaudeToolUseBlock(event.toolCall)]
      });
    }

    if (event.type === "tool.completed") {
      messages.push({
        role: "user",
        content: [toClaudeToolResultBlock(event.result)]
      });
    }
  }

  return messages;
}

function toClaudeToolDefinition(tool: ToolDefinition): Record<string, unknown> {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: {
      type: "object",
      additionalProperties: true
    }
  };
}

function toClaudeToolUseBlock(toolCall: ToolCallRequest): ClaudeContentBlock {
  return {
    type: "tool_use",
    id: toolCall.id,
    name: toolCall.toolName,
    input: toolCall.arguments
  };
}

function toClaudeToolResultBlock(result: ToolResult): ClaudeContentBlock {
  return {
    type: "tool_result",
    tool_use_id: result.toolCallId,
    is_error: !result.ok,
    content: JSON.stringify({
      ok: result.ok,
      summary: result.summary,
      data: result.data,
      artifactRefs: result.artifactRefs
    })
  };
}

function parseClaudeMessagesResponse(response: ClaudeMessagesResponse): ModelStep {
  const content = response.content ?? [];
  const toolUse = content.find((block) => block.type === "tool_use");

  if (toolUse?.type === "tool_use") {
    return {
      type: "tool_call",
      summary: `Claude requested tool: ${toolUse.name}`,
      request: {
        id: toolUse.id,
        toolName: toolUse.name,
        arguments: toolUse.input,
        reason: `Claude requested ${toolUse.name}.`
      }
    };
  }

  const text = content
    .filter((block): block is Extract<ClaudeContentBlock, { type: "text" }> => block.type === "text")
    .map((block) => block.text)
    .join("\n");

  return {
    type: "final",
    content: text
  };
}

function normalizeBaseUrl(baseUrl: string | undefined): string {
  const normalized = (baseUrl ?? "https://api.anthropic.com").replace(/\/+$/, "");
  return normalized.endsWith("/v1") ? normalized.slice(0, -3) : normalized;
}
