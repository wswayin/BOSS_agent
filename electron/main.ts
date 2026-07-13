import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  ipcMain,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
  type OpenDialogOptions
} from "electron";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDesktopTaskApproval, startDesktopTaskRun } from "./desktopTaskRuntime.js";
import {
  createDesktopEmployee,
  createDesktopTaskRunSnapshot,
  createDesktopWorkspaceSnapshot,
  resolveDesktopEmployeeApproval,
  updateDesktopEmployeeModel,
  updateDesktopModelProvider
} from "./desktopWorkspace.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rendererDevUrl = "http://127.0.0.1:5173";
const packagedSmokeMode = process.argv.includes("--boss-agent-smoke-packaged");
const smokeUserDataDir = process.env.BOSS_AGENT_SMOKE_USER_DATA_DIR;
const applicationRoot = app.isPackaged ? resolvePackagedAppRoot() : process.cwd();

let mainWindow: BrowserWindow | undefined;
let liveProviderExecutionSessionEnabled = false;
let liveProviderExecutionPreferredProviderId: string | undefined;
let selectedProjectRoot = applicationRoot;
const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (smokeUserDataDir) {
  app.setPath("userData", smokeUserDataDir);
}

if (packagedSmokeMode) {
  app.commandLine.appendSwitch("disable-gpu");
}

function createWorkspaceOptions() {
  return {
    dbDir: path.join(app.getPath("userData"), "data"),
    projectRoot: selectedProjectRoot,
    seedRoot: applicationRoot,
    liveProviderExecutionSessionEnabled,
    liveProviderExecutionPreferredProviderId
  };
}

function createMainWindow(): { window: BrowserWindow; loadPromise: Promise<void> } {
  const icon = resolveAppIconPath();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 760,
    title: "BOSS Agent",
    backgroundColor: "#f5f7f8",
    show: false,
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once("ready-to-show", () => {
    if (!packagedSmokeMode) {
      mainWindow?.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isTrustedRendererUrl(url)) {
      return;
    }

    event.preventDefault();
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
  });

  const loadPromise = app.isPackaged
    ? mainWindow.loadFile(path.join(__dirname, "../dist/index.html"))
    : mainWindow.loadURL(rendererDevUrl);

  return { window: mainWindow, loadPromise };
}

function resolveAppIconPath(): string | undefined {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "app.asar", "assets", "app-icon.ico"),
        path.join(process.resourcesPath, "app", "assets", "app-icon.ico"),
        path.join(process.resourcesPath, "app.asar.unpacked", "assets", "app-icon.ico"),
        path.join(process.resourcesPath, "assets", "app-icon.ico")
      ]
    : [path.join(process.cwd(), "assets", "app-icon.ico")];

  return candidates.find((candidate) => existsSync(candidate));
}

function resolvePackagedAppRoot(): string {
  const candidates = [
    path.join(process.resourcesPath, "app.asar"),
    path.join(process.resourcesPath, "app"),
    path.join(process.resourcesPath, "app.asar.unpacked")
  ];

  return candidates.find((candidate) => existsSync(candidate)) ?? path.join(process.resourcesPath, "app.asar");
}

ipcMain.handle("runtime:get-info", (event) => {
  assertTrustedIpcSender(event);
  return {
    platform: process.platform,
    appVersion: app.getVersion(),
    packaged: app.isPackaged
  };
});

ipcMain.handle("workspace:get-snapshot", (event) => {
  assertTrustedIpcSender(event);
  return createDesktopWorkspaceSnapshot(createWorkspaceOptions());
});

ipcMain.handle("workspace:select-project", async (event) => {
  assertTrustedIpcSender(event);
  const options: OpenDialogOptions = {
    title: "Select BOSS Agent project workspace",
    defaultPath: selectedProjectRoot,
    properties: ["openDirectory"]
  };
  const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
  if (!result.canceled && result.filePaths[0]) {
    selectedProjectRoot = path.resolve(result.filePaths[0]);
  }
  return createDesktopWorkspaceSnapshot(createWorkspaceOptions());
});

ipcMain.handle("task-run:get", (event, input: { taskRunId?: string }) => {
  assertTrustedIpcSender(event);
  const taskRunId = input.taskRunId?.trim();
  if (!taskRunId) {
    throw new Error("Task run id is required.");
  }

  return createDesktopTaskRunSnapshot({
    ...createWorkspaceOptions(),
    taskRunId
  });
});

ipcMain.handle(
  "workspace:update-model-provider",
  (
    event,
    input: {
      providerId?: string;
      displayName?: string;
      enabled?: boolean;
      baseUrl?: string;
      defaultModel?: string;
      apiKeyEnvName?: string;
    }
  ) => {
    assertTrustedIpcSender(event);
    return updateDesktopModelProvider({
      ...createWorkspaceOptions(),
      provider: {
        providerId: input.providerId ?? "",
        displayName: input.displayName,
        enabled: Boolean(input.enabled),
        baseUrl: input.baseUrl,
        defaultModel: input.defaultModel,
        apiKeyEnvName: input.apiKeyEnvName
      }
    });
  }
);

ipcMain.handle(
  "employee:create",
  (
    event,
    input: {
      displayName?: string;
      roleTemplateId?: string;
      createdBy?: "boss" | "hr";
      modelProviderId?: string;
      modelName?: string;
    }
  ) => {
    assertTrustedIpcSender(event);
    return createDesktopEmployee({
      ...createWorkspaceOptions(),
      employee: {
        displayName: input.displayName ?? "",
        roleTemplateId: input.roleTemplateId ?? "",
        createdBy: input.createdBy === "hr" ? "hr" : "boss",
        modelProviderId: input.modelProviderId,
        modelName: input.modelName
      }
    });
  }
);

ipcMain.handle(
  "employee:update-model",
  (
    event,
    input: {
      employeeId?: string;
      modelProviderId?: string;
      modelName?: string;
    }
  ) => {
    assertTrustedIpcSender(event);
    return updateDesktopEmployeeModel({
      ...createWorkspaceOptions(),
      employee: {
        employeeId: input.employeeId ?? "",
        modelProviderId: input.modelProviderId,
        modelName: input.modelName
      }
    });
  }
);

ipcMain.handle("employee:resolve-approval", (event, input: { employeeId?: string; approved?: boolean }) => {
  assertTrustedIpcSender(event);
  return resolveDesktopEmployeeApproval({
    ...createWorkspaceOptions(),
    employee: {
      employeeId: input.employeeId ?? "",
      approved: Boolean(input.approved)
    }
  });
});

ipcMain.handle("workspace:set-live-provider-execution", (event, input: { enabled?: boolean; preferredProviderId?: string }) => {
  assertTrustedIpcSender(event);
  const requestedEnabled = Boolean(input.enabled);
  const requestedProviderId = input.preferredProviderId?.trim() || liveProviderExecutionPreferredProviderId;
  const requestedOptions = {
    ...createWorkspaceOptions(),
    liveProviderExecutionPreferredProviderId: requestedProviderId
  };

  if (requestedEnabled) {
    const snapshot = createDesktopWorkspaceSnapshot(requestedOptions);
    if (!snapshot.liveProviderExecutionStatus.selectedProviderReady) {
      throw new Error(
        `Cannot enable live provider execution. ${
          snapshot.liveProviderExecutionStatus.blockingReason ?? "No runnable provider is configured."
        }`
      );
    }
  }

  liveProviderExecutionSessionEnabled = requestedEnabled;
  liveProviderExecutionPreferredProviderId = requestedProviderId;
  return createDesktopWorkspaceSnapshot(createWorkspaceOptions());
});

ipcMain.handle("task-run:start", (event, input: { goal?: string }) => {
  assertTrustedIpcSender(event);
  return startDesktopTaskRun({
    ...createWorkspaceOptions(),
    goal: input.goal ?? ""
  });
});

ipcMain.handle("task-run:resolve-approval", (event, input: { taskRunId?: string; approved?: boolean; reason?: string }) => {
  assertTrustedIpcSender(event);
  return resolveDesktopTaskApproval({
    ...createWorkspaceOptions(),
    taskRunId: input.taskRunId,
    approved: Boolean(input.approved),
    reason: input.reason
  });
});

ipcMain.handle("artifact:show-in-folder", (event, input: { path?: string }) => {
  assertTrustedIpcSender(event);
  const artifactPath = path.resolve(input.path ?? "");
  const artifactsRoot = path.resolve(createWorkspaceOptions().dbDir, "artifacts");
  const relative = path.relative(artifactsRoot, artifactPath);
  if (!input.path || relative.startsWith("..") || path.isAbsolute(relative) || !existsSync(artifactPath)) {
    throw new Error("Artifact path is unavailable or outside the BOSS Agent artifact directory.");
  }
  shell.showItemInFolder(artifactPath);
  return true;
});

if (hasSingleInstanceLock) {
  app.on("second-instance", () => {
    if (!mainWindow) {
      void loadMainWindowOrExit();
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  void app.whenReady().then(async () => {
    installApplicationMenu();

    if (packagedSmokeMode) {
      await runPackagedSmoke();
      return;
    }

    await loadMainWindowOrExit();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void loadMainWindowOrExit();
      }
    });
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
} else {
  app.quit();
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

interface PackagedSmokeState {
  title: string;
  text: string;
  bridgeAvailable: boolean;
  packaged?: boolean;
  roleNames?: string[];
  providerCount?: number;
  activeTaskRunId?: string;
}

async function runPackagedSmoke(): Promise<void> {
  const { window, loadPromise } = createMainWindow();

  try {
    await loadPromise;
    const state = await waitForPackagedSmokeState(window);
    assertPackagedSmokeState(state);
    const menuLabels = applicationMenuLabels();
    assertChineseApplicationMenu(menuLabels);
    console.log(
      `Packaged Electron smoke passed: ${JSON.stringify({
        packaged: state.packaged,
        roleCount: state.roleNames?.length ?? 0,
        providerCount: state.providerCount ?? 0,
        activeTaskRunId: state.activeTaskRunId ?? null,
        menuLabels
      })}`
    );
  } finally {
    if (!window.isDestroyed()) {
      window.close();
    }
    app.quit();
  }
}

async function waitForPackagedSmokeState(window: BrowserWindow): Promise<PackagedSmokeState> {
  let lastState: PackagedSmokeState | undefined;
  let lastError: unknown;

  for (let attempt = 0; attempt < 24; attempt += 1) {
    try {
      const state = (await window.webContents.executeJavaScript(`
        (async () => {
          const text = document.body.innerText;
          const bridge = window.bossDesktop;
          if (!bridge) {
            return {
              title: document.title,
              text,
              bridgeAvailable: false
            };
          }

          const info = await bridge.getRuntimeInfo();
          const snapshot = await bridge.getWorkspaceSnapshot();

          return {
            title: document.title,
            text,
            bridgeAvailable: true,
            packaged: info.packaged,
            roleNames: snapshot.employeeProfiles.map((employee) => employee.displayName),
            providerCount: snapshot.modelProviders.length,
            activeTaskRunId: snapshot.activeTaskRun?.id
          };
        })();
      `)) as PackagedSmokeState;

      lastState = state;
      if (state.bridgeAvailable && rendererTextIncludesHomeShell(state.text)) {
        return state;
      }
    } catch (error) {
      lastError = error;
    }

    await delay(250);
  }

  throw new Error(
    `Packaged Electron smoke did not reach a ready state. Last state: ${JSON.stringify(lastState)} Last error: ${
      lastError instanceof Error ? lastError.message : String(lastError ?? "none")
    }`
  );
}

function assertPackagedSmokeState(state: PackagedSmokeState): void {
  if (!state.bridgeAvailable) {
    throw new Error("Packaged Electron smoke failed: preload bridge is not available.");
  }

  if (state.packaged !== true) {
    throw new Error("Packaged Electron smoke failed: runtime info did not report packaged=true.");
  }

  if (state.title !== "BOSS Agent") {
    throw new Error(`Packaged Electron smoke failed: unexpected title ${state.title}.`);
  }

  if (!rendererTextIncludesHomeShell(state.text)) {
    throw new Error("Packaged Electron smoke failed: renderer did not load the home shell UI.");
  }

  const roleNames = state.roleNames ?? [];
  for (const requiredRole of ["CEO", "Product Manager", "Developer", "QA & Delivery", "HR"]) {
    if (!roleNames.includes(requiredRole)) {
      throw new Error(`Packaged Electron smoke failed: missing role ${requiredRole}.`);
    }
  }

  if (roleNames.some((roleName) => /\bAgent\b/.test(roleName))) {
    throw new Error("Packaged Electron smoke failed: default role display name used the Agent suffix.");
  }

  if (!state.providerCount) {
    throw new Error("Packaged Electron smoke failed: no model providers were loaded.");
  }
}

function rendererTextIncludesHomeShell(text: string): boolean {
  const lowerText = text.toLowerCase();
  const hasNewProject =
    text.includes("新任务") || text.includes("新项目") || lowerText.includes("new task") || lowerText.includes("new project");
  const hasPrompt =
    text.includes("接下来要完成什么") ||
    text.includes("构建什么") ||
    lowerText.includes("what should we accomplish next") ||
    lowerText.includes("what should we build");
  const hasHistoryEmptyState =
    text.includes("暂无持久化任务") ||
    text.includes("还没有历史对话") ||
    lowerText.includes("no persisted tasks") ||
    lowerText.includes("no conversation history yet");
  const hasSettings = text.includes("设置") || lowerText.includes("settings");
  const hasMainNavigation =
    (text.includes("团队") && text.includes("集成") && text.includes("活动")) ||
    (text.includes("员工图") && text.includes("插件库") && text.includes("日程")) ||
    (lowerText.includes("team") && lowerText.includes("integrations") && lowerText.includes("activity")) ||
    (lowerText.includes("employee graph") && lowerText.includes("plugin library") && lowerText.includes("schedule"));

  return hasNewProject && hasPrompt && hasHistoryEmptyState && hasSettings && hasMainNavigation;
}

function applicationMenuLabels(): string[] {
  return Menu.getApplicationMenu()?.items.map((item) => item.label) ?? [];
}

function assertChineseApplicationMenu(menuLabels: string[]): void {
  for (const requiredLabel of ["文件", "编辑", "视图", "窗口", "帮助"]) {
    if (!menuLabels.includes(requiredLabel)) {
      throw new Error(`Packaged Electron smoke failed: missing Chinese menu label ${requiredLabel}.`);
    }
  }

  for (const englishLabel of ["File", "Edit", "View", "Window", "Help"]) {
    if (menuLabels.includes(englishLabel)) {
      throw new Error(`Packaged Electron smoke failed: native menu still contains English label ${englishLabel}.`);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function loadMainWindowOrExit(): Promise<void> {
  const { loadPromise } = createMainWindow();
  try {
    await loadPromise;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox("BOSS Agent failed to start", message);
    app.exit(1);
    throw error;
  }
}

function isSafeExternalUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function isTrustedRendererUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (!app.isPackaged) {
      return url.origin === new URL(rendererDevUrl).origin;
    }

    return url.protocol === "file:" && path.resolve(fileURLToPath(url)) === path.resolve(path.join(__dirname, "../dist/index.html"));
  } catch {
    return false;
  }
}

function assertTrustedIpcSender(event: IpcMainInvokeEvent): void {
  const senderUrl = event.senderFrame?.url ?? event.sender.getURL();
  if (!isTrustedRendererUrl(senderUrl)) {
    throw new Error("Rejected IPC call from an untrusted renderer origin.");
  }
}

function installApplicationMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "文件",
      submenu: [
        {
          label: "新建任务",
          accelerator: "CommandOrControl+N",
          click: () => {
            void mainWindow?.webContents.executeJavaScript(`
              document.querySelector('[data-testid="home-nav-new"]')?.click();
              window.setTimeout(() => document.querySelector('[data-testid="command-input"]')?.focus(), 0);
            `);
          }
        },
        { type: "separator" },
        { label: "退出", role: "quit" }
      ]
    },
    {
      label: "编辑",
      submenu: [
        { label: "撤销", role: "undo" },
        { label: "重做", role: "redo" },
        { type: "separator" },
        { label: "剪切", role: "cut" },
        { label: "复制", role: "copy" },
        { label: "粘贴", role: "paste" },
        { label: "全选", role: "selectAll" }
      ]
    },
    {
      label: "视图",
      submenu: [
        { label: "重新加载", role: "reload" },
        { label: "强制重新加载", role: "forceReload" },
        { label: "开发者工具", role: "toggleDevTools" },
        { type: "separator" },
        { label: "实际大小", role: "resetZoom" },
        { label: "放大", role: "zoomIn" },
        { label: "缩小", role: "zoomOut" },
        { type: "separator" },
        { label: "全屏", role: "togglefullscreen" }
      ]
    },
    {
      label: "窗口",
      submenu: [
        { label: "最小化", role: "minimize" },
        { label: "关闭", role: "close" }
      ]
    },
    {
      label: "帮助",
      submenu: [
        {
          label: "关于 BOSS Agent",
          click: () => {
            app.setAboutPanelOptions({
              applicationName: "BOSS Agent",
              applicationVersion: app.getVersion(),
              copyright: "BOSS Agent"
            });
            app.showAboutPanel();
          }
        }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
