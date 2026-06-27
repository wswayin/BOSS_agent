const { app, BrowserWindow } = require("electron");
const { mkdir, mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");

const root = process.cwd();
const screenshotsDir = resolve(root, "docs/assets");
const rendererPath = resolve(root, "dist/index.html");

app.commandLine.appendSwitch("disable-gpu");
app.on("window-all-closed", (event) => {
  event.preventDefault();
});

main().catch((error) => {
  console.error(error);
  app.quit();
  process.exitCode = 1;
});

async function main() {
  await app.whenReady();
  await mkdir(screenshotsDir, { recursive: true });
  const preloadDir = await mkdtemp(join(tmpdir(), "boss-agent-provider-preload-"));
  const providerPreloadPath = resolve(preloadDir, "provider-preload.cjs");
  await writeFile(providerPreloadPath, createProviderPreloadSource(), "utf8");

  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: true
    }
  });
  const rendererMessages = [];
  window.webContents.on("console-message", (_event, level, message) => {
    rendererMessages.push({ level, message });
  });

  try {
    console.log("Electron shell smoke: loading renderer.");
    await withTimeout(window.loadFile(rendererPath), 10_000, "Renderer load timed out.");
    await waitForPaint();

    console.log("Electron shell smoke: checking desktop state.");
    const initial = await readPageState(window);
    const initialText = initial.text.toLowerCase();
    if (!initialText.includes("task plan")) {
      console.log(
        JSON.stringify(
          {
            initialText: initial.text.slice(0, 500),
            rootHtml: initial.rootHtml.slice(0, 500),
            rendererMessages
          },
          null,
          2
        )
      );
    }
    assert(initial.title === "BOSS Agent", "Electron shell should load the renderer title.");
    assert(initialText.includes("task plan"), "Electron shell should render the task plan.");
    assert(initialText.includes("approvals"), "Electron shell should render approvals.");
    assert(!initial.overflowX, "Desktop renderer should not have horizontal overflow.");

    await capture(window, resolve(screenshotsDir, "electron-shell-electron-desktop.png"));

    console.log("Electron shell smoke: checking language toggle.");
    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="locale-zh"]').click();
      `),
      5_000,
      "Chinese locale switch timed out."
    );
    await waitForPaint();
    const chinese = await readPageState(window);
    assert(chinese.text.includes("任务计划"), "Chinese locale should render the task plan label.");
    assert(chinese.text.includes("审批"), "Chinese locale should render approvals.");
    assert(chinese.text.includes("模型服务"), "Chinese locale should render provider label.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-zh.png"));

    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="locale-en"]').click();
      `),
      5_000,
      "English locale switch timed out."
    );
    await waitForPaint();

    console.log("Electron shell smoke: checking interactions.");
    await withTimeout(
      window.webContents.executeJavaScript(`
        (() => {
          const input = document.querySelector('[data-testid="command-input"]');
          const run = document.querySelector('[data-testid="run-command"]');
          const approve = document.querySelector('[data-testid="approve-approval-command"]');
          const provider = document.querySelector('[data-testid="panel-provider"]');
          const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
          setValue.call(input, "Verify Electron shell interaction from smoke test.");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          run.click();
          approve.click();
          provider.click();
        })();
      `),
      5_000,
      "Interaction script timed out."
    );
    await waitForPaint();

    const interaction = await readPageState(window);
    const interactionText = interaction.text.toLowerCase();
    assert(interactionText.includes("boss.command.received"), "Run command should append an event.");
    assert(interactionText.includes("approval.resolved"), "Approve action should append an event.");
    assert(
      interactionText.includes("openai-compatible gateway"),
      "Provider panel should be visible after tab click."
    );
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-interaction.png"));

    console.log("Electron shell smoke: checking mobile state.");
    window.setSize(390, 844);
    await waitForPaint();
    const mobile = await readPageState(window);
    const mobileText = mobile.text.toLowerCase();
    assert(mobileText.includes("run"), "Mobile renderer should keep the Run control visible.");
    assert(mobileText.includes("approvals"), "Mobile renderer should keep approvals reachable.");
    assert(!mobile.overflowX, "Mobile renderer should not have horizontal overflow.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-mobile.png"));

    console.log("Electron shell smoke: checking provider configuration preload state.");
    await verifyProviderConfigurationPanel(providerPreloadPath, rendererMessages);

    console.log("Electron shell smoke passed.");
  } finally {
    window.close();
    await rm(preloadDir, { recursive: true, force: true });
    app.quit();
  }
}

async function verifyProviderConfigurationPanel(preloadPath, rendererMessages) {
  const providerWindow = new BrowserWindow({
    width: 1240,
    height: 860,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: true,
      preload: preloadPath
    }
  });

  providerWindow.webContents.on("console-message", (_event, level, message) => {
    rendererMessages.push({ level, message });
  });

  try {
    await withTimeout(providerWindow.loadFile(rendererPath), 10_000, "Provider preload renderer load timed out.");
    await waitForPaint();
    await withTimeout(
      providerWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="panel-provider"]').click();
      `),
      5_000,
      "Provider panel click timed out."
    );
    await waitForPaint();

    const before = await readProviderState(providerWindow);
    assert(before.saveButtonCount === 1, "Provider panel should render the save action when preload snapshot is available.");
    assert(before.text.includes("OpenAI"), "Provider panel should render configured providers.");
    assert(before.offPillCount >= 1, "Provider panel should show disabled provider status before save.");

    await withTimeout(
      providerWindow.webContents.executeJavaScript(`
        (() => {
          const checkbox = document.querySelector('[data-testid="provider-enabled"]');
          const baseUrl = document.querySelector('[data-testid="provider-base-url"]');
          const model = document.querySelector('[data-testid="provider-model"]');
          const env = document.querySelector('[data-testid="provider-env-name"]');
          const save = document.querySelector('[data-testid="save-provider"]');
          const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;

          if (!checkbox.checked) {
            checkbox.click();
          }
          setInputValue.call(baseUrl, "http://127.0.0.1:9999/v1");
          baseUrl.dispatchEvent(new Event("input", { bubbles: true }));
          setInputValue.call(model, "desktop-ui-smoke-model");
          model.dispatchEvent(new Event("input", { bubbles: true }));
          setInputValue.call(env, "SMOKE_PROVIDER_KEY");
          env.dispatchEvent(new Event("input", { bubbles: true }));
          save.click();
        })();
      `),
      5_000,
      "Provider form update timed out."
    );
    await waitForPaint();

    const after = await readProviderState(providerWindow);
    assert(after.readyPillCount >= 1, "Provider panel should show ready status after mock save.");
    assert(after.text.includes("provider.config.updated"), "Saving provider config should append a runtime event.");
    assert(!after.overflowX, "Provider preload renderer should not have horizontal overflow.");
    await capture(providerWindow, resolve(screenshotsDir, "electron-shell-electron-provider-config.png"));
  } finally {
    providerWindow.close();
  }
}

async function waitForPaint() {
  await new Promise((resolve) => {
    setTimeout(resolve, 250);
  });
}

async function readPageState(window) {
  return withTimeout(
    window.webContents.executeJavaScript(`
      ({
        title: document.title,
      text: document.body.innerText,
      rootHtml: document.querySelector("#root")?.innerHTML ?? "",
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        width: document.documentElement.clientWidth,
        height: document.documentElement.clientHeight
      });
    `),
    5_000,
    "Page state read timed out."
  );
}

async function readProviderState(window) {
  return withTimeout(
    window.webContents.executeJavaScript(`
      ({
        text: document.body.innerText,
        saveButtonCount: document.querySelectorAll('[data-testid="save-provider"]').length,
        readyPillCount: document.querySelectorAll('.provider-pill.ready').length,
        offPillCount: Array.from(document.querySelectorAll('.provider-pill')).filter((node) => node.textContent?.trim().toLowerCase() === "off").length,
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
      });
    `),
    5_000,
    "Provider state read timed out."
  );
}

async function capture(window, path) {
  const image = await withTimeout(
    window.webContents.capturePage(),
    10_000,
    `Capture timed out for ${path}.`
  );
  await writeFile(path, image.toPNG());
}

function withTimeout(promise, timeoutMs, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), timeoutMs);
    })
  ]);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function createProviderPreloadSource() {
  return `
    const { contextBridge } = require("electron");

    let snapshot = {
      registryDbPath: "mock/registry.sqlite",
      taskRunDbPath: "mock/task-runs.sqlite",
      liveProviderExecutionEnabled: false,
      company: {
        structure: "Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR",
        bossRoleId: "boss",
        ceoRoleId: "ceo",
        employeeRoleIds: ["product_manager", "developer", "qa_delivery", "hr"]
      },
      roleTemplates: [
        {
          id: "ceo",
          displayName: "CEO",
          category: "coordination",
          mission: "Coordinate work.",
          defaultCapabilities: { tools: [], mcpServers: [], skills: [], plugins: [] }
        }
      ],
      employeeProfiles: [
        { id: "ceo_default", roleTemplateId: "ceo", displayName: "CEO", status: "active", createdBy: "system" }
      ],
      runtimeSettings: {
        defaultApprovalMode: "audit",
        maxConcurrentWorkItems: 2,
        maxModelTurns: 4,
        maxToolCalls: 3,
        maxRuntimeMs: 10000
      },
      modelProviders: [
        {
          providerId: "openai",
          displayName: "OpenAI",
          enabled: false,
          baseUrl: "https://api.openai.com/v1",
          defaultModel: "gpt-4.1",
          apiKeyEnvName: "OPENAI_API_KEY",
          apiKeyRef: "env://OPENAI_API_KEY",
          adapterKind: "openai_compatible",
          credentialEnvName: "OPENAI_API_KEY",
          credentialAvailable: false
        },
        {
          providerId: "anthropic",
          displayName: "Claude",
          enabled: false,
          baseUrl: "https://api.anthropic.com",
          defaultModel: "claude-sonnet-4-5",
          apiKeyEnvName: "ANTHROPIC_API_KEY",
          apiKeyRef: "env://ANTHROPIC_API_KEY",
          adapterKind: "claude_messages",
          credentialEnvName: "ANTHROPIC_API_KEY",
          credentialAvailable: false
        }
      ],
      taskRuns: []
    };

    contextBridge.exposeInMainWorld("bossDesktop", {
      getRuntimeInfo: async () => ({ platform: "win32", appVersion: "0.1.0", packaged: false }),
      getWorkspaceSnapshot: async () => snapshot,
      updateModelProvider: async (input) => {
        snapshot = {
          ...snapshot,
          modelProviders: snapshot.modelProviders.map((provider) =>
            provider.providerId === input.providerId
              ? {
                  ...provider,
                  ...input,
                  apiKeyRef: input.apiKeyEnvName ? "env://" + input.apiKeyEnvName : undefined,
                  credentialEnvName: input.apiKeyEnvName,
                  credentialAvailable: input.apiKeyEnvName === "SMOKE_PROVIDER_KEY"
                }
              : provider
          )
        };
        return snapshot;
      },
      startTaskRun: async () => snapshot,
      resolveTaskApproval: async () => snapshot
    });
  `;
}
