import { contextBridge, ipcRenderer } from "electron";
import type { DesktopModelProviderUpdate, DesktopWorkspaceSnapshot } from "./desktopWorkspace.js";

export interface DesktopRuntimeInfo {
  platform: NodeJS.Platform;
  appVersion: string;
  packaged: boolean;
}

export interface BossDesktopApi {
  getRuntimeInfo: () => Promise<DesktopRuntimeInfo>;
  getWorkspaceSnapshot: () => Promise<DesktopWorkspaceSnapshot>;
  updateModelProvider: (input: DesktopModelProviderUpdate) => Promise<DesktopWorkspaceSnapshot>;
  startTaskRun: (input: { goal: string }) => Promise<DesktopWorkspaceSnapshot>;
  resolveTaskApproval: (input: { taskRunId?: string; approved: boolean; reason?: string }) => Promise<DesktopWorkspaceSnapshot>;
}

contextBridge.exposeInMainWorld("bossDesktop", {
  getRuntimeInfo: () => ipcRenderer.invoke("runtime:get-info"),
  getWorkspaceSnapshot: () => ipcRenderer.invoke("workspace:get-snapshot"),
  updateModelProvider: (input) => ipcRenderer.invoke("workspace:update-model-provider", input),
  startTaskRun: (input) => ipcRenderer.invoke("task-run:start", input),
  resolveTaskApproval: (input) => ipcRenderer.invoke("task-run:resolve-approval", input)
} satisfies BossDesktopApi);
