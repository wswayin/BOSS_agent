import { ArrowRight, Eye, LoaderCircle, Play, Puzzle, UsersRound, Activity } from "lucide-react";
import { memo, useState, type KeyboardEvent } from "react";
import type { Locale, WorkspaceSnapshot } from "../data";
import type { HomeView } from "./DesktopShell";

interface CommandComposerProps {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  desktopConnected: boolean;
  busy: boolean;
  error?: string;
  onRun: (goal: string) => Promise<boolean>;
  onOpenView: (view: HomeView) => void;
}

export const CommandComposer = memo(function CommandComposer({
  locale,
  snapshot,
  desktopConnected,
  busy,
  error,
  onRun,
  onOpenView
}: CommandComposerProps) {
  const [command, setCommand] = useState("");
  const labels = composerLabels(locale);
  const trimmed = command.trim();
  const liveStatus = snapshot?.liveProviderExecutionStatus;
  const runtimeProviderId = liveStatus?.selectedProviderId;
  const runtimeProvider = snapshot?.modelProviders.find((provider) => provider.providerId === runtimeProviderId);
  const activeTask = snapshot?.activeTaskRun;
  const runtimeReady = Boolean(desktopConnected && liveStatus?.enabled && liveStatus.selectedProviderReady);
  const runtimeLabel = !desktopConnected
    ? labels.noRuntime
    : !liveStatus
      ? labels.loadingRuntime
      : !liveStatus.selectedProviderReady
        ? labels.noRuntime
        : !liveStatus.enabled
          ? `${runtimeProvider?.displayName ?? runtimeProviderId ?? labels.noRuntime} · ${labels.executionOff}`
          : runtimeProvider?.displayName ?? runtimeProviderId ?? labels.noRuntime;

  async function submit() {
    if (!runtimeReady || busy || !trimmed) {
      return;
    }
    const succeeded = await onRun(trimmed);
    if (succeeded) {
      setCommand("");
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <section className="new-task-screen" aria-labelledby="new-task-heading" aria-busy={busy}>
      <div className="composer-wrap">
        {!desktopConnected && (
          <div className="preview-banner" role="status">
            <Eye size={16} aria-hidden="true" />
            <span><strong>{labels.previewTitle}</strong>{labels.previewDetail}</span>
          </div>
        )}

        <header className="composer-heading">
          <h1 id="new-task-heading">{labels.heading}</h1>
          <p>{labels.subtitle}</p>
        </header>

        <form className="composer" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <label htmlFor="boss-command">{labels.label}</label>
          <textarea
            id="boss-command"
            data-testid="command-input"
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={labels.placeholder}
            rows={6}
            disabled={!desktopConnected || busy}
          />
          <div className="composer-footer">
            <div className="composer-runtime">
              <span>{labels.runtime}</span>
              <strong>{runtimeLabel}</strong>
            </div>
            <div className="composer-submit">
              <kbd>Ctrl</kbd><span>+</span><kbd>Enter</kbd>
              <button
                type="submit"
                data-testid="run-command"
                disabled={!runtimeReady || busy || !trimmed}
                title={!runtimeReady ? labels.runUnavailable : undefined}
              >
                {busy ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {busy ? labels.running : labels.run}
              </button>
            </div>
          </div>
        </form>

        <div className="task-context" aria-live="polite">
          <div>
            <span>{labels.workspace}</span>
            <strong title={snapshot?.projectRoot}>{snapshot?.projectRoot ?? labels.noWorkspace}</strong>
          </div>
          <div>
            <span>{labels.currentTask}</span>
            <strong>{activeTask?.title ?? labels.noTask}</strong>
          </div>
          <div>
            <span>{labels.status}</span>
            <strong>{activeTask ? activeTask.status : desktopConnected ? runtimeReady ? labels.ready : labels.configureRuntime : labels.readOnly}</strong>
          </div>
        </div>

        {error && <p className="inline-message error" role="alert">{error}</p>}

        <nav className="quick-links" aria-label={labels.quickLinks}>
          <button type="button" onClick={() => onOpenView("employees")}><UsersRound size={16} aria-hidden="true" />{labels.team}<ArrowRight size={14} aria-hidden="true" /></button>
          <button type="button" onClick={() => onOpenView("plugins")}><Puzzle size={16} aria-hidden="true" />{labels.integrations}<ArrowRight size={14} aria-hidden="true" /></button>
          <button type="button" onClick={() => onOpenView("schedule")}><Activity size={16} aria-hidden="true" />{labels.activity}<ArrowRight size={14} aria-hidden="true" /></button>
        </nav>
      </div>
    </section>
  );
});

function composerLabels(locale: Locale) {
  return locale === "zh"
    ? {
        heading: "我们接下来要完成什么？",
        subtitle: "描述目标、约束和验收标准。员工模型可以读取所选项目并生成 Markdown 交付物；代码写入与 Shell 执行尚未开放。",
        label: "任务说明",
        placeholder: "描述目标、约束和验收标准",
        previewTitle: "只读预览",
        previewDetail: "：当前没有 Electron 桌面桥，写操作已禁用，不会创建模拟任务或审批。",
        runtime: "运行时模型",
        noRuntime: "尚未选择可运行模型",
        loadingRuntime: "正在读取模型状态",
        executionOff: "本次会话未启用",
        configureRuntime: "请先在“集成”启用本次会话模型执行",
        runUnavailable: "需要可运行模型，并启用本次会话模型执行",
        run: "运行",
        running: "运行中",
        currentTask: "当前任务",
        noTask: "尚无活动任务",
        status: "状态",
        workspace: "项目目录",
        noWorkspace: "尚未连接项目目录",
        ready: "等待新任务",
        readOnly: "只读",
        quickLinks: "工作区入口",
        team: "团队",
        integrations: "集成",
        activity: "活动"
      }
    : {
        heading: "What should we accomplish next?",
        subtitle: "Describe the goal, constraints, and acceptance criteria. Employee models can read the selected project and create Markdown artifacts; code writes and shell execution are not enabled yet.",
        label: "Task description",
        placeholder: "Describe the goal, constraints, and acceptance criteria",
        previewTitle: "Read-only preview",
        previewDetail: ": the Electron desktop bridge is unavailable. Writes are disabled and no simulated tasks or approvals will be created.",
        runtime: "Runtime model",
        noRuntime: "No runnable model selected",
        loadingRuntime: "Loading runtime state",
        executionOff: "session execution is off",
        configureRuntime: "Enable model execution for this session in Integrations",
        runUnavailable: "A runnable model and enabled session execution are required",
        run: "Run",
        running: "Running",
        currentTask: "Current task",
        noTask: "No active task",
        status: "Status",
        workspace: "Project folder",
        noWorkspace: "No project folder connected",
        ready: "Ready for a new task",
        readOnly: "Read only",
        quickLinks: "Workspace shortcuts",
        team: "Team",
        integrations: "Integrations",
        activity: "Activity"
      };
}
