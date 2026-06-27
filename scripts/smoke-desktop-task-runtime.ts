import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";

const { resolveDesktopTaskApproval, startDesktopTaskRun } = await import("../dist-electron/desktopTaskRuntime.js");
const { createDesktopWorkspaceSnapshot } = await import("../dist-electron/desktopWorkspace.js");

const dbDir = await mkdtemp(join(tmpdir(), "boss-agent-desktop-task-runtime-"));
const liveDbDir = await mkdtemp(join(tmpdir(), "boss-agent-desktop-live-runtime-"));
let tick = 0;
const now = () => new Date(Date.UTC(2026, 5, 27, 13, 0, tick++)).toISOString();
const runtimeRoot = resolve(process.cwd(), "dist-desktop-runtime");

try {
  const paused = await startDesktopTaskRun({
    dbDir,
    projectRoot: process.cwd(),
    runtimeRoot,
    now,
    goal: "Build a persisted desktop task flow and verify command approval."
  });

  assert(paused.activeTaskRun, "Started desktop task run should be visible in the workspace snapshot.");
  assert(paused.activeTaskRun.status === "awaiting_approval", "Started desktop task run should pause for approval.");
  assert(paused.activeTaskRun.pendingApproval?.toolCall.toolName === "command.request", "Pending approval should be command.request.");
  assert(paused.taskRuns.length === 1, "Task-run summary should include the started task.");

  const completed = await resolveDesktopTaskApproval({
    dbDir,
    projectRoot: process.cwd(),
    runtimeRoot,
    now,
    taskRunId: paused.activeTaskRun.id,
    approved: true,
    reason: "Approved by desktop runtime smoke."
  });

  assert(completed.activeTaskRun, "Completed desktop task run should remain visible in the workspace snapshot.");
  assert(completed.activeTaskRun.status === "completed", "Approved desktop task run should complete.");
  assert(!completed.activeTaskRun.pendingApproval, "Completed desktop task run should not retain pending approval.");
  assert(
    completed.activeTaskRun.events.some((event) => event.type === "work.approval_resolved"),
    "Completed desktop task run should record approval resolution."
  );
  assert(
    completed.activeTaskRun.events.some((event) => event.type === "task_run.completed"),
    "Completed desktop task run should record task_run.completed."
  );

  await verifyDesktopLiveProviderRuntime();

  console.log("Desktop task runtime smoke passed.");
} finally {
  await rm(dbDir, { recursive: true, force: true });
  await rm(liveDbDir, { recursive: true, force: true });
}

async function verifyDesktopLiveProviderRuntime(): Promise<void> {
  const previousUseLive = process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER;
  const previousProviderId = process.env.BOSS_DESKTOP_MODEL_PROVIDER_ID;
  const previousKey = process.env.DESKTOP_LIVE_PROVIDER_KEY;
  const serverState = {
    requestCount: 0,
    sawBearer: false
  };
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "not_found" }));
      return;
    }

    await readRequestBody(request);
    serverState.requestCount += 1;
    serverState.sawBearer ||= request.headers.authorization === "Bearer desktop-live-provider-secret";

    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: "Desktop live provider completed this work item without requesting tools."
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
    const snapshot = createDesktopWorkspaceSnapshot({
      dbDir: liveDbDir,
      projectRoot: process.cwd(),
      now
    });
    enableOpenAIProvider(snapshot.registryDbPath, `http://127.0.0.1:${address.port}/v1`);

    process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER = "1";
    process.env.BOSS_DESKTOP_MODEL_PROVIDER_ID = "openai";
    process.env.DESKTOP_LIVE_PROVIDER_KEY = "desktop-live-provider-secret";

    const completed = await startDesktopTaskRun({
      dbDir: liveDbDir,
      projectRoot: process.cwd(),
      runtimeRoot,
      now,
      goal: "Use the configured desktop live provider to complete a persisted task run."
    });

    assert(completed.activeTaskRun, "Live provider desktop task run should be visible.");
    assert(completed.activeTaskRun.status === "completed", "Live provider desktop task run should complete without approval.");
    assert(!completed.activeTaskRun.pendingApproval, "Live provider desktop task run should not pause for approval.");
    assert(serverState.requestCount > 0, "Live provider desktop task run should call the local provider server.");
    assert(serverState.sawBearer, "Live provider desktop task run should pass the configured bearer token.");
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    restoreEnv("BOSS_DESKTOP_USE_LIVE_PROVIDER", previousUseLive);
    restoreEnv("BOSS_DESKTOP_MODEL_PROVIDER_ID", previousProviderId);
    restoreEnv("DESKTOP_LIVE_PROVIDER_KEY", previousKey);
  }
}

function enableOpenAIProvider(registryDbPath: string, baseUrl: string): void {
  const db = new DatabaseSync(registryDbPath);

  try {
    const provider = {
      providerId: "openai",
      displayName: "OpenAI",
      enabled: true,
      baseUrl,
      defaultModel: "desktop-live-model",
      apiKeyEnvName: "DESKTOP_LIVE_PROVIDER_KEY",
      apiKeyRef: "env://DESKTOP_LIVE_PROVIDER_KEY"
    };

    db.prepare(
      `
      UPDATE model_provider_settings
      SET enabled = 1,
          provider_json = ?,
          updated_at = ?
      WHERE provider_id = 'openai'
    `
    ).run(JSON.stringify(provider), now());
  } finally {
    db.close();
  }
}

function readRequestBody(request: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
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
