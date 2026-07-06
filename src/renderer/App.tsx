import {
  Activity,
  AlertTriangle,
  Bot,
  CalendarClock,
  Check,
  ChevronRight,
  Clock3,
  Database,
  FileText,
  FolderKanban,
  GitBranch,
  HardDrive,
  History,
  Layers3,
  MessageSquare,
  Network,
  Plus,
  Power,
  Puzzle,
  Search,
  SendHorizontal,
  Settings2,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  UserRoundPlus,
  UsersRound,
  X
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import {
  copy,
  createWorkspaceData,
  text,
  type AgentNode,
  type ApprovalItem,
  type EventTone,
  type Locale,
  type LocalizedText,
  type PlanStage,
  type RuntimeEvent,
  type StageState,
  type WorkspaceSnapshot
} from "./data";

export function App() {
  const [locale, setLocale] = useState<Locale>("zh");
  const [selectedAgentId, setSelectedAgentId] = useState("ceo");
  const [selectedStageId, setSelectedStageId] = useState("build");
  const [approvalIds, setApprovalIds] = useState(["approval-command", "approval-provider"]);
  const [events, setEvents] = useState<RuntimeEvent[]>(() => createWorkspaceData("zh").events);
  const [command, setCommand] = useState("");
  const [homeView, setHomeView] = useState<HomeView>("new");
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState<WorkspaceSnapshot | undefined>();
  const [workspaceError, setWorkspaceError] = useState<string | undefined>();
  const [isTaskActionRunning, setIsTaskActionRunning] = useState(false);
  const persistenceEventRecorded = useRef(false);
  const workspaceData = useMemo(() => createWorkspaceData(locale, workspaceSnapshot), [locale, workspaceSnapshot]);
  const approvals = workspaceSnapshot?.activeTaskRun
    ? workspaceData.approvals
    : workspaceData.approvals.filter((approval) => approvalIds.includes(approval.id));
  const activeTaskRun = workspaceSnapshot?.activeTaskRun;
  const planState = activeTaskRun ? taskRunStatus(activeTaskRun.status) : workspaceSnapshot ? "queued" : "awaiting_approval";
  const planTitle =
    activeTaskRun?.title ??
    (workspaceSnapshot
      ? locale === "zh"
        ? "暂无活动任务运行"
        : "No active task run"
      : locale === "zh"
        ? "Electron 桌面壳交付"
        : "Electron shell delivery");

  const selectedAgent = useMemo(
    () => workspaceData.agents.find((agent) => agent.id === selectedAgentId) ?? workspaceData.agents[0],
    [selectedAgentId, workspaceData.agents]
  );
  const selectedStage = useMemo(
    () => workspaceData.stages.find((stage) => stage.id === selectedStageId) ?? workspaceData.stages[0],
    [selectedStageId, workspaceData.stages]
  );

  useEffect(() => {
    let cancelled = false;

    if (!window.bossDesktop?.getWorkspaceSnapshot) {
      return () => {
        cancelled = true;
      };
    }

    window.bossDesktop
      .getWorkspaceSnapshot()
      .then((snapshot) => {
        if (cancelled) {
          return;
        }

        if (!persistenceEventRecorded.current) {
          persistenceEventRecorded.current = true;
          applyWorkspaceSnapshot(snapshot, [
            createRuntimeEvent(
              "desktop.persistence.loaded",
              {
                en: `Loaded ${snapshot.employeeProfiles.length} employees and ${snapshot.taskRuns.length} task runs from SQLite.`,
                zh: `已从 SQLite 加载 ${snapshot.employeeProfiles.length} 名员工和 ${snapshot.taskRuns.length} 个任务运行。`
              },
              "success"
            )
          ]);
        } else {
          applyWorkspaceSnapshot(snapshot);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }

        const message = error instanceof Error ? error.message : String(error);
        setWorkspaceError(message);

        if (!persistenceEventRecorded.current) {
          persistenceEventRecorded.current = true;
          setEvents((current) => [
            createRuntimeEvent(
              "desktop.persistence.failed",
              {
                en: message,
                zh: message
              },
              "danger"
            ),
            ...current
          ]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function changeLocale(nextLocale: Locale) {
    setCommand((current) => (current === copy[locale].defaultCommand ? copy[nextLocale].defaultCommand : current));
    setLocale(nextLocale);
  }

  function applyWorkspaceSnapshot(snapshot: WorkspaceSnapshot, leadingEvents: RuntimeEvent[] = []) {
    setWorkspaceSnapshot(snapshot);
    setWorkspaceError(undefined);
    setEvents([...leadingEvents, ...createWorkspaceData(locale, snapshot).events]);

    const selectedStage =
      snapshot.activeTaskRun?.pendingApproval?.stageId ?? snapshot.activeTaskRun?.stages[0]?.id;
    if (selectedStage) {
      setSelectedStageId(selectedStage);
    }
  }

  async function handleRun() {
    const submitted = command.trim();
    const submittedEvent = createRuntimeEvent(
      "boss.command.received",
      {
        en: submitted || "Boss command submitted to CEO planner.",
        zh: submitted ? `Boss 指令已提交：${submitted}` : "Boss 指令已提交给 CEO 规划器。"
      },
      "success"
    );

    if (!window.bossDesktop?.startTaskRun) {
      setEvents((current) => [submittedEvent, ...current]);
      setSelectedStageId("planning");
      return;
    }

    setIsTaskActionRunning(true);
    try {
      const snapshot = await window.bossDesktop.startTaskRun({
        goal: submitted || copy[locale].defaultCommand
      });
      applyWorkspaceSnapshot(snapshot, [submittedEvent]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setWorkspaceError(message);
      setEvents((current) => [
        submittedEvent,
        createRuntimeEvent(
          "desktop.persistence.failed",
          {
            en: message,
            zh: message
          },
          "danger"
        ),
        ...current
      ]);
    } finally {
      setIsTaskActionRunning(false);
    }
  }

  async function resolveApproval(approval: ApprovalItem, approved: boolean) {
    const localEvent = createRuntimeEvent(
      approved ? "approval.resolved" : "approval.rejected",
      {
        en: `${approval.title}: ${approval.request}`,
        zh: `${approval.title}：${approval.request}`
      },
      approved ? "success" : "danger"
    );

    if (window.bossDesktop?.resolveTaskApproval && approval.taskRunId) {
      setIsTaskActionRunning(true);
      try {
        const snapshot = await window.bossDesktop.resolveTaskApproval({
          taskRunId: approval.taskRunId,
          approved,
          reason: approved ? "Approved from desktop UI." : "Rejected from desktop UI."
        });
        applyWorkspaceSnapshot(snapshot, [localEvent]);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        setWorkspaceError(message);
        setEvents((current) => [
          localEvent,
          createRuntimeEvent(
            "desktop.persistence.failed",
            {
              en: message,
              zh: message
            },
            "danger"
          ),
          ...current
        ]);
      } finally {
        setIsTaskActionRunning(false);
      }
      return;
    }

    setApprovalIds((current) => current.filter((id) => id !== approval.id));
    setEvents((current) => [localEvent, ...current]);
  }

  async function saveProviderConfig(provider: ProviderConfigInput) {
    const providerEvent = createRuntimeEvent(
      "provider.config.updated",
      {
        en: `${provider.displayName ?? provider.providerId} saved with env key reference ${provider.apiKeyEnvName || "unset"}.`,
        zh: `${provider.displayName ?? provider.providerId} 已保存，密钥环境变量为 ${provider.apiKeyEnvName || "未设置"}。`
      },
      "success"
    );

    if (!window.bossDesktop?.updateModelProvider) {
      setEvents((current) => [providerEvent, ...current]);
      return;
    }

    setIsTaskActionRunning(true);
    try {
      const snapshot = await window.bossDesktop.updateModelProvider(provider);
      applyWorkspaceSnapshot(snapshot, [providerEvent]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setWorkspaceError(message);
      setEvents((current) => [
        createRuntimeEvent(
          "desktop.persistence.failed",
          {
            en: message,
            zh: message
          },
          "danger"
        ),
        ...current
      ]);
    } finally {
      setIsTaskActionRunning(false);
    }
  }

  async function createEmployee(employee: EmployeeCreateInput) {
    const ui = interfaceLabels(locale);
    const employeeEvent = createRuntimeEvent(
      "employee.created",
      {
        en:
          employee.createdBy === "boss"
            ? `Boss created active employee ${employee.displayName}.`
            : `HR drafted employee proposal for ${employee.displayName}.`,
        zh:
          employee.createdBy === "boss"
            ? `Boss 已直接创建员工 ${employee.displayName}。`
            : `HR 已为 ${employee.displayName} 创建员工草稿。`
      },
      employee.createdBy === "boss" ? "success" : "warning"
    );

    if (!window.bossDesktop?.createEmployee) {
      setEvents((current) => [
        createRuntimeEvent(
          "desktop.persistence.failed",
          {
            en: "Employee creation needs the Electron preload bridge.",
            zh: "创建员工需要 Electron preload 桥接。"
          },
          "danger"
        ),
        ...current
      ]);
      return;
    }

    setIsTaskActionRunning(true);
    try {
      const snapshot = await window.bossDesktop.createEmployee(employee);
      applyWorkspaceSnapshot(snapshot, [employeeEvent]);
      setSelectedAgentId(
        snapshot.employeeProfiles.find((profile) => profile.displayName === employee.displayName)?.id ?? selectedAgentId
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setWorkspaceError(message);
      setEvents((current) => [
        createRuntimeEvent(
          "desktop.persistence.failed",
          {
            en: `${ui.createEmployeeFailed}: ${message}`,
            zh: `${ui.createEmployeeFailed}：${message}`
          },
          "danger"
        ),
        ...current
      ]);
    } finally {
      setIsTaskActionRunning(false);
    }
  }

  async function saveEmployeeModel(employeeModel: EmployeeModelInput) {
    const employeeEvent = createRuntimeEvent(
      "employee.model.updated",
      {
        en: `Employee model saved: ${employeeModel.modelProviderId ?? "provider"} / ${employeeModel.modelName ?? "model"}.`,
        zh: `员工模型已保存：${employeeModel.modelProviderId ?? "模型服务"} / ${employeeModel.modelName ?? "模型"}。`
      },
      "success"
    );

    if (!window.bossDesktop?.updateEmployeeModel) {
      setEvents((current) => [
        createRuntimeEvent(
          "desktop.persistence.failed",
          {
            en: "Employee model changes need the Electron preload bridge.",
            zh: "保存员工模型需要 Electron preload 桥接。"
          },
          "danger"
        ),
        ...current
      ]);
      return;
    }

    setIsTaskActionRunning(true);
    try {
      const snapshot = await window.bossDesktop.updateEmployeeModel(employeeModel);
      applyWorkspaceSnapshot(snapshot, [employeeEvent]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setWorkspaceError(message);
      setEvents((current) => [
        createRuntimeEvent(
          "desktop.persistence.failed",
          {
            en: message,
            zh: message
          },
          "danger"
        ),
        ...current
      ]);
    } finally {
      setIsTaskActionRunning(false);
    }
  }

  async function setLiveProviderExecution(enabled: boolean) {
    const liveEvent = createRuntimeEvent(
      "provider.live_execution.updated",
      {
        en: enabled
          ? "Live provider execution is armed for this desktop session."
          : "Live provider execution is disabled for this desktop session.",
        zh: enabled ? "Live provider 执行已在本次桌面会话中启用。" : "Live provider 执行已在本次桌面会话中关闭。"
      },
      enabled ? "warning" : "neutral"
    );

    if (!window.bossDesktop?.setLiveProviderExecution) {
      setEvents((current) => [liveEvent, ...current]);
      return;
    }

    setIsTaskActionRunning(true);
    try {
      const snapshot = await window.bossDesktop.setLiveProviderExecution({ enabled });
      applyWorkspaceSnapshot(snapshot, [liveEvent]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      setWorkspaceError(message);
      setEvents((current) => [
        createRuntimeEvent(
          "desktop.persistence.failed",
          {
            en: message,
            zh: message
          },
          "danger"
        ),
        ...current
      ]);
    } finally {
      setIsTaskActionRunning(false);
    }
  }

  return (
    <div className="codex-shell">
      <CodexSidebar
        locale={locale}
        activeView={homeView}
        snapshot={workspaceSnapshot}
        onChangeView={setHomeView}
        onChangeLocale={changeLocale}
      />

      <main className="codex-main" aria-label={homeShellLabels(locale).workspace}>
        {homeView === "new" && (
          <NewConversationWorkspace
            locale={locale}
            command={command}
            approvals={approvals}
            events={events}
            snapshot={workspaceSnapshot}
            disabled={isTaskActionRunning}
            workspaceError={workspaceError}
            onCommandChange={setCommand}
            onRun={handleRun}
            onOpenView={setHomeView}
          />
        )}

        {homeView === "employees" && (
          <PeopleWorkspace
            locale={locale}
            agents={workspaceData.agents}
            selectedAgent={selectedAgent}
            selectedAgentId={selectedAgentId}
            snapshot={workspaceSnapshot}
            disabled={isTaskActionRunning}
            onSelectAgent={setSelectedAgentId}
            onCreateEmployee={createEmployee}
            onSaveEmployeeModel={saveEmployeeModel}
          />
        )}

        {homeView === "plugins" && (
          <PluginWorkspace
            locale={locale}
            snapshot={workspaceSnapshot}
            error={workspaceError}
            disabled={isTaskActionRunning}
            canPersist={Boolean(window.bossDesktop?.updateModelProvider)}
            canSetLiveExecution={Boolean(window.bossDesktop?.setLiveProviderExecution)}
            onSave={saveProviderConfig}
            onSetLiveExecution={setLiveProviderExecution}
          />
        )}

        {homeView === "schedule" && (
          <ScheduleWorkspace
            locale={locale}
            snapshot={workspaceSnapshot}
            artifacts={workspaceData.artifacts}
            approvals={approvals}
            disabled={isTaskActionRunning}
            onResolveApproval={resolveApproval}
          />
        )}

        {homeView === "project" && (
          <ProjectWorkspace
            locale={locale}
            title={planTitle}
            state={planState}
            stages={workspaceData.stages}
            selectedStage={selectedStage}
            selectedStageId={selectedStageId}
            onSelectStage={setSelectedStageId}
          />
        )}

        {homeView === "settings" && (
          <SettingsWorkspace
            locale={locale}
            snapshot={workspaceSnapshot}
            selectedAgent={selectedAgent}
            disabled={isTaskActionRunning}
            error={workspaceError}
            canPersistProvider={Boolean(window.bossDesktop?.updateModelProvider)}
            canSetLiveExecution={Boolean(window.bossDesktop?.setLiveProviderExecution)}
            onChangeLocale={changeLocale}
            onOpenView={setHomeView}
            onCreateEmployee={createEmployee}
            onSaveEmployeeModel={saveEmployeeModel}
            onSaveProvider={saveProviderConfig}
            onSetLiveExecution={setLiveProviderExecution}
          />
        )}
      </main>
    </div>
  );

}

function createRuntimeEvent(label: string, detail: LocalizedText, tone: EventTone): RuntimeEvent {
  return {
    id: crypto.randomUUID(),
    time: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    }),
    label,
    detail,
    tone
  };
}

function taskRunStatus(status: string | undefined): StageState {
  if (status === "completed") {
    return "completed";
  }
  if (status === "running" || status === "created") {
    return "running";
  }
  if (status === "awaiting_approval") {
    return "awaiting_approval";
  }
  if (status === "failed" || status === "cancelled") {
    return "failed";
  }
  return "awaiting_approval";
}

type ProviderSetting = WorkspaceSnapshot["modelProviders"][number];

interface ProviderConfigInput {
  providerId: string;
  displayName?: string;
  enabled: boolean;
  baseUrl?: string;
  defaultModel?: string;
  apiKeyEnvName?: string;
}

interface EmployeeCreateInput {
  displayName: string;
  roleTemplateId: string;
  createdBy: "boss" | "hr";
  modelProviderId?: string;
  modelName?: string;
}

interface EmployeeModelInput {
  employeeId: string;
  modelProviderId?: string;
  modelName?: string;
}

type HomeView = "new" | "employees" | "plugins" | "schedule" | "project" | "settings";

interface ConversationItem {
  id: string;
  title: string;
  time: string;
}

interface ConversationGroup {
  id: string;
  title: string;
  pinned?: boolean;
  conversations: ConversationItem[];
}

function homeShellLabels(locale: Locale) {
  if (locale === "zh") {
    return {
      workspace: "工作区",
      newProject: "新项目",
      employeeGraph: "员工图",
      pluginLibrary: "插件库",
      schedule: "日程",
      projectPlan: "项目",
      search: "搜索",
      pinned: "置顶",
      history: "历史对话",
      settings: "设置",
      account: "账户",
      settingsTitle: "设置",
      settingsSubtitle: "只显示必要状态；员工模型、员工创建、Provider 和实时执行仍然按需展开。",
      generalSettings: "常规",
      language: "语言",
      dataSource: "数据来源",
      localFallback: "浏览器本地预览",
      persistentWorkspace: "桌面持久化工作区",
      runtimeMode: "运行模式",
      openEmployees: "打开员工设置",
      openPlugins: "打开插件设置",
      employeeSettingsTitle: "员工与模型",
      providerSettingsTitle: "模型服务与插件",
      askTitle: "我们应该在 BOSS_agent 中构建什么？",
      inputPlaceholder: "随心输入",
      permission: "完全访问",
      localMode: "本地模式",
      branch: "main",
      model: "5.5 超高",
      project: "BOSS_agent",
      send: "运行",
      approvals: "待审批",
      latestEvent: "最近事件",
      noHistory: "还没有历史对话",
      employeesTitle: "员工图",
      employeesSubtitle: "查看组织结构，按需展开员工模型和创建入口。",
      pluginsTitle: "插件库",
      pluginsSubtitle: "管理模型服务、运行开关和未来插件能力。",
      scheduleTitle: "日程人物",
      scheduleSubtitle: "查看任务历史、审批和交付状态。",
      projectTitle: "项目工作台",
      projectSubtitle: "从历史对话进入后再查看计划、阶段和执行时间线。",
      quickEmployees: "查看员工图",
      quickPlugins: "连接插件库",
      quickSchedule: "查看日程"
    };
  }

  return {
    workspace: "Workspace",
    newProject: "New project",
    employeeGraph: "Employee graph",
    pluginLibrary: "Plugin library",
    schedule: "Schedule",
    projectPlan: "Project",
    search: "Search",
    pinned: "Pinned",
    history: "Conversation history",
    settings: "Settings",
    account: "Account",
    settingsTitle: "Settings",
    settingsSubtitle: "Only essential state is shown up front; employee model, creation, Provider, and live execution controls expand on demand.",
    generalSettings: "General",
    language: "Language",
    dataSource: "Data source",
    localFallback: "Browser local preview",
    persistentWorkspace: "Desktop persisted workspace",
    runtimeMode: "Runtime mode",
    openEmployees: "Open employee settings",
    openPlugins: "Open plugin settings",
    employeeSettingsTitle: "Employees and models",
    providerSettingsTitle: "Model providers and plugins",
    askTitle: "What should we build in BOSS_agent?",
    inputPlaceholder: "Ask anything",
    permission: "Full access",
    localMode: "Local mode",
    branch: "main",
    model: "5.5 high",
    project: "BOSS_agent",
    send: "Run",
    approvals: "pending approvals",
    latestEvent: "Latest event",
    noHistory: "No conversation history yet",
    employeesTitle: "Employee graph",
    employeesSubtitle: "Review the organization and expand employee model or creation controls only when needed.",
    pluginsTitle: "Plugin library",
    pluginsSubtitle: "Manage model providers, live execution, and future plugin capabilities.",
    scheduleTitle: "Schedule and people",
    scheduleSubtitle: "Review task history, approvals, and delivery state.",
    projectTitle: "Project workbench",
    projectSubtitle: "Open a history item to inspect plans, stages, and execution timing.",
    quickEmployees: "View employee graph",
    quickPlugins: "Connect plugin library",
    quickSchedule: "Review schedule"
  };
}

function CodexSidebar({
  locale,
  activeView,
  snapshot,
  onChangeView,
  onChangeLocale
}: {
  locale: Locale;
  activeView: HomeView;
  snapshot?: WorkspaceSnapshot;
  onChangeView: (view: HomeView) => void;
  onChangeLocale: (locale: Locale) => void;
}) {
  const labels = homeShellLabels(locale);
  const groups = conversationGroups(snapshot);
  const navItems: Array<{ id: HomeView; label: string; icon: "new" | "employees" | "plugins" | "schedule" }> = [
    { id: "new", label: labels.newProject, icon: "new" },
    { id: "employees", label: labels.employeeGraph, icon: "employees" },
    { id: "plugins", label: labels.pluginLibrary, icon: "plugins" },
    { id: "schedule", label: labels.schedule, icon: "schedule" }
  ];

  return (
    <aside className="codex-sidebar" aria-label="BOSS Agent">
      <div className="codex-sidebar-top">
        <div className="codex-brand">
          <div className="codex-brand-mark">
            <Network size={17} aria-hidden="true" />
          </div>
          <div>
            <strong>BOSS Agent</strong>
            <span>{labels.localMode}</span>
          </div>
        </div>
        <div className="codex-language-switch" role="group" aria-label="Language">
          <button
            type="button"
            className={locale === "en" ? "selected" : ""}
            data-testid="locale-en"
            onClick={() => onChangeLocale("en")}
          >
            EN
          </button>
          <button
            type="button"
            className={locale === "zh" ? "selected" : ""}
            data-testid="locale-zh"
            onClick={() => onChangeLocale("zh")}
          >
            中
          </button>
        </div>
      </div>

      <nav className="codex-nav" aria-label={labels.workspace}>
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={activeView === item.id ? "codex-nav-item selected" : "codex-nav-item"}
            data-testid={item.id === "plugins" ? "panel-provider" : `home-nav-${item.id}`}
            onClick={() => onChangeView(item.id)}
          >
            <HomeNavIcon icon={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
        <button type="button" className="codex-nav-item ghost" data-testid="home-search">
          <Search size={16} aria-hidden="true" />
          <span>{labels.search}</span>
        </button>
      </nav>

      <div className="codex-history">
        <span className="codex-section-label">{labels.history}</span>
        {groups.map((group) => (
          <section className="conversation-group" key={group.id}>
            <button
              type="button"
              className={activeView === "project" && group.id === "boss-agent" ? "conversation-project selected" : "conversation-project"}
              onClick={() => onChangeView("project")}
            >
              <FolderKanban size={15} aria-hidden="true" />
              <span>{group.title}</span>
              {group.pinned && <em>{labels.pinned}</em>}
            </button>
            <div className="conversation-list">
              {group.conversations.map((conversation) => (
                <button
                  key={conversation.id}
                  type="button"
                  className="conversation-row"
                  data-testid={`conversation-${conversation.id}`}
                  onClick={() => onChangeView("project")}
                >
                  <span>{conversation.title}</span>
                  <time>{conversation.time}</time>
                </button>
              ))}
            </div>
          </section>
        ))}
        {groups.length === 0 && <p className="codex-empty-copy">{labels.noHistory}</p>}
      </div>

      <button
        type="button"
        className={activeView === "settings" ? "codex-settings-row selected" : "codex-settings-row"}
        data-testid="home-settings"
        onClick={() => onChangeView("settings")}
      >
        <Settings2 size={16} aria-hidden="true" />
        <span>
          <strong>{labels.settings}</strong>
          <em>{labels.account}</em>
        </span>
      </button>
    </aside>
  );
}

function HomeNavIcon({ icon }: { icon: "new" | "employees" | "plugins" | "schedule" }) {
  if (icon === "employees") {
    return <UsersRound size={16} aria-hidden="true" />;
  }
  if (icon === "plugins") {
    return <Puzzle size={16} aria-hidden="true" />;
  }
  if (icon === "schedule") {
    return <CalendarClock size={16} aria-hidden="true" />;
  }
  return <Plus size={16} aria-hidden="true" />;
}

function NewConversationWorkspace({
  locale,
  command,
  approvals,
  events,
  snapshot,
  disabled,
  workspaceError,
  onCommandChange,
  onRun,
  onOpenView
}: {
  locale: Locale;
  command: string;
  approvals: ApprovalItem[];
  events: RuntimeEvent[];
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  workspaceError?: string;
  onCommandChange: (value: string) => void;
  onRun: () => void;
  onOpenView: (view: HomeView) => void;
}) {
  const labels = homeShellLabels(locale);
  const latestEvent = snapshot ? events[0] : undefined;
  const visibleApprovalCount = snapshot ? approvals.length : 0;
  const enabledProvider = snapshot?.modelProviders.find((provider) => provider.enabled);

  return (
    <section className="new-session" aria-label={labels.newProject}>
      <div className="new-session-center">
        <h1>{labels.askTitle}</h1>
        <div className="prompt-shell">
          <textarea
            data-testid="command-input"
            value={command}
            onChange={(event) => onCommandChange(event.target.value)}
            placeholder={labels.inputPlaceholder}
            rows={4}
          />
          <div className="prompt-toolbar">
            <div className="prompt-actions-left">
              <button type="button" className="prompt-icon-button" title={labels.newProject}>
                <Plus size={18} aria-hidden="true" />
              </button>
              <span className="permission-chip">
                <ShieldCheck size={15} aria-hidden="true" />
                {labels.permission}
              </span>
            </div>
            <div className="prompt-actions-right">
              <span>{enabledProvider?.defaultModel ?? labels.model}</span>
              <button
                type="button"
                className="send-button"
                data-testid="run-command"
                onClick={onRun}
                disabled={disabled}
                title={labels.send}
              >
                <SendHorizontal size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="prompt-context-row">
            <button type="button" onClick={() => onOpenView("project")}>
              <FolderKanban size={14} aria-hidden="true" />
              {labels.project}
            </button>
            <button type="button" onClick={() => onOpenView("plugins")}>
              <HardDrive size={14} aria-hidden="true" />
              {labels.localMode}
            </button>
            <button type="button" onClick={() => onOpenView("project")}>
              <GitBranch size={14} aria-hidden="true" />
              {labels.branch}
            </button>
          </div>
        </div>

        <div className="quick-entry-grid">
          <button type="button" onClick={() => onOpenView("employees")}>
            <UsersRound size={16} aria-hidden="true" />
            <span>{labels.quickEmployees}</span>
          </button>
          <button type="button" onClick={() => onOpenView("plugins")}>
            <Puzzle size={16} aria-hidden="true" />
            <span>{labels.quickPlugins}</span>
          </button>
          <button type="button" onClick={() => onOpenView("schedule")}>
            <History size={16} aria-hidden="true" />
            <span>{labels.quickSchedule}</span>
          </button>
        </div>

        <div className="session-status-line">
          <span>{visibleApprovalCount} {labels.approvals}</span>
          <span>{workspaceError ?? (latestEvent ? `${labels.latestEvent}: ${latestEvent.label}` : labels.localMode)}</span>
        </div>
      </div>
    </section>
  );
}

function SettingsWorkspace({
  locale,
  snapshot,
  selectedAgent,
  disabled,
  error,
  canPersistProvider,
  canSetLiveExecution,
  onChangeLocale,
  onOpenView,
  onCreateEmployee,
  onSaveEmployeeModel,
  onSaveProvider,
  onSetLiveExecution
}: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  selectedAgent: AgentNode;
  disabled: boolean;
  error?: string;
  canPersistProvider: boolean;
  canSetLiveExecution: boolean;
  onChangeLocale: (locale: Locale) => void;
  onOpenView: (view: HomeView) => void;
  onCreateEmployee: (employee: EmployeeCreateInput) => void;
  onSaveEmployeeModel: (employeeModel: EmployeeModelInput) => void;
  onSaveProvider: (provider: ProviderConfigInput) => void;
  onSetLiveExecution: (enabled: boolean) => void;
}) {
  const labels = homeShellLabels(locale);
  const interfaceText = interfaceLabels(locale);
  const enabledProviders = snapshot?.modelProviders.filter((provider) => provider.enabled).length ?? 0;
  const dataSource = snapshot ? labels.persistentWorkspace : labels.localFallback;
  const runtimeMode = snapshot?.liveProviderExecutionEnabled ? interfaceText.liveOn : interfaceText.liveOff;

  return (
    <section className="codex-secondary-screen" data-testid="workspace-settings">
      <ScreenIntro
        icon={<Settings2 size={18} aria-hidden="true" />}
        title={labels.settingsTitle}
        subtitle={labels.settingsSubtitle}
      />
      <div className="settings-workspace">
        <section className="settings-home-card" aria-label={labels.generalSettings}>
          <div className="panel-heading">
            <h2>{labels.generalSettings}</h2>
            <span>{dataSource}</span>
          </div>

          <div className="settings-metric-grid">
            <div>
              <span>{labels.dataSource}</span>
              <strong>{dataSource}</strong>
            </div>
            <div>
              <span>{labels.runtimeMode}</span>
              <strong>{runtimeMode}</strong>
            </div>
            <div>
              <span>{interfaceText.providerList}</span>
              <strong>
                {snapshot
                  ? locale === "zh"
                    ? `${enabledProviders}/${snapshot.modelProviders.length} 已启用`
                    : `${enabledProviders}/${snapshot.modelProviders.length} enabled`
                  : interfaceText.waitingForSnapshot}
              </strong>
            </div>
          </div>

          <div className="settings-control-row">
            <span>{labels.language}</span>
            <div className="codex-language-switch compact" role="group" aria-label={labels.language}>
              <button
                type="button"
                className={locale === "en" ? "selected" : ""}
                data-testid="settings-locale-en"
                onClick={() => onChangeLocale("en")}
              >
                EN
              </button>
              <button
                type="button"
                className={locale === "zh" ? "selected" : ""}
                data-testid="settings-locale-zh"
                onClick={() => onChangeLocale("zh")}
              >
                中
              </button>
            </div>
          </div>

          <div className="settings-shortcuts">
            <button type="button" className="secondary-action" onClick={() => onOpenView("employees")}>
              <UsersRound size={15} aria-hidden="true" />
              {labels.openEmployees}
            </button>
            <button type="button" className="secondary-action" onClick={() => onOpenView("plugins")}>
              <Puzzle size={15} aria-hidden="true" />
              {labels.openPlugins}
            </button>
          </div>
        </section>

        <section className="settings-stack" aria-label={labels.employeeSettingsTitle}>
          <div className="settings-stack-heading">
            <span>{labels.employeeSettingsTitle}</span>
          </div>
          <EmployeeManagementPanel
            locale={locale}
            selectedAgent={selectedAgent}
            snapshot={snapshot}
            disabled={disabled}
            onCreateEmployee={onCreateEmployee}
            onSaveEmployeeModel={onSaveEmployeeModel}
          />
        </section>

        <section className="settings-stack" aria-label={labels.providerSettingsTitle}>
          <div className="settings-stack-heading">
            <span>{labels.providerSettingsTitle}</span>
          </div>
          <ProviderPanel
            locale={locale}
            snapshot={snapshot}
            error={error}
            disabled={disabled}
            canPersist={canPersistProvider}
            canSetLiveExecution={canSetLiveExecution}
            onSave={onSaveProvider}
            onSetLiveExecution={onSetLiveExecution}
          />
        </section>
      </div>
    </section>
  );
}

function PeopleWorkspace({
  locale,
  agents,
  selectedAgent,
  selectedAgentId,
  snapshot,
  disabled,
  onSelectAgent,
  onCreateEmployee,
  onSaveEmployeeModel
}: {
  locale: Locale;
  agents: AgentNode[];
  selectedAgent: AgentNode;
  selectedAgentId: string;
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  onSelectAgent: (agentId: string) => void;
  onCreateEmployee: (employee: EmployeeCreateInput) => void;
  onSaveEmployeeModel: (employeeModel: EmployeeModelInput) => void;
}) {
  const labels = homeShellLabels(locale);

  return (
    <section className="codex-secondary-screen" data-testid="workspace-people">
      <ScreenIntro icon={<UsersRound size={18} aria-hidden="true" />} title={labels.employeesTitle} subtitle={labels.employeesSubtitle} />
      <div className="people-layout">
        <div className="people-roster">
          {agents.map((agent) => (
            <AgentButton
              key={agent.id}
              agent={agent}
              selected={agent.id === selectedAgentId}
              onSelect={() => onSelectAgent(agent.id)}
            />
          ))}
        </div>
        <div className="people-main">
          <OrganizationView locale={locale} snapshot={snapshot} />
        </div>
        <EmployeeManagementPanel
          locale={locale}
          selectedAgent={selectedAgent}
          snapshot={snapshot}
          disabled={disabled}
          onCreateEmployee={onCreateEmployee}
          onSaveEmployeeModel={onSaveEmployeeModel}
        />
      </div>
    </section>
  );
}

function PluginWorkspace({
  locale,
  snapshot,
  error,
  disabled,
  canPersist,
  canSetLiveExecution,
  onSave,
  onSetLiveExecution
}: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  error?: string;
  disabled: boolean;
  canPersist: boolean;
  canSetLiveExecution: boolean;
  onSave: (provider: ProviderConfigInput) => void;
  onSetLiveExecution: (enabled: boolean) => void;
}) {
  const labels = homeShellLabels(locale);

  return (
    <section className="codex-secondary-screen" data-testid="workspace-plugins">
      <ScreenIntro icon={<Puzzle size={18} aria-hidden="true" />} title={labels.pluginsTitle} subtitle={labels.pluginsSubtitle} />
      <div className="provider-workspace">
        <ProviderPanel
          locale={locale}
          snapshot={snapshot}
          error={error}
          disabled={disabled}
          canPersist={canPersist}
          canSetLiveExecution={canSetLiveExecution}
          onSave={onSave}
          onSetLiveExecution={onSetLiveExecution}
        />
      </div>
    </section>
  );
}

function ScheduleWorkspace({
  locale,
  snapshot,
  artifacts,
  approvals,
  disabled,
  onResolveApproval
}: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  artifacts: ReturnType<typeof createWorkspaceData>["artifacts"];
  approvals: ApprovalItem[];
  disabled: boolean;
  onResolveApproval: (approval: ApprovalItem, approved: boolean) => void;
}) {
  const labels = homeShellLabels(locale);

  return (
    <section className="codex-secondary-screen" data-testid="workspace-schedule">
      <ScreenIntro icon={<CalendarClock size={18} aria-hidden="true" />} title={labels.scheduleTitle} subtitle={labels.scheduleSubtitle} />
      <div className="schedule-layout">
        <TaskHistoryView locale={locale} snapshot={snapshot} />
        <div className="schedule-side">
          <ApprovalsPanel approvals={approvals} locale={locale} disabled={disabled} onResolve={onResolveApproval} />
          <DeliveryView locale={locale} snapshot={snapshot} artifacts={artifacts} />
        </div>
      </div>
    </section>
  );
}

function ProjectWorkspace({
  locale,
  title,
  state,
  stages,
  selectedStage,
  selectedStageId,
  onSelectStage
}: {
  locale: Locale;
  title: string;
  state: StageState;
  stages: PlanStage[];
  selectedStage: PlanStage;
  selectedStageId: string;
  onSelectStage: (stageId: string) => void;
}) {
  const labels = homeShellLabels(locale);
  const t = copy[locale];

  return (
    <section className="codex-secondary-screen" data-testid="workspace-project">
      <ScreenIntro icon={<FolderKanban size={18} aria-hidden="true" />} title={labels.projectTitle} subtitle={labels.projectSubtitle} />
      <div className="project-plan-shell">
        <div className="plan-header">
          <div>
            <span className="small-label">{t.taskPlan}</span>
            <h2>{title}</h2>
          </div>
          <div className="plan-status">
            <span className={`status-dot status-${state}`} />
            {t.status[state]}
          </div>
        </div>
        <div className="stage-tabs" role="tablist" aria-label={t.timeline}>
          {stages.map((stage) => (
            <button
              key={stage.id}
              className={stage.id === selectedStageId ? "stage-tab selected" : "stage-tab"}
              type="button"
              onClick={() => onSelectStage(stage.id)}
            >
              <StageIcon state={stage.state} />
              <span>{stage.title}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className="plan-workbench" aria-label={`${t.timeline}: ${selectedStage.title}`}>
          <PlanWorkTable stages={stages} selectedStageId={selectedStageId} locale={locale} onSelectStage={onSelectStage} />
          <PlanTimeline stages={stages} selectedStageId={selectedStageId} locale={locale} onSelectStage={onSelectStage} />
        </div>
      </div>
    </section>
  );
}

function ScreenIntro({ icon, title, subtitle }: { icon: ReactNode; title: string; subtitle: string }) {
  return (
    <header className="screen-intro">
      <div className="screen-intro-icon">{icon}</div>
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
    </header>
  );
}

function conversationGroups(snapshot: WorkspaceSnapshot | undefined): ConversationGroup[] {
  const taskConversations =
    snapshot?.taskRuns.slice(0, 5).map((taskRun) => ({
      id: safeConversationId(taskRun.id),
      title: taskRun.title,
      time: formatSnapshotTime(taskRun.updatedAt)
    })) ?? [];

  return [
    {
      id: "boss-agent",
      title: "BOSS_agent",
      pinned: true,
      conversations: taskConversations
    }
  ].filter((group) => group.conversations.length > 0);
}

function safeConversationId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

function PlanWorkTable({
  stages,
  selectedStageId,
  locale,
  onSelectStage
}: {
  stages: PlanStage[];
  selectedStageId: string;
  locale: Locale;
  onSelectStage: (stageId: string) => void;
}) {
  const labels = planDashboardLabels(locale);

  return (
    <section className="plan-table-panel" aria-label={labels.taskTable}>
      <div className="plan-panel-header">
        <div>
          <span className="small-label">{labels.project}</span>
          <h3>{labels.taskTable}</h3>
        </div>
        <span className="plan-health">{labels.onTrack}</span>
      </div>

      <div className="plan-table-grid">
        <div className="plan-table-row plan-table-head">
          <span>{labels.number}</span>
          <span>{labels.workItem}</span>
          <span>{labels.owner}</span>
          <span>{labels.status}</span>
          <span>{labels.progress}</span>
        </div>
        {stages.map((stage, stageIndex) => {
          const stageProgress = stage.items.length
            ? Math.round(stage.items.reduce((total, item) => total + progressForState(item.status), 0) / stage.items.length)
            : progressForState(stage.state);

          return (
            <div className="plan-stage-block" key={stage.id}>
              <button
                type="button"
                className={stage.id === selectedStageId ? "plan-table-row plan-stage-summary selected" : "plan-table-row plan-stage-summary"}
                onClick={() => onSelectStage(stage.id)}
              >
                <span className="row-number">{stageIndex + 1}</span>
                <span className="row-title">
                  <strong>{stage.title}</strong>
                  <em>{stage.items.length} {labels.items}</em>
                </span>
                <span>{stage.items[0]?.owner ?? "CEO"}</span>
                <span className={`stage-state state-${stage.state}`}>{copy[locale].status[stage.state]}</span>
                <ProgressCell value={stageProgress} />
              </button>

              {stage.items.map((item, itemIndex) => (
                <button
                  type="button"
                  className={stage.id === selectedStageId ? "plan-table-row plan-work-row selected" : "plan-table-row plan-work-row"}
                  key={item.id}
                  onClick={() => onSelectStage(stage.id)}
                >
                  <span className="row-number">{stageIndex + 1}.{itemIndex + 1}</span>
                  <span className="row-title">
                    <strong>{item.title}</strong>
                    <em>{item.output}</em>
                  </span>
                  <span>{item.owner}</span>
                  <span className={`stage-state state-${item.status}`}>{copy[locale].status[item.status]}</span>
                  <ProgressCell value={progressForState(item.status)} />
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function PlanTimeline({
  stages,
  selectedStageId,
  locale,
  onSelectStage
}: {
  stages: PlanStage[];
  selectedStageId: string;
  locale: Locale;
  onSelectStage: (stageId: string) => void;
}) {
  const labels = planDashboardLabels(locale);
  const rows = flattenPlanRows(stages);
  const scale = locale === "zh" ? ["今天", "+1 周", "+2 周", "交付"] : ["Today", "+1 week", "+2 weeks", "Delivery"];

  return (
    <section className="timeline-board" aria-label={labels.timeline}>
      <div className="plan-panel-header">
        <div>
          <span className="small-label">{labels.timeline}</span>
          <h3>{labels.executionMap}</h3>
        </div>
        <div className="timeline-mode" aria-label={labels.timelineMode}>
          <span>{labels.gantt}</span>
          <span>{labels.list}</span>
        </div>
      </div>

      <div className="timeline-scale" aria-hidden="true">
        {scale.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div className="timeline-lanes">
        {rows.map((row) => (
          <button
            key={`${row.stage.id}-${row.item.id}`}
            type="button"
            className={
              row.stage.id === selectedStageId
                ? `timeline-lane selected state-${row.item.status}`
                : `timeline-lane state-${row.item.status}`
            }
            style={timelineStyle(row.stageIndex, row.itemIndex, row.item.status)}
            onClick={() => onSelectStage(row.stage.id)}
            title={`${row.rowNumber} ${row.item.title}`}
          >
            <span>{row.rowNumber}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ProgressCell({ value }: { value: number }) {
  return (
    <span className="progress-cell" aria-label={`${value}%`}>
      <strong>{value}%</strong>
      <em>
        <i style={{ width: `${value}%` }} />
      </em>
    </span>
  );
}

type PlanTimelineRow = {
  stage: PlanStage;
  stageIndex: number;
  item: PlanStage["items"][number];
  itemIndex: number;
  rowNumber: string;
};

function flattenPlanRows(stages: PlanStage[]): PlanTimelineRow[] {
  return stages.flatMap((stage, stageIndex) =>
    stage.items.map((item, itemIndex) => ({
      stage,
      stageIndex,
      item,
      itemIndex,
      rowNumber: `${stageIndex + 1}.${itemIndex + 1}`
    }))
  );
}

function progressForState(state: StageState): number {
  if (state === "completed") {
    return 100;
  }
  if (state === "running") {
    return 60;
  }
  if (state === "awaiting_approval") {
    return 50;
  }
  if (state === "failed") {
    return 0;
  }
  return 0;
}

function timelineStyle(stageIndex: number, itemIndex: number, state: StageState): CSSProperties {
  const baseLeft = [0, 18, 42, 65][stageIndex] ?? 6;
  const left = Math.min(74, baseLeft + itemIndex * 7);
  const width = state === "queued" ? 18 : state === "awaiting_approval" ? 26 : state === "completed" ? 28 : 34;

  return {
    "--timeline-left": `${left}%`,
    "--timeline-width": `${width}%`
  } as CSSProperties;
}

function planDashboardLabels(locale: Locale) {
  if (locale === "zh") {
    return {
      project: "项目",
      taskTable: "任务表",
      number: "#",
      workItem: "工作项",
      owner: "负责人",
      status: "状态",
      progress: "进度",
      items: "项",
      onTrack: "正常推进",
      timeline: "时间线",
      executionMap: "执行排期",
      timelineMode: "时间线视图",
      gantt: "甘特",
      list: "列表"
    };
  }

  return {
    project: "Project",
    taskTable: "Task table",
    number: "#",
    workItem: "Work item",
    owner: "Owner",
    status: "Status",
    progress: "Progress",
    items: "items",
    onTrack: "On track",
    timeline: "Timeline",
    executionMap: "Execution map",
    timelineMode: "Timeline view",
    gantt: "Gantt",
    list: "List"
  };
}

function TaskHistoryView({ locale, snapshot }: { locale: Locale; snapshot?: WorkspaceSnapshot }) {
  const labels = workspaceScreenLabels(locale);
  const taskRuns = snapshot?.taskRuns ?? [];
  const activeEvents = [...(snapshot?.activeTaskRun?.events ?? [])].reverse().slice(0, 8);
  const pendingApproval = snapshot?.activeTaskRun?.pendingApproval;

  return (
    <section className="workspace-screen" data-testid="workspace-history-panel" aria-label={labels.history}>
      <div className="screen-header">
        <div>
          <span className="small-label">{labels.persistedWorkspace}</span>
          <h2>{labels.taskHistory}</h2>
        </div>
        <span>{snapshot ? `${taskRuns.length} ${labels.taskRuns}` : labels.snapshotFallback}</span>
      </div>

      <div className="history-grid">
        <div className="history-list">
          {taskRuns.map((taskRun) => (
            <article className="history-row" key={taskRun.id}>
              <div>
                <h3>{taskRun.title}</h3>
                <p>{taskRun.id}</p>
              </div>
              <span className={`stage-state state-${taskRunStatus(taskRun.status)}`}>
                {taskRunStatusLabel(taskRun.status, locale)}
              </span>
              <dl>
                <div>
                  <dt>{labels.events}</dt>
                  <dd>{taskRun.eventCount}</dd>
                </div>
                <div>
                  <dt>{labels.artifacts}</dt>
                  <dd>{taskRun.artifactCount}</dd>
                </div>
                <div>
                  <dt>{labels.updated}</dt>
                  <dd>{formatSnapshotTime(taskRun.updatedAt)}</dd>
                </div>
              </dl>
              {taskRun.pendingApproval && <strong className="approval-flag">{labels.pendingApproval}</strong>}
            </article>
          ))}
          {taskRuns.length === 0 && (
            <div className="empty-screen">
              <Clock3 size={24} aria-hidden="true" />
              <span>{labels.noTaskRuns}</span>
            </div>
          )}
        </div>

        <div className="timeline-panel">
          <div className="subsection-heading">
            <h3>{labels.taskTimeline}</h3>
            <span>{snapshot?.activeTaskRun?.title ?? labels.noActiveTaskRun}</span>
          </div>
          <div className="timeline-list">
            {activeEvents.map((event, index) => (
              <div className="timeline-event" key={`${event.type}-${event.timestamp}-${index}`}>
                <span>{formatSnapshotTime(event.timestamp)}</span>
                <strong>{event.type}</strong>
                <p>{taskEventSummary(event)}</p>
              </div>
            ))}
            {activeEvents.length === 0 && <p className="muted-copy">{labels.noTimelineEvents}</p>}
          </div>

          <div className="approval-review">
            <span>{labels.approvalReview}</span>
            {pendingApproval ? (
              <>
                <strong>{pendingApproval.toolCall.toolName}</strong>
                <code>{approvalRequestSummary(pendingApproval)}</code>
              </>
            ) : (
              <strong>{labels.noPendingApprovals}</strong>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function OrganizationView({ locale, snapshot }: { locale: Locale; snapshot?: WorkspaceSnapshot }) {
  const labels = workspaceScreenLabels(locale);
  const roleById = useMemo(() => new Map(snapshot?.roleTemplates.map((role) => [role.id, role]) ?? []), [snapshot]);
  const employees = snapshot?.employeeProfiles ?? [];
  const hrCreated = employees.filter((employee) => employee.createdBy === "hr");
  const draftEmployees = employees.filter((employee) => employee.status === "draft");

  return (
    <section className="workspace-screen" data-testid="workspace-organization-panel" aria-label={labels.organization}>
      <div className="screen-header">
        <div>
          <span className="small-label">{labels.persistedWorkspace}</span>
          <h2>{labels.organizationChart}</h2>
        </div>
        <span>{localizedCompanyStructure(locale, snapshot?.company.structure)}</span>
      </div>

      <div className="org-chart">
        <article className="org-node boss-node">
          <span>Boss</span>
          <strong>{labels.userApprovalAuthority}</strong>
          <p>{labels.bossApprovalScope}</p>
        </article>
        {employees.map((employee) => {
          const role = roleById.get(employee.roleTemplateId);

          return (
            <article className="org-node" key={employee.id}>
              <span>{roleDisplayNameForUi(locale, employee.roleTemplateId, role?.displayName ?? employee.roleTemplateId)}</span>
              <strong>{orgEmployeeDisplayName(locale, employee)}</strong>
              <p>{orgRoleMission(locale, employee.roleTemplateId, role?.mission ?? labels.noRoleTemplate)}</p>
              <div className="org-node-footer">
                <em>{orgEmployeeStatusLabel(locale, employee.status)}</em>
                <small>{orgEmployeeSourceLabel(locale, employee.createdBy)}</small>
              </div>
            </article>
          );
        })}
      </div>

      <div className="governance-grid">
        <article>
          <span>{labels.hrProposals}</span>
          <strong>{draftEmployees.length}</strong>
          <p>{labels.hrProposalBoundary}</p>
        </article>
        <article>
          <span>{labels.hrCreatedEmployees}</span>
          <strong>{hrCreated.length}</strong>
          <p>{labels.hrCreatedEmployeeDetail}</p>
        </article>
        <article>
          <span>{labels.approvalPolicy}</span>
          <strong>{approvalModeLabel(locale, snapshot?.runtimeSettings.defaultApprovalMode ?? "audit")}</strong>
          <p>{labels.approvalPolicyDetail}</p>
        </article>
      </div>
    </section>
  );
}

function DeliveryView({
  locale,
  snapshot,
  artifacts
}: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  artifacts: ReturnType<typeof createWorkspaceData>["artifacts"];
}) {
  const labels = workspaceScreenLabels(locale);
  const activeTaskRun = snapshot?.activeTaskRun;
  const workItems = activeTaskRun?.stages.flatMap((stage) => stage.workItems) ?? [];
  const completedCount = workItems.filter((item) => item.status === "completed").length;
  const failedCount = workItems.filter((item) => item.status === "failed").length;
  const pendingCount = Math.max(workItems.length - completedCount - failedCount, 0);
  const deliveryStatus = deliveryRecommendation(activeTaskRun?.status, locale);
  const artifactRefs = activeTaskRun?.artifactRefs ?? [];

  return (
    <section className="workspace-screen" data-testid="workspace-delivery-panel" aria-label={labels.delivery}>
      <div className="screen-header">
        <div>
          <span className="small-label">{labels.persistedWorkspace}</span>
          <h2>{labels.artifactDelivery}</h2>
        </div>
        <span>{deliveryStatus}</span>
      </div>

      <div className="delivery-grid">
        <article className="delivery-summary">
          <span>{labels.qaDeliveryReview}</span>
          <strong>{activeTaskRun?.title ?? labels.noActiveTaskRun}</strong>
          <p>{labels.deliverySummary}</p>
          <dl>
            <div>
              <dt>{labels.completed}</dt>
              <dd>{completedCount}</dd>
            </div>
            <div>
              <dt>{labels.pending}</dt>
              <dd>{pendingCount}</dd>
            </div>
            <div>
              <dt>{labels.failed}</dt>
              <dd>{failedCount}</dd>
            </div>
          </dl>
        </article>

        <article className="delivery-checklist">
          <span>{labels.deliveryChecklist}</span>
          <ul>
            <li>{labels.checkArtifacts}</li>
            <li>{labels.checkApprovals}</li>
            <li>{labels.checkExternalDelivery}</li>
          </ul>
        </article>
      </div>

      <div className="artifact-delivery-list">
        {artifactRefs.map((artifact) => (
          <article className="artifact-delivery-row" key={artifact.id}>
            <FileText size={15} aria-hidden="true" />
            <div>
              <strong>{artifact.title}</strong>
              <span>{artifact.path ?? artifact.kind}</span>
            </div>
          </article>
        ))}
        {artifactRefs.length === 0 &&
          artifacts.map((artifact) => (
            <article className="artifact-delivery-row" key={artifact.id}>
              <FileText size={15} aria-hidden="true" />
              <div>
                <strong>{artifact.title}</strong>
                <span>{artifact.owner}</span>
              </div>
            </article>
          ))}
      </div>
    </section>
  );
}

function workspaceScreenLabels(locale: Locale) {
  if (locale === "zh") {
    return {
      workspaceViews: "工作区视图",
      plan: "计划",
      history: "历史",
      organization: "组织",
      delivery: "交付",
      persistedWorkspace: "持久化工作区",
      taskHistory: "任务历史",
      taskRuns: "任务运行",
      snapshotFallback: "本地预览",
      events: "事件",
      artifacts: "交付物",
      updated: "更新",
      pendingApproval: "等待审批",
      noTaskRuns: "还没有持久化任务运行。",
      taskTimeline: "任务时间线",
      noActiveTaskRun: "无活动任务运行",
      noTimelineEvents: "暂无持久化事件。",
      approvalReview: "审批复核",
      noPendingApprovals: "暂无待审批项",
      organizationChart: "组织图",
      userApprovalAuthority: "用户审批权威",
      bossApprovalScope: "Boss 审批新员工、高风险能力和外部交付。",
      noRoleTemplate: "暂无角色模板。",
      hrProposals: "HR 提案",
      hrProposalBoundary: "HR 只能产生提案；激活员工仍需要 Boss 审批。",
      hrCreatedEmployees: "HR 创建员工",
      hrCreatedEmployeeDetail: "仅已批准的 HR 创建员工会进入活动员工列表。",
      approvalPolicy: "审批策略",
      approvalPolicyDetail: "高风险工具、外部交付和新能力仍由权限系统升级审批。",
      artifactDelivery: "交付包",
      qaDeliveryReview: "QA & Delivery 复核",
      deliverySummary: "交付视图聚合活动任务的工作项、artifact refs 和审批状态。",
      completed: "完成",
      pending: "待处理",
      failed: "失败",
      deliveryChecklist: "交付检查",
      checkArtifacts: "Artifact refs 已关联。",
      checkApprovals: "Boss 处理待审批项。",
      checkExternalDelivery: "外部交付仍需要显式 Boss 审批。"
    };
  }

  return {
    workspaceViews: "Workspace views",
    plan: "Plan",
    history: "History",
    organization: "Organization",
    delivery: "Delivery",
    persistedWorkspace: "Persisted workspace",
    taskHistory: "Task history",
    taskRuns: "task runs",
    snapshotFallback: "Local preview",
    events: "Events",
    artifacts: "Artifacts",
    updated: "Updated",
    pendingApproval: "Pending approval",
    noTaskRuns: "No persisted task runs yet.",
    taskTimeline: "Task timeline",
    noActiveTaskRun: "No active task run",
    noTimelineEvents: "No persisted events yet.",
    approvalReview: "Approval review",
    noPendingApprovals: "No pending approvals",
    organizationChart: "Organization chart",
    userApprovalAuthority: "User approval authority",
    bossApprovalScope: "Boss approves new employees, high-risk capabilities, and external delivery.",
    noRoleTemplate: "No role template is available.",
    hrProposals: "HR proposals",
    hrProposalBoundary: "HR can only produce proposals; activating an employee still requires Boss approval.",
    hrCreatedEmployees: "HR-created employees",
    hrCreatedEmployeeDetail: "Only approved HR-created employees appear as active employees.",
    approvalPolicy: "Approval policy",
    approvalPolicyDetail: "High-risk tools, external delivery, and new capabilities still escalate through permissions.",
    artifactDelivery: "Artifact delivery",
    qaDeliveryReview: "QA & Delivery review",
    deliverySummary: "Delivery aggregates work items, artifact refs, and approval state from the active task run.",
    completed: "Completed",
    pending: "Pending",
    failed: "Failed",
    deliveryChecklist: "Delivery checklist",
    checkArtifacts: "Artifact refs are linked.",
    checkApprovals: "Boss handles pending approvals.",
    checkExternalDelivery: "External delivery still requires explicit Boss approval."
  };
}

function interfaceLabels(locale: Locale) {
  if (locale === "zh") {
    return {
      employeeManagement: "员工管理",
      employeeModel: "员工模型",
      modelProvider: "模型服务",
      modelName: "模型名称",
      createdBy: "来源",
      systemRoute: "系统默认",
      bossRoute: "Boss 直接创建",
      hrRoute: "HR 草稿提案",
      saveModel: "保存模型",
      createEmployee: "创建员工",
      creationRoute: "创建方式",
      employeeName: "员工名称",
      employeeNamePlaceholder: "例如：前端开发",
      roleTemplate: "角色模板",
      initialModel: "初始模型",
      createActiveEmployee: "创建已激活员工",
      createHrDraft: "创建 HR 草稿",
      createEmployeeFailed: "创建员工失败",
      execution: "执行",
      selected: "当前选择",
      liveExecution: "实时执行",
      providerList: "模型服务列表",
      noModel: "未配置模型",
      enableProvider: "启用此模型服务",
      baseUrl: "Base URL",
      defaultModel: "默认模型",
      apiKeyEnv: "API key 环境变量",
      runReadiness: "运行就绪",
      ready: "就绪",
      needsProviderModelCredential: "需要启用模型服务、模型名和凭据",
      saveProvider: "保存模型服务",
      providerReady: "就绪",
      providerMissingCredential: "缺少凭据",
      providerOff: "关闭",
      liveOn: "实时执行已开启",
      liveOff: "实时执行已关闭",
      livePreflightMissing: "当前快照没有实时执行预检状态。",
      onByEnvironment: "由环境变量启用",
      onForSession: "本次会话已启用",
      off: "关闭",
      selectedProviderFallback: "当前模型服务",
      providerCanRun: "可以运行",
      providersPassedPreflight: "个模型服务已通过预检",
      liveCannotEnable: "无法启用实时执行",
      waitingForSnapshot: "等待快照",
      controlledByEnvironment: "由环境变量控制",
      disableSessionLive: "关闭会话实时执行",
      providerNotReady: "模型服务未就绪",
      enableSessionLive: "启用会话实时执行",
      approve: "批准",
      reject: "拒绝"
    };
  }

  return {
    employeeManagement: "Employee management",
    employeeModel: "Employee model",
    modelProvider: "Model provider",
    modelName: "Model name",
    createdBy: "Created by",
    systemRoute: "System default",
    bossRoute: "Boss direct",
    hrRoute: "HR draft",
    saveModel: "Save model",
    createEmployee: "Create employee",
    creationRoute: "Creation route",
    employeeName: "Employee name",
    employeeNamePlaceholder: "Example: Frontend Developer",
    roleTemplate: "Role template",
    initialModel: "Initial model",
    createActiveEmployee: "Create active employee",
    createHrDraft: "Create HR draft",
    createEmployeeFailed: "Employee creation failed",
    execution: "Execution",
    selected: "Selected",
    liveExecution: "Live execution",
    providerList: "Provider list",
    noModel: "No model",
    enableProvider: "Enable this provider",
    baseUrl: "Base URL",
    defaultModel: "Default model",
    apiKeyEnv: "API key environment variable",
    runReadiness: "Run readiness",
    ready: "Ready",
    needsProviderModelCredential: "Needs enabled provider, model, and credential",
    saveProvider: "Save provider",
    providerReady: "Ready",
    providerMissingCredential: "Missing credential",
    providerOff: "Off",
    liveOn: "Live provider execution on",
    liveOff: "Live provider execution off",
    livePreflightMissing: "This snapshot does not include live execution preflight status.",
    onByEnvironment: "On by environment",
    onForSession: "On for this session",
    off: "Off",
    selectedProviderFallback: "selected provider",
    providerCanRun: "can run",
    providersPassedPreflight: "provider(s) passed preflight",
    liveCannotEnable: "Live execution cannot be enabled",
    waitingForSnapshot: "Waiting for snapshot",
    controlledByEnvironment: "Controlled by environment",
    disableSessionLive: "Disable session live execution",
    providerNotReady: "Provider not ready",
    enableSessionLive: "Enable session live execution",
    approve: "Approve",
    reject: "Reject"
  };
}

function findEmployeeProfile(snapshot: WorkspaceSnapshot | undefined, selectedAgent: AgentNode) {
  return snapshot?.employeeProfiles.find(
    (employee) => employee.id === selectedAgent.id || employee.id === `${selectedAgent.id}_default`
  );
}

function roleDisplayNameForUi(locale: Locale, roleId: string, fallback: string): string {
  const zhNames: Record<string, string> = {
    ceo: "CEO",
    product_manager: "产品经理",
    developer: "开发",
    qa_delivery: "QA & 交付",
    hr: "HR"
  };

  return locale === "zh" ? (zhNames[roleId] ?? fallback) : fallback.replace(/\s+Agent$/i, "");
}

function localizedCompanyStructure(locale: Locale, fallback: string | undefined): string {
  if (locale === "zh") {
    return "Boss -> CEO -> 产品经理 / 开发 / QA & 交付 / HR";
  }

  return fallback ?? "Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR";
}

function orgEmployeeDisplayName(locale: Locale, employee: WorkspaceSnapshot["employeeProfiles"][number]): string {
  if (locale === "zh" && (employee.createdBy === "system" || employee.id.endsWith("_default"))) {
    return roleDisplayNameForUi(locale, employee.roleTemplateId, employee.displayName);
  }

  return locale === "en" ? employee.displayName.replace(/\s+Agent$/i, "") : employee.displayName;
}

function orgRoleMission(locale: Locale, roleId: string, fallback: string): string {
  if (locale !== "zh") {
    return fallback;
  }

  const missions: Record<string, string> = {
    ceo: "接收 Boss 目标，协调专业员工，控制阶段进度，并在需要审批时升级决策。",
    product_manager: "把 Boss 目标转成需求、验收标准、优先级和工作项。",
    developer: "在已批准权限内构建文档、方案、代码、脚本和技术交付物。",
    qa_delivery: "评审工作是否满足需求，识别风险，并准备最终交付包。",
    hr: "创建和改进员工角色提案，包括提示词、工具、MCP 服务、技能、插件和权限建议。"
  };

  return missions[roleId] ?? fallback;
}

function orgEmployeeStatusLabel(
  locale: Locale,
  status: WorkspaceSnapshot["employeeProfiles"][number]["status"]
): string {
  if (locale === "zh") {
    const labels: Record<WorkspaceSnapshot["employeeProfiles"][number]["status"], string> = {
      active: "已激活",
      draft: "草稿",
      disabled: "已禁用"
    };
    return labels[status];
  }

  return status.toUpperCase();
}

function orgEmployeeSourceLabel(locale: Locale, source: WorkspaceSnapshot["employeeProfiles"][number]["createdBy"]): string {
  if (locale === "zh") {
    const labels: Record<WorkspaceSnapshot["employeeProfiles"][number]["createdBy"], string> = {
      system: "系统",
      boss: "Boss",
      hr: "HR"
    };
    return labels[source];
  }

  return source.toUpperCase();
}

function approvalModeLabel(locale: Locale, mode: WorkspaceSnapshot["runtimeSettings"]["defaultApprovalMode"]): string {
  if (locale === "zh") {
    return mode === "audit" ? "审计" : "自动";
  }

  return mode;
}

function taskRunStatusLabel(status: string | undefined, locale: Locale): string {
  const labels = copy[locale].status;
  return labels[taskRunStatus(status)];
}

function formatSnapshotTime(timestamp: string | undefined): string {
  if (!timestamp) {
    return "-";
  }

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return timestamp;
  }

  return date.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function taskEventSummary(event: NonNullable<WorkspaceSnapshot["activeTaskRun"]>["events"][number]): string {
  const workItemId = typeof event.workItemId === "string" ? event.workItemId : undefined;
  const stageId = typeof event.stageId === "string" ? event.stageId : undefined;
  const message = typeof event.message === "string" ? event.message : undefined;

  if (message) {
    return message;
  }
  if (event.type === "ceo.plan_created") {
    const stageCount = typeof event.stageCount === "number" ? event.stageCount : 0;
    const workItemCount = typeof event.workItemCount === "number" ? event.workItemCount : 0;
    return `CEO planned ${stageCount} stage(s) and ${workItemCount} work item(s).`;
  }

  return [stageId, workItemId].filter(Boolean).join(" / ") || event.type;
}

function approvalRequestSummary(
  pendingApproval: NonNullable<NonNullable<WorkspaceSnapshot["activeTaskRun"]>["pendingApproval"]>
): string {
  const command = pendingApproval.toolCall.arguments.command;
  if (typeof command === "string" && command.trim()) {
    return command;
  }

  return pendingApproval.toolCall.reason ?? pendingApproval.toolCall.toolName;
}

function deliveryRecommendation(status: string | undefined, locale: Locale): string {
  if (status === "completed") {
    return locale === "zh" ? "可复核" : "Ready for review";
  }
  if (status === "failed" || status === "cancelled") {
    return locale === "zh" ? "暂停交付" : "Hold";
  }
  if (status === "awaiting_approval") {
    return locale === "zh" ? "等待审批" : "Waiting for approval";
  }
  return locale === "zh" ? "进行中" : "In progress";
}

function AgentButton({
  agent,
  selected,
  onSelect
}: {
  agent: AgentNode;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button className={selected ? "agent-button selected" : "agent-button"} type="button" onClick={onSelect}>
      <span className={`agent-status agent-${agent.status}`} />
      <span>
        <strong>{agent.name}</strong>
        <em>{agent.role}</em>
      </span>
    </button>
  );
}

function EmployeeManagementPanel({
  locale,
  selectedAgent,
  snapshot,
  disabled,
  onCreateEmployee,
  onSaveEmployeeModel
}: {
  locale: Locale;
  selectedAgent: AgentNode;
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  onCreateEmployee: (employee: EmployeeCreateInput) => void;
  onSaveEmployeeModel: (employeeModel: EmployeeModelInput) => void;
}) {
  const labels = interfaceLabels(locale);
  const providers = snapshot?.modelProviders ?? [];
  const roleTemplates =
    snapshot?.roleTemplates.filter((role) => role.id !== snapshot.company.bossRoleId) ?? [];
  const selectedEmployee = findEmployeeProfile(snapshot, selectedAgent);
  const defaultProvider = providers.find((provider) => provider.providerId === "openai") ?? providers[0];
  const [modelProviderId, setModelProviderId] = useState(selectedAgent.modelProviderId ?? defaultProvider?.providerId ?? "openai");
  const [modelName, setModelName] = useState(selectedAgent.modelName ?? defaultProvider?.defaultModel ?? "gpt-4.1");
  const [createdBy, setCreatedBy] = useState<"boss" | "hr">("boss");
  const [newEmployeeName, setNewEmployeeName] = useState("");
  const [newEmployeeRoleId, setNewEmployeeRoleId] = useState(roleTemplates[0]?.id ?? "developer");
  const [newEmployeeProviderId, setNewEmployeeProviderId] = useState(defaultProvider?.providerId ?? "openai");
  const [newEmployeeModelName, setNewEmployeeModelName] = useState(defaultProvider?.defaultModel ?? "gpt-4.1");
  const [expandedEmployeeSection, setExpandedEmployeeSection] = useState<"model" | "create" | null>(null);
  const modelPersistenceDisabled = disabled || !selectedEmployee || !snapshot || !modelName.trim();
  const createDisabled = disabled || !snapshot || !newEmployeeName.trim() || !newEmployeeRoleId;
  const employeeSourceLabel =
    selectedAgent.createdBy === "hr"
      ? labels.hrRoute
      : selectedAgent.createdBy === "boss"
        ? labels.bossRoute
        : labels.systemRoute;

  useEffect(() => {
    setModelProviderId(selectedAgent.modelProviderId ?? defaultProvider?.providerId ?? "openai");
    setModelName(selectedAgent.modelName ?? defaultProvider?.defaultModel ?? "gpt-4.1");
  }, [defaultProvider?.defaultModel, defaultProvider?.providerId, selectedAgent]);

  useEffect(() => {
    if (roleTemplates.length > 0 && !roleTemplates.some((role) => role.id === newEmployeeRoleId)) {
      setNewEmployeeRoleId(roleTemplates[0].id);
    }
  }, [newEmployeeRoleId, roleTemplates]);

  useEffect(() => {
    const provider = providers.find((candidate) => candidate.providerId === newEmployeeProviderId) ?? defaultProvider;
    if (provider?.defaultModel && !newEmployeeModelName.trim()) {
      setNewEmployeeModelName(provider.defaultModel);
    }
  }, [defaultProvider, newEmployeeModelName, newEmployeeProviderId, providers]);

  function submitModel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedEmployee) {
      return;
    }

    onSaveEmployeeModel({
      employeeId: selectedEmployee.id,
      modelProviderId,
      modelName: modelName.trim()
    });
  }

  function submitEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onCreateEmployee({
      displayName: newEmployeeName.trim(),
      roleTemplateId: newEmployeeRoleId,
      createdBy,
      modelProviderId: newEmployeeProviderId,
      modelName: newEmployeeModelName.trim()
    });
    setNewEmployeeName("");
  }

  return (
    <section className="employee-management" aria-label={labels.employeeManagement}>
      <div className="settings-summary-card">
        <div className="selected-agent-title">
          <Settings2 size={16} aria-hidden="true" />
          <span>{labels.employeeManagement}</span>
        </div>
        <strong>{selectedAgent.name}</strong>
        <p>{`${modelProviderId} / ${modelName || labels.noModel}`}</p>
        <span>{employeeSourceLabel}</span>
      </div>

      <div className="settings-disclosure-row" role="group" aria-label={labels.employeeManagement}>
        <button
          type="button"
          className={expandedEmployeeSection === "model" ? "settings-disclosure-button selected" : "settings-disclosure-button"}
          data-testid="employee-settings-model"
          aria-expanded={expandedEmployeeSection === "model"}
          onClick={() => setExpandedEmployeeSection((current) => (current === "model" ? null : "model"))}
        >
          <Settings2 size={15} aria-hidden="true" />
          <span>{labels.employeeModel}</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={expandedEmployeeSection === "create" ? "settings-disclosure-button selected" : "settings-disclosure-button"}
          data-testid="employee-settings-create"
          aria-expanded={expandedEmployeeSection === "create"}
          onClick={() => setExpandedEmployeeSection((current) => (current === "create" ? null : "create"))}
        >
          <Plus size={15} aria-hidden="true" />
          <span>{labels.createEmployee}</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>

      {expandedEmployeeSection === "model" && (
        <form className="employee-model-form" onSubmit={submitModel}>
          <label className="compact-field">
            <span>{labels.modelProvider}</span>
            <select
              value={modelProviderId}
              onChange={(event) => setModelProviderId(event.target.value)}
              data-testid="employee-model-provider"
              disabled={!snapshot}
            >
              {providers.length === 0 && <option value="openai">OpenAI</option>}
              {providers.map((provider) => (
                <option key={provider.providerId} value={provider.providerId}>
                  {provider.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="compact-field">
            <span>{labels.modelName}</span>
            <input
              value={modelName}
              onChange={(event) => setModelName(event.target.value)}
              data-testid="employee-model-name"
              placeholder="gpt-4.1"
              disabled={!snapshot}
            />
          </label>
          <div className="employee-model-meta">
            <span>{labels.createdBy}</span>
            <strong>{employeeSourceLabel}</strong>
          </div>
          <button
            type="submit"
            className="secondary-action"
            data-testid="save-employee-model"
            disabled={modelPersistenceDisabled}
          >
            <Check size={15} aria-hidden="true" />
            <span>{labels.saveModel}</span>
          </button>
        </form>
      )}

      {expandedEmployeeSection === "create" && (
        <form className="employee-create-form" onSubmit={submitEmployee}>
          <div className="employee-create-heading">
            <Plus size={15} aria-hidden="true" />
            <strong>{labels.createEmployee}</strong>
          </div>
          <div className="route-toggle" role="group" aria-label={labels.creationRoute}>
            <button
              type="button"
              className={createdBy === "boss" ? "selected" : ""}
              onClick={() => setCreatedBy("boss")}
              data-testid="create-route-boss"
            >
              {labels.bossRoute}
            </button>
            <button
              type="button"
              className={createdBy === "hr" ? "selected" : ""}
              onClick={() => setCreatedBy("hr")}
              data-testid="create-route-hr"
            >
              {labels.hrRoute}
            </button>
          </div>
          <label className="compact-field">
            <span>{labels.employeeName}</span>
            <input
              value={newEmployeeName}
              onChange={(event) => setNewEmployeeName(event.target.value)}
              data-testid="new-employee-name"
              placeholder={labels.employeeNamePlaceholder}
              disabled={!snapshot}
            />
          </label>
          <label className="compact-field">
            <span>{labels.roleTemplate}</span>
            <select
              value={newEmployeeRoleId}
              onChange={(event) => setNewEmployeeRoleId(event.target.value)}
              data-testid="new-employee-role"
              disabled={!snapshot}
            >
              {roleTemplates.map((role) => (
                <option key={role.id} value={role.id}>
                  {roleDisplayNameForUi(locale, role.id, role.displayName)}
                </option>
              ))}
            </select>
          </label>
          <label className="compact-field">
            <span>{labels.modelProvider}</span>
            <select
              value={newEmployeeProviderId}
              onChange={(event) => {
                const provider = providers.find((candidate) => candidate.providerId === event.target.value);
                setNewEmployeeProviderId(event.target.value);
                setNewEmployeeModelName(provider?.defaultModel ?? newEmployeeModelName);
              }}
              data-testid="new-employee-provider"
              disabled={!snapshot}
            >
              {providers.length === 0 && <option value="openai">OpenAI</option>}
              {providers.map((provider) => (
                <option key={provider.providerId} value={provider.providerId}>
                  {provider.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="compact-field">
            <span>{labels.initialModel}</span>
            <input
              value={newEmployeeModelName}
              onChange={(event) => setNewEmployeeModelName(event.target.value)}
              data-testid="new-employee-model"
              placeholder={defaultProvider?.defaultModel ?? "gpt-4.1"}
              disabled={!snapshot}
            />
          </label>
          <button
            type="submit"
            className="secondary-action create"
            data-testid="create-employee"
            disabled={createDisabled}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{createdBy === "boss" ? labels.createActiveEmployee : labels.createHrDraft}</span>
          </button>
        </form>
      )}
    </section>
  );
}

function StageIcon({ state }: { state: StageState }) {
  if (state === "completed") {
    return <Check size={15} aria-hidden="true" />;
  }
  if (state === "failed") {
    return <X size={15} aria-hidden="true" />;
  }
  if (state === "awaiting_approval") {
    return <AlertTriangle size={15} aria-hidden="true" />;
  }
  if (state === "running") {
    return <Activity size={15} aria-hidden="true" />;
  }
  return <Clock3 size={15} aria-hidden="true" />;
}

function ApprovalsPanel({
  approvals,
  locale,
  disabled,
  onResolve
}: {
  approvals: ApprovalItem[];
  locale: Locale;
  disabled: boolean;
  onResolve: (approval: ApprovalItem, approved: boolean) => void;
}) {
  const t = copy[locale];
  const labels = interfaceLabels(locale);

  return (
    <section className="panel-body">
      <div className="panel-heading">
        <h2>{t.approvals}</h2>
        <span>
          {approvals.length} {t.pending}
        </span>
      </div>
      <div className="approval-list">
        {approvals.map((approval) => (
          <article className="approval-item" key={approval.id}>
            <div>
              <span className={`risk risk-${approval.risk}`}>{t.risk[approval.risk]}</span>
              <h3>{approval.title}</h3>
              <p>{approval.owner}</p>
            </div>
            <code>{approval.request}</code>
            <div className="approval-actions">
              <button
                type="button"
                className="icon-button approve"
                data-testid={`approve-${approval.id}`}
                onClick={() => onResolve(approval, true)}
                title={labels.approve}
                disabled={disabled}
              >
                <Check size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-button reject"
                data-testid={`reject-${approval.id}`}
                onClick={() => onResolve(approval, false)}
                title={labels.reject}
                disabled={disabled}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
        {approvals.length === 0 && (
          <div className="empty-panel">
            <ShieldCheck size={22} aria-hidden="true" />
            <span>{t.noPendingApprovals}</span>
          </div>
        )}
      </div>
    </section>
  );
}

function ArtifactsPanel({ artifacts, locale }: { artifacts: ReturnType<typeof createWorkspaceData>["artifacts"]; locale: Locale }) {
  const t = copy[locale];

  return (
    <section className="panel-body">
      <div className="panel-heading">
        <h2>{t.artifacts}</h2>
        <span>
          {artifacts.length} {t.tracked}
        </span>
      </div>
      <div className="artifact-list">
        {artifacts.map((artifact) => (
          <article className="artifact-row" key={artifact.id}>
            <div className="artifact-icon">
              {artifact.kind === "sqlite" ? <Database size={15} aria-hidden="true" /> : <FileText size={15} aria-hidden="true" />}
            </div>
            <div>
              <h3>{artifact.title}</h3>
              <p>{artifact.owner}</p>
            </div>
            <span className={`artifact-state artifact-${artifact.state}`}>{t.artifactState[artifact.state]}</span>
          </article>
        ))}
      </div>
    </section>
  );
}

function ProviderPanel({
  locale,
  snapshot,
  error,
  disabled,
  canPersist,
  canSetLiveExecution,
  onSave,
  onSetLiveExecution
}: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  error?: string;
  disabled: boolean;
  canPersist: boolean;
  canSetLiveExecution: boolean;
  onSave: (provider: ProviderConfigInput) => void;
  onSetLiveExecution: (enabled: boolean) => void;
}) {
  const t = copy[locale];
  const labels = interfaceLabels(locale);
  const enabledProviders = snapshot?.modelProviders.filter((provider) => provider.enabled).length ?? 0;
  const [selectedProviderId, setSelectedProviderId] = useState(() => snapshot?.modelProviders[0]?.providerId ?? "openai");
  const selectedProvider =
    snapshot?.modelProviders.find((provider) => provider.providerId === selectedProviderId) ?? snapshot?.modelProviders[0];
  const [draft, setDraft] = useState<ProviderConfigInput>(() => providerDraft(selectedProvider));
  const [expandedProviderSection, setExpandedProviderSection] = useState<"runtime" | "settings" | null>(null);
  const providerSummary = snapshot
    ? locale === "zh"
      ? `${snapshot.modelProviders.length} 个模型服务，${enabledProviders} 个已启用`
      : `${snapshot.modelProviders.length} providers, ${enabledProviders} enabled`
    : t.providerSummary;
  const providerDetail = error
    ? error
    : snapshot
      ? locale === "zh"
        ? `Registry: ${snapshot.registryDbPath}`
        : `Registry: ${snapshot.registryDbPath}`
      : t.providerDetail;
  const liveStatus = snapshot?.liveProviderExecutionStatus;
  const liveExecutionText = liveStatus
    ? liveExecutionLabel(liveStatus, locale)
    : snapshot?.liveProviderExecutionEnabled
      ? labels.liveOn
      : labels.liveOff;
  const liveExecutionDetail = liveStatus
    ? liveExecutionDetailText(liveStatus, locale)
    : labels.livePreflightMissing;
  const liveToggleDisabled = Boolean(
    disabled ||
      !canSetLiveExecution ||
      !liveStatus ||
      (liveStatus.enabled ? liveStatus.source === "environment" : !liveStatus.selectedProviderReady)
  );
  const liveToggleClass = liveStatus?.enabled ? "enabled" : liveStatus?.selectedProviderReady ? "ready" : "blocked";
  const selectedReady = Boolean(
    selectedProvider?.enabled &&
      selectedProvider.defaultModel &&
      selectedProvider.credentialName &&
      selectedProvider.credentialAvailable
  );

  useEffect(() => {
    if (!snapshot?.modelProviders.length) {
      return;
    }

    if (!snapshot.modelProviders.some((provider) => provider.providerId === selectedProviderId)) {
      setSelectedProviderId(snapshot.modelProviders[0].providerId);
    }
  }, [selectedProviderId, snapshot]);

  useEffect(() => {
    setDraft(providerDraft(selectedProvider));
  }, [selectedProvider]);

  function submitProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave({
      ...draft,
      providerId: draft.providerId.trim(),
      displayName: draft.displayName?.trim(),
      baseUrl: draft.baseUrl?.trim(),
      defaultModel: draft.defaultModel?.trim(),
      apiKeyEnvName: draft.apiKeyEnvName?.trim()
    });
  }

  return (
    <section className="panel-body">
      <div className="panel-heading">
        <h2>{t.provider}</h2>
        <span>{t.customUrl}</span>
      </div>
      <div className="provider-card">
        <div className="provider-row">
          <TerminalSquare size={16} aria-hidden="true" />
          <span>{snapshot ? t.database : "CUSTOM_OPENAI_BASE_URL"}</span>
        </div>
        <strong>{providerSummary}</strong>
        <p>{providerDetail}</p>
      </div>
      {snapshot && (
        <>
          <div className="provider-status-strip">
            <span>{liveExecutionText}</span>
            <strong>{selectedProvider?.displayName ?? selectedProviderId}</strong>
          </div>

          <div className="settings-disclosure-row provider-disclosure-row" role="group" aria-label={t.provider}>
            <button
              type="button"
              className={expandedProviderSection === "runtime" ? "settings-disclosure-button selected" : "settings-disclosure-button"}
              data-testid="provider-settings-runtime"
              aria-expanded={expandedProviderSection === "runtime"}
              onClick={() => setExpandedProviderSection((current) => (current === "runtime" ? null : "runtime"))}
            >
              <Power size={15} aria-hidden="true" />
              <span>{labels.liveExecution}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={expandedProviderSection === "settings" ? "settings-disclosure-button selected" : "settings-disclosure-button"}
              data-testid="provider-settings-config"
              aria-expanded={expandedProviderSection === "settings"}
              onClick={() => setExpandedProviderSection((current) => (current === "settings" ? null : "settings"))}
            >
              <Settings2 size={15} aria-hidden="true" />
              <span>{labels.providerList}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>

          {expandedProviderSection === "runtime" && (
            <div className="settings-panel-stack">
              <div className="provider-status-grid">
                <div>
                  <span>{labels.execution}</span>
                  <strong>{liveExecutionText}</strong>
                </div>
                <div>
                  <span>{labels.selected}</span>
                  <strong>{selectedProvider?.displayName ?? selectedProviderId}</strong>
                </div>
              </div>

              <div className={`live-execution-card live-${liveToggleClass}`} data-testid="live-execution-status">
                <div>
                  <span>{labels.liveExecution}</span>
                  <strong>{liveExecutionText}</strong>
                  <p>{liveExecutionDetail}</p>
                </div>
                <button
                  type="button"
                  className="live-toggle"
                  data-testid="toggle-live-execution"
                  onClick={() => onSetLiveExecution(!liveStatus?.enabled)}
                  disabled={liveToggleDisabled}
                  title={liveToggleTitle(liveStatus, locale)}
                >
                  <Power size={15} aria-hidden="true" />
                  <span>{liveToggleTitle(liveStatus, locale)}</span>
                </button>
              </div>
            </div>
          )}

          {expandedProviderSection === "settings" && (
            <div className="settings-panel-stack">
              <div className="provider-list" aria-label={labels.providerList}>
                {snapshot.modelProviders.map((provider) => (
                  <button
                    key={provider.providerId}
                    type="button"
                    className={provider.providerId === selectedProvider?.providerId ? "provider-option selected" : "provider-option"}
                    onClick={() => setSelectedProviderId(provider.providerId)}
                    data-testid={`provider-option-${provider.providerId}`}
                  >
                    <span>
                      <strong>{provider.displayName}</strong>
                      <em>{provider.defaultModel ?? labels.noModel}</em>
                    </span>
                    <ProviderStatusPill provider={provider} locale={locale} />
                  </button>
                ))}
              </div>

              <form className="provider-form" onSubmit={submitProvider}>
                <label className="provider-toggle">
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.checked }))}
                    data-testid="provider-enabled"
                  />
                  <span>{labels.enableProvider}</span>
                </label>

                <label className="provider-field">
                  <span>{labels.baseUrl}</span>
                  <input
                    value={draft.baseUrl ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, baseUrl: event.target.value }))}
                    data-testid="provider-base-url"
                    placeholder="https://api.openai.com/v1"
                  />
                </label>

                <label className="provider-field">
                  <span>{labels.defaultModel}</span>
                  <input
                    value={draft.defaultModel ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, defaultModel: event.target.value }))}
                    data-testid="provider-model"
                    placeholder="gpt-4.1"
                  />
                </label>

                <label className="provider-field">
                  <span>{labels.apiKeyEnv}</span>
                  <input
                    value={draft.apiKeyEnvName ?? ""}
                    onChange={(event) => setDraft((current) => ({ ...current, apiKeyEnvName: event.target.value }))}
                    data-testid="provider-env-name"
                    placeholder="OPENAI_API_KEY"
                  />
                </label>

                <div className={selectedReady ? "provider-readiness ready" : "provider-readiness blocked"}>
                  <span>{labels.runReadiness}</span>
                  <strong>{selectedReady ? labels.ready : labels.needsProviderModelCredential}</strong>
                </div>

                <button
                  type="submit"
                  className="provider-save"
                  data-testid="save-provider"
                  disabled={disabled || !canPersist || !draft.providerId.trim()}
                >
                  <Check size={15} aria-hidden="true" />
                  <span>{labels.saveProvider}</span>
                </button>
              </form>
            </div>
          )}
        </>
      )}
      <div className="provider-metrics">
        <div>
          <span>{snapshot ? t.activeEmployees : t.mode}</span>
          <strong>{snapshot ? snapshot.employeeProfiles.length : t.audit}</strong>
        </div>
        <div>
          <span>{snapshot ? t.taskRuns : t.transport}</span>
          <strong>{snapshot ? snapshot.taskRuns.length : t.fetchJson}</strong>
        </div>
      </div>
    </section>
  );
}

function ProviderStatusPill({ provider, locale }: { provider: ProviderSetting; locale: Locale }) {
  const labels = interfaceLabels(locale);
  const ready = Boolean(provider.enabled && provider.credentialAvailable && provider.defaultModel);
  const label = ready ? labels.providerReady : provider.enabled ? labels.providerMissingCredential : labels.providerOff;

  return <span className={ready ? "provider-pill ready" : provider.enabled ? "provider-pill warning" : "provider-pill"}>{label}</span>;
}

function providerDraft(provider: ProviderSetting | undefined): ProviderConfigInput {
  return {
    providerId: provider?.providerId ?? "",
    displayName: provider?.displayName,
    enabled: Boolean(provider?.enabled),
    baseUrl: provider?.baseUrl,
    defaultModel: provider?.defaultModel,
    apiKeyEnvName: provider?.credentialSource === "env" ? provider.credentialName : provider?.apiKeyEnvName
  };
}

type LiveProviderExecutionStatus = NonNullable<WorkspaceSnapshot["liveProviderExecutionStatus"]>;

function liveExecutionLabel(status: LiveProviderExecutionStatus, locale: Locale): string {
  const labels = interfaceLabels(locale);
  if (status.source === "environment") {
    return labels.onByEnvironment;
  }
  if (status.source === "session") {
    return labels.onForSession;
  }
  return labels.off;
}

function liveExecutionDetailText(status: LiveProviderExecutionStatus, locale: Locale): string {
  const labels = interfaceLabels(locale);
  if (status.selectedProviderReady) {
    const selected = status.selectedProviderId ?? labels.selectedProviderFallback;
    return locale === "zh"
      ? `${selected} ${labels.providerCanRun}；${status.readyProviderCount} ${labels.providersPassedPreflight}。`
      : `${selected} ${labels.providerCanRun}; ${status.readyProviderCount} ${labels.providersPassedPreflight}.`;
  }

  const reason = status.blockingReason ?? "Provider is not ready.";
  return locale === "zh" ? `${labels.liveCannotEnable}：${reason}` : `${labels.liveCannotEnable}: ${reason}`;
}

function liveToggleTitle(status: LiveProviderExecutionStatus | undefined, locale: Locale): string {
  const labels = interfaceLabels(locale);
  if (!status) {
    return labels.waitingForSnapshot;
  }
  if (status.source === "environment") {
    return labels.controlledByEnvironment;
  }
  if (status.enabled) {
    return labels.disableSessionLive;
  }
  if (!status.selectedProviderReady) {
    return labels.providerNotReady;
  }
  return labels.enableSessionLive;
}

function EventStream({ events, locale }: { events: RuntimeEvent[]; locale: Locale }) {
  const t = copy[locale];

  return (
    <footer className="event-stream" aria-label={t.runtimeEvents}>
      <div className="event-title">
        <Layers3 size={16} aria-hidden="true" />
        <span>{t.runtimeEvents}</span>
      </div>
      <div className="event-list">
        {events.slice(0, 4).map((event) => (
          <div className={`event-item tone-${event.tone}`} key={event.id}>
            <span>{event.time}</span>
            <strong>{t.eventLabels[event.label as keyof typeof t.eventLabels] ?? event.label}</strong>
            <em>{t.tone[event.tone]}</em>
            <p>{text(event.detail, locale)}</p>
          </div>
        ))}
      </div>
    </footer>
  );
}
