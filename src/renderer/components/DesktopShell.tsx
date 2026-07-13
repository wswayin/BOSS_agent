import {
  Activity,
  FolderKanban,
  Network,
  Plus,
  Puzzle,
  Search,
  Settings2,
  UsersRound,
  X
} from "lucide-react";
import { memo, useMemo, useState, type ReactNode } from "react";
import type { Locale, WorkspaceSnapshot } from "../data";
import { shellLabels } from "../labels";

export type HomeView = "new" | "employees" | "plugins" | "schedule" | "project" | "settings";

interface DesktopShellProps {
  locale: Locale;
  activeView: HomeView;
  selectedTaskRunId?: string;
  snapshot?: WorkspaceSnapshot;
  desktopConnected: boolean;
  onChangeLocale: (locale: Locale) => void;
  onChangeView: (view: HomeView) => void;
  onOpenTaskRun: (taskRunId: string) => void;
  children: ReactNode;
}

export const DesktopShell = memo(function DesktopShell({
  locale,
  activeView,
  selectedTaskRunId,
  snapshot,
  desktopConnected,
  onChangeLocale,
  onChangeView,
  onOpenTaskRun,
  children
}: DesktopShellProps) {
  const labels = shellLabels(locale);
  const [searchQuery, setSearchQuery] = useState("");
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase(locale === "zh" ? "zh-CN" : "en-US");
  const taskRuns = useMemo(() => {
    const runs = snapshot?.taskRuns ?? [];
    if (!normalizedQuery) {
      return runs.slice(0, 12);
    }
    return runs.filter((run) => `${run.title} ${run.id}`.toLocaleLowerCase().includes(normalizedQuery)).slice(0, 30);
  }, [normalizedQuery, snapshot?.taskRuns]);
  const navItems: Array<{ id: HomeView; label: string; icon: ReactNode; testId: string }> = [
    { id: "new", label: labels.newTask, icon: <Plus size={16} aria-hidden="true" />, testId: "home-nav-new" },
    { id: "employees", label: labels.team, icon: <UsersRound size={16} aria-hidden="true" />, testId: "home-nav-employees" },
    { id: "plugins", label: labels.integrations, icon: <Puzzle size={16} aria-hidden="true" />, testId: "panel-provider" },
    { id: "schedule", label: labels.activity, icon: <Activity size={16} aria-hidden="true" />, testId: "home-nav-schedule" }
  ];

  return (
    <div className="app-shell">
      <aside className="app-sidebar" aria-label={labels.workspace}>
        <div className="brand-row">
          <span className="brand-mark"><Network size={17} aria-hidden="true" /></span>
          <span className="brand-copy">
            <strong>BOSS Agent</strong>
            <small>{desktopConnected ? labels.localDesktop : labels.readOnlyPreview}</small>
          </span>
          <span className={desktopConnected ? "connection-dot connected" : "connection-dot preview"} aria-hidden="true" />
        </div>

        <div className="locale-switch" role="group" aria-label={locale === "zh" ? "语言" : "Language"}>
          <button type="button" data-testid="locale-zh" aria-pressed={locale === "zh"} onClick={() => onChangeLocale("zh")}>中</button>
          <button type="button" data-testid="locale-en" aria-pressed={locale === "en"} onClick={() => onChangeLocale("en")}>EN</button>
        </div>

        <nav className="primary-nav" aria-label={labels.workspace}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeView === item.id ? "nav-row selected" : "nav-row"}
              data-testid={item.testId}
              aria-current={activeView === item.id ? "page" : undefined}
              onClick={() => onChangeView(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="history-search">
          <label htmlFor="task-history-search">{labels.search}</label>
          <div className="search-field">
            <Search size={15} aria-hidden="true" />
            <input
              id="task-history-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={labels.search}
            />
            {searchQuery && (
              <button type="button" aria-label={labels.clearSearch} onClick={() => setSearchQuery("")}>
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <section className="history-section" aria-label={labels.history}>
          <div className="section-heading">
            <span>{labels.history}</span>
            <small>{snapshot?.taskRuns.length ?? 0}</small>
          </div>
          {taskRuns.length > 0 ? (
            <div className="history-list">
              <div className="project-label">
                <FolderKanban size={14} aria-hidden="true" />
                <strong>{labels.project}</strong>
                <small>{labels.pinned}</small>
              </div>
              {taskRuns.map((taskRun) => (
                <button
                  key={taskRun.id}
                  type="button"
                  className={selectedTaskRunId === taskRun.id ? "conversation-row selected" : "conversation-row"}
                  data-testid={`conversation-${safeId(taskRun.id)}`}
                  aria-current={selectedTaskRunId === taskRun.id ? "true" : undefined}
                  onClick={() => onOpenTaskRun(taskRun.id)}
                >
                  <span>{taskRun.title}</span>
                  <time>{formatTime(taskRun.updatedAt, locale)}</time>
                </button>
              ))}
            </div>
          ) : (
            <p className="empty-sidebar-copy">{normalizedQuery ? labels.noSearchResults : labels.noHistory}</p>
          )}
        </section>

        <button
          type="button"
          className={activeView === "settings" ? "settings-row selected" : "settings-row"}
          data-testid="home-settings"
          aria-current={activeView === "settings" ? "page" : undefined}
          onClick={() => onChangeView("settings")}
        >
          <Settings2 size={16} aria-hidden="true" />
          <span>{labels.settings}</span>
        </button>
      </aside>
      <main className="app-main" aria-label={labels.workspace}>{children}</main>
    </div>
  );
});

function safeId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

function formatTime(timestamp: string, locale: Locale): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return timestamp;
  }
  return date.toLocaleString(locale === "zh" ? "zh-CN" : "en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}
