import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createDesktopWorkspaceSnapshot, updateDesktopModelProvider } from "../electron/desktopWorkspace.ts";

const dbDir = await mkdtemp(join(tmpdir(), "boss-agent-desktop-workspace-"));

try {
  const firstSnapshot = createDesktopWorkspaceSnapshot({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.000Z"
  });

  assert(
    firstSnapshot.company.structure === "Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR",
    "Desktop workspace should load the role structure without Agent suffixes."
  );
  assert(firstSnapshot.employeeProfiles.length === 5, "Desktop workspace should seed default employees.");
  assert(
    firstSnapshot.employeeProfiles.every((employee) => !/\bAgent$/i.test(employee.displayName)),
    "Default employee display names should not use an Agent suffix."
  );
  assert(firstSnapshot.taskRuns.length === 0, "Fresh desktop task-run database should start empty.");
  assert(
    firstSnapshot.modelProviders.every((provider) => typeof provider.credentialAvailable === "boolean"),
    "Desktop workspace should expose provider credential availability without exposing values."
  );

  const updatedProviderSnapshot = updateDesktopModelProvider({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:00.500Z",
    provider: {
      providerId: "openai",
      displayName: "OpenAI",
      enabled: true,
      baseUrl: "http://127.0.0.1:9999/v1",
      defaultModel: "desktop-config-smoke",
      apiKeyEnvName: "DESKTOP_PROVIDER_CONFIG_KEY"
    }
  });
  const updatedOpenAIProvider = updatedProviderSnapshot.modelProviders.find((provider) => provider.providerId === "openai");
  assert(updatedOpenAIProvider?.enabled, "Desktop provider update should enable the selected provider.");
  assert(
    updatedOpenAIProvider.baseUrl === "http://127.0.0.1:9999/v1",
    "Desktop provider update should persist the base URL."
  );
  assert(
    updatedOpenAIProvider.apiKeyRef === "env://DESKTOP_PROVIDER_CONFIG_KEY",
    "Desktop provider update should persist only an env credential reference."
  );
  assert(
    !JSON.stringify(updatedOpenAIProvider).includes("sk-"),
    "Desktop provider snapshot should not include raw API key values."
  );

  const taskDb = new DatabaseSync(firstSnapshot.taskRunDbPath);
  taskDb
    .prepare(
      `
      INSERT INTO task_runs (
        task_run_id,
        status,
        plan_json,
        pending_approval_json,
        artifact_refs_json,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
    )
    .run(
      "task_desktop_smoke",
      "completed",
      JSON.stringify({
        id: "task_desktop_smoke",
        title: "Desktop persistence smoke",
        goal: "Verify desktop workspace snapshot reads task-run persistence.",
        stages: []
      }),
      null,
      JSON.stringify([]),
      "2026-06-27T12:00:00.000Z",
      "2026-06-27T12:00:00.000Z"
    );
  taskDb.close();

  const secondSnapshot = createDesktopWorkspaceSnapshot({
    dbDir,
    projectRoot: process.cwd(),
    now: () => "2026-06-27T12:00:01.000Z"
  });

  assert(secondSnapshot.taskRuns.length === 1, "Desktop workspace should list persisted task runs.");
  assert(
    secondSnapshot.taskRuns[0].title === "Desktop persistence smoke",
    "Desktop task-run summary should use the persisted plan title."
  );

  console.log("Desktop workspace smoke passed.");
} finally {
  await rm(dbDir, { recursive: true, force: true });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}
