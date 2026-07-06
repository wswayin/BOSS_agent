import { contextBridge, ipcRenderer } from "electron";
import type {
  DesktopEmployeeCreateInput,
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
  updateModelProvider: (input: DesktopModelProviderUpdate) => Promise<DesktopWorkspaceSnapshot>;
  createEmployee: (input: DesktopEmployeeCreateInput) => Promise<DesktopWorkspaceSnapshot>;
  updateEmployeeModel: (input: DesktopEmployeeModelUpdate) => Promise<DesktopWorkspaceSnapshot>;
  setLiveProviderExecution: (input: DesktopLiveProviderExecutionUpdate) => Promise<DesktopWorkspaceSnapshot>;
  startTaskRun: (input: { goal: string }) => Promise<DesktopWorkspaceSnapshot>;
  resolveTaskApproval: (input: { taskRunId?: string; approved: boolean; reason?: string }) => Promise<DesktopWorkspaceSnapshot>;
}

contextBridge.exposeInMainWorld("bossDesktop", {
  getRuntimeInfo: () => ipcRenderer.invoke("runtime:get-info"),
  getWorkspaceSnapshot: () => ipcRenderer.invoke("workspace:get-snapshot"),
  updateModelProvider: (input) => ipcRenderer.invoke("workspace:update-model-provider", input),
  createEmployee: (input) => ipcRenderer.invoke("employee:create", input),
  updateEmployeeModel: (input) => ipcRenderer.invoke("employee:update-model", input),
  setLiveProviderExecution: (input) => ipcRenderer.invoke("workspace:set-live-provider-execution", input),
  startTaskRun: (input) => ipcRenderer.invoke("task-run:start", input),
  resolveTaskApproval: (input) => ipcRenderer.invoke("task-run:resolve-approval", input)
} satisfies BossDesktopApi);
