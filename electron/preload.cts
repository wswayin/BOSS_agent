import type { BossDesktopApi } from "./preload.js";

const { contextBridge, ipcRenderer } = require("electron") as typeof import("electron");

const api: BossDesktopApi = {
  getRuntimeInfo: () => ipcRenderer.invoke("runtime:get-info"),
  getWorkspaceSnapshot: () => ipcRenderer.invoke("workspace:get-snapshot"),
  selectProjectRoot: () => ipcRenderer.invoke("workspace:select-project"),
  getTaskRun: (taskRunId) => ipcRenderer.invoke("task-run:get", { taskRunId }),
  updateModelProvider: (input) => ipcRenderer.invoke("workspace:update-model-provider", input),
  createEmployee: (input) => ipcRenderer.invoke("employee:create", input),
  updateEmployeeModel: (input) => ipcRenderer.invoke("employee:update-model", input),
  approveEmployee: (employeeId, approved) => ipcRenderer.invoke("employee:resolve-approval", { employeeId, approved }),
  setLiveProviderExecution: (input) => ipcRenderer.invoke("workspace:set-live-provider-execution", input),
  startTaskRun: (input) => ipcRenderer.invoke("task-run:start", input),
  resolveTaskApproval: (input) => ipcRenderer.invoke("task-run:resolve-approval", input),
  showArtifactInFolder: (artifactPath) => ipcRenderer.invoke("artifact:show-in-folder", { path: artifactPath })
};

contextBridge.exposeInMainWorld("bossDesktop", api);
