import { AlertTriangle, Check, ChevronRight, Circle, LoaderCircle, X } from "lucide-react";
import type { KeyboardEvent } from "react";
import { copy, type Locale, type PlanStage, type StageState } from "../data";

interface StageSequenceProps {
  locale: Locale;
  stages: PlanStage[];
  selectedStageId?: string;
  onSelectStage: (stageId: string) => void;
}

export function StageSequence({ locale, stages, selectedStageId, onSelectStage }: StageSequenceProps) {
  const labels = sequenceLabels(locale);
  const selectedStage = stages.find((stage) => stage.id === selectedStageId) ?? stages[0];

  if (!selectedStage) {
    return (
      <div className="empty-workbench">
        <Circle size={22} aria-hidden="true" />
        <strong>{labels.noRun}</strong>
        <p>{labels.noRunDetail}</p>
      </div>
    );
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") {
      return;
    }
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const next = stages[(index + delta + stages.length) % stages.length];
    onSelectStage(next.id);
    document.getElementById(`stage-tab-${next.id}`)?.focus();
  }

  return (
    <div className="stage-workbench">
      <div className="stage-sequence" role="tablist" aria-label={labels.sequence}>
        {stages.map((stage, index) => (
          <div className="stage-step-wrap" key={stage.id}>
            <button
              id={`stage-tab-${stage.id}`}
              type="button"
              role="tab"
              aria-selected={stage.id === selectedStage.id}
              aria-controls={`stage-panel-${stage.id}`}
              tabIndex={stage.id === selectedStage.id ? 0 : -1}
              className={stage.id === selectedStage.id ? "stage-step selected" : "stage-step"}
              onClick={() => onSelectStage(stage.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <StageIcon state={stage.state} />
              <span><small>{labels.stage} {index + 1}</small><strong>{stage.title}</strong></span>
              <em className={`state-text state-${stage.state}`}>{copy[locale].status[stage.state]}</em>
            </button>
            {index < stages.length - 1 && <ChevronRight className="stage-arrow" size={16} aria-hidden="true" />}
          </div>
        ))}
      </div>

      <section
        id={`stage-panel-${selectedStage.id}`}
        role="tabpanel"
        aria-labelledby={`stage-tab-${selectedStage.id}`}
        className="stage-panel"
      >
        <header className="stage-panel-header">
          <div>
            <span>{labels.selectedStage}</span>
            <h2>{selectedStage.title}</h2>
          </div>
          <p>{selectedStage.goal}</p>
        </header>
        <div className="work-item-list">
          {selectedStage.items.map((item, index) => (
            <article className="work-item-row" key={item.id}>
              <div className="work-index">{index + 1}</div>
              <div className="work-main">
                <div className="work-title-row">
                  <div>
                    <h3>{item.title}</h3>
                    <span>{item.owner}</span>
                  </div>
                  <strong className={`state-text state-${item.status}`}>{copy[locale].status[item.status]}</strong>
                </div>
                <div className="work-detail-grid">
                  <section>
                    <h4>{labels.acceptance}</h4>
                    {item.acceptance.length > 0 ? (
                      <ul>{item.acceptance.map((criterion) => <li key={criterion}>{criterion}</li>)}</ul>
                    ) : <p>{labels.noAcceptance}</p>}
                  </section>
                  <section>
                    <h4>{labels.output}</h4>
                    <p>{item.output || labels.noOutput}</p>
                  </section>
                </div>
              </div>
            </article>
          ))}
          {selectedStage.items.length === 0 && <p className="empty-row">{labels.noItems}</p>}
        </div>
      </section>
    </div>
  );
}

function StageIcon({ state }: { state: StageState }) {
  if (state === "completed") return <Check size={15} aria-hidden="true" />;
  if (state === "failed") return <X size={15} aria-hidden="true" />;
  if (state === "awaiting_approval") return <AlertTriangle size={15} aria-hidden="true" />;
  if (state === "running") return <LoaderCircle className="spin" size={15} aria-hidden="true" />;
  return <Circle size={15} aria-hidden="true" />;
}

function sequenceLabels(locale: Locale) {
  return locale === "zh"
    ? {
        sequence: "阶段依赖顺序",
        stage: "阶段",
        selectedStage: "当前阶段",
        acceptance: "验收标准",
        output: "实际输出",
        noAcceptance: "未提供验收标准。",
        noOutput: "尚无输出。",
        noItems: "此阶段没有工作项。",
        noRun: "没有可展示的任务计划",
        noRunDetail: "从任务历史打开一次运行，或提交新任务。"
      }
    : {
        sequence: "Stage dependency order",
        stage: "Stage",
        selectedStage: "Selected stage",
        acceptance: "Acceptance criteria",
        output: "Actual output",
        noAcceptance: "No acceptance criteria provided.",
        noOutput: "No output yet.",
        noItems: "This stage has no work items.",
        noRun: "No task plan to display",
        noRunDetail: "Open a persisted run from history or submit a new task."
      };
}
