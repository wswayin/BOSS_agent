import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";

const { resolveDesktopTaskApproval, startDesktopTaskRun } = await import("../dist-electron/desktopTaskRuntime.js");
const { createDesktopWorkspaceSnapshot } = await import("../dist-electron/desktopWorkspace.js");
const { createDesktopWorkspaceTools } = await import("../dist-desktop-runtime/runtime/workspaceTools.js");

const missingModelDbDir = await mkdtemp(join(tmpdir(), "boss-agent-desktop-missing-model-"));
const liveDbDir = await mkdtemp(join(tmpdir(), "boss-agent-desktop-live-runtime-"));
let tick = 0;
const now = () => new Date(Date.UTC(2026, 5, 27, 13, 0, tick++)).toISOString();
const runtimeRoot = resolve(process.cwd(), "dist-desktop-runtime");

try {
  await verifyDesktopWorkspaceTools();
  await verifyMissingModelFails();
  await verifyDesktopProviderBackedRuntime();

  console.log("Desktop task runtime smoke passed.");
} finally {
  await rm(missingModelDbDir, { recursive: true, force: true });
  await rm(liveDbDir, { recursive: true, force: true });
}

async function verifyDesktopWorkspaceTools(): Promise<void> {
  const artifactsDir = join(liveDbDir, "tool-artifacts");
  const tools = createDesktopWorkspaceTools({ projectRoot: process.cwd(), artifactsDir });
  const workspaceRead = tools.find((tool) => tool.name === "workspace.read");
  const writeMarkdown = tools.find((tool) => tool.name === "document.write_markdown");
  assert(workspaceRead && writeMarkdown, "Desktop runtime should register real workspace and Markdown tools.");

  const readResult = await workspaceRead.execute({ path: "package.json" }, undefined as never);
  assert(
    typeof readResult.data?.content === "string" && readResult.data.content.includes('"boss-agent"'),
    "Desktop workspace.read should return real project file content."
  );
  await assertRejects(
    () => workspaceRead.execute({ path: "../package.json" }, undefined as never),
    "escapes the configured project root",
    "Desktop workspace.read should reject traversal outside projectRoot."
  );

  const markdownBody = "# Real desktop artifact\n";
  const writeResult = await writeMarkdown.execute(
    { title: "Desktop runtime artifact", body: markdownBody },
    undefined as never
  );
  const artifactPath = writeResult.artifactRefs?.[0]?.path;
  assert(artifactPath?.startsWith(artifactsDir), "Markdown artifacts should be written under the configured artifact directory.");
  assert((await readFile(artifactPath, "utf8")) === markdownBody, "Markdown artifact content should be written to disk.");
  assert(writeResult.artifactRefs?.[0]?.hash?.length === 64, "Markdown artifacts should include a SHA-256 content hash.");
}

async function verifyMissingModelFails(): Promise<void> {
  const previousUseLive = process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER;
  const previousProviderId = process.env.BOSS_DESKTOP_MODEL_PROVIDER_ID;

  try {
    process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER = "0";
    delete process.env.BOSS_DESKTOP_MODEL_PROVIDER_ID;

    await assertRejects(
      () =>
        startDesktopTaskRun({
          dbDir: missingModelDbDir,
          projectRoot: process.cwd(),
          runtimeRoot,
          now,
          goal: "Draft a short welcome note for the Boss."
        }),
      "Model execution is not enabled",
      "Desktop task run should fail when no model execution is enabled."
    );
    const failedSnapshot = createDesktopWorkspaceSnapshot({
      dbDir: missingModelDbDir,
      projectRoot: process.cwd(),
      now
    });
    assert(failedSnapshot.activeTaskRun?.status === "failed", "Missing-model failures should persist a failed task run.");
    assert(
      failedSnapshot.activeTaskRun.events.some((event) => event.type === "task_run.failed"),
      "Persisted missing-model failures should include a task_run.failed event."
    );
  } finally {
    restoreEnv("BOSS_DESKTOP_USE_LIVE_PROVIDER", previousUseLive);
    restoreEnv("BOSS_DESKTOP_MODEL_PROVIDER_ID", previousProviderId);
  }
}

async function verifyDesktopProviderBackedRuntime(): Promise<void> {
  const previousUseLive = process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER;
  const previousProviderId = process.env.BOSS_DESKTOP_MODEL_PROVIDER_ID;
  const previousKey = process.env.DESKTOP_LIVE_PROVIDER_KEY;
  const serverState = {
    requestCount: 0,
    planningRequestCount: 0,
    toolRequestCount: 0,
    sawBearer: false,
    modelsSeen: [] as string[]
  };
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "not_found" }));
      return;
    }

    const body = await readRequestBody(request);
    const parsedBody = JSON.parse(body) as { model?: string; messages?: unknown[]; tools?: unknown[] };
    serverState.requestCount += 1;
    if (parsedBody.model) {
      serverState.modelsSeen.push(parsedBody.model);
    }
    serverState.sawBearer ||= request.headers.authorization === "Bearer desktop-live-provider-secret";

    const isPlanningRequest = body.includes("TaskRunPlan") && body.includes("Allowed assignedRoleId values");
    if (isPlanningRequest) {
      serverState.planningRequestCount += 1;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(openAITextResponse(JSON.stringify(createLivePlanningResponse(body, serverState.planningRequestCount))));
      return;
    }

    const requestedTools = Array.isArray(parsedBody.tools) ? parsedBody.tools : [];
    const commandToolAvailable = requestedTools.some((tool) => JSON.stringify(tool).includes('"command.request"'));
    const alreadyHandledTool = body.includes('"role":"tool"') || body.includes("tool.completed");
    const shouldRequestCommand =
      commandToolAvailable &&
      !alreadyHandledTool &&
      (body.includes("Request verify command") || body.includes("verify command approval"));

    if (shouldRequestCommand) {
      serverState.toolRequestCount += 1;
      response.writeHead(200, { "content-type": "application/json" });
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: "cmd_live_verify",
                    type: "function",
                    function: {
                      name: "command.request",
                      arguments: JSON.stringify({
                        command: "npm.cmd run verify"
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

    response.writeHead(200, { "content-type": "application/json" });
    response.end(openAITextResponse("Desktop live provider completed this work item without requesting tools."));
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
    updateEmployeeModel(snapshot.registryDbPath, "product_manager_default", "openai", "pm-employee-live-model");
    updateEmployeeModel(snapshot.registryDbPath, "qa_delivery_default", "openai", "qa-employee-live-model");

    process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER = "1";
    process.env.BOSS_DESKTOP_MODEL_PROVIDER_ID = "openai";
    process.env.DESKTOP_LIVE_PROVIDER_KEY = "desktop-live-provider-secret";

    const paused = await startDesktopTaskRun({
      dbDir: liveDbDir,
      projectRoot: process.cwd(),
      runtimeRoot,
      now,
      goal: "Build a persisted desktop task flow and verify command approval."
    });

    assert(paused.activeTaskRun, "Started desktop task run should be visible in the workspace snapshot.");
    assert(
      paused.activeTaskRun.status === "awaiting_approval",
      `Started desktop task run should pause for approval. Got ${paused.activeTaskRun.status}: ${JSON.stringify(
        paused.activeTaskRun.events.slice(-3)
      )}`
    );
    assert(paused.activeTaskRun.pendingApproval?.toolCall.toolName === "command.request", "Pending approval should be command.request.");
    assert(
      !paused.activeTaskRun.id.startsWith("task_desktop_live_model_"),
      "Desktop runtime should replace model-provided task ids with a main-process id."
    );
    const normalizedIds = paused.activeTaskRun.stages.flatMap((stage) => [
      stage.id,
      ...stage.workItems.map((workItem) => workItem.id)
    ]);
    assert(
      normalizedIds.every((id) => /^[a-z0-9_]+$/.test(id)) && new Set(normalizedIds).size === normalizedIds.length,
      "Desktop runtime should normalize stage/work-item ids and keep them unique."
    );
    assert(
      paused.activeTaskRun.stages[0]?.workItems[0]?.assignedRoleId === "ceo",
      "Started desktop task run should begin with CEO intake before employee dispatch."
    );
    assert(paused.taskRuns.length === 1, "Task-run summary should include the started task.");

    const completed = await resolveDesktopTaskApproval({
      dbDir: liveDbDir,
      projectRoot: process.cwd(),
      runtimeRoot,
      now,
      taskRunId: paused.activeTaskRun.id,
      approved: true,
      reason: "Approved by desktop runtime smoke."
    });

    assert(completed.activeTaskRun, "Completed desktop task run should remain visible in the workspace snapshot.");
    assert(
      completed.activeTaskRun.status === "completed",
      `Approved desktop task run should complete. Got ${completed.activeTaskRun.status}: ${JSON.stringify(
        completed.activeTaskRun.events.slice(-4)
      )}`
    );
    assert(!completed.activeTaskRun.pendingApproval, "Completed desktop task run should not retain pending approval.");
    assert(
      completed.activeTaskRun.events.some((event) => event.type === "work.approval_resolved"),
      "Completed desktop task run should record approval resolution."
    );
    assert(
      completed.activeTaskRun.events.some((event) => event.type === "task_run.completed"),
      "Completed desktop task run should record task_run.completed."
    );

    const ordinaryImplementation = await startDesktopTaskRun({
      dbDir: liveDbDir,
      projectRoot: process.cwd(),
      runtimeRoot,
      now,
      goal: "Draft a short welcome note for the Boss."
    });

    assert(
      ordinaryImplementation.activeTaskRun,
      "Ordinary desktop task run should be visible in the workspace snapshot."
    );
    assert(
      ordinaryImplementation.activeTaskRun.status === "completed",
      "Ordinary desktop task run should complete without command approval."
    );
    assert(
      ordinaryImplementation.activeTaskRun.stages[0]?.workItems[0]?.assignedRoleId === "ceo",
      "Ordinary desktop task run should begin with CEO intake."
    );
    assert(
      ordinaryImplementation.activeTaskRun.stages.some((stage) =>
        stage.workItems.some((workItem) => workItem.assignedRoleId === "developer")
      ),
      "Ordinary desktop task run should still allow CEO to dispatch implementation work."
    );
    assert(
      !ordinaryImplementation.activeTaskRun.pendingApproval,
      "Ordinary desktop task run should not leave pending approval."
    );
    assert(
      !ordinaryImplementation.activeTaskRun.events.some((event) => event.type === "work.awaiting_approval"),
      "Ordinary desktop task run should not request command approval without command intent."
    );

    const greeting = await startDesktopTaskRun({
      dbDir: liveDbDir,
      projectRoot: process.cwd(),
      runtimeRoot,
      now,
      goal: "打招呼"
    });

    assert(greeting.activeTaskRun, "Greeting desktop task run should be visible in the workspace snapshot.");
    assert(greeting.activeTaskRun.status === "completed", "Greeting desktop task run should complete without approval.");
    assert(!greeting.activeTaskRun.pendingApproval, "Greeting desktop task run should not request command approval.");
    assert(greeting.activeTaskRun.stages.length === 1, "Greeting desktop task run should only include the CEO response stage.");
    assert(
      greeting.activeTaskRun.stages.every((stage) =>
        stage.workItems.every((workItem) => workItem.assignedRoleId === "ceo" && workItem.status === "completed")
      ),
      "Greeting desktop task run should be completed by CEO."
    );
    assert(
      greeting.activeTaskRun.events.some((event) => event.type === "ceo.plan_created"),
      "Greeting desktop task run should show CEO planning first."
    );
    assert(
      !greeting.activeTaskRun.events.some((event) => event.type === "work.awaiting_approval"),
      "Greeting desktop task run should not pause on work approval."
    );

    assert(serverState.requestCount > 0, "Desktop task runs should call the local provider server.");
    assert(serverState.planningRequestCount >= 3, "Desktop task runs should call the local provider for CEO planning.");
    assert(serverState.toolRequestCount === 1, "Only the explicit command-verification task should request a tool.");
    assert(serverState.sawBearer, "Desktop task runs should pass the configured bearer token.");
    assert(
      serverState.modelsSeen.includes("desktop-live-model"),
      "Desktop live provider planning should use the selected provider default model."
    );
    assert(
      serverState.modelsSeen.includes("pm-employee-live-model"),
      "Product Manager work should use that employee's configured live model."
    );
    assert(
      serverState.modelsSeen.includes("qa-employee-live-model"),
      "QA & Delivery work should use that employee's configured live model."
    );

    process.env.BOSS_DESKTOP_USE_LIVE_PROVIDER = "0";
    const requestCountBeforeSessionRun = serverState.requestCount;
    const planningRequestCountBeforeSessionRun = serverState.planningRequestCount;
    const sessionCompleted = await startDesktopTaskRun({
      dbDir: liveDbDir,
      projectRoot: process.cwd(),
      runtimeRoot,
      liveProviderExecutionSessionEnabled: true,
      now,
      goal: "Use the in-app live provider session toggle to complete a persisted task run."
    });

    assert(sessionCompleted.activeTaskRun, "Session live provider desktop task run should be visible.");
    assert(
      sessionCompleted.liveProviderExecutionStatus.source === "session",
      "Session live provider desktop task run should report the session source."
    );
    assert(
      sessionCompleted.activeTaskRun.status === "completed",
      "Session live provider desktop task run should complete without approval."
    );
    assert(
      serverState.requestCount > requestCountBeforeSessionRun,
      "Session live provider desktop task run should call the local provider server."
    );
    assert(
      serverState.planningRequestCount > planningRequestCountBeforeSessionRun,
      "Session live provider desktop task run should call the local provider for CEO planning."
    );
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    restoreEnv("BOSS_DESKTOP_USE_LIVE_PROVIDER", previousUseLive);
    restoreEnv("BOSS_DESKTOP_MODEL_PROVIDER_ID", previousProviderId);
    restoreEnv("DESKTOP_LIVE_PROVIDER_KEY", previousKey);
  }
}

function createLivePlanningResponse(body: string, index: number): Record<string, unknown> {
  if (body.includes("打招呼")) {
    return {
      id: `task_desktop_live_greeting_${index}`,
      title: "打招呼",
      goal: "打招呼",
      stages: [
        {
          id: `stage_ceo_response_${index}`,
          title: "CEO Response",
          goal: "Respond directly to the Boss greeting.",
          workItems: [
            {
              id: `wi_ceo_response_${index}`,
              title: "Reply to Boss",
              goal: "Acknowledge the greeting.",
              acceptanceCriteria: ["CEO responds directly.", "No command approval is requested."],
              assignedRoleId: "ceo",
              inputSummary: "Boss goal: 打招呼",
              artifactRefs: []
            }
          ]
        }
      ]
    };
  }

  const needsDeveloper = body.includes("verify command approval") || body.includes("short welcome note");
  const needsCommand = body.includes("verify command approval");
  const stages: Array<Record<string, unknown>> = [
    {
      id: `stage_live_ceo_intake_${index}`,
      title: "CEO Intake",
      goal: "Receive and route the Boss request.",
      workItems: [
        {
          id: `wi_live_ceo_intake_${index}`,
          title: "Receive and route Boss request",
          goal: "Acknowledge the Boss goal before dispatch.",
          acceptanceCriteria: ["CEO intake is represented.", "Dispatch happens after CEO routing."],
          assignedRoleId: "ceo",
          inputSummary: "Boss goal: use live provider planning.",
          artifactRefs: []
        }
      ]
    },
    {
      id: `stage_live_planning_${index}`,
      title: "Planning",
      goal: "Clarify the live-provider drafted task plan.",
      workItems: [
        {
          id: `wi_live_requirements_${index}`,
          title: "Review live-provider requirements",
          goal: "Confirm the Boss goal and acceptance criteria.",
          acceptanceCriteria: ["Requirements are clear.", "The plan is ready for execution."],
          assignedRoleId: "product_manager",
          inputSummary: "Boss goal: use live provider planning.",
          artifactRefs: []
        }
      ]
    }
  ];

  if (needsDeveloper) {
    stages.push({
      id: `stage_live_build_${index}`,
      title: "Build",
      goal: "Complete the requested implementation work.",
      workItems: [
        {
          id: `wi_live_implementation_${index}`,
          title: needsCommand ? "Request verify command" : "Draft welcome note",
          goal: needsCommand ? "Ask to verify the desktop task runtime." : "Draft a short welcome note for the Boss.",
          acceptanceCriteria: needsCommand
            ? ["Command request is routed through approval.", "Task completes after approval."]
            : ["The note is drafted.", "No command approval is requested."],
          assignedRoleId: "developer",
          inputSummary: "Boss goal: use live provider execution.",
          artifactRefs: []
        }
      ]
    });
  }

  stages.push({
    id: `stage_live_delivery_${index}`,
    title: "QA & Delivery",
    goal: "Review live-provider execution results.",
    workItems: [
      {
        id: `wi_live_delivery_${index}`,
        title: "Prepare live-provider delivery summary",
        goal: "Confirm the run completed and prepare delivery notes.",
        acceptanceCriteria: ["The plan passes validation.", "The delivery summary is prepared."],
        assignedRoleId: "qa_delivery",
        inputSummary: "Boss goal: use live provider planning.",
        artifactRefs: []
      }
    ]
  });

  return {
    id: `task_desktop_live_model_${index}`,
    title: "Desktop live provider plan",
    goal: "Use the configured desktop live provider to complete a persisted task run.",
    stages
  };
}

function openAITextResponse(content: string): string {
  return JSON.stringify({
    choices: [
      {
        message: {
          content
        }
      }
    ]
  });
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

function updateEmployeeModel(registryDbPath: string, employeeId: string, modelProviderId: string, modelName: string): void {
  const db = new DatabaseSync(registryDbPath);

  try {
    const row = db
      .prepare("SELECT employee_profile_json FROM employee_profiles WHERE employee_id = ?")
      .get(employeeId) as { employee_profile_json: string } | undefined;

    if (!row) {
      throw new Error(`Expected employee profile to exist: ${employeeId}`);
    }

    const employee = {
      ...(JSON.parse(row.employee_profile_json) as Record<string, unknown>),
      modelProviderId,
      modelName
    };

    db.prepare(
      `
      UPDATE employee_profiles
      SET employee_profile_json = ?,
          updated_at = ?
      WHERE employee_id = ?
    `
    ).run(JSON.stringify(employee), now(), employeeId);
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

async function assertRejects(action: () => Promise<unknown>, expectedMessage: string, message: string): Promise<void> {
  try {
    await action();
  } catch (error) {
    const actual = error instanceof Error ? error.message : String(error);
    assert(actual.includes(expectedMessage), `${message} Expected error to include "${expectedMessage}", got "${actual}".`);
    return;
  }

  throw new Error(message);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
