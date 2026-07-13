import { contextBridge, ipcRenderer } from "electron";
import type {
  DesktopEmployeeCreateInput,
  DesktopEmployeeApprovalInput,
  DesktopEmployeeModelUpdate,
  DesktopLiveProviderExecutionUpdate,
  DesktopModelProviderUpdate,
  DesktopWorkspaceSnapshot
} from "./desktopWorkspace.js";

export interface DesktopRuntimeInfo {
  platform: NodeJS.Platform;
  appVersion: string;
  packaged: boolean;
}

export interface BossDesktopApi {
  getRuntimeInfo: () => Promise<DesktopRuntimeInfo>;
  getWorkspaceSnapshot: () => Promise<DesktopWorkspaceSnapshot>;
  selectProjectRoot: () => Promise<DesktopWorkspaceSnapshot>;
  getTaskRun: (taskRunId: string) => Promise<DesktopWorkspaceSnapshot>;
  updateModelProvider: (input: DesktopModelProviderUpdate) => Promise<DesktopWorkspaceSnapshot>;
  createEmployee: (input: DesktopEmployeeCreateInput) => Promise<DesktopWorkspaceSnapshot>;
  updateEmployeeModel: (input: DesktopEmployeeModelUpdate) => Promise<DesktopWorkspaceSnapshot>;
  approveEmployee: (employeeId: string, approved: boolean) => Promise<DesktopWorkspaceSnapshot>;
  setLiveProviderExecution: (input: DesktopLiveProviderExecutionUpdate) => Promise<DesktopWorkspaceSnapshot>;
  startTaskRun: (input: { goal: string }) => Promise<DesktopWorkspaceSnapshot>;
  resolveTaskApproval: (input: { taskRunId?: string; approved: boolean; reason?: string }) => Promise<DesktopWorkspaceSnapshot>;
  showArtifactInFolder: (path: string) => Promise<boolean>;
}

contextBridge.exposeInMainWorld("bossDesktop", {
  getRuntimeInfo: () => ipcRenderer.invoke("runtime:get-info"),
  getWorkspaceSnapshot: () => ipcRenderer.invoke("workspace:get-snapshot"),
  selectProjectRoot: () => ipcRenderer.invoke("workspace:select-project"),
  getTaskRun: (taskRunId) => ipcRenderer.invoke("task-run:get", { taskRunId }),
  updateModelProvider: (input) => ipcRenderer.invoke("workspace:update-model-provider", input),
  createEmployee: (input) => ipcRenderer.invoke("employee:create", input),
  updateEmployeeModel: (input) => ipcRenderer.invoke("employee:update-model", input),
  approveEmployee: (employeeId, approved) =>
    ipcRenderer.invoke("employee:resolve-approval", { employeeId, approved } satisfies DesktopEmployeeApprovalInput),
  setLiveProviderExecution: (input) => ipcRenderer.invoke("workspace:set-live-provider-execution", input),
  startTaskRun: (input) => ipcRenderer.invoke("task-run:start", input),
  resolveTaskApproval: (input) => ipcRenderer.invoke("task-run:resolve-approval", input),
  showArtifactInFolder: (artifactPath) => ipcRenderer.invoke("artifact:show-in-folder", { path: artifactPath })
} satisfies BossDesktopApi);
