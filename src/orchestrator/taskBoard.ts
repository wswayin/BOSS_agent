import type { ArtifactRef } from "../domain/personnel.ts";
import type { WorkItem } from "../runtime/events.ts";
import type { StagePlan, TaskBoardItem, TaskBoardSnapshot, WorkItemStatus } from "./events.ts";

export class TaskBoard {
  private readonly items = new Map<string, TaskBoardItem>();

  constructor(stages: StagePlan[], snapshot?: TaskBoardSnapshot) {
    for (const stage of stages) {
      for (const workItem of stage.workItems) {
        this.items.set(workItem.id, {
          stageId: stage.id,
          workItem,
          status: "queued",
          artifactRefs: [...workItem.artifactRefs]
        });
      }
    }

    for (const item of snapshot?.items ?? []) {
      this.items.set(item.workItem.id, {
        ...item,
        artifactRefs: [...item.artifactRefs]
      });
    }
  }

  getStageItems(stageId: string): TaskBoardItem[] {
    return [...this.items.values()].filter((item) => item.stageId === stageId);
  }

  getItem(workItemId: string): TaskBoardItem | undefined {
    return this.items.get(workItemId);
  }

  getItems(): TaskBoardItem[] {
    return [...this.items.values()];
  }

  assign(workItemId: string, agentId: string, runId: string): void {
    this.update(workItemId, {
      status: "assigned",
      assignedAgentId: agentId,
      runId
    });
  }

  markRunning(workItemId: string): void {
    this.update(workItemId, { status: "running" });
  }

  markAwaitingApproval(workItemId: string, artifactRefs: ArtifactRef[]): void {
    this.update(workItemId, {
      status: "awaiting_approval",
      artifactRefs
    });
  }

  markCompleted(workItemId: string, output: string | undefined, artifactRefs: ArtifactRef[]): void {
    this.update(workItemId, {
      status: "completed",
      output,
      artifactRefs
    });
  }

  markFailed(workItemId: string, error: string): void {
    this.update(workItemId, {
      status: "failed",
      error
    });
  }

  snapshot(): TaskBoardSnapshot {
    return {
      items: [...this.items.values()].map((item) => ({
        ...item,
        artifactRefs: [...item.artifactRefs]
      }))
    };
  }

  private update(workItemId: string, patch: Partial<Omit<TaskBoardItem, "workItem">> & { status?: WorkItemStatus }): void {
    const current = this.items.get(workItemId);
    if (!current) {
      throw new Error(`Unknown work item: ${workItemId}`);
    }

    this.items.set(workItemId, {
      ...current,
      ...patch
    });
  }
}
