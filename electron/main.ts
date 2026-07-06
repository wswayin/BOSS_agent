import { app, BrowserWindow, Menu, ipcMain, shell, type MenuItemConstructorOptions } from "electron";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDesktopTaskApproval, startDesktopTaskRun } from "./desktopTaskRuntime.js";
import {
  createDesktopEmployee,
  createDesktopWorkspaceSnapshot,
  updateDesktopEmployeeModel,
  updateDesktopModelProvider
} from "./desktopWorkspace.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rendererDevUrl = "http://127.0.0.1:5173";
const packagedSmokeMode = process.argv.includes("--boss-agent-smoke-packaged");
const smokeUserDataDir = process.env.BOSS_AGENT_SMOKE_USER_DATA_DIR;

let mainWindow: BrowserWindow | undefined;
let liveProviderExecutionSessionEnabled = false;

if (smokeUserDataDir) {
  app.setPath("userData", smokeUserDataDir);
}

if (packagedSmokeMode) {
  app.commandLine.appendSwitch("disable-gpu");
}

function createWorkspaceOptions() {
  return {
    dbDir: path.join(app.getPath("userData"), "data"),
    projectRoot: app.isPackaged ? resolvePackagedAppRoot() : process.cwd(),
    liveProviderExecutionSessionEnabled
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
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.once("ready-to-show", () => {
    if (!packagedSmokeMode) {
      mainWindow?.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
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

ipcMain.handle("runtime:get-info", () => ({
  platform: process.platform,
  appVersion: app.getVersion(),
  packaged: app.isPackaged
}));

ipcMain.handle("workspace:get-snapshot", () =>
  createDesktopWorkspaceSnapshot(createWorkspaceOptions())
);

ipcMain.handle(
  "workspace:update-model-provider",
  (
    _event,
    input: {
      providerId?: string;
      displayName?: string;
      enabled?: boolean;
      baseUrl?: string;
      defaultModel?: string;
      apiKeyEnvName?: string;
    }
  ) =>
    updateDesktopModelProvider({
      ...createWorkspaceOptions(),
      provider: {
        providerId: input.providerId ?? "",
        displayName: input.displayName,
        enabled: Boolean(input.enabled),
        baseUrl: input.baseUrl,
        defaultModel: input.defaultModel,
        apiKeyEnvName: input.apiKeyEnvName
      }
    })
);

ipcMain.handle(
  "employee:create",
  (
    _event,
    input: {
      displayName?: string;
      roleTemplateId?: string;
      createdBy?: "boss" | "hr";
      modelProviderId?: string;
      modelName?: string;
    }
  ) =>
    createDesktopEmployee({
      ...createWorkspaceOptions(),
      employee: {
        displayName: input.displayName ?? "",
        roleTemplateId: input.roleTemplateId ?? "",
        createdBy: input.createdBy === "hr" ? "hr" : "boss",
        modelProviderId: input.modelProviderId,
        modelName: input.modelName
      }
    })
);

ipcMain.handle(
  "employee:update-model",
  (
    _event,
    input: {
      employeeId?: string;
      modelProviderId?: string;
      modelName?: string;
    }
  ) =>
    updateDesktopEmployeeModel({
      ...createWorkspaceOptions(),
      employee: {
        employeeId: input.employeeId ?? "",
        modelProviderId: input.modelProviderId,
        modelName: input.modelName
      }
    })
);

ipcMain.handle("workspace:set-live-provider-execution", (_event, input: { enabled?: boolean }) => {
  const requestedEnabled = Boolean(input.enabled);

  if (requestedEnabled) {
    const snapshot = createDesktopWorkspaceSnapshot(createWorkspaceOptions());
    if (!snapshot.liveProviderExecutionStatus.selectedProviderReady) {
      throw new Error(
        `Cannot enable live provider execution. ${
          snapshot.liveProviderExecutionStatus.blockingReason ?? "No runnable provider is configured."
        }`
      );
    }
  }

  liveProviderExecutionSessionEnabled = requestedEnabled;
  return createDesktopWorkspaceSnapshot(createWorkspaceOptions());
});

ipcMain.handle("task-run:start", (_event, input: { goal?: string }) =>
  startDesktopTaskRun({
    ...createWorkspaceOptions(),
    goal: input.goal ?? ""
  })
);

ipcMain.handle("task-run:resolve-approval", (_event, input: { taskRunId?: string; approved?: boolean; reason?: string }) =>
  resolveDesktopTaskApproval({
    ...createWorkspaceOptions(),
    taskRunId: input.taskRunId,
    approved: Boolean(input.approved),
    reason: input.reason
  })
);

void app
  .whenReady()
  .then(async () => {
    installApplicationMenu();

    if (packagedSmokeMode) {
      await runPackagedSmoke();
      return;
    }

    createMainWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });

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
  const hasNewProject = text.includes("新项目") || lowerText.includes("new project");
  const hasPrompt = text.includes("BOSS_agent") && (text.includes("构建什么") || lowerText.includes("what should we build"));
  const hasHistoryEmptyState = text.includes("还没有历史对话") || lowerText.includes("no conversation history yet");
  const hasSettings = text.includes("设置") || lowerText.includes("settings");
  const hasMainNavigation =
    (text.includes("员工图") && text.includes("插件库") && text.includes("日程")) ||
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
              document.querySelector('[data-testid="command-input"]')?.focus();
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
