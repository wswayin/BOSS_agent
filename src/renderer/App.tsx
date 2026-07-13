import {
  Activity,
  Check,
  ChevronRight,
  FileText,
  FolderKanban,
  LoaderCircle,
  Power,
  Puzzle,
  Settings2,
  ShieldCheck,
  TerminalSquare,
  UsersRound,
  X
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CommandComposer } from "./components/CommandComposer";
import { DesktopShell, type HomeView } from "./components/DesktopShell";
import { StageSequence } from "./components/StageSequence";
import {
  copy,
  createWorkspaceData,
  type AgentNode,
  type ApprovalItem,
  type Locale,
  type PlanStage,
  type StageState,
  type WorkspaceSnapshot
} from "./data";
import { formLabels, screenLabels } from "./labels";

type ProviderSetting = WorkspaceSnapshot["modelProviders"][number];
const DESKTOP_LOADED_TOOL_NAMES = new Set(["workspace.read", "document.write_markdown", "command.request"]);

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

interface ActionResult {
  ok: boolean;
  error?: string;
}

export function App() {
  const [locale, setLocale] = useState<Locale>("zh");
  const [homeView, setHomeView] = useState<HomeView>("new");
  const [workspaceSnapshot, setWorkspaceSnapshot] = useState<WorkspaceSnapshot>();
  const [workspaceError, setWorkspaceError] = useState<string>();
  const [busyAction, setBusyAction] = useState<string>();
  const [selectedAgentId, setSelectedAgentId] = useState("ceo");
  const [selectedStageId, setSelectedStageId] = useState<string>();
  const [selectedTaskRunId, setSelectedTaskRunId] = useState<string>();
  const initialLoadStarted = useRef(false);
  const desktopConnected = Boolean(window.bossDesktop?.getWorkspaceSnapshot);
  const workspaceData = useMemo(() => createWorkspaceData(locale, workspaceSnapshot), [locale, workspaceSnapshot]);
  const selectedAgent = useMemo(
    () => workspaceData.agents.find((agent) => agent.id === selectedAgentId) ?? workspaceData.agents[0],
    [selectedAgentId, workspaceData.agents]
  );

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [locale]);

  useEffect(() => {
    if (initialLoadStarted.current || !window.bossDesktop?.getWorkspaceSnapshot) {
      return;
    }
    initialLoadStarted.current = true;
    let cancelled = false;
    setBusyAction("snapshot");
    window.bossDesktop
      .getWorkspaceSnapshot()
      .then((snapshot) => {
        if (!cancelled) applyWorkspaceSnapshot(snapshot);
      })
      .catch((error: unknown) => {
        if (!cancelled) setWorkspaceError(errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setBusyAction(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function applyWorkspaceSnapshot(snapshot: WorkspaceSnapshot, requestedTaskRunId?: string) {
    setWorkspaceSnapshot(snapshot);
    setWorkspaceError(undefined);
    const activeRun = snapshot.activeTaskRun;
    setSelectedTaskRunId(requestedTaskRunId ?? activeRun?.id);
    setSelectedStageId(activeRun?.pendingApproval?.stageId ?? activeRun?.stages[0]?.id);
  }

  async function runTask(goal: string): Promise<boolean> {
    if (!window.bossDesktop?.startTaskRun || !goal.trim()) return false;
    setBusyAction("task-run");
    setWorkspaceError(undefined);
    try {
      const snapshot = await window.bossDesktop.startTaskRun({ goal: goal.trim() });
      applyWorkspaceSnapshot(snapshot);
      setHomeView("project");
      return true;
    } catch (error: unknown) {
      setWorkspaceError(errorMessage(error));
      return false;
    } finally {
      setBusyAction(undefined);
    }
  }

  async function openTaskRun(taskRunId: string) {
    setHomeView("project");
    setSelectedTaskRunId(taskRunId);
    if (workspaceSnapshot?.activeTaskRun?.id === taskRunId) return;
    if (!window.bossDesktop?.getTaskRun) {
      setWorkspaceError(locale === "zh" ? "当前桌面运行时尚未提供任务详情读取接口。" : "This desktop runtime does not provide task-run detail loading yet.");
      return;
    }
    setBusyAction("task-detail");
    setWorkspaceError(undefined);
    try {
      const snapshot = await window.bossDesktop.getTaskRun(taskRunId);
      applyWorkspaceSnapshot(snapshot, taskRunId);
    } catch (error: unknown) {
      setWorkspaceError(errorMessage(error));
    } finally {
      setBusyAction(undefined);
    }
  }

  async function resolveApproval(approval: ApprovalItem, approved: boolean): Promise<ActionResult> {
    if (!window.bossDesktop?.resolveTaskApproval || !approval.taskRunId) {
      return { ok: false, error: locale === "zh" ? "桌面审批接口不可用。" : "Desktop approval API is unavailable." };
    }
    setBusyAction("approval");
    try {
      const snapshot = await window.bossDesktop.resolveTaskApproval({
        taskRunId: approval.taskRunId,
        approved,
        reason: approved ? "Approved from desktop UI." : "Rejected from desktop UI."
      });
      applyWorkspaceSnapshot(snapshot, approval.taskRunId);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction(undefined);
    }
  }

  async function saveProvider(provider: ProviderConfigInput): Promise<ActionResult> {
    if (!window.bossDesktop?.updateModelProvider) return unavailable(locale);
    setBusyAction("provider");
    try {
      const snapshot = await window.bossDesktop.updateModelProvider(provider);
      applyWorkspaceSnapshot(snapshot);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction(undefined);
    }
  }

  async function setLiveProviderExecution(enabled: boolean, preferredProviderId?: string): Promise<ActionResult> {
    if (!window.bossDesktop?.setLiveProviderExecution) return unavailable(locale);
    setBusyAction("live-provider");
    try {
      const snapshot = await window.bossDesktop.setLiveProviderExecution({ enabled, preferredProviderId });
      applyWorkspaceSnapshot(snapshot);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction(undefined);
    }
  }

  async function createEmployee(employee: EmployeeCreateInput): Promise<ActionResult> {
    if (!window.bossDesktop?.createEmployee) return unavailable(locale);
    const previousIds = new Set(workspaceSnapshot?.employeeProfiles.map((profile) => profile.id) ?? []);
    setBusyAction("employee-create");
    try {
      const snapshot = await window.bossDesktop.createEmployee(employee);
      const created = snapshot.employeeProfiles.find((profile) => !previousIds.has(profile.id));
      applyWorkspaceSnapshot(snapshot);
      if (created) setSelectedAgentId(created.id.endsWith("_default") ? created.roleTemplateId : created.id);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction(undefined);
    }
  }

  async function saveEmployeeModel(employee: EmployeeModelInput): Promise<ActionResult> {
    if (!window.bossDesktop?.updateEmployeeModel) return unavailable(locale);
    setBusyAction("employee-model");
    try {
      const snapshot = await window.bossDesktop.updateEmployeeModel(employee);
      applyWorkspaceSnapshot(snapshot);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction(undefined);
    }
  }

  async function approveEmployee(employeeId: string, approved: boolean): Promise<ActionResult> {
    if (!window.bossDesktop?.approveEmployee) {
      return { ok: false, error: locale === "zh" ? "当前桌面运行时尚未提供 HR 草稿审批接口。" : "This desktop runtime does not provide HR draft approval yet." };
    }
    setBusyAction("employee-approval");
    try {
      const snapshot = await window.bossDesktop.approveEmployee(employeeId, approved);
      applyWorkspaceSnapshot(snapshot);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction(undefined);
    }
  }

  async function showArtifactInFolder(artifactPath: string): Promise<ActionResult> {
    if (!window.bossDesktop?.showArtifactInFolder) return unavailable(locale);
    try {
      await window.bossDesktop.showArtifactInFolder(artifactPath);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    }
  }

  async function selectProjectRoot(): Promise<ActionResult> {
    if (!window.bossDesktop?.selectProjectRoot) return unavailable(locale);
    setBusyAction("project-root");
    try {
      const snapshot = await window.bossDesktop.selectProjectRoot();
      applyWorkspaceSnapshot(snapshot, selectedTaskRunId);
      return { ok: true };
    } catch (error: unknown) {
      const message = errorMessage(error);
      setWorkspaceError(message);
      return { ok: false, error: message };
    } finally {
      setBusyAction(undefined);
    }
  }

  const busy = Boolean(busyAction);

  return (
    <DesktopShell
      locale={locale}
      activeView={homeView}
      selectedTaskRunId={selectedTaskRunId}
      snapshot={workspaceSnapshot}
      desktopConnected={desktopConnected}
      onChangeLocale={setLocale}
      onChangeView={setHomeView}
      onOpenTaskRun={(taskRunId) => void openTaskRun(taskRunId)}
    >
      {homeView === "new" && (
        <CommandComposer
          locale={locale}
          snapshot={workspaceSnapshot}
          desktopConnected={desktopConnected}
          busy={busy}
          error={workspaceError}
          onRun={runTask}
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
          disabled={busy || !desktopConnected}
          error={workspaceError}
          onSelectAgent={setSelectedAgentId}
          onCreateEmployee={createEmployee}
          onSaveEmployeeModel={saveEmployeeModel}
          onApproveEmployee={approveEmployee}
        />
      )}
      {homeView === "plugins" && (
        <IntegrationWorkspace
          locale={locale}
          snapshot={workspaceSnapshot}
          disabled={busy || !desktopConnected}
          error={workspaceError}
          onSave={saveProvider}
          onSetLiveExecution={setLiveProviderExecution}
        />
      )}
      {homeView === "schedule" && (
        <ActivityWorkspace
          locale={locale}
          snapshot={workspaceSnapshot}
          approvals={workspaceData.approvals}
          artifacts={workspaceData.artifacts}
          disabled={busy || !desktopConnected}
          onOpenTaskRun={(taskRunId) => void openTaskRun(taskRunId)}
          onResolveApproval={resolveApproval}
          onShowArtifact={showArtifactInFolder}
        />
      )}
      {homeView === "project" && (
        <ProjectWorkspace
          locale={locale}
          snapshot={workspaceSnapshot}
          stages={workspaceData.stages}
          selectedStageId={selectedStageId}
          error={workspaceError}
          busy={busyAction === "task-detail"}
          onSelectStage={setSelectedStageId}
        />
      )}
      {homeView === "settings" && (
        <SettingsWorkspace
          locale={locale}
          snapshot={workspaceSnapshot}
          desktopConnected={desktopConnected}
          onChangeLocale={setLocale}
          onOpenView={setHomeView}
          onSelectProjectRoot={selectProjectRoot}
        />
      )}
    </DesktopShell>
  );
}

function Screen({ testId, icon, title, subtitle, children }: { testId: string; icon: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="workspace-screen" data-testid={testId}>
      <header className="screen-intro">
        <span className="screen-icon">{icon}</span>
        <div><h1>{title}</h1><p>{subtitle}</p></div>
      </header>
      {children}
    </section>
  );
}

function SettingsWorkspace({ locale, snapshot, desktopConnected, onChangeLocale, onOpenView, onSelectProjectRoot }: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  desktopConnected: boolean;
  onChangeLocale: (locale: Locale) => void;
  onOpenView: (view: HomeView) => void;
  onSelectProjectRoot: () => Promise<ActionResult>;
}) {
  const labels = screenLabels(locale);
  const runtimeId = snapshot?.liveProviderExecutionStatus?.selectedProviderId;
  const runtimeProvider = snapshot?.modelProviders.find((provider) => provider.providerId === runtimeId);
  return (
    <Screen testId="workspace-settings" icon={<Settings2 size={18} aria-hidden="true" />} title={labels.settingsTitle} subtitle={labels.settingsSubtitle}>
      <div className="settings-page">
        <section className="surface settings-surface" aria-label={labels.general}>
          <div className="surface-heading"><div><span>{labels.general}</span><h2>{labels.dataSource}</h2></div></div>
          <dl className="definition-list">
            <div><dt>{labels.dataSource}</dt><dd>{desktopConnected ? labels.desktopBridge : labels.browserPreview}</dd></div>
            <div><dt>{labels.runtime}</dt><dd>{runtimeProvider?.displayName ?? runtimeId ?? labels.noRuntimeProvider}</dd></div>
            <div><dt>{labels.projectRoot}</dt><dd className="path-value">{snapshot?.projectRoot ?? labels.noProjectRoot}</dd></div>
          </dl>
          {desktopConnected && <button type="button" className="secondary-button project-root-button" onClick={() => void onSelectProjectRoot()}>{labels.selectProjectRoot}</button>}
          <div className="settings-language">
            <span>{labels.language}</span>
            <div className="locale-switch compact" role="group" aria-label={labels.language}>
              <button type="button" data-testid="settings-locale-zh" aria-pressed={locale === "zh"} onClick={() => onChangeLocale("zh")}>中</button>
              <button type="button" data-testid="settings-locale-en" aria-pressed={locale === "en"} onClick={() => onChangeLocale("en")}>EN</button>
            </div>
          </div>
        </section>
        <section className="surface settings-links" aria-label={locale === "zh" ? "配置入口" : "Configuration shortcuts"}>
          <button type="button" onClick={() => onOpenView("employees")}><UsersRound size={17} aria-hidden="true" /><span><strong>{labels.openTeam}</strong><small>{labels.teamSubtitle}</small></span><ChevronRight size={16} aria-hidden="true" /></button>
          <button type="button" onClick={() => onOpenView("plugins")}><Puzzle size={17} aria-hidden="true" /><span><strong>{labels.openIntegrations}</strong><small>{labels.integrationsSubtitle}</small></span><ChevronRight size={16} aria-hidden="true" /></button>
        </section>
      </div>
    </Screen>
  );
}

function PeopleWorkspace({ locale, agents, selectedAgent, selectedAgentId, snapshot, disabled, error, onSelectAgent, onCreateEmployee, onSaveEmployeeModel, onApproveEmployee }: {
  locale: Locale;
  agents: AgentNode[];
  selectedAgent?: AgentNode;
  selectedAgentId: string;
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  error?: string;
  onSelectAgent: (agentId: string) => void;
  onCreateEmployee: (employee: EmployeeCreateInput) => Promise<ActionResult>;
  onSaveEmployeeModel: (employee: EmployeeModelInput) => Promise<ActionResult>;
  onApproveEmployee: (employeeId: string, approved: boolean) => Promise<ActionResult>;
}) {
  const labels = screenLabels(locale);
  return (
    <Screen testId="workspace-people" icon={<UsersRound size={18} aria-hidden="true" />} title={labels.teamTitle} subtitle={labels.teamSubtitle}>
      {error && <p className="inline-message error" role="alert">{error}</p>}
      <div className="team-layout">
        <aside className="surface team-roster" aria-label={labels.teamTitle}>
          {agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              className={agent.id === selectedAgentId ? "agent-button selected" : "agent-button"}
              aria-pressed={agent.id === selectedAgentId}
              onClick={() => onSelectAgent(agent.id)}
            >
              <span className={`agent-status agent-${agent.status}`} aria-hidden="true" />
              <span><strong>{agent.name}</strong><small>{agent.role}</small></span>
              <em>{agentStatusLabel(agent.status, locale)}</em>
            </button>
          ))}
          {agents.length === 0 && <p className="empty-row">{locale === "zh" ? "只读预览不加载模拟员工。" : "Read-only preview does not load simulated employees."}</p>}
        </aside>
        <OrganizationView locale={locale} snapshot={snapshot} disabled={disabled} onApproveEmployee={onApproveEmployee} />
        {selectedAgent ? (
          <EmployeeManagementPanel
            locale={locale}
            selectedAgent={selectedAgent}
            snapshot={snapshot}
            disabled={disabled}
            onCreateEmployee={onCreateEmployee}
            onSaveEmployeeModel={onSaveEmployeeModel}
          />
        ) : <div className="surface empty-workbench"><UsersRound size={22} aria-hidden="true" /><strong>{locale === "zh" ? "没有可配置员工" : "No employee to configure"}</strong></div>}
      </div>
    </Screen>
  );
}

function OrganizationView({ locale, snapshot, disabled, onApproveEmployee }: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  onApproveEmployee: (employeeId: string, approved: boolean) => Promise<ActionResult>;
}) {
  const labels = screenLabels(locale);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string }>();
  const roleById = useMemo(() => new Map(snapshot?.roleTemplates.map((role) => [role.id, role]) ?? []), [snapshot?.roleTemplates]);
  async function decide(employeeId: string, approved: boolean) {
    const result = await onApproveEmployee(employeeId, approved);
    setMessage({
      tone: result.ok ? "success" : "error",
      text: result.ok ? (approved ? labels.draftApproved : labels.draftRejected) : result.error ?? (locale === "zh" ? "操作失败。" : "Action failed.")
    });
  }
  return (
    <section className="surface organization-panel" data-testid="workspace-organization-panel" aria-label={labels.organizationChart}>
      <div className="surface-heading">
        <div><span>{labels.companyStructure}</span><h2>{labels.organizationChart}</h2></div>
        <small>{localizedCompanyStructure(locale, snapshot?.company.structure)}</small>
      </div>
      <article className="boss-authority">
        <ShieldCheck size={18} aria-hidden="true" />
        <div><strong>{labels.userApprovalAuthority}</strong><p>{labels.bossApprovalScope}</p></div>
      </article>
      <div className="employee-table" role="list">
        {snapshot?.employeeProfiles.map((employee) => {
          const role = roleById.get(employee.roleTemplateId);
          const isDraft = employee.status === "draft" && employee.createdBy === "hr";
          return (
            <article className="employee-row" key={employee.id} role="listitem">
              <div><strong>{orgEmployeeDisplayName(locale, employee)}</strong><span>{roleDisplayName(locale, employee.roleTemplateId, role?.displayName ?? employee.roleTemplateId)}</span></div>
              <p>{role?.mission ?? labels.noRoleTemplate}</p>
              <div className="employee-meta"><span className={`state-text employee-${employee.status}`}>{employeeStatusLabel(employee.status, locale)}</span><small>{sourceLabel(employee.createdBy, locale)}</small></div>
              {isDraft && (
                <div className="draft-actions">
                  <span>{labels.draftNeedsReview}</span>
                  <button type="button" disabled={disabled} onClick={() => void decide(employee.id, true)}><Check size={14} aria-hidden="true" />{labels.approveDraft}</button>
                  <button type="button" className="danger" disabled={disabled} onClick={() => void decide(employee.id, false)}><X size={14} aria-hidden="true" />{labels.rejectDraft}</button>
                </div>
              )}
            </article>
          );
        })}
        {!snapshot && <p className="empty-row">{locale === "zh" ? "等待桌面快照。" : "Waiting for desktop snapshot."}</p>}
      </div>
      {message && <p className={`inline-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
    </section>
  );
}

function EmployeeManagementPanel({ locale, selectedAgent, snapshot, disabled, onCreateEmployee, onSaveEmployeeModel }: {
  locale: Locale;
  selectedAgent: AgentNode;
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  onCreateEmployee: (employee: EmployeeCreateInput) => Promise<ActionResult>;
  onSaveEmployeeModel: (employee: EmployeeModelInput) => Promise<ActionResult>;
}) {
  const labels = formLabels(locale);
  const providers = snapshot?.modelProviders ?? [];
  const roleTemplates = useMemo(
    () => snapshot?.roleTemplates.filter((role) => role.id !== snapshot.company.bossRoleId) ?? [],
    [snapshot]
  );
  const selectedEmployee = findEmployeeProfile(snapshot, selectedAgent);
  const defaultProvider = providers.find((provider) => provider.providerId === "openai") ?? providers[0];
  const [modelProviderId, setModelProviderId] = useState(selectedAgent.modelProviderId ?? defaultProvider?.providerId ?? "");
  const [modelName, setModelName] = useState(selectedAgent.modelName ?? defaultProvider?.defaultModel ?? "");
  const [createdBy, setCreatedBy] = useState<"boss" | "hr">("boss");
  const [newEmployeeName, setNewEmployeeName] = useState("");
  const [newEmployeeRoleId, setNewEmployeeRoleId] = useState(roleTemplates[0]?.id ?? "");
  const [newEmployeeProviderId, setNewEmployeeProviderId] = useState(defaultProvider?.providerId ?? "");
  const [newEmployeeModelName, setNewEmployeeModelName] = useState(defaultProvider?.defaultModel ?? "");
  const [expanded, setExpanded] = useState<"model" | "create" | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string }>();

  useEffect(() => {
    setModelProviderId(selectedAgent.modelProviderId ?? defaultProvider?.providerId ?? "");
    setModelName(selectedAgent.modelName ?? defaultProvider?.defaultModel ?? "");
    setMessage(undefined);
  }, [defaultProvider?.defaultModel, defaultProvider?.providerId, selectedAgent.id, selectedAgent.modelName, selectedAgent.modelProviderId]);

  useEffect(() => {
    if (!newEmployeeRoleId && roleTemplates[0]) setNewEmployeeRoleId(roleTemplates[0].id);
  }, [newEmployeeRoleId, roleTemplates]);

  async function submitModel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedEmployee) return;
    const result = await onSaveEmployeeModel({ employeeId: selectedEmployee.id, modelProviderId, modelName: modelName.trim() });
    setMessage({ tone: result.ok ? "success" : "error", text: result.ok ? labels.saved : result.error ?? labels.actionFailed });
  }

  async function submitEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await onCreateEmployee({
      displayName: newEmployeeName.trim(),
      roleTemplateId: newEmployeeRoleId,
      createdBy,
      modelProviderId: newEmployeeProviderId || undefined,
      modelName: newEmployeeModelName.trim() || undefined
    });
    setMessage({ tone: result.ok ? "success" : "error", text: result.ok ? labels.created : result.error ?? labels.actionFailed });
    if (result.ok) setNewEmployeeName("");
  }

  return (
    <section className="surface employee-settings" aria-label={labels.employeeManagement}>
      <div className="surface-heading"><div><span>{labels.employeeManagement}</span><h2>{selectedAgent.name}</h2></div><small>{modelProviderId || labels.noModel} / {modelName || labels.noModel}</small></div>
      <div className="disclosure-row">
        <button type="button" data-testid="employee-settings-model" aria-expanded={expanded === "model"} aria-controls="employee-model-form" onClick={() => setExpanded(expanded === "model" ? null : "model")}><Settings2 size={15} aria-hidden="true" />{labels.employeeModel}<ChevronRight size={14} aria-hidden="true" /></button>
        <button type="button" data-testid="employee-settings-create" aria-expanded={expanded === "create"} aria-controls="employee-create-form" onClick={() => setExpanded(expanded === "create" ? null : "create")}><UsersRound size={15} aria-hidden="true" />{labels.createEmployee}<ChevronRight size={14} aria-hidden="true" /></button>
      </div>
      {expanded === "model" && (
        <form id="employee-model-form" className="stack-form" onSubmit={(event) => void submitModel(event)}>
          <Field label={labels.modelProvider}><select value={modelProviderId} onChange={(event) => setModelProviderId(event.target.value)} data-testid="employee-model-provider" disabled={disabled}>{providers.map((provider) => <option key={provider.providerId} value={provider.providerId}>{provider.displayName}</option>)}</select></Field>
          <Field label={labels.modelName}><input value={modelName} onChange={(event) => setModelName(event.target.value)} data-testid="employee-model-name" disabled={disabled} /></Field>
          <button type="submit" className="primary-button" data-testid="save-employee-model" disabled={disabled || !selectedEmployee || !modelName.trim()}><Check size={15} aria-hidden="true" />{labels.saveModel}</button>
        </form>
      )}
      {expanded === "create" && (
        <form id="employee-create-form" className="stack-form" onSubmit={(event) => void submitEmployee(event)}>
          <div className="route-toggle" role="group" aria-label={labels.creationRoute}>
            <button type="button" data-testid="create-route-boss" aria-pressed={createdBy === "boss"} onClick={() => setCreatedBy("boss")}>{labels.bossRoute}</button>
            <button type="button" data-testid="create-route-hr" aria-pressed={createdBy === "hr"} onClick={() => setCreatedBy("hr")}>{labels.hrRoute}</button>
          </div>
          <Field label={labels.employeeName}><input value={newEmployeeName} onChange={(event) => setNewEmployeeName(event.target.value)} data-testid="new-employee-name" placeholder={labels.employeeNamePlaceholder} disabled={disabled} /></Field>
          <Field label={labels.roleTemplate}><select value={newEmployeeRoleId} onChange={(event) => setNewEmployeeRoleId(event.target.value)} data-testid="new-employee-role" disabled={disabled}>{roleTemplates.map((role) => <option key={role.id} value={role.id}>{roleDisplayName(locale, role.id, role.displayName)}</option>)}</select></Field>
          <Field label={labels.modelProvider}><select value={newEmployeeProviderId} onChange={(event) => { const provider = providers.find((item) => item.providerId === event.target.value); setNewEmployeeProviderId(event.target.value); setNewEmployeeModelName(provider?.defaultModel ?? ""); }} data-testid="new-employee-provider" disabled={disabled}>{providers.map((provider) => <option key={provider.providerId} value={provider.providerId}>{provider.displayName}</option>)}</select></Field>
          <Field label={labels.initialModel}><input value={newEmployeeModelName} onChange={(event) => setNewEmployeeModelName(event.target.value)} data-testid="new-employee-model" disabled={disabled} /></Field>
          <button type="submit" className="primary-button" data-testid="create-employee" disabled={disabled || !newEmployeeName.trim() || !newEmployeeRoleId}><UsersRound size={15} aria-hidden="true" />{createdBy === "boss" ? labels.createActiveEmployee : labels.createHrDraft}</button>
        </form>
      )}
      {message && <p className={`inline-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="form-field"><span>{label}</span>{children}</label>;
}

function IntegrationWorkspace({ locale, snapshot, disabled, error, onSave, onSetLiveExecution }: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  error?: string;
  onSave: (provider: ProviderConfigInput) => Promise<ActionResult>;
  onSetLiveExecution: (enabled: boolean, preferredProviderId?: string) => Promise<ActionResult>;
}) {
  const labels = screenLabels(locale);
  return (
    <Screen testId="workspace-plugins" icon={<Puzzle size={18} aria-hidden="true" />} title={labels.integrationsTitle} subtitle={labels.integrationsSubtitle}>
      {error && <p className="inline-message error" role="alert">{error}</p>}
      <div className="integrations-layout">
        <IntegrationRegistry locale={locale} snapshot={snapshot} />
        <ProviderPanel locale={locale} snapshot={snapshot} disabled={disabled} onSave={onSave} onSetLiveExecution={onSetLiveExecution} />
      </div>
    </Screen>
  );
}

function IntegrationRegistry({ locale, snapshot }: { locale: Locale; snapshot?: WorkspaceSnapshot }) {
  const capabilities = useMemo(() => {
    const tools = new Set<string>();
    const skills = new Set<string>();
    const mcpServers = new Set<string>();
    const plugins = new Set<string>();
    for (const role of snapshot?.roleTemplates ?? []) {
      role.defaultCapabilities.tools.forEach((item) => tools.add(item));
      role.defaultCapabilities.skills.forEach((item) => skills.add(item));
      role.defaultCapabilities.mcpServers.forEach((item) => mcpServers.add(item));
      role.defaultCapabilities.plugins.forEach((item) => plugins.add(item));
    }
    const declaredOnlyTools = [...tools].filter((tool) => !DESKTOP_LOADED_TOOL_NAMES.has(tool)).length;
    return { declaredOnlyTools, loadedTools: snapshot ? DESKTOP_LOADED_TOOL_NAMES.size : 0, skills: skills.size, mcpServers: mcpServers.size, plugins: plugins.size };
  }, [snapshot?.roleTemplates]);
  const zh = locale === "zh";
  return (
    <section className="surface integration-registry">
      <div className="surface-heading"><div><span>{zh ? "能力注册表" : "Capability registry"}</span><h2>{zh ? "加载状态" : "Load status"}</h2></div></div>
      <div className="capability-list">
        <CapabilityRow label={zh ? "模型服务" : "Model providers"} count={snapshot?.modelProviders.length ?? 0} status={zh ? "已实现" : "Implemented"} ready />
        <CapabilityRow
          label="Tools"
          count={capabilities.loadedTools}
          status={!snapshot ? (zh ? "等待桌面快照" : "Waiting for desktop snapshot") : zh ? `运行时已加载；另有 ${capabilities.declaredOnlyTools} 个仅声明` : `Loaded by runtime; ${capabilities.declaredOnlyTools} more declared only`}
          ready={Boolean(snapshot)}
        />
        <CapabilityRow label="Skills" count={capabilities.skills} status={zh ? "仅声明，尚无加载器" : "Declared only; no loader implemented"} />
        <CapabilityRow label="MCP servers" count={capabilities.mcpServers} status={zh ? "仅声明，尚无连接生命周期" : "Declared only; no connection lifecycle"} />
        <CapabilityRow label="Plugins" count={capabilities.plugins} status={zh ? "仅声明，尚无安装生命周期" : "Declared only; no install lifecycle"} />
      </div>
    </section>
  );
}

function CapabilityRow({ label, count, status, ready = false }: { label: string; count: number; status: string; ready?: boolean }) {
  return <div className="capability-row"><span><strong>{label}</strong><small>{status}</small></span><em className={ready ? "ready" : "registered"}>{count}</em></div>;
}

function ProviderPanel({ locale, snapshot, disabled, onSave, onSetLiveExecution }: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  disabled: boolean;
  onSave: (provider: ProviderConfigInput) => Promise<ActionResult>;
  onSetLiveExecution: (enabled: boolean, preferredProviderId?: string) => Promise<ActionResult>;
}) {
  const labels = formLabels(locale);
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const [expanded, setExpanded] = useState<"runtime" | "settings" | null>(null);
  const editingProvider = snapshot?.modelProviders.find((provider) => provider.providerId === selectedProviderId) ?? snapshot?.modelProviders[0];
  const [draft, setDraft] = useState<ProviderConfigInput>(() => providerDraft(editingProvider));
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string }>();
  const liveStatus = snapshot?.liveProviderExecutionStatus;
  const runtimeProvider = snapshot?.modelProviders.find((provider) => provider.providerId === liveStatus?.selectedProviderId);
  const savedReady = providerReady(editingProvider);
  const liveToggleDisabled = disabled || !liveStatus || (liveStatus.enabled ? liveStatus.source === "environment" : !liveStatus.selectedProviderReady);

  useEffect(() => {
    if (!selectedProviderId && snapshot?.modelProviders[0]) setSelectedProviderId(snapshot.modelProviders[0].providerId);
  }, [selectedProviderId, snapshot?.modelProviders]);
  useEffect(() => {
    setDraft(providerDraft(editingProvider));
    setMessage(undefined);
  }, [editingProvider?.providerId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await onSave({ ...draft, providerId: draft.providerId.trim(), displayName: draft.displayName?.trim(), baseUrl: draft.baseUrl?.trim(), defaultModel: draft.defaultModel?.trim(), apiKeyEnvName: draft.apiKeyEnvName?.trim() });
    setMessage({ tone: result.ok ? "success" : "error", text: result.ok ? labels.saved : result.error ?? labels.actionFailed });
  }
  async function toggleLive() {
    const result = await onSetLiveExecution(!liveStatus?.enabled, liveStatus?.selectedProviderId);
    setMessage({ tone: result.ok ? "success" : "error", text: result.ok ? labels.saved : result.error ?? labels.actionFailed });
  }
  async function selectRuntimeProvider(providerId: string) {
    const result = await onSetLiveExecution(Boolean(liveStatus?.enabled), providerId);
    setMessage({ tone: result.ok ? "success" : "error", text: result.ok ? labels.saved : result.error ?? labels.actionFailed });
  }

  return (
    <section className="surface provider-panel">
      <div className="surface-heading"><div><span>{locale === "zh" ? "已实现集成" : "Implemented integration"}</span><h2>{labels.providerList}</h2></div><TerminalSquare size={18} aria-hidden="true" /></div>
      <div className="provider-context-grid">
        <div><span>{labels.runtimeSelected}</span><strong>{runtimeProvider?.displayName ?? liveStatus?.selectedProviderId ?? labels.waitingForSnapshot}</strong><small>{liveStatus ? liveExecutionLabel(liveStatus.source, locale) : labels.waitingForSnapshot}</small></div>
        <div><span>{labels.editing}</span><strong>{editingProvider?.displayName ?? labels.waitingForSnapshot}</strong><small>{editingProvider?.defaultModel ?? labels.noModel}</small></div>
      </div>
      {snapshot ? (
        <>
          <div className="disclosure-row">
            <button type="button" data-testid="provider-settings-runtime" aria-expanded={expanded === "runtime"} aria-controls="provider-runtime-panel" onClick={() => setExpanded(expanded === "runtime" ? null : "runtime")}><Power size={15} aria-hidden="true" />{labels.liveExecution}<ChevronRight size={14} aria-hidden="true" /></button>
            <button type="button" data-testid="provider-settings-config" aria-expanded={expanded === "settings"} aria-controls="provider-config-panel" onClick={() => setExpanded(expanded === "settings" ? null : "settings")}><Settings2 size={15} aria-hidden="true" />{labels.providerList}<ChevronRight size={14} aria-hidden="true" /></button>
          </div>
          {expanded === "runtime" && (
            <div id="provider-runtime-panel" className="provider-runtime-card">
              <div><span>{labels.runtimeSelected}</span><strong>{runtimeProvider?.displayName ?? liveStatus?.selectedProviderId ?? labels.providerNotReady}</strong><p>{liveStatus?.blockingReason ?? liveExecutionLabel(liveStatus?.source ?? "off", locale)}</p></div>
              <label className="runtime-provider-select"><span>{labels.runtimeProvider}</span><select value={liveStatus?.selectedProviderId ?? ""} disabled={disabled || liveStatus?.source === "environment"} onChange={(event) => void selectRuntimeProvider(event.target.value)}>{snapshot.modelProviders.map((provider) => <option key={provider.providerId} value={provider.providerId} disabled={!providerReady(provider)}>{provider.displayName}{providerReady(provider) ? "" : ` · ${labels.providerNotReady}`}</option>)}</select></label>
              <button type="button" className="secondary-button" data-testid="toggle-live-execution" disabled={liveToggleDisabled} onClick={() => void toggleLive()}><Power size={15} aria-hidden="true" />{liveToggleTitle(liveStatus, locale)}</button>
            </div>
          )}
          {expanded === "settings" && (
            <div id="provider-config-panel" className="provider-config-layout">
              <div className="provider-options" role="listbox" aria-label={labels.providerList}>
                {snapshot.modelProviders.map((provider) => (
                  <button key={provider.providerId} type="button" role="option" aria-selected={provider.providerId === editingProvider?.providerId} className={provider.providerId === editingProvider?.providerId ? "provider-option selected" : "provider-option"} data-testid={`provider-option-${provider.providerId}`} onClick={() => setSelectedProviderId(provider.providerId)}><span><strong>{provider.displayName}</strong><small>{provider.defaultModel ?? labels.noModel}</small></span><ProviderStatusPill provider={provider} locale={locale} /></button>
                ))}
              </div>
              <form className="stack-form" onSubmit={(event) => void submit(event)}>
                <label className="check-field"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.checked }))} data-testid="provider-enabled" /><span>{labels.enableProvider}</span></label>
                <Field label={labels.baseUrl}><input value={draft.baseUrl ?? ""} onChange={(event) => setDraft((current) => ({ ...current, baseUrl: event.target.value }))} data-testid="provider-base-url" placeholder="https://api.openai.com/v1" /></Field>
                <Field label={labels.defaultModel}><input value={draft.defaultModel ?? ""} onChange={(event) => setDraft((current) => ({ ...current, defaultModel: event.target.value }))} data-testid="provider-model" /></Field>
                <Field label={labels.apiKeyEnv}><input value={draft.apiKeyEnvName ?? ""} onChange={(event) => setDraft((current) => ({ ...current, apiKeyEnvName: event.target.value }))} data-testid="provider-env-name" /></Field>
                <div className={savedReady ? "readiness ready" : "readiness blocked"}><span>{labels.runReadiness}</span><strong>{savedReady ? labels.ready : labels.needsProviderModelCredential}</strong></div>
                <button type="submit" className="primary-button" data-testid="save-provider" disabled={disabled || !draft.providerId.trim()}><Check size={15} aria-hidden="true" />{labels.saveProvider}</button>
              </form>
            </div>
          )}
        </>
      ) : <p className="empty-row">{locale === "zh" ? "只读预览不提供模拟模型配置。" : "Read-only preview does not provide simulated provider settings."}</p>}
      {message && <p className={`inline-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
    </section>
  );
}

function ProviderStatusPill({ provider, locale }: { provider: ProviderSetting; locale: Locale }) {
  const labels = formLabels(locale);
  const ready = providerReady(provider);
  const label = ready ? labels.providerReady : provider.enabled ? labels.providerMissingCredential : labels.providerOff;
  return <em className={ready ? "provider-pill ready" : provider.enabled ? "provider-pill warning" : "provider-pill"}>{label}</em>;
}

function ActivityWorkspace({ locale, snapshot, approvals, artifacts, disabled, onOpenTaskRun, onResolveApproval, onShowArtifact }: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  approvals: ApprovalItem[];
  artifacts: ReturnType<typeof createWorkspaceData>["artifacts"];
  disabled: boolean;
  onOpenTaskRun: (taskRunId: string) => void;
  onResolveApproval: (approval: ApprovalItem, approved: boolean) => Promise<ActionResult>;
  onShowArtifact: (path: string) => Promise<ActionResult>;
}) {
  const labels = screenLabels(locale);
  return (
    <Screen testId="workspace-schedule" icon={<Activity size={18} aria-hidden="true" />} title={labels.activityTitle} subtitle={labels.activitySubtitle}>
      <div className="activity-layout">
        <TaskHistoryView locale={locale} snapshot={snapshot} onOpenTaskRun={onOpenTaskRun} />
        <aside className="activity-side">
          <ApprovalsPanel approvals={approvals} locale={locale} disabled={disabled} onResolve={onResolveApproval} />
          <DeliveryView locale={locale} snapshot={snapshot} artifacts={artifacts} onShowArtifact={onShowArtifact} />
        </aside>
      </div>
    </Screen>
  );
}

function TaskHistoryView({ locale, snapshot, onOpenTaskRun }: { locale: Locale; snapshot?: WorkspaceSnapshot; onOpenTaskRun: (taskRunId: string) => void }) {
  const labels = screenLabels(locale);
  const events = snapshot?.activeTaskRun?.events.slice(-8).reverse() ?? [];
  return (
    <section className="surface task-history" data-testid="workspace-history-panel">
      <div className="surface-heading"><div><span>{snapshot ? labels.dataSource : labels.browserPreview}</span><h2>{labels.taskHistory}</h2></div><small>{snapshot?.taskRuns.length ?? 0} {labels.taskRuns}</small></div>
      <div className="task-run-list">
        {snapshot?.taskRuns.map((run) => (
          <button key={run.id} type="button" className="task-run-row" onClick={() => onOpenTaskRun(run.id)}>
            <span><strong>{run.title}</strong><small>{run.id}</small></span>
            <em className={`state-text state-${taskRunStatus(run.status)}`}>{taskRunStatusLabel(run.status, locale)}</em>
            <dl><div><dt>{labels.events}</dt><dd>{run.eventCount}</dd></div><div><dt>{labels.artifacts}</dt><dd>{run.artifactCount}</dd></div><div><dt>{labels.updated}</dt><dd>{formatTime(run.updatedAt, locale)}</dd></div></dl>
            <span className="open-run">{labels.openRun}<ChevronRight size={14} aria-hidden="true" /></span>
          </button>
        ))}
        {!snapshot?.taskRuns.length && <p className="empty-row">{labels.noTaskRuns}</p>}
      </div>
      <div className="event-section">
        <div className="subheading"><h3>{labels.activityTimeline}</h3><small>{snapshot?.activeTaskRun?.title}</small></div>
        {events.map((event, index) => <div className="event-row" key={`${event.type}-${event.timestamp}-${index}`}><time>{formatTime(event.timestamp, locale)}</time><strong>{event.type}</strong><p>{taskEventSummary(event)}</p></div>)}
        {events.length === 0 && <p className="empty-row">{labels.noTimelineEvents}</p>}
      </div>
      <div className="approval-review"><span>{labels.approvalReview}</span>{snapshot?.activeTaskRun?.pendingApproval ? <><strong>{snapshot.activeTaskRun.pendingApproval.toolCall.toolName === "command.request" ? (locale === "zh" ? "命令提案记录（不会执行）" : "Command proposal record (not executed)") : snapshot.activeTaskRun.pendingApproval.toolCall.toolName}</strong><code>{approvalRequestSummary(snapshot.activeTaskRun.pendingApproval)}</code></> : <strong>{labels.noPendingApprovals}</strong>}</div>
    </section>
  );
}

function ApprovalsPanel({ approvals, locale, disabled, onResolve }: { approvals: ApprovalItem[]; locale: Locale; disabled: boolean; onResolve: (approval: ApprovalItem, approved: boolean) => Promise<ActionResult> }) {
  const t = copy[locale];
  const labels = formLabels(locale);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string }>();
  async function decide(approval: ApprovalItem, approved: boolean) {
    const result = await onResolve(approval, approved);
    setMessage({
      tone: result.ok ? "success" : "error",
      text: result.ok ? (approved ? labels.approvalApproved : labels.approvalRejected) : result.error ?? labels.actionFailed
    });
  }
  return (
    <section className="surface approvals-panel">
      <div className="surface-heading"><div><span>{approvals.length} {t.pending}</span><h2>{t.approvals}</h2></div><ShieldCheck size={18} aria-hidden="true" /></div>
      {approvals.map((approval) => (
        <article className="approval-row" key={approval.id}>
          <div><span className={`risk risk-${approval.risk}`}>{t.risk[approval.risk]}</span><strong>{approval.title}</strong><small>{approval.owner}</small></div>
          <code>{approval.request}</code>
          {approval.reason && <p className="approval-reason">{approval.reason}</p>}
          {approval.recordOnly && <p className="approval-record-only">{locale === "zh" ? "批准后只记录提案，不会执行主机 Shell 命令。" : "Approval records the proposal only; it does not execute a host shell command."}</p>}
          <div><button type="button" disabled={disabled} aria-label={`${labels.approve}: ${approval.title}`} onClick={() => void decide(approval, true)}><Check size={15} aria-hidden="true" />{labels.approve}</button><button type="button" className="danger" disabled={disabled} aria-label={`${labels.reject}: ${approval.title}`} onClick={() => void decide(approval, false)}><X size={15} aria-hidden="true" />{labels.reject}</button></div>
        </article>
      ))}
      {approvals.length === 0 && <p className="empty-row">{t.noPendingApprovals}</p>}
      {message && <p className={`inline-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
    </section>
  );
}

function DeliveryView({ locale, snapshot, artifacts, onShowArtifact }: { locale: Locale; snapshot?: WorkspaceSnapshot; artifacts: ReturnType<typeof createWorkspaceData>["artifacts"]; onShowArtifact: (path: string) => Promise<ActionResult> }) {
  const labels = screenLabels(locale);
  const workItems = snapshot?.activeTaskRun?.stages.flatMap((stage) => stage.workItems) ?? [];
  const completed = workItems.filter((item) => item.status === "completed").length;
  const failed = workItems.filter((item) => item.status === "failed").length;
  return (
    <section className="surface delivery-panel" data-testid="workspace-delivery-panel">
      <div className="surface-heading"><div><span>{labels.deliverySummary}</span><h2>{labels.artifactDelivery}</h2></div><FileText size={18} aria-hidden="true" /></div>
      <dl className="delivery-counts"><div><dt>{labels.completed}</dt><dd>{completed}</dd></div><div><dt>{labels.pending}</dt><dd>{Math.max(workItems.length - completed - failed, 0)}</dd></div><div><dt>{labels.failed}</dt><dd>{failed}</dd></div></dl>
      <div className="artifact-list">{artifacts.map((artifact) => <article key={artifact.id}><FileText size={15} aria-hidden="true" /><span><strong>{artifact.title}</strong><small>{artifact.path ?? artifact.owner}</small>{artifact.hash && <code>{artifact.hash.slice(0, 16)}…</code>}</span>{artifact.path && <button type="button" className="artifact-open" onClick={() => void onShowArtifact(artifact.path!)}>{locale === "zh" ? "在文件夹中显示" : "Show in folder"}</button>}</article>)}{artifacts.length === 0 && <p className="empty-row">{labels.noArtifacts}</p>}</div>
    </section>
  );
}

function ProjectWorkspace({ locale, snapshot, stages, selectedStageId, error, busy, onSelectStage }: {
  locale: Locale;
  snapshot?: WorkspaceSnapshot;
  stages: PlanStage[];
  selectedStageId?: string;
  error?: string;
  busy: boolean;
  onSelectStage: (stageId: string) => void;
}) {
  const labels = screenLabels(locale);
  return (
    <Screen testId="workspace-project" icon={<FolderKanban size={18} aria-hidden="true" />} title={labels.projectTitle} subtitle={labels.projectSubtitle}>
      {busy && <p className="inline-message" role="status"><LoaderCircle className="spin" size={15} aria-hidden="true" />{locale === "zh" ? "正在读取任务详情…" : "Loading task details…"}</p>}
      {error && <p className="inline-message error" role="alert">{error}</p>}
      <section className="surface project-summary">
        <div><span>{locale === "zh" ? "当前任务" : "Current task"}</span><h2>{snapshot?.activeTaskRun?.title ?? (locale === "zh" ? "未选择任务" : "No task selected")}</h2><p>{snapshot?.activeTaskRun?.goal}</p>{snapshot?.activeTaskRun?.status === "completed" && <p className="completion-note">{locale === "zh" ? "运行已结束；请根据验收标准复核实际输出与交付物。" : "The run has ended; review actual outputs and artifacts against the acceptance criteria."}</p>}</div>
        {snapshot?.activeTaskRun && <strong className={`state-text state-${taskRunStatus(snapshot.activeTaskRun.status)}`}>{taskRunStatusLabel(snapshot.activeTaskRun.status, locale)}</strong>}
      </section>
      <StageSequence locale={locale} stages={stages} selectedStageId={selectedStageId} onSelectStage={onSelectStage} />
    </Screen>
  );
}

function providerDraft(provider: ProviderSetting | undefined): ProviderConfigInput {
  return { providerId: provider?.providerId ?? "", displayName: provider?.displayName, enabled: Boolean(provider?.enabled), baseUrl: provider?.baseUrl, defaultModel: provider?.defaultModel, apiKeyEnvName: provider?.credentialSource === "env" ? provider.credentialName : provider?.apiKeyEnvName };
}

function providerReady(provider: ProviderSetting | undefined): boolean {
  return Boolean(provider?.enabled && provider.defaultModel && provider.credentialName && provider.credentialAvailable);
}

function liveExecutionLabel(source: "environment" | "session" | "off", locale: Locale): string {
  const labels = formLabels(locale);
  return source === "environment" ? labels.onByEnvironment : source === "session" ? labels.onForSession : labels.off;
}

function liveToggleTitle(status: WorkspaceSnapshot["liveProviderExecutionStatus"] | undefined, locale: Locale): string {
  const labels = formLabels(locale);
  if (!status) return labels.waitingForSnapshot;
  if (status.source === "environment") return labels.controlledByEnvironment;
  if (status.enabled) return labels.disableSessionLive;
  return status.selectedProviderReady ? labels.enableSessionLive : labels.providerNotReady;
}

function findEmployeeProfile(snapshot: WorkspaceSnapshot | undefined, selectedAgent: AgentNode) {
  return snapshot?.employeeProfiles.find((employee) => employee.id === selectedAgent.id || employee.id === `${selectedAgent.id}_default`);
}

function roleDisplayName(locale: Locale, roleId: string, fallback: string): string {
  const zhNames: Record<string, string> = { ceo: "CEO", product_manager: "产品经理", developer: "开发", qa_delivery: "QA & 交付", hr: "HR" };
  return locale === "zh" ? zhNames[roleId] ?? fallback : fallback.replace(/\s+Agent$/i, "");
}

function orgEmployeeDisplayName(locale: Locale, employee: WorkspaceSnapshot["employeeProfiles"][number]): string {
  return locale === "zh" && (employee.createdBy === "system" || employee.id.endsWith("_default")) ? roleDisplayName(locale, employee.roleTemplateId, employee.displayName) : locale === "en" ? employee.displayName.replace(/\s+Agent$/i, "") : employee.displayName;
}

function localizedCompanyStructure(locale: Locale, fallback?: string): string {
  return locale === "zh" ? "Boss -> CEO -> 产品经理 / 开发 / QA & 交付 / HR" : fallback ?? "Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR";
}

function employeeStatusLabel(status: WorkspaceSnapshot["employeeProfiles"][number]["status"], locale: Locale): string {
  if (locale === "zh") return status === "active" ? "已激活" : status === "draft" ? "草稿" : "已禁用";
  return status === "active" ? "Active" : status === "draft" ? "Draft" : "Disabled";
}

function agentStatusLabel(status: AgentNode["status"], locale: Locale): string {
  if (locale === "zh") return status === "active" ? "已激活" : status === "waiting" ? "草稿" : status === "approval" ? "审批" : "禁用";
  return status === "active" ? "Active" : status === "waiting" ? "Draft" : status === "approval" ? "Approval" : "Disabled";
}

function sourceLabel(source: WorkspaceSnapshot["employeeProfiles"][number]["createdBy"], locale: Locale): string {
  if (source === "system") return locale === "zh" ? "系统" : "System";
  return source === "boss" ? "Boss" : "HR";
}

function taskRunStatus(status?: string): StageState {
  if (status === "completed") return "completed";
  if (status === "running" || status === "created") return "running";
  if (status === "awaiting_approval") return "awaiting_approval";
  if (status === "failed" || status === "cancelled") return "failed";
  return "queued";
}

function taskRunStatusLabel(status: string | undefined, locale: Locale): string {
  return copy[locale].status[taskRunStatus(status)];
}

function taskEventSummary(event: NonNullable<WorkspaceSnapshot["activeTaskRun"]>["events"][number]): string {
  if (typeof event.message === "string") return event.message;
  if (event.type === "ceo.plan_created") return `CEO planned ${typeof event.stageCount === "number" ? event.stageCount : 0} stage(s) and ${typeof event.workItemCount === "number" ? event.workItemCount : 0} work item(s).`;
  return [typeof event.stageId === "string" ? event.stageId : undefined, typeof event.workItemId === "string" ? event.workItemId : undefined].filter(Boolean).join(" / ") || event.type;
}

function approvalRequestSummary(pendingApproval: NonNullable<NonNullable<WorkspaceSnapshot["activeTaskRun"]>["pendingApproval"]>): string {
  const command = pendingApproval.toolCall.arguments.command;
  return typeof command === "string" && command.trim() ? command : pendingApproval.toolCall.reason ?? pendingApproval.toolCall.toolName;
}

function formatTime(timestamp: string | undefined, locale: Locale): string {
  if (!timestamp) return "-";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return date.toLocaleString(locale === "zh" ? "zh-CN" : "en-US", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function unavailable(locale: Locale): ActionResult {
  return { ok: false, error: locale === "zh" ? "当前为只读预览，桌面写入接口不可用。" : "This is a read-only preview; desktop write APIs are unavailable." };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
