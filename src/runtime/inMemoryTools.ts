import type { ArtifactRef } from "../domain/personnel.ts";
import type { ToolDefinition, ToolResult } from "./events.ts";

export function createInMemoryTools(): ToolDefinition[] {
  return [
    {
      name: "document.write_markdown",
      description: "Create a Markdown artifact in the current workspace.",
      riskLevel: "medium",
      requiresApproval: false,
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 200 },
          body: { type: "string", minLength: 1, maxLength: 1_000_000 }
        },
        required: ["title", "body"],
        additionalProperties: false
      },
      execute: async (args) => {
        const title = requiredStringArg(args, "title");
        const artifact: ArtifactRef = {
          id: stableArtifactId(title),
          kind: "markdown",
          title,
          path: `artifacts/${stableArtifactId(title)}.md`,
          hash: stableArtifactId(JSON.stringify(args))
        };

        return {
          toolCallId: "runtime_managed",
          ok: true,
          summary: `Prepared Markdown artifact: ${title}`,
          artifactRefs: [artifact]
        };
      }
    },
    {
      name: "workspace.read",
      description: "Read a safe workspace path and summarize the result.",
      riskLevel: "low",
      requiresApproval: false,
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", minLength: 1, maxLength: 4096 } },
        required: ["path"],
        additionalProperties: false
      },
      execute: async (args): Promise<ToolResult> => ({
        toolCallId: "runtime_managed",
        ok: true,
        summary: `Read workspace path: ${requiredStringArg(args, "path")}`,
        data: {
          path: requiredStringArg(args, "path")
        }
      })
    },
    {
      name: "command.request",
      description: "Request command execution through the permission engine.",
      riskLevel: "high",
      requiresApproval: true,
      inputSchema: {
        type: "object",
        properties: { command: { type: "string", minLength: 1, maxLength: 32_000 } },
        required: ["command"],
        additionalProperties: false
      },
      execute: async (args): Promise<ToolResult> => ({
        toolCallId: "runtime_managed",
        ok: true,
        summary: `Approved command request recorded without executing a real shell command: ${requiredStringArg(args, "command")}`
      })
    }
  ];
}

function requiredStringArg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing required string argument: ${key}`);
  }
  return value;
}

function stableArtifactId(value: string): string {
  let hash = 2166136261;

  for (const char of value) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return `artifact_${(hash >>> 0).toString(36)}`;
}
