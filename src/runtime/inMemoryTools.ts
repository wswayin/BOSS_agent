import type { ArtifactRef } from "../domain/personnel.ts";
import type { ToolDefinition, ToolResult } from "./events.ts";

export function createInMemoryTools(): ToolDefinition[] {
  return [
    {
      name: "document.write_markdown",
      description: "Create a Markdown artifact in the current workspace.",
      riskLevel: "medium",
      requiresApproval: false,
      execute: async (args) => {
        const title = stringArg(args, "title", "Untitled Markdown");
        const artifact: ArtifactRef = {
          id: stableArtifactId(title),
          kind: "markdown",
          title,
          path: `artifacts/${stableArtifactId(title)}.md`,
          hash: stableArtifactId(JSON.stringify(args))
        };

        return {
          toolCallId: stringArg(args, "toolCallId", "tool_call"),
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
      execute: async (args): Promise<ToolResult> => ({
        toolCallId: stringArg(args, "toolCallId", "tool_call"),
        ok: true,
        summary: `Read workspace path: ${stringArg(args, "path", ".")}`,
        data: {
          path: stringArg(args, "path", ".")
        }
      })
    },
    {
      name: "command.request",
      description: "Request command execution through the permission engine.",
      riskLevel: "high",
      requiresApproval: true,
      execute: async (args): Promise<ToolResult> => ({
        toolCallId: stringArg(args, "toolCallId", "tool_call"),
        ok: true,
        summary: `Approved command request recorded without executing a real shell command: ${stringArg(args, "command", "")}`
      })
    }
  ];
}

function stringArg(args: Record<string, unknown>, key: string, fallback: string): string {
  const value = args[key];
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function stableArtifactId(value: string): string {
  let hash = 2166136261;

  for (const char of value) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }

  return `artifact_${(hash >>> 0).toString(36)}`;
}
