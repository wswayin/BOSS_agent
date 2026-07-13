import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createDesktopWorkspaceTools } from "../src/runtime/workspaceTools.ts";

const tempRoot = await mkdtemp(path.join(tmpdir(), "boss-agent-workspace-tools-"));
const projectRoot = path.join(tempRoot, "project");
const artifactsDir = path.join(tempRoot, "artifacts");

try {
  await mkdir(projectRoot, { recursive: true });
  await writeFile(path.join(projectRoot, "PROJECT_PROGRESS.md"), "# Fixture\n", "utf8");
  const tools = new Map(createDesktopWorkspaceTools({ projectRoot, artifactsDir }).map((tool) => [tool.name, tool]));
  const context = {} as Parameters<NonNullable<ReturnType<typeof tools.get>>["execute"]>[1];

  const readResult = await requiredTool("workspace.read").execute({ path: "PROJECT_PROGRESS.md" }, context);
  assert(readResult.ok, "Workspace read should succeed for a file inside the project root.");
  assert(readResult.data?.content === "# Fixture\n", "Workspace read should return real file content.");

  const markdownBody = "# Verified artifact\n";
  const writeResult = await requiredTool("document.write_markdown").execute(
    { title: "Verified artifact", body: markdownBody },
    context
  );
  const artifact = writeResult.artifactRefs?.[0];
  assert(Boolean(artifact?.path), "Markdown tool should return a real artifact path.");
  assert(await readFile(artifact!.path!, "utf8") === markdownBody, "Markdown artifact should be written to disk.");
  assert(
    artifact?.hash === createHash("sha256").update(markdownBody).digest("hex"),
    "Markdown artifact should include a content hash."
  );
  assert(path.relative(artifactsDir, artifact!.path!).startsWith("..") === false, "Artifact must stay inside artifactsDir.");

  let traversalRejected = false;
  try {
    await requiredTool("workspace.read").execute({ path: "../outside.txt" }, context);
  } catch {
    traversalRejected = true;
  }
  assert(traversalRejected, "Workspace read must reject paths outside the configured project root.");

  const commandResult = await requiredTool("command.request").execute({ command: "echo should-not-run" }, context);
  assert(
    commandResult.summary.includes("without executing a real shell command"),
    "Command request must remain a non-executing audit record."
  );

  console.log("Desktop workspace tools smoke passed.");

  function requiredTool(name: string) {
    const tool = tools.get(name);
    if (!tool) throw new Error(`Missing workspace tool: ${name}`);
    return tool;
  }
} finally {
  await rm(tempRoot, { recursive: true, force: true });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
