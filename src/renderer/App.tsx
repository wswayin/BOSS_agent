import {
  Activity,
  AlertTriangle,
  Archive,
  Check,
  ChevronRight,
  Clock3,
  Database,
  FileText,
  Layers3,
  Network,
  Play,
  Radio,
  ShieldCheck,
  TerminalSquare,
  UserRound,
  UsersRound,
  X
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  copy,
  createWorkspaceData,
  text,
  type AgentNode,
  type ApprovalItem,
  type EventTone,
  type Locale,
  type LocalizedText,
  type RuntimeEvent,
  type StageState,
  type WorkspaceSnapshot
} from "./data";

export function App() {
  const [locale, setLocale] = useState<Locale>("en");
  const [selectedAgentId, setSelectedAgentId] = useState("ceo");
  const [selectedStageId, setSelectedStageId] = useState("build");
  const [approvalIds, setApprovalIds] = useState(["approval-command", "approval-provider"]);
  const [events, setEvents] = useState<RuntimeEvent[]>(() => createWorkspaceData("en").events);
  const [command, setCommand] = useState(copy.en.defaultCommand);
  const [activePanel, setActivePanel] = useState<"approvals" | "artifacts" | "provider">("approvals");
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState<WorkspaceSnapshot | undefined>();
  const [workspaceError, setWorkspaceError] = useState<string | undefined>();
  const [isTaskActionRunning, setIsTaskActionRunning] = useState(false);
  const persistenceEventRecorded = useRef(false);
  const workspaceData = useMemo(() => createWorkspaceData(locale, workspaceSnapshot), [locale, workspaceSnapshot]);
  const t = copy[locale];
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
      setActivePanel("approvals");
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
        setActivePanel("approvals");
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
      setActivePanel("provider");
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
    <div className="app-shell">
      <aside className="sidebar" aria-label={t.organization}>
        <div className="brand">
          <div className="brand-mark">
            <Network size={20} aria-hidden="true" />
          </div>
          <div>
            <h1>BOSS Agent</h1>
            <span>{t.brandSubtitle}</span>
          </div>
        </div>
        <div className="language-switch" role="group" aria-label="Language">
          <button
            type="button"
            className={locale === "en" ? "selected" : ""}
            data-testid="locale-en"
            onClick={() => changeLocale("en")}
          >
            EN
          </button>
          <button
            type="button"
            className={locale === "zh" ? "selected" : ""}
            data-testid="locale-zh"
            onClick={() => changeLocale("zh")}
          >
            中
          </button>
        </div>

        <section className="sidebar-section">
          <div className="section-heading">
            <UsersRound size={15} aria-hidden="true" />
            <span>{t.organization}</span>
          </div>
          <div className="agent-list">
            {workspaceData.agents.map((agent) => (
              <AgentButton
                key={agent.id}
                agent={agent}
                selected={agent.id === selectedAgentId}
                onSelect={() => setSelectedAgentId(agent.id)}
              />
            ))}
          </div>
        </section>

        <section className="selected-agent">
          <div className="selected-agent-title">
            <UserRound size={16} aria-hidden="true" />
            <span>{selectedAgent.name}</span>
          </div>
          <p>{selectedAgent.summary}</p>
          <div className="capability-list">
            {selectedAgent.capabilities.map((capability) => (
              <span key={capability}>{capability}</span>
            ))}
          </div>
        </section>
      </aside>

      <main className="workspace">
        <header className="command-bar">
          <div className="command-copy">
            <span>{t.command}</span>
            <strong>{t.bossTaskIntake}</strong>
          </div>
          <label className="command-input">
            <FileText size={17} aria-hidden="true" />
            <input
              data-testid="command-input"
              value={command}
              onChange={(event) => setCommand(event.target.value)}
            />
          </label>
          <button
            className="primary-action"
            data-testid="run-command"
            type="button"
            onClick={handleRun}
            disabled={isTaskActionRunning}
          >
            <Play size={16} aria-hidden="true" />
            <span>{t.run}</span>
          </button>
        </header>

        <section className="plan-area" aria-label={t.taskPlan}>
          <div className="plan-header">
            <div>
              <span className="small-label">{t.taskPlan}</span>
              <h2>{planTitle}</h2>
            </div>
            <div className="plan-status">
              <span className={`status-dot status-${planState}`} />
              {t.status[planState]}
            </div>
          </div>

          <div className="stage-tabs" role="tablist" aria-label={t.timeline}>
            {workspaceData.stages.map((stage) => (
              <button
                key={stage.id}
                className={stage.id === selectedStageId ? "stage-tab selected" : "stage-tab"}
                type="button"
                onClick={() => setSelectedStageId(stage.id)}
              >
                <StageIcon state={stage.state} />
                <span>{stage.title}</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
          </div>

          <div className="stage-detail">
            <div className="stage-title-row">
              <div>
                <span className="small-label">{t.timeline}</span>
                <h3>{selectedStage.title}</h3>
              </div>
              <span className={`stage-state state-${selectedStage.state}`}>
                {t.status[selectedStage.state]}
              </span>
            </div>
            <p className="stage-goal">{selectedStage.goal}</p>
            <div className="work-list">
              {selectedStage.items.map((item) => (
                <article className="work-item" key={item.id}>
                  <div className="work-item-main">
                    <div className={`work-status state-${item.status}`} />
                    <div>
                      <h4>{item.title}</h4>
                      <span>{item.owner}</span>
                    </div>
                  </div>
                  <p>{item.output}</p>
                  <ul>
                    {item.acceptance.map((criterion) => (
                      <li key={criterion}>{criterion}</li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>

      <aside className="inspector" aria-label={`${t.approvals} / ${t.artifacts}`}>
        <div className="segmented" role="tablist" aria-label={`${t.approvals} / ${t.artifacts} / ${t.provider}`}>
          <button
            type="button"
            className={activePanel === "approvals" ? "selected" : ""}
            onClick={() => setActivePanel("approvals")}
            data-testid="panel-approvals"
            title={t.approvals}
          >
            <ShieldCheck size={15} aria-hidden="true" />
            <span>{t.approvals}</span>
          </button>
          <button
            type="button"
            className={activePanel === "artifacts" ? "selected" : ""}
            onClick={() => setActivePanel("artifacts")}
            data-testid="panel-artifacts"
            title={t.artifacts}
          >
            <Archive size={15} aria-hidden="true" />
            <span>{t.artifacts}</span>
          </button>
          <button
            type="button"
            className={activePanel === "provider" ? "selected" : ""}
            onClick={() => setActivePanel("provider")}
            data-testid="panel-provider"
            title={t.provider}
          >
            <Radio size={15} aria-hidden="true" />
            <span>{t.provider}</span>
          </button>
        </div>

        {activePanel === "approvals" && (
          <ApprovalsPanel
            approvals={approvals}
            locale={locale}
            disabled={isTaskActionRunning}
            onResolve={resolveApproval}
          />
        )}
        {activePanel === "artifacts" && <ArtifactsPanel locale={locale} artifacts={workspaceData.artifacts} />}
        {activePanel === "provider" && (
          <ProviderPanel
            locale={locale}
            snapshot={workspaceSnapshot}
            error={workspaceError}
            disabled={isTaskActionRunning}
            canPersist={Boolean(window.bossDesktop?.updateModelProvider)}
            onSave={saveProviderConfig}
          />
        )}
      </aside>

      <EventStream events={events} locale={locale} />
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
                title={locale === "zh" ? "批准" : "Approve"}
                disabled={disabled}
              >
                <Check size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-button reject"
                data-testid={`reject-${approval.id}`}
                onClick={() => onResolve(approval, false)}
                title={locale === "zh" ? "拒绝" : "Reject"}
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
  onSave
}: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  error?: string;
  disabled: boolean;
  canPersist: boolean;
  onSave: (provider: ProviderConfigInput) => void;
}) {
  const t = copy[locale];
  const enabledProviders = snapshot?.modelProviders.filter((provider) => provider.enabled).length ?? 0;
  const [selectedProviderId, setSelectedProviderId] = useState(() => snapshot?.modelProviders[0]?.providerId ?? "openai");
  const selectedProvider =
    snapshot?.modelProviders.find((provider) => provider.providerId === selectedProviderId) ?? snapshot?.modelProviders[0];
  const [draft, setDraft] = useState<ProviderConfigInput>(() => providerDraft(selectedProvider));
  const providerSummary = snapshot
    ? locale === "zh"
      ? `${snapshot.modelProviders.length} 个 provider，${enabledProviders} 个已启用`
      : `${snapshot.modelProviders.length} providers, ${enabledProviders} enabled`
    : t.providerSummary;
  const providerDetail = error
    ? error
    : snapshot
      ? locale === "zh"
        ? `Registry: ${snapshot.registryDbPath}`
        : `Registry: ${snapshot.registryDbPath}`
      : t.providerDetail;
  const liveExecutionText = snapshot?.liveProviderExecutionEnabled
    ? "Live provider execution on"
    : "Live provider execution off";
  const selectedReady = Boolean(
    selectedProvider?.enabled &&
      selectedProvider.defaultModel &&
      selectedProvider.credentialEnvName &&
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
          <div className="provider-status-grid">
            <div>
              <span>Execution</span>
              <strong>{liveExecutionText}</strong>
            </div>
            <div>
              <span>Selected</span>
              <strong>{selectedProvider?.displayName ?? selectedProviderId}</strong>
            </div>
          </div>

          <div className="provider-list" aria-label="Provider list">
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
                  <em>{provider.defaultModel ?? "No model"}</em>
                </span>
                <ProviderStatusPill provider={provider} />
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
              <span>Enable this provider</span>
            </label>

            <label className="provider-field">
              <span>Base URL</span>
              <input
                value={draft.baseUrl ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, baseUrl: event.target.value }))}
                data-testid="provider-base-url"
                placeholder="https://api.openai.com/v1"
              />
            </label>

            <label className="provider-field">
              <span>Default model</span>
              <input
                value={draft.defaultModel ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, defaultModel: event.target.value }))}
                data-testid="provider-model"
                placeholder="gpt-4.1"
              />
            </label>

            <label className="provider-field">
              <span>API key environment variable</span>
              <input
                value={draft.apiKeyEnvName ?? ""}
                onChange={(event) => setDraft((current) => ({ ...current, apiKeyEnvName: event.target.value }))}
                data-testid="provider-env-name"
                placeholder="OPENAI_API_KEY"
              />
            </label>

            <div className={selectedReady ? "provider-readiness ready" : "provider-readiness blocked"}>
              <span>Run readiness</span>
              <strong>{selectedReady ? "Ready" : "Needs enabled provider, model, and env var"}</strong>
            </div>

            <button
              type="submit"
              className="provider-save"
              data-testid="save-provider"
              disabled={disabled || !canPersist || !draft.providerId.trim()}
            >
              <Check size={15} aria-hidden="true" />
              <span>Save provider</span>
            </button>
          </form>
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

function ProviderStatusPill({ provider }: { provider: ProviderSetting }) {
  const ready = Boolean(provider.enabled && provider.credentialAvailable && provider.defaultModel);
  const label = ready ? "Ready" : provider.enabled ? "Missing env" : "Off";

  return <span className={ready ? "provider-pill ready" : provider.enabled ? "provider-pill warning" : "provider-pill"}>{label}</span>;
}

function providerDraft(provider: ProviderSetting | undefined): ProviderConfigInput {
  return {
    providerId: provider?.providerId ?? "",
    displayName: provider?.displayName,
    enabled: Boolean(provider?.enabled),
    baseUrl: provider?.baseUrl,
    defaultModel: provider?.defaultModel,
    apiKeyEnvName: provider?.credentialEnvName ?? provider?.apiKeyEnvName
  };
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
