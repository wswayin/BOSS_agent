import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ArtifactRef } from "../domain/personnel.ts";
import type { ToolDefinition, ToolResult } from "./events.ts";

export interface DesktopWorkspaceToolsOptions {
  projectRoot: string;
  artifactsDir: string;
  maxReadBytes?: number;
  maxDirectoryEntries?: number;
}

export function createDesktopWorkspaceTools(options: DesktopWorkspaceToolsOptions): ToolDefinition[] {
  const maxReadBytes = options.maxReadBytes ?? 256 * 1024;
  const maxDirectoryEntries = options.maxDirectoryEntries ?? 200;

  return [
    {
      name: "workspace.read",
      description: "Read a file or list a directory inside the current project workspace.",
      riskLevel: "low",
      requiresApproval: false,
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Workspace-relative file or directory path.", minLength: 1, maxLength: 4096 }
        },
        required: ["path"],
        additionalProperties: false
      },
      execute: async (args): Promise<ToolResult> => {
        const requestedPath = requiredStringArg(args, "path");
        const root = await realpath(options.projectRoot);
        const candidate = path.resolve(root, requestedPath);
        assertPathInside(root, candidate);
        const resolved = await realpath(candidate);
        assertPathInside(root, resolved);
        const info = await stat(resolved);
        const relativePath = path.relative(root, resolved) || ".";

        if (info.isDirectory()) {
          const entries = await readdir(resolved, { withFileTypes: true });
          const visibleEntries = entries.slice(0, maxDirectoryEntries).map((entry) => ({
            name: entry.name,
            type: entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "other"
          }));
          return {
            toolCallId: "runtime_managed",
            ok: true,
            summary: `Listed workspace directory: ${relativePath}`,
            data: {
              path: relativePath,
              entries: visibleEntries,
              truncated: entries.length > visibleEntries.length
            }
          };
        }

        if (!info.isFile()) {
          throw new Error("Workspace path is not a regular file or directory.");
        }
        if (info.size > maxReadBytes) {
          throw new Error(`Workspace file exceeds the ${maxReadBytes}-byte read limit.`);
        }

        const content = await readFile(resolved, "utf8");
        return {
          toolCallId: "runtime_managed",
          ok: true,
          summary: `Read workspace file: ${relativePath}`,
          data: {
            path: relativePath,
            size: info.size,
            content
          }
        };
      }
    },
    {
      name: "document.write_markdown",
      description: "Write a Markdown artifact into the BOSS Agent artifact directory.",
      riskLevel: "medium",
      requiresApproval: false,
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Human-readable artifact title.", minLength: 1, maxLength: 200 },
          body: { type: "string", description: "Markdown content.", minLength: 1, maxLength: 1_000_000 }
        },
        required: ["title", "body"],
        additionalProperties: false
      },
      execute: async (args): Promise<ToolResult> => {
        const title = requiredStringArg(args, "title");
        const body = requiredStringArg(args, "body");
        await mkdir(options.artifactsDir, { recursive: true });
        const filename = `${safeFilename(title)}-${randomUUID().slice(0, 8)}.md`;
        const artifactPath = path.join(options.artifactsDir, filename);
        await writeFile(artifactPath, body, { encoding: "utf8", flag: "wx" });
        const artifact: ArtifactRef = {
          id: `artifact_${createHash("sha256").update(artifactPath).digest("hex").slice(0, 16)}`,
          kind: "markdown",
          title,
          path: artifactPath,
          hash: createHash("sha256").update(body).digest("hex")
        };

        return {
          toolCallId: "runtime_managed",
          ok: true,
          summary: `Created Markdown artifact: ${title}`,
          artifactRefs: [artifact],
          data: { path: artifactPath }
        };
      }
    },
    {
      name: "command.request",
      description: "Record an approved command request without executing a real shell command.",
      riskLevel: "high",
      requiresApproval: true,
      inputSchema: {
        type: "object",
        properties: {
          command: { type: "string", description: "Exact proposed command. It will be recorded, not executed.", minLength: 1, maxLength: 32_000 }
        },
        required: ["command"],
        additionalProperties: false
      },
      execute: async (args): Promise<ToolResult> => {
        const command = requiredStringArg(args, "command");
        return {
          toolCallId: "runtime_managed",
          ok: true,
          summary: `Approved command request recorded without executing a real shell command: ${command}`
        };
      }
    }
  ];
}

function assertPathInside(root: string, candidate: string): void {
  const relative = path.relative(root, candidate);
  if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) {
    return;
  }

  throw new Error("Workspace read path escapes the configured project root.");
}

function requiredStringArg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing required string argument: ${key}`);
  }
  return value;
}

function safeFilename(value: string): string {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return normalized || "artifact";
}
