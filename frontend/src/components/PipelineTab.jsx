
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Loader2,
  Play,
  XCircle,
  GitBranch,
  BrainCircuit,
  FileText,
  Trophy,
  Clock3,
  Activity,
  Layers3,
} from "lucide-react";

import { getInvestigationState, runInvestigation } from "../api/client";
import { ErrorBanner } from "./StateFeedback";
import { WorkflowStatusBadge } from "./StatusBadge";
import { formatDateTime } from "../utils/format";
import "./PipelineTab.css";

const GRAPH_NODES = [
  {
    id: "receive_incident",
    label: "Receive Incident",
    description: "Check the incident details and identifier.",
  },
  {
    id: "validate_incident",
    label: "Validate Incident",
    description: "Check incident fields and timestamps.",
  },
  {
    id: "prepare_investigation",
    label: "Prepare Investigation",
    description: "Preprocess telemetry, chunk logs/metrics, and index RAG embeddings.",
  },
  {
    id: "mark_ready",
    label: "Mark Ready",
    description: "Mark the investigation as ready and record its completion time.",
  },
  {
    id: "generate_context_summary",
    label: "Generate Context Summary",
    description: "Summarize incident context and check investigation readiness.",
  },
  {
    id: "orchestrate_tasks",
    label: "Orchestrate Tasks",
    description: "Divide the investigation into dynamic specialist tasks.",
  },
  {
    id: "dispatch_tasks",
    label: "Dispatch Batches",
    description: "Schedule up to 3 concurrent tasks per batch.",
  },
  {
    id: "hypothesis_agent_execution",
    label: "Hypothesis Generation",
    description: "Run parallel RAG-backed Hypothesis Agents on assigned tasks.",
  },
  {
    id: "merge_findings",
    label: "Merge Batch Findings",
    description: "Collect completed and failed task outputs across batches.",
  },
  {
    id: "findings_aggregator",
    label: "Result Aggregation",
    description: "Synthesize all hypothesis findings into a consolidated RCA report.",
  },
  {
    id: "contradiction_agent",
    label: "Contradiction & Ranking",
    description: "Challenge hypotheses with RAG + ID/timeline checks and rank Top 3.",
  },
];

const PLANNED_STAGES = ["Human Review & Final Sign-off"];

const STATUS_STAGE_ORDER = {
  received: 1,
  validated: 2,
  prepared: 3,
  READY: 4,
};

function getNodeReport(nodeId, resultObj, aggregatedReport) {
  if (!resultObj || typeof resultObj !== "object") return null;

  const nodeMap =
    resultObj.node_results || resultObj.nodes || resultObj.step_results;

  if (nodeMap && typeof nodeMap === "object" && nodeMap[nodeId]) {
    const entry = nodeMap[nodeId];

    return typeof entry === "string"
      ? { status: entry }
      : {
          status: entry.status,
          detail: entry.message || entry.summary || null,
        };
  }

  const stageProgress = STATUS_STAGE_ORDER[resultObj.status] || 0;

  if (nodeId === "receive_incident" && stageProgress >= 1) {
    return { status: "Done" };
  }

  if (nodeId === "validate_incident" && stageProgress >= 2) {
    return { status: "Done" };
  }

  if (nodeId === "prepare_investigation" && stageProgress >= 3) {
    const chunks = resultObj.chunks_count;

    return {
      status: "Done",
      detail: typeof chunks === "number" ? `${chunks} chunks indexed` : null,
    };
  }

  if (nodeId === "mark_ready" && stageProgress >= 4) {
    return {
      status: "READY",
      detail: resultObj.completed_at
        ? `Ready at ${formatDateTime(resultObj.completed_at)}`
        : null,
    };
  }

  if (nodeId === "generate_context_summary" && resultObj.context_summary) {
    const cs = resultObj.context_summary;
    const rawVerdict = cs.readiness_verdict || cs.verdict || cs.status;

    const verdict =
      typeof rawVerdict === "object" && rawVerdict !== null
        ? rawVerdict.status || "Done"
        : rawVerdict;

    const warnings = Array.isArray(rawVerdict?.quality_warnings)
      ? rawVerdict.quality_warnings
      : [];

    const obsCount = Array.isArray(cs.key_observations)
      ? cs.key_observations.length
      : 0;

    const detailParts = [];

    if (verdict) detailParts.push(`Verdict: ${verdict}`);

    detailParts.push(`${obsCount} observations`);

    if (warnings.length > 0) {
      detailParts.push(`Note: ${warnings[0]}`);
    }

    return {
      status: verdict || "Done",
      detail: detailParts.join(" · "),
    };
  }

  if (
    nodeId === "orchestrate_tasks" &&
    (resultObj.orchestrator_plan?.tasks ||
      resultObj.orchestration_tasks ||
      resultObj.tasks ||
      resultObj.orchestration_status === "BLOCKED")
  ) {
    const tasks =
      resultObj.orchestrator_plan?.tasks ||
      resultObj.orchestration_tasks ||
      resultObj.tasks;

    const hasTasks = Array.isArray(tasks) && tasks.length > 0;

    return {
      status:
        resultObj.orchestration_status === "BLOCKED"
          ? "BLOCKED"
          : hasTasks
            ? "GENERATED"
            : resultObj.orchestration_status === "FAILED"
              ? "FAILED"
              : "GENERATED",

      detail: hasTasks
        ? `${tasks.length} tasks generated`
        : resultObj.orchestration_error || null,
    };
  }

  const runningTasks = Array.isArray(resultObj.running_tasks)
    ? resultObj.running_tasks
    : [];

  const pendingTasks = Array.isArray(resultObj.pending_tasks)
    ? resultObj.pending_tasks
    : [];

  const completedTasks = Array.isArray(resultObj.completed_tasks)
    ? resultObj.completed_tasks
    : [];

  const failedTasks = Array.isArray(resultObj.failed_tasks)
    ? resultObj.failed_tasks
    : [];

  const findings = Array.isArray(resultObj.hypothesis_findings)
    ? resultObj.hypothesis_findings
    : [];

  const totalPlanned = Array.isArray(resultObj.orchestrator_plan?.tasks)
    ? resultObj.orchestrator_plan.tasks.length
    : 0;

  if (
    nodeId === "dispatch_tasks" &&
    (resultObj.current_batch || totalPlanned > 0)
  ) {
    if (runningTasks.length > 0) {
      return {
        status: "RUNNING",
        detail: `Batch ${resultObj.current_batch || 1}: ${runningTasks.length} running, ${pendingTasks.length} queued`,
      };
    }

    if (completedTasks.length + failedTasks.length > 0) {
      return {
        status: "Completed",
        detail: `${resultObj.current_batch || 1} batch(es) dispatched`,
      };
    }
  }

  if (nodeId === "hypothesis_agent_execution") {
    if (findings.length > 0) {
      const okCount = findings.filter((f) => f?.status !== "FAILED").length;
      const failCount = findings.length - okCount;

      const isStillRunning =
        runningTasks.length > 0 || pendingTasks.length > 0;

      return {
        status: isStillRunning
          ? "RUNNING"
          : okCount > 0
            ? failCount > 0
              ? "PARTIAL"
              : "COMPLETED"
            : "FAILED",

        detail: `${okCount}/${totalPlanned || findings.length} completed${failCount ? `, ${failCount} failed` : ""}`,
      };
    }

    if (runningTasks.length > 0) {
      return {
        status: "RUNNING",
        detail: `Investigating ${runningTasks.length} task(s) in parallel...`,
      };
    }
  }

  if (
    nodeId === "merge_findings" &&
    (completedTasks.length > 0 || failedTasks.length > 0)
  ) {
    const done = pendingTasks.length === 0 && runningTasks.length === 0;

    return {
      status: done ? "COMPLETED" : "IN_PROGRESS",
      detail: `${completedTasks.length} completed, ${failedTasks.length} failed, ${pendingTasks.length} pending`,
    };
  }

  if (nodeId === "findings_aggregator") {
    const aggStatus = resultObj.aggregation_status;

    if (aggStatus) {
      const hyps = Array.isArray(aggregatedReport?.consolidated_hypotheses)
        ? aggregatedReport.consolidated_hypotheses.length
        : 0;

      return {
        status: aggStatus === "completed" ? "COMPLETED" : "FAILED",

        detail:
          aggStatus === "completed"
            ? hyps
              ? `${hyps} consolidated hypotheses saved`
              : "Consolidated RCA report saved"
            : resultObj.aggregation_error ||
              "Aggregation failed — check backend logs",
      };
    }
  }

  if (nodeId === "contradiction_agent") {
    const cStatus = resultObj.contradiction_status;

    if (cStatus) {
      const topList = Array.isArray(resultObj.top_ranked_hypotheses)
        ? resultObj.top_ranked_hypotheses
        : [];

      const topScore =
        topList.length > 0 && typeof topList[0]?.score === "number"
          ? ` (Top #1: ${topList[0].hypothesis_id} · ${topList[0].score.toFixed(3)})`
          : "";

      return {
        status: cStatus,

        detail:
          cStatus === "COMPLETED"
            ? `Top ${topList.length} ranked${topScore}`
            : resultObj.contradiction_error ||
              "Contradiction analysis failed",
      };
    }
  }

  return null;
}

function getNodeVisualStatus(status) {
  const upper = String(status || "").toUpperCase();

  if (upper === "PARTIAL") return "partial";

  if (upper === "FAILED" || upper === "BLOCKED") return "failed";

  if (upper === "RUNNING" || upper === "IN_PROGRESS") return "running";

  if (
    [
      "READY",
      "PARTIALLY_READY",
      "DONE",
      "COMPLETED",
      "SCHEDULED",
      "GENERATED",
    ].includes(upper)
  ) {
    return "completed";
  }

  return "pending";
}

function getNodeIcon(status) {
  const visualStatus = getNodeVisualStatus(status);

  if (visualStatus === "completed") {
    return <CheckCircle2 size={19} />;
  }

  if (visualStatus === "failed") {
    return <XCircle size={19} />;
  }

  if (visualStatus === "running") {
    return <Loader2 size={19} className="animate-spin" />;
  }

  if (visualStatus === "partial") {
    return <AlertTriangle size={19} />;
  }

  return <Circle size={19} />;
}

export default function PipelineTab({
  incidentId,
  stateData,
  onInvestigationComplete,
}) {
  const [running, setRunning] = useState(Boolean(stateData?.is_running));
  const [runError, setRunError] = useState(stateData?.run_error || null);
  const [runSuccess, setRunSuccess] = useState(null);
  const [liveStateData, setLiveStateData] = useState(null);
  const [lastResult, setLastResult] = useState(null);
  const [activeRunId, setActiveRunId] = useState(stateData?.run_id || null);

  const effectiveStateData = running
    ? liveStateData
    : liveStateData || stateData;

  const activeResult =
    lastResult || effectiveStateData?.state_snapshot || null;

  const orchStatus =
    activeResult?.orchestration_status ||
    effectiveStateData?.orchestration_status ||
    null;

  const aggStatus =
    activeResult?.aggregation_status ||
    effectiveStateData?.aggregation_status ||
    null;

  const hasSnapshot = Boolean(activeResult);

  const aggregatedReport =
    !hasSnapshot || aggStatus === "completed"
      ? lastResult?.aggregated_report ||
        effectiveStateData?.aggregated_report ||
        null
      : null;

  const orchError =
    activeResult?.orchestration_error ||
    effectiveStateData?.orchestration_error ||
    null;

  const aggError =
    activeResult?.aggregation_error ||
    effectiveStateData?.aggregation_error ||
    null;

  const contraStatus =
    activeResult?.contradiction_status ||
    effectiveStateData?.contradiction_status ||
    null;

  const contraError =
    activeResult?.contradiction_error ||
    effectiveStateData?.contradiction_error ||
    null;

  const topRankedHypotheses = Array.isArray(
    activeResult?.top_ranked_hypotheses
  )
    ? activeResult.top_ranked_hypotheses
    : Array.isArray(effectiveStateData?.top_ranked_hypotheses)
      ? effectiveStateData.top_ranked_hypotheses
      : [];

  const activeErrors = [
    ...(Array.isArray(lastResult?.errors) ? lastResult.errors : []),
    ...(Array.isArray(effectiveStateData?.errors)
      ? effectiveStateData.errors
      : []),
    ...(orchError ? [orchError] : []),
    ...(aggError ? [aggError] : []),
    ...(contraError ? [contraError] : []),
  ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);

  const apiLimitWarnings = (() => {
    const collected = [
      ...(Array.isArray(activeResult?.api_limit_warnings)
        ? activeResult.api_limit_warnings
        : []),
      ...(Array.isArray(effectiveStateData?.api_limit_warnings)
        ? effectiveStateData.api_limit_warnings
        : []),
    ];

    const limitPattern =
      /(429|413|rate[_ ]limit|tokens per minute|tokens per day|tpm|tpd|rpd|quota|too large for model)/i;

    for (const msg of [runError, orchError, aggError, ...activeErrors]) {
      if (msg && limitPattern.test(msg)) {
        collected.push(msg);
      }
    }

    const qw =
      activeResult?.context_summary?.readiness_verdict?.quality_warnings;

    if (Array.isArray(qw)) {
      for (const w of qw) {
        if (w && limitPattern.test(w)) collected.push(w);
      }
    }

    const findingsList = Array.isArray(activeResult?.hypothesis_findings)
      ? activeResult.hypothesis_findings
      : [];

    for (const f of findingsList) {
      if (f?.status === "FAILED" && Array.isArray(f?.errors)) {
        for (const errText of f.errors) {
          if (errText && limitPattern.test(errText)) {
            collected.push(
              `[${f.task_id || "Hypothesis Agent"}] ${errText}`
            );
          }
        }
      }
    }

    return collected.filter(
      (v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx
    );
  })();

  const effectiveStatus =
    lastResult?.status || effectiveStateData?.status || null;

  const completedAt =
    lastResult?.completed_at ||
    effectiveStateData?.state_snapshot?.completed_at ||
    null;

  const isFailed =
    Boolean(runError) ||
    effectiveStatus === "failed" ||
    effectiveStatus === "BLOCKED" ||
    orchStatus === "FAILED" ||
    orchStatus === "BLOCKED" ||
    aggStatus === "failed" ||
    contraStatus === "FAILED" ||
    activeErrors.length > 0;

  const isDone =
    !running &&
    !isFailed &&
    (contraStatus === "COMPLETED" ||
      aggStatus === "completed" ||
      effectiveStatus === "READY" ||
      effectiveStatus === "PARTIALLY_READY");

  useEffect(() => {
    setLiveStateData(null);
    setLastResult(null);
    setRunSuccess(null);
    setRunError(stateData?.run_error || null);
    setRunning(Boolean(stateData?.is_running));
    setActiveRunId(stateData?.run_id || null);
  }, [incidentId]);

  useEffect(() => {
    if (stateData?.is_running && !running) {
      setRunning(true);

      if (stateData?.run_id) {
        setActiveRunId(stateData.run_id);
      }
    }
  }, [stateData?.is_running, stateData?.run_id, running]);

  useEffect(() => {
    if (!running) return;

    let cancelled = false;

    const pollOnce = async () => {
      try {
        const fresh = await getInvestigationState(incidentId);

        if (cancelled) return;

        if (
          fresh?.is_running &&
          activeRunId &&
          fresh?.run_id &&
          fresh.run_id !== activeRunId
        ) {
          return;
        }

        setLiveStateData(fresh);

        if (!fresh?.is_running) {
          setRunning(false);

          const snap = fresh?.state_snapshot || {};

          const failedRun =
            Boolean(fresh?.run_error) ||
            fresh?.status === "failed" ||
            fresh?.status === "BLOCKED" ||
            fresh?.orchestration_status === "FAILED" ||
            fresh?.orchestration_status === "BLOCKED" ||
            fresh?.aggregation_status === "failed" ||
            (Array.isArray(fresh?.errors) && fresh.errors.length > 0);

          if (fresh?.run_error) {
            setRunError(fresh.run_error);
          } else if (!failedRun) {
            setRunSuccess({
              status:
                snap?.aggregation_status === "completed"
                  ? "COMPLETED"
                  : fresh?.status || "Completed",
              completed_at: snap?.completed_at || null,
            });
          }

          if (onInvestigationComplete) {
            await onInvestigationComplete();
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.warn("Polling investigation state failed:", err);
        }
      }
    };

    pollOnce();

    const timer = setInterval(pollOnce, 1500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [running, incidentId, activeRunId, onInvestigationComplete]);

  const handleRun = async () => {
    setRunning(true);
    setRunError(null);
    setRunSuccess(null);
    setLastResult(null);
    setLiveStateData(null);
    setActiveRunId(null);

    try {
      const result = await runInvestigation(incidentId, {
        background: true,
      });

      if (result?.is_running) {
        if (result?.run_id) {
          setActiveRunId(result.run_id);
        }

        return;
      }

      setLastResult(result);

      if (
        result?.status === "failed" ||
        (Array.isArray(result?.errors) && result.errors.length > 0)
      ) {
        setRunError(`HTTP 200: ${JSON.stringify(result)}`);
      } else {
        setRunSuccess({
          status: result?.status || "Completed",
          completed_at: result?.completed_at || null,
        });
      }

      setRunning(false);

      if (onInvestigationComplete) {
        await onInvestigationComplete();
      }
    } catch (err) {
      console.error("Run investigation request failed:", err);

      const statusPart = err?.status
        ? `HTTP ${err.status}`
        : "Request error";

      const bodyPart =
        err?.rawText && err.rawText.trim()
          ? err.rawText.trim()
          : err?.message || "Unknown error";

      setRunError(
        bodyPart.startsWith("HTTP ")
          ? bodyPart
          : `${statusPart}: ${bodyPart}`
      );

      setRunning(false);
    }
  };

  const hypothesisFindings = Array.isArray(activeResult?.hypothesis_findings)
    ? activeResult.hypothesis_findings
    : [];

  const completedNodes = GRAPH_NODES.filter((node) => {
    const report = getNodeReport(node.id, activeResult, aggregatedReport);
    return report && getNodeVisualStatus(report.status) === "completed";
  }).length;

  const failedNodes = GRAPH_NODES.filter((node) => {
    const report = getNodeReport(node.id, activeResult, aggregatedReport);
    return report && getNodeVisualStatus(report.status) === "failed";
  }).length;

  const progress = Math.round(
    (completedNodes / GRAPH_NODES.length) * 100
  );

  return (
    <div className="pipeline-tab space-y-4">

      {/* WORKFLOW HEADER */}

      <section className="pipeline-hero">
        <div className="pipeline-hero-content">
          <div className="pipeline-eyebrow">
            <Activity size={15} />
            AI INVESTIGATION ENGINE
          </div>

          <div className="pipeline-heading-row">
            <div>
              <h2 className="pipeline-main-title">
                Investigation Workflow
              </h2>

              <p className="pipeline-subtitle">
                Monitor intelligent root-cause analysis from incident intake
                to ranked hypotheses.
              </p>
            </div>

            <div className="pipeline-main-status">
              {running ? (
                <WorkflowStatusBadge status="Running" />
              ) : isFailed ? (
                <WorkflowStatusBadge
                  status={
                    effectiveStatus === "BLOCKED" ? "BLOCKED" : "Failed"
                  }
                />
              ) : isDone ? (
                <WorkflowStatusBadge status={effectiveStatus} />
              ) : (
                <WorkflowStatusBadge status="Not run" />
              )}
            </div>
          </div>

          <div className="pipeline-hero-bottom">
            <div className="pipeline-run-info">
              <Clock3 size={15} />

              <span>
                {running
                  ? "Workflow executing in background..."
                  : completedAt
                    ? `Completed at ${formatDateTime(completedAt)}`
                    : "Ready to start investigation"}
              </span>
            </div>

            <button
              type="button"
              onClick={handleRun}
              disabled={running}
              className="pipeline-start-button"
            >
              {running ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Play size={17} />
              )}

              <span>
                {running ? "Investigation Running" : "Start Investigation"}
              </span>
            </button>
          </div>
        </div>

        <div className="pipeline-hero-decoration">
          <div className="pipeline-orbit pipeline-orbit-one" />
          <div className="pipeline-orbit pipeline-orbit-two" />

          <div className="pipeline-core">
            <BrainCircuit size={35} />
          </div>
        </div>
      </section>

      {/* PROGRESS OVERVIEW */}

      <section className="pipeline-overview-grid">
        <div className="pipeline-overview-card">
          <div className="pipeline-overview-icon teal">
            <GitBranch size={20} />
          </div>

          <div>
            <span className="pipeline-overview-label">Workflow Nodes</span>
            <strong>{GRAPH_NODES.length}</strong>
            <small>Investigation stages</small>
          </div>
        </div>

        <div className="pipeline-overview-card">
          <div className="pipeline-overview-icon green">
            <CheckCircle2 size={20} />
          </div>

          <div>
            <span className="pipeline-overview-label">Completed</span>
            <strong>{completedNodes}</strong>
            <small>Successfully processed</small>
          </div>
        </div>

        <div className="pipeline-overview-card">
          <div className="pipeline-overview-icon red">
            <XCircle size={20} />
          </div>

          <div>
            <span className="pipeline-overview-label">Failed</span>
            <strong>{failedNodes}</strong>
            <small>Stages requiring attention</small>
          </div>
        </div>

        <div className="pipeline-overview-card">
          <div className="pipeline-overview-icon blue">
            <Layers3 size={20} />
          </div>

          <div>
            <span className="pipeline-overview-label">Progress</span>
            <strong>{progress}%</strong>
            <small>Completed workflow nodes</small>
          </div>
        </div>
      </section>

      {/* PROGRESS BAR */}

      <section className="pipeline-progress-panel">
        <div className="pipeline-progress-heading">
          <div>
            <h3>Execution Progress</h3>
            <p>Real-time workflow completion overview</p>
          </div>

          <span>{progress}%</span>
        </div>

        <div className="pipeline-progress-track">
          <div
            className="pipeline-progress-fill"
            style={{ width: `${progress}%` }}
          />
        </div>
      </section>

      {/* RUNNING NOTICE */}

      {running && (
        <div className="pipeline-running-notice">
          <Loader2 size={19} className="animate-spin" />

          <div>
            <strong>Investigation is running</strong>
            <p>
              Workflow is executing in the background. Completed steps
              appear below as checkpoints save.
            </p>
          </div>
        </div>
      )}

      {/* SUCCESS NOTICE */}

      {runSuccess && !runError && (
        <div className="pipeline-success-notice">
          <CheckCircle2 size={19} />

          <div>
            <strong>Investigation completed successfully</strong>
            <p>
              Investigation readiness:{" "}
              <span className="font-mono">{runSuccess.status}</span>
            </p>

            {runSuccess.completed_at && (
              <small>
                Completed at: {formatDateTime(runSuccess.completed_at)}
              </small>
            )}
          </div>
        </div>
      )}

      {/* API WARNINGS */}

      {apiLimitWarnings.length > 0 && (
        <div className="pipeline-warning-panel">
          <div className="pipeline-warning-heading">
            <AlertTriangle size={19} />
            <strong>Groq API Rate / Token Limit Reached</strong>
          </div>

          <p>
            One or more stages hit the Groq API rate/token limit. Wait ~60
            seconds, switch to a lighter model, or check your keys in{" "}
            <span className="font-mono">backend/.env</span>.
          </p>

          <ul>
            {apiLimitWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {runError && <ErrorBanner error={runError} />}

      {!runError && activeErrors.length > 0 && (
        <ErrorBanner error={activeErrors.join("; ")} />
      )}

      {/* WORKFLOW NODES */}

      <section className="pipeline-section">
        <div className="pipeline-section-header">
          <div className="pipeline-section-heading">
            <div className="pipeline-section-icon">
              <GitBranch size={19} />
            </div>

            <div>
              <h3>Workflow Architecture</h3>
              <p>
                {GRAPH_NODES.length} connected stages in the RCA pipeline
              </p>
            </div>
          </div>

          <span className="pipeline-section-count">
            {completedNodes}/{GRAPH_NODES.length} completed
          </span>
        </div>

        <div className="pipeline-nodes-list">
          {GRAPH_NODES.map((node, index) => {
            const perNode = getNodeReport(
              node.id,
              activeResult,
              aggregatedReport
            );

            let nodeStatus = "pending";

            if (perNode?.status) {
              nodeStatus = getNodeVisualStatus(perNode.status);
            } else if (!running && isFailed) {
              nodeStatus = "failed";
            }

            const statusLabel = perNode?.status || "Not run";

            return (
              <div
                key={node.id}
                className={`pipeline-node-card ${nodeStatus}`}
              >
                <div className="pipeline-node-index">
                  {String(index + 1).padStart(2, "0")}
                </div>

                <div className="pipeline-node-connector">
                  <div className="pipeline-node-icon">
                    {getNodeIcon(perNode?.status)}
                  </div>

                  {index !== GRAPH_NODES.length - 1 && (
                    <div className="pipeline-connector-line" />
                  )}
                </div>

                <div className="pipeline-node-content">
                  <div className="pipeline-node-top">
                    <h4>{node.label}</h4>

                    <WorkflowStatusBadge status={statusLabel} />
                  </div>

                  <p>{perNode?.detail || node.description}</p>

                  <span className="pipeline-node-id">{node.id}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* HYPOTHESIS FINDINGS */}

      {hypothesisFindings.length > 0 && (
        <section className="pipeline-section">
          <div className="pipeline-section-header">
            <div className="pipeline-section-heading">
              <div className="pipeline-section-icon purple">
                <BrainCircuit size={19} />
              </div>

              <div>
                <h3>Hypothesis Findings</h3>
                <p>Results generated by specialist AI agents</p>
              </div>
            </div>

            <span className="pipeline-section-count">
              {hypothesisFindings.length} findings
            </span>
          </div>

          <div className="pipeline-findings-grid">
            {hypothesisFindings.map((f, idx) => (
              <article
                key={f?.task_id || idx}
                className="pipeline-finding-card"
              >
                <div className="pipeline-finding-top">
                  <div>
                    <span className="pipeline-finding-task">
                      {f?.task_id || `TASK-${idx + 1}`}
                    </span>

                    {f?.role_name && (
                      <span className="pipeline-finding-role">
                        {f.role_name}
                      </span>
                    )}
                  </div>

                  <WorkflowStatusBadge status={f?.status || "COMPLETED"} />
                </div>

                {f?.hypothesis && (
                  <p className="pipeline-finding-hypothesis">
                    {f.hypothesis}
                  </p>
                )}

                {typeof f?.confidence === "number" && (
                  <div className="pipeline-confidence">
                    <span>Confidence</span>
                    <strong>{f.confidence}</strong>
                  </div>
                )}

                {Array.isArray(f?.errors) && f.errors.length > 0 && (
                  <p className="pipeline-finding-error">
                    {f.errors.join("; ")}
                  </p>
                )}

                <div className="pipeline-evidence-stats">
                  <span>
                    Supporting:{" "}
                    {Array.isArray(f?.supporting_evidence)
                      ? f.supporting_evidence.length
                      : 0}
                  </span>

                  <span>
                    Contradicting:{" "}
                    {Array.isArray(f?.contradicting_evidence)
                      ? f.contradicting_evidence.length
                      : 0}
                  </span>

                  <span>
                    Gaps:{" "}
                    {Array.isArray(f?.evidence_gaps)
                      ? f.evidence_gaps.length
                      : 0}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* CONSOLIDATED RCA REPORT */}

      {aggregatedReport && (
        <section className="pipeline-section">
          <div className="pipeline-section-header">
            <div className="pipeline-section-heading">
              <div className="pipeline-section-icon blue">
                <FileText size={19} />
              </div>

              <div>
                <h3>Consolidated RCA Report</h3>
                <p>Combined analysis from all hypothesis agents</p>
              </div>
            </div>

            <WorkflowStatusBadge status="COMPLETED" />
          </div>

          <div className="pipeline-report-content">
            {aggregatedReport.investigation_summary && (
              <div className="pipeline-report-summary">
                <h4>Investigation Summary</h4>

                <p>{aggregatedReport.investigation_summary}</p>
              </div>
            )}

            {Array.isArray(aggregatedReport.consolidated_hypotheses) &&
              aggregatedReport.consolidated_hypotheses.length > 0 && (
                <div className="pipeline-report-hypotheses">
                  <h4>
                    Consolidated Hypotheses (
                    {aggregatedReport.consolidated_hypotheses.length})
                  </h4>

                  <div className="pipeline-report-grid">
                    {aggregatedReport.consolidated_hypotheses.map((h, i) => (
                      <article
                        key={h?.hypothesis_id || i}
                        className="pipeline-report-card"
                      >
                        <div className="pipeline-report-card-top">
                          <strong>
                            {h?.hypothesis_id || `HYP-${i + 1}`}
                          </strong>

                          {Array.isArray(h?.source_task_ids) && (
                            <span>
                              {h.source_task_ids.join(", ")}
                            </span>
                          )}
                        </div>

                        <p>{h?.hypothesis}</p>

                        {h?.reasoning && <small>{h.reasoning}</small>}
                      </article>
                    ))}
                  </div>
                </div>
              )}
          </div>
        </section>
      )}

      {/* TOP RANKED ROOT CAUSES */}

      {topRankedHypotheses.length > 0 && (
        <section className="pipeline-section">
          <div className="pipeline-section-header">
            <div className="pipeline-section-heading">
              <div className="pipeline-section-icon gold">
                <Trophy size={19} />
              </div>

              <div>
                <h3>Top Ranked Root Causes</h3>
                <p>AI-ranked hypotheses after contradiction analysis</p>
              </div>
            </div>

            <WorkflowStatusBadge status={contraStatus || "COMPLETED"} />
          </div>

          <div className="pipeline-ranked-list">
            {topRankedHypotheses.map((item, idx) => (
              <article
                key={item?.hypothesis_id || idx}
                className="pipeline-ranked-card"
              >
                <div className="pipeline-rank-number">
                  #{item?.rank || idx + 1}
                </div>

                <div className="pipeline-ranked-content">
                  <div className="pipeline-ranked-heading">
                    <strong>{item?.hypothesis_id}</strong>

                    <div className="pipeline-ranked-meta">
                      {typeof item?.score === "number" && (
                        <span>
                          Score: {item.score.toFixed(3)}
                        </span>
                      )}

                      <WorkflowStatusBadge
                        status={item?.verdict || "INCONCLUSIVE"}
                      />
                    </div>
                  </div>

                  {item?.hypothesis && (
                    <p>{item.hypothesis}</p>
                  )}

                  {item?.summary && (
                    <small>{item.summary}</small>
                  )}

                  {item?.score_breakdown && (
                    <div className="pipeline-score-breakdown">
                      {["R", "T", "C", "S", "D"].map((k) =>
                        typeof item.score_breakdown[k] === "number" ? (
                          <span key={k}>
                            {k}: {item.score_breakdown[k].toFixed(2)}
                          </span>
                        ) : null
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* UPCOMING STAGES */}

      <section className="pipeline-section pipeline-upcoming-section">
        <div className="pipeline-section-header">
          <div className="pipeline-section-heading">
            <div className="pipeline-section-icon">
              <Clock3 size={19} />
            </div>

            <div>
              <h3>Upcoming Stages</h3>
              <p>Planned workflow capabilities</p>
            </div>
          </div>
        </div>

        <div className="pipeline-upcoming-list">
          {PLANNED_STAGES.map((stage) => (
            <div key={stage} className="pipeline-upcoming-card">
              <Circle size={17} />
              <span>{stage}</span>
              <WorkflowStatusBadge status="Not yet implemented" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
