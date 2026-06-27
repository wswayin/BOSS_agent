import { app, BrowserWindow, ipcMain, shell } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveDesktopTaskApproval, startDesktopTaskRun } from "./desktopTaskRuntime.js";
import { createDesktopWorkspaceSnapshot, updateDesktopModelProvider } from "./desktopWorkspace.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rendererDevUrl = "http://127.0.0.1:5173";

let mainWindow: BrowserWindow | undefined;

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1180,
    minHeight: 760,
    title: "BOSS Agent",
    backgroundColor: "#f5f7f8",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  if (app.isPackaged) {
    void mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  } else {
    void mainWindow.loadURL(rendererDevUrl);
  }
}

ipcMain.handle("runtime:get-info", () => ({
  platform: process.platform,
  appVersion: app.getVersion(),
  packaged: app.isPackaged
}));

ipcMain.handle("workspace:get-snapshot", () =>
  createDesktopWorkspaceSnapshot({
    dbDir: path.join(app.getPath("userData"), "data"),
    projectRoot: app.isPackaged ? path.join(process.resourcesPath, "app") : process.cwd()
  })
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
      dbDir: path.join(app.getPath("userData"), "data"),
      projectRoot: app.isPackaged ? path.join(process.resourcesPath, "app") : process.cwd(),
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

ipcMain.handle("task-run:start", (_event, input: { goal?: string }) =>
  startDesktopTaskRun({
    dbDir: path.join(app.getPath("userData"), "data"),
    projectRoot: app.isPackaged ? path.join(process.resourcesPath, "app") : process.cwd(),
    goal: input.goal ?? ""
  })
);

ipcMain.handle("task-run:resolve-approval", (_event, input: { taskRunId?: string; approved?: boolean; reason?: string }) =>
  resolveDesktopTaskApproval({
    dbDir: path.join(app.getPath("userData"), "data"),
    projectRoot: app.isPackaged ? path.join(process.resourcesPath, "app") : process.cwd(),
    taskRunId: input.taskRunId,
    approved: Boolean(input.approved),
    reason: input.reason
  })
);

void app.whenReady().then(() => {
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
