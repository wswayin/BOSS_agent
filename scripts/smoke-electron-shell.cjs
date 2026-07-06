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
    const initialHasNewProject = initialText.includes("new project") || initial.text.includes("新项目");
    const initialHasPrompt = initial.text.includes("BOSS_agent") && (initial.text.includes("构建什么") || initialText.includes("what should we build"));
    if (!initialHasNewProject || !initialHasPrompt) {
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
    assert(initialHasNewProject, "Electron shell should render the new project entry.");
    assert(initialHasPrompt, "Electron shell should render the new conversation prompt.");
    assert(initial.text.includes("BOSS_agent"), "Electron shell should render the project context.");
    assert(initial.conversationRowCount === 0, "Electron shell should not render seeded fake conversation rows.");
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
    assert(chinese.text.includes("新项目"), "Chinese locale should render the new project label.");
    assert(chinese.text.includes("员工图"), "Chinese locale should render the employee graph entry.");
    assert(chinese.text.includes("插件库"), "Chinese locale should render the plugin library entry.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-zh.png"));

    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="locale-en"]').click();
      `),
      5_000,
      "English locale switch timed out."
    );
    await waitForPaint();

    console.log("Electron shell smoke: checking settings entry.");
    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="home-settings"]').click();
      `),
      5_000,
      "Settings nav click timed out."
    );
    await waitForPaint();
    const settings = await readPageState(window);
    assert(settings.settingsVisible, "Settings entry should open the settings workspace.");
    assert(settings.text.includes("General"), "Settings workspace should render general settings.");
    assert(settings.text.includes("Employees and models"), "Settings workspace should render employee settings.");
    assert(settings.text.includes("Model providers and plugins"), "Settings workspace should render provider settings.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-settings.png"));
    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="home-nav-new"]').click();
      `),
      5_000,
      "Return to new project timed out."
    );
    await waitForPaint();

    console.log("Electron shell smoke: checking interactions.");
    await withTimeout(
      window.webContents.executeJavaScript(`
        (() => {
          const input = document.querySelector('[data-testid="command-input"]');
          const run = document.querySelector('[data-testid="run-command"]');
          const provider = document.querySelector('[data-testid="panel-provider"]');
          const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
          setValue.call(input, "Verify Electron shell interaction from smoke test.");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          run.click();
          provider.click();
        })();
      `),
      5_000,
      "Interaction script timed out."
    );
    await waitForPaint();

    const interaction = await readPageState(window);
    const interactionText = interaction.text.toLowerCase();
    assert(
      interactionText.includes("openai-compatible gateway"),
      "Provider panel should be visible after plugin-library click."
    );
    assert(!interaction.overflowX, "Provider interaction state should not have horizontal overflow.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-interaction.png"));

    console.log("Electron shell smoke: checking mobile state.");
    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="home-nav-new"]').click();
      `),
      5_000,
      "New project nav click timed out."
    );
    await waitForPaint();
    window.setSize(390, 844);
    await waitForPaint();
    const mobile = await readPageState(window);
    const mobileText = mobile.text.toLowerCase();
    assert(mobile.runCommandVisible, "Mobile renderer should keep the Run control visible.");
    assert(mobileText.includes("new project") || mobile.text.includes("新项目"), "Mobile renderer should keep the new project entry visible.");
    assert(!mobile.overflowX, "Mobile renderer should not have horizontal overflow.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-mobile.png"));

    console.log("Electron shell smoke: checking persisted workspace screens.");
    await verifyPersistedWorkspaceScreens(providerPreloadPath, rendererMessages);

    console.log("Electron shell smoke: checking employee management preload state.");
    await verifyEmployeeManagement(providerPreloadPath, rendererMessages);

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
    await switchToEnglish(providerWindow);
    await withTimeout(
      providerWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="panel-provider"]').click();
      `),
      5_000,
      "Provider panel click timed out."
    );
    await waitForPaint();

    const collapsed = await readProviderState(providerWindow);
    assert(collapsed.saveButtonCount === 0, "Provider panel should keep configuration collapsed by default.");
    assert(collapsed.text.includes("OpenAI"), "Provider panel should summarize the selected provider while collapsed.");

    await withTimeout(
      providerWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="provider-settings-config"]').click();
      `),
      5_000,
      "Provider configuration disclosure timed out."
    );
    await waitForPaint();

    const before = await readProviderState(providerWindow);
    assert(before.saveButtonCount === 1, "Expanded provider settings should render the save action.");
    assert(before.text.includes("OpenAI"), "Expanded provider settings should render configured providers.");
    assert(before.offPillCount >= 1, "Expanded provider settings should show disabled provider status before save.");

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

    const afterSave = await readProviderState(providerWindow);
    assert(afterSave.readyPillCount >= 1, "Expanded provider settings should show ready status after mock save.");

    await withTimeout(
      providerWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="provider-settings-runtime"]').click();
      `),
      5_000,
      "Provider runtime disclosure timed out."
    );
    await waitForPaint();

    const runtime = await readProviderState(providerWindow);
    assert(
      runtime.text.includes("Enable session live execution"),
      "Expanded provider runtime settings should offer the session live execution toggle after readiness."
    );

    await withTimeout(
      providerWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="toggle-live-execution"]').click();
      `),
      5_000,
      "Live execution toggle timed out."
    );
    await waitForPaint();

    const afterToggle = await readProviderState(providerWindow);
    assert(afterToggle.text.includes("On for this session"), "Live execution toggle should arm the current desktop session.");
    assert(!afterToggle.overflowX, "Provider preload renderer should not have horizontal overflow.");
    await capture(providerWindow, resolve(screenshotsDir, "electron-shell-electron-provider-config.png"));
  } finally {
    providerWindow.close();
  }
}

async function verifyEmployeeManagement(preloadPath, rendererMessages) {
  const employeeWindow = new BrowserWindow({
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

  employeeWindow.webContents.on("console-message", (_event, level, message) => {
    rendererMessages.push({ level, message });
  });

  try {
    await withTimeout(employeeWindow.loadFile(rendererPath), 10_000, "Employee preload renderer load timed out.");
    await waitForPaint();
    await switchToEnglish(employeeWindow);
    await withTimeout(
      employeeWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="home-nav-employees"]').click();
      `),
      5_000,
      "Employee graph nav click timed out."
    );
    await waitForPaint();

    const beforeEmployees = await readEmployeeList(employeeWindow);
    assert(beforeEmployees.includes("CEO"), "Employee Area should render seeded employees.");
    assert(!beforeEmployees.includes("Boss"), "Employee Area should not render Boss as an employee.");

    const collapsed = await readEmployeeState(employeeWindow);
    assert(collapsed.saveButtonCount === 0, "Employee settings should keep model controls collapsed by default.");
    assert(collapsed.createButtonCount === 0, "Employee settings should keep creation controls collapsed by default.");

    await withTimeout(
      employeeWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="employee-settings-model"]').click();
      `),
      5_000,
      "Employee model disclosure timed out."
    );
    await waitForPaint();

    const before = await readEmployeeState(employeeWindow);
    assert(before.modelName === "gpt-4.1", "Expanded employee model settings should show the initialized default model.");

    await withTimeout(
      employeeWindow.webContents.executeJavaScript(`
        (() => {
          const model = document.querySelector('[data-testid="employee-model-name"]');
          const save = document.querySelector('[data-testid="save-employee-model"]');
          const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
          setInputValue.call(model, "employee-ui-smoke-model");
          model.dispatchEvent(new Event("input", { bubbles: true }));
          save.click();
        })();
      `),
      5_000,
      "Employee model update timed out."
    );
    await waitForPaint();

    const afterModel = await readEmployeeState(employeeWindow);
    assert(afterModel.modelName === "employee-ui-smoke-model", "Saving an employee model should update the visible model field.");

    await withTimeout(
      employeeWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="employee-settings-create"]').click();
      `),
      5_000,
      "Employee creation disclosure timed out."
    );
    await waitForPaint();

    await withTimeout(
      employeeWindow.webContents.executeJavaScript(`
        (() => {
          document.querySelector('[data-testid="create-route-hr"]').click();
          const name = document.querySelector('[data-testid="new-employee-name"]');
          const model = document.querySelector('[data-testid="new-employee-model"]');
          const create = document.querySelector('[data-testid="create-employee"]');
          const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
          setInputValue.call(name, "HR Draft UI Smoke");
          name.dispatchEvent(new Event("input", { bubbles: true }));
          setInputValue.call(model, "hr-draft-ui-model");
          model.dispatchEvent(new Event("input", { bubbles: true }));
          create.click();
        })();
      `),
      5_000,
      "Employee creation timed out."
    );
    await waitForPaint();

    const afterCreateEmployees = await readEmployeeList(employeeWindow);
    assert(afterCreateEmployees.includes("HR Draft UI Smoke"), "HR route should create a draft employee entry.");
    const afterCreate = await readPageState(employeeWindow);
    assert(afterCreate.text.includes("HR Draft UI Smoke"), "Created HR draft should be visible in Employee Area.");
    assert(!afterCreate.overflowX, "Employee management renderer should not have horizontal overflow.");
  } finally {
    employeeWindow.close();
  }
}

async function verifyPersistedWorkspaceScreens(preloadPath, rendererMessages) {
  const workspaceWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: true,
      preload: preloadPath
    }
  });

  workspaceWindow.webContents.on("console-message", (_event, level, message) => {
    rendererMessages.push({ level, message });
  });

  try {
    await withTimeout(workspaceWindow.loadFile(rendererPath), 10_000, "Workspace preload renderer load timed out.");
    await waitForPaint();

    await withTimeout(
      workspaceWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="home-nav-employees"]').click();
      `),
      5_000,
      "Chinese employee graph nav click timed out."
    );
    await waitForPaint();
    const chineseOrganizationText = await readTestIdText(workspaceWindow, "workspace-organization-panel");
    assert(chineseOrganizationText.includes("组织图"), "Chinese organization view should render the org chart screen.");
    assert(
      chineseOrganizationText.includes("Boss -> CEO -> 产品经理 / 开发 / QA & 交付 / HR"),
      "Chinese organization view should localize the company structure."
    );
    assert(chineseOrganizationText.includes("产品经理"), "Chinese organization view should localize Product Manager.");
    assert(chineseOrganizationText.includes("开发"), "Chinese organization view should localize Developer.");
    assert(chineseOrganizationText.includes("系统"), "Chinese organization view should localize the system source label.");
    assert(
      !chineseOrganizationText.includes("Product Manager") && !chineseOrganizationText.includes("Developer"),
      "Chinese organization view should not show English default role names."
    );

    await switchToEnglish(workspaceWindow);

    await withTimeout(
      workspaceWindow.webContents.executeJavaScript(`
        document.querySelector('[data-testid="home-nav-schedule"]').click();
      `),
      5_000,
      "Schedule workspace view click timed out."
    );
    await waitForPaint();
    const history = await readPageState(workspaceWindow);
    const historyText = history.text.toLowerCase();
    assert(historyText.includes("task history"), "History view should render the task history screen.");
    assert(history.text.includes("Persisted screen smoke"), "History view should list persisted task-run summaries.");
    assert(historyText.includes("approval review"), "History view should render the approval review section.");
    assert(history.text.includes("npm.cmd run verify"), "History approval review should show the pending command request.");

    const delivery = await readPageState(workspaceWindow);
    const deliveryText = delivery.text.toLowerCase();
    assert(deliveryText.includes("artifact delivery"), "Delivery view should render artifact delivery.");
    assert(delivery.text.includes("Smoke delivery note"), "Delivery view should render persisted artifact refs.");
    assert(!delivery.overflowX, "Persisted workspace screens should not have horizontal overflow.");
    await capture(workspaceWindow, resolve(screenshotsDir, "electron-shell-electron-workspace-screens.png"));
  } finally {
    workspaceWindow.close();
  }
}

async function waitForPaint() {
  await new Promise((resolve) => {
    setTimeout(resolve, 250);
  });
}

async function switchToEnglish(window) {
  await withTimeout(
    window.webContents.executeJavaScript(`
      document.querySelector('[data-testid="locale-en"]').click();
    `),
    5_000,
    "English locale switch timed out."
  );
  await waitForPaint();
}

async function readPageState(window) {
  return withTimeout(
    window.webContents.executeJavaScript(`
      ({
        title: document.title,
      text: document.body.innerText,
      rootHtml: document.querySelector("#root")?.innerHTML ?? "",
        conversationRowCount: document.querySelectorAll('.conversation-row').length,
        settingsVisible: Boolean(document.querySelector('[data-testid="workspace-settings"]')),
        runCommandVisible: Boolean(document.querySelector('[data-testid="run-command"]')?.offsetParent),
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        width: document.documentElement.clientWidth,
        height: document.documentElement.clientHeight
      });
    `),
    5_000,
    "Page state read timed out."
  );
}

async function readEmployeeList(window) {
  return withTimeout(
    window.webContents.executeJavaScript(`
      Array.from(document.querySelectorAll('.agent-button strong')).map((node) => node.textContent?.trim()).filter(Boolean);
    `),
    5_000,
    "Employee list read timed out."
  );
}

async function readTestIdText(window, testId) {
  return withTimeout(
    window.webContents.executeJavaScript(`
      document.querySelector('[data-testid="${testId}"]')?.innerText ?? "";
    `),
    5_000,
    `${testId} text read timed out.`
  );
}

async function readEmployeeState(window) {
  return withTimeout(
    window.webContents.executeJavaScript(`
      ({
        modelName: document.querySelector('[data-testid="employee-model-name"]')?.value ?? "",
        saveButtonCount: document.querySelectorAll('[data-testid="save-employee-model"]').length,
        createButtonCount: document.querySelectorAll('[data-testid="create-employee"]').length
      });
    `),
    5_000,
    "Employee state read timed out."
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
      liveProviderExecutionStatus: {
        enabled: false,
        source: "off",
        environmentEnabled: false,
        sessionEnabled: false,
        envFlagName: "BOSS_DESKTOP_USE_LIVE_PROVIDER",
        modelProviderEnvName: "BOSS_DESKTOP_MODEL_PROVIDER_ID",
        timeoutEnvName: "BOSS_DESKTOP_LIVE_PROVIDER_TIMEOUT_MS",
        timeoutMs: 30000,
        enabledProviderCount: 0,
        readyProviderCount: 0,
        selectedProviderId: "openai",
        selectedProviderReady: false,
        blockingReason: "Selected provider is disabled."
      },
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
          defaultCapabilities: { tools: ["task_board.manage"], mcpServers: [], skills: ["orchestration"], plugins: [] }
        },
        {
          id: "product_manager",
          displayName: "Product Manager",
          category: "planning",
          mission: "Clarify requirements.",
          defaultCapabilities: { tools: ["workspace.read"], mcpServers: [], skills: ["requirements"], plugins: [] }
        },
        {
          id: "developer",
          displayName: "Developer",
          category: "execution",
          mission: "Build approved artifacts.",
          defaultCapabilities: { tools: ["command.request"], mcpServers: [], skills: ["implementation"], plugins: [] }
        },
        {
          id: "qa_delivery",
          displayName: "QA & Delivery",
          category: "review_delivery",
          mission: "Review and package delivery.",
          defaultCapabilities: { tools: ["artifact.inspect"], mcpServers: [], skills: ["quality_review"], plugins: [] }
        },
        {
          id: "hr",
          displayName: "HR",
          category: "governance",
          mission: "Prepare employee and capability proposals.",
          defaultCapabilities: { tools: ["agent_proposal.write"], mcpServers: [], skills: ["agent_design"], plugins: [] }
        }
      ],
      employeeProfiles: [
        { id: "ceo_default", roleTemplateId: "ceo", displayName: "CEO", status: "active", createdBy: "system", modelProviderId: "openai", modelName: "gpt-4.1" },
        { id: "product_manager_default", roleTemplateId: "product_manager", displayName: "Product Manager", status: "active", createdBy: "system", modelProviderId: "openai", modelName: "gpt-4.1" },
        { id: "developer_default", roleTemplateId: "developer", displayName: "Developer", status: "active", createdBy: "system", modelProviderId: "openai", modelName: "gpt-4.1" },
        { id: "qa_delivery_default", roleTemplateId: "qa_delivery", displayName: "QA & Delivery", status: "active", createdBy: "system", modelProviderId: "openai", modelName: "gpt-4.1" },
        { id: "hr_default", roleTemplateId: "hr", displayName: "HR", status: "active", createdBy: "system", modelProviderId: "openai", modelName: "gpt-4.1" }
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
          credentialSource: "env",
          credentialName: "OPENAI_API_KEY",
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
          credentialSource: "env",
          credentialName: "ANTHROPIC_API_KEY",
          credentialEnvName: "ANTHROPIC_API_KEY",
          credentialAvailable: false
        }
      ],
      taskRuns: [
        {
          id: "task_mock_history",
          title: "Persisted screen smoke",
          status: "awaiting_approval",
          pendingApproval: true,
          artifactCount: 1,
          eventCount: 4,
          updatedAt: "2026-06-28T14:30:00.000Z"
        }
      ],
      activeTaskRun: {
        id: "task_mock_history",
        title: "Persisted screen smoke",
        goal: "Verify persisted workspace screens.",
        status: "awaiting_approval",
        stages: [
          {
            id: "planning",
            title: "Planning",
            goal: "Create a smoke plan.",
            workItems: [
              {
                id: "requirements",
                title: "Requirements brief",
                goal: "Summarize requirements.",
                assignedRoleId: "product_manager",
                status: "completed",
                acceptanceCriteria: ["Scope is explicit"],
                output: "Requirements are ready.",
                artifactRefs: []
              }
            ]
          },
          {
            id: "build",
            title: "Build",
            goal: "Exercise approval review.",
            workItems: [
              {
                id: "verify-command",
                title: "Verify command request",
                goal: "Request verification command approval.",
                assignedRoleId: "developer",
                status: "awaiting_approval",
                acceptanceCriteria: ["Boss can review the command"],
                artifactRefs: [
                  {
                    id: "artifact-smoke",
                    kind: "markdown",
                    path: "docs/smoke.md",
                    title: "Smoke delivery note"
                  }
                ]
              }
            ]
          }
        ],
        pendingApproval: {
          stageId: "build",
          workItemId: "verify-command",
          agentId: "developer_default",
          runId: "run_verify_command",
          toolCall: {
            id: "tool_verify_command",
            toolName: "command.request",
            arguments: { command: "npm.cmd run verify" },
            reason: "Verify persisted workspace screens."
          }
        },
        artifactRefs: [
          {
            id: "artifact-smoke",
            kind: "markdown",
            path: "docs/smoke.md",
            title: "Smoke delivery note"
          }
        ],
        events: [
          {
            type: "task_run.started",
            taskRunId: "task_mock_history",
            title: "Persisted screen smoke",
            timestamp: "2026-06-28T14:20:00.000Z"
          },
          {
            type: "stage.started",
            taskRunId: "task_mock_history",
            stageId: "build",
            title: "Build",
            timestamp: "2026-06-28T14:24:00.000Z"
          },
          {
            type: "work.awaiting_approval",
            taskRunId: "task_mock_history",
            stageId: "build",
            workItemId: "verify-command",
            agentId: "developer_default",
            runId: "run_verify_command",
            toolCall: {
              id: "tool_verify_command",
              toolName: "command.request",
              arguments: { command: "npm.cmd run verify" },
              reason: "Verify persisted workspace screens."
            },
            timestamp: "2026-06-28T14:28:00.000Z"
          },
          {
            type: "task_run.paused",
            taskRunId: "task_mock_history",
            status: "awaiting_approval",
            reason: "Task run paused for Boss approval.",
            timestamp: "2026-06-28T14:30:00.000Z"
          }
        ],
        updatedAt: "2026-06-28T14:30:00.000Z"
      }
    };

    contextBridge.exposeInMainWorld("bossDesktop", {
      getRuntimeInfo: async () => ({ platform: "win32", appVersion: "0.1.0", packaged: false }),
      getWorkspaceSnapshot: async () => snapshot,
      updateModelProvider: async (input) => {
        const modelProviders = snapshot.modelProviders.map((provider) =>
          provider.providerId === input.providerId
            ? {
                ...provider,
                ...input,
                apiKeyRef: input.apiKeyEnvName ? "env://" + input.apiKeyEnvName : undefined,
                credentialSource: "env",
                credentialName: input.apiKeyEnvName,
                credentialEnvName: input.apiKeyEnvName,
                credentialAvailable: input.apiKeyEnvName === "SMOKE_PROVIDER_KEY"
              }
            : provider
        );
        const liveProviderExecutionStatus = createLiveStatus(
          modelProviders,
          snapshot.liveProviderExecutionStatus.sessionEnabled
        );
        snapshot = {
          ...snapshot,
          modelProviders,
          liveProviderExecutionEnabled: liveProviderExecutionStatus.enabled,
          liveProviderExecutionStatus
        };
        return snapshot;
      },
      createEmployee: async (input) => {
        const role = snapshot.roleTemplates.find((candidate) => candidate.id === input.roleTemplateId) || snapshot.roleTemplates[0];
        const createdBy = input.createdBy === "hr" ? "hr" : "boss";
        const employee = {
          id: "employee_" + input.displayName.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
          roleTemplateId: role.id,
          displayName: input.displayName,
          status: createdBy === "boss" ? "active" : "draft",
          createdBy,
          approvedBy: createdBy === "boss" ? "boss" : undefined,
          modelProviderId: input.modelProviderId || "openai",
          modelName: input.modelName || "gpt-4.1"
        };
        snapshot = {
          ...snapshot,
          employeeProfiles: [...snapshot.employeeProfiles, employee]
        };
        return snapshot;
      },
      updateEmployeeModel: async (input) => {
        snapshot = {
          ...snapshot,
          employeeProfiles: snapshot.employeeProfiles.map((employee) =>
            employee.id === input.employeeId
              ? {
                  ...employee,
                  modelProviderId: input.modelProviderId || employee.modelProviderId,
                  modelName: input.modelName || employee.modelName
                }
              : employee
          )
        };
        return snapshot;
      },
      setLiveProviderExecution: async (input) => {
        const requestedEnabled = Boolean(input.enabled);
        if (requestedEnabled && !snapshot.liveProviderExecutionStatus.selectedProviderReady) {
          throw new Error("Cannot enable live provider execution. Provider is not ready.");
        }

        const liveProviderExecutionStatus = createLiveStatus(snapshot.modelProviders, requestedEnabled);
        snapshot = {
          ...snapshot,
          liveProviderExecutionEnabled: liveProviderExecutionStatus.enabled,
          liveProviderExecutionStatus
        };
        return snapshot;
      },
      startTaskRun: async () => snapshot,
      resolveTaskApproval: async () => snapshot
    });

    function createLiveStatus(modelProviders, sessionEnabled) {
      const enabledProviders = modelProviders.filter((provider) => provider.enabled);
      const readyProviders = modelProviders.filter(isProviderReady);
      const selectedProvider = readyProviders[0] || enabledProviders[0] || modelProviders[0];
      const selectedProviderReady = selectedProvider ? isProviderReady(selectedProvider) : false;

      return {
        enabled: sessionEnabled,
        source: sessionEnabled ? "session" : "off",
        environmentEnabled: false,
        sessionEnabled,
        envFlagName: "BOSS_DESKTOP_USE_LIVE_PROVIDER",
        modelProviderEnvName: "BOSS_DESKTOP_MODEL_PROVIDER_ID",
        timeoutEnvName: "BOSS_DESKTOP_LIVE_PROVIDER_TIMEOUT_MS",
        timeoutMs: 30000,
        enabledProviderCount: enabledProviders.length,
        readyProviderCount: readyProviders.length,
        selectedProviderId: selectedProvider && selectedProvider.providerId,
        selectedProviderReady,
        blockingReason: selectedProviderReady ? undefined : "Selected provider is disabled."
      };
    }

    function isProviderReady(provider) {
      return Boolean(provider.enabled && provider.defaultModel && provider.credentialName && provider.credentialAvailable);
    }
  `;
}
