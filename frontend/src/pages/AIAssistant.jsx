
import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Activity,
  AlertTriangle,
  Clock3,
  ShieldCheck,
  Upload,
  FileText,
  X,
  Play,
  BrainCircuit,
  Server,
  ClipboardList,
  CheckCircle2,
  Info,
  LoaderCircle,
} from "lucide-react";

import AICore3D from "../components/AICore3D";
import InvestigationReport from "../components/InvestigationReport";

import {
  createIncident,
  uploadEvidence,
  runInvestigation,
  getInvestigationState,
} from "../api/client";

import "./AIAssistant.css";

const initialForm = {
  title: "",
  original_text: "",
  affected_service: "",
  severity: "SEV2",
  started_at: "",
  ended_at: "",
};

const severityOptions = [
  { value: "SEV1", label: "SEV1 — Critical" },
  { value: "SEV2", label: "SEV2 — High" },
  { value: "SEV3", label: "SEV3 — Medium" },
  { value: "SEV4", label: "SEV4 — Low" },
  { value: "UNKNOWN", label: "Unknown" },
];

const terminalStatuses = [
  "completed",
  "complete",
  "failed",
  "error",
  "cancelled",
  "succeeded",
  "blocked",
];

const FAILED_STAGE_VALUES = ["FAILED", "ERROR", "CANCELLED", "BLOCKED"];

function classifyInvestigationOutcome(data) {
  if (!data || typeof data !== "object") {
    return "NO_RUN";
  }

  const snap = data.state_snapshot || {};
  const orch = String(
    data.orchestration_status || snap.orchestration_status || ""
  ).toUpperCase();
  const agg = String(
    data.aggregation_status || snap.aggregation_status || ""
  ).toUpperCase();
  const contra = String(
    data.contradiction_status || snap.contradiction_status || ""
  ).toUpperCase();
  const rawStatus = String(
    data.workflow_status ||
      data.status ||
      data.state ||
      data.workflow?.status ||
      ""
  ).toUpperCase();

  const hasNonEmptyErrors =
    (Array.isArray(data.errors) && data.errors.length > 0) ||
    (Array.isArray(snap.errors) && snap.errors.length > 0);

  const isPartialContradictionFail =
    contra === "FAILED" &&
    agg === "COMPLETED" &&
    !data.run_error &&
    !data.orchestration_error &&
    !data.aggregation_error &&
    !FAILED_STAGE_VALUES.includes(orch) &&
    !FAILED_STAGE_VALUES.includes(rawStatus);

  if (isPartialContradictionFail) {
    return "PARTIAL";
  }

  const hasFailure =
    Boolean(data.run_error) ||
    Boolean(data.orchestration_error) ||
    Boolean(data.aggregation_error) ||
    Boolean(data.contradiction_error) ||
    hasNonEmptyErrors ||
    [orch, agg, contra].some((s) => FAILED_STAGE_VALUES.includes(s)) ||
    FAILED_STAGE_VALUES.includes(rawStatus);

  if (hasFailure) {
    return "FAILED";
  }

  if (data.is_running === true) {
    return "RUNNING";
  }

  const reviewStatus = String(
    data.review_status || snap.review_status || ""
  ).toUpperCase();

  if (reviewStatus === "PENDING_REVIEW") {
    return "AWAITING_REVIEW";
  }

  const hasCompletedPostmortem =
    Boolean(data.postmortem_report_id || snap.postmortem_report_id) ||
    reviewStatus === "APPROVED" ||
    reviewStatus === "REJECTED";

  if (
    hasCompletedPostmortem ||
    ["COMPLETED", "COMPLETE", "SUCCEEDED"].includes(rawStatus) ||
    (agg === "COMPLETED" && contra === "COMPLETED")
  ) {
    return "COMPLETED";
  }

  if (
    rawStatus === "READY" ||
    rawStatus === "PARTIALLY_READY" ||
    agg === "COMPLETED"
  ) {
    return contra === "COMPLETED" ? "AWAITING_REVIEW" : "PARTIAL";
  }

  return "NO_RUN";
}

function getStatus(data) {
  const outcome = classifyInvestigationOutcome(data);

  if (outcome === "RUNNING") return "INVESTIGATING";
  if (outcome === "FAILED") return "FAILED";
  if (outcome === "PARTIAL") return "PARTIALLY COMPLETED";
  if (outcome === "AWAITING_REVIEW") return "AWAITING REVIEW";
  if (outcome === "COMPLETED") return "COMPLETED";

  const value =
    data?.workflow_status ||
    data?.status ||
    data?.state ||
    data?.workflow?.status;

  return typeof value === "string" ? value : "No run";
}

function isTerminal(data) {
  if (!data || typeof data !== "object") {
    return false;
  }

  if (data.is_running === false) {
    return true;
  }

  const rawStatus = String(
    data.workflow_status ||
      data.status ||
      data.state ||
      data.workflow?.status ||
      ""
  ).toLowerCase();

  return terminalStatuses.some((item) => rawStatus.includes(item));
}

function getBackendError(data) {
  if (!data || typeof data !== "object") {
    return "";
  }

  const listError =
    Array.isArray(data.errors) && data.errors.length > 0
      ? data.errors.join("; ")
      : Array.isArray(data.state_snapshot?.errors) &&
          data.state_snapshot.errors.length > 0
        ? data.state_snapshot.errors.join("; ")
        : "";

  return (
    data.run_error ||
    data.orchestration_error ||
    data.aggregation_error ||
    data.contradiction_error ||
    data.error ||
    listError ||
    ""
  );
}

function formatDate(value) {
  return value ? new Date(value).toISOString() : undefined;
}

export default function AIAssistant() {
  const [form, setForm] = useState(initialForm);
  const [files, setFiles] = useState([]);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const [incidentId, setIncidentId] = useState(null);
  const [investigationState, setInvestigationState] = useState(null);
  const [uploadSummary, setUploadSummary] = useState(null);

  const submitSeqRef = useRef(0);
  const pollingRunIdRef = useRef(null);

  const updateField = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setError("");
    setNotice("");
  };

  const handleFileChange = (event) => {
    const selectedFiles = Array.from(event.target.files || []);

    const allowedExtensions = [
      ".json",
      ".jsonl",
      ".csv",
      ".txt",
      ".log",
    ];

    const validFiles = selectedFiles.filter((file) => {
      const extension = file.name
        .slice(file.name.lastIndexOf("."))
        .toLowerCase();

      return allowedExtensions.includes(extension);
    });

    if (validFiles.length !== selectedFiles.length) {
      setError(
        "Only JSON, JSONL, CSV, TXT and LOG files are supported."
      );
    }

    setFiles((previous) => {
      const combined = [...previous, ...validFiles];

      return combined.filter(
        (file, index, self) =>
          self.findIndex(
            (item) =>
              item.name === file.name &&
              item.size === file.size
          ) === index
      );
    });

    event.target.value = "";
  };

  const removeFile = (indexToRemove) => {
    setFiles((previous) =>
      previous.filter((_, index) => index !== indexToRemove)
    );
  };

  // Create incident, upload evidence and start investigation.
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (
      form.started_at &&
      form.ended_at &&
      new Date(form.ended_at) < new Date(form.started_at)
    ) {
      setError("End time cannot be earlier than start time.");
      return;
    }

    const currentSubmit = ++submitSeqRef.current;
    pollingRunIdRef.current = null;

    setLoading(true);
    setError("");
    setNotice("");
    setIncidentId(null);
    setInvestigationState(null);
    setUploadSummary(null);

    try {
      // 1. Create incident.
      const created = await createIncident({
        title: form.title.trim(),
        original_text: form.original_text.trim(),
        severity: form.severity,
        affected_service: form.affected_service.trim() || undefined,
        started_at: formatDate(form.started_at),
        ended_at: formatDate(form.ended_at),
      });

      if (currentSubmit !== submitSeqRef.current) return;

      const newIncidentId = created.incident_id;

      if (!newIncidentId) {
        throw new Error(
          "Incident was created but no incident ID was returned."
        );
      }

      // 2. Upload evidence if files were selected.
      if (files.length > 0) {
        const uploadResult = await uploadEvidence(
          newIncidentId,
          files,
          { deduplicate: true }
        );

        if (currentSubmit !== submitSeqRef.current) return;
        setUploadSummary(uploadResult);
      }

      // 3. Start background investigation.
      const startResult = await runInvestigation(
        newIncidentId,
        { background: true }
      );

      if (currentSubmit !== submitSeqRef.current) return;

      pollingRunIdRef.current = startResult?.run_id || null;
      setInvestigationState(startResult);
      setIncidentId(newIncidentId);

      if (
        isTerminal(startResult) &&
        getStatus(startResult) === "FAILED"
      ) {
        setError(
          getBackendError(startResult) ||
            "The investigation workflow failed."
        );
      } else {
        setNotice("Investigation request accepted by the backend.");
      }
    } catch (err) {
      if (currentSubmit !== submitSeqRef.current) return;
      setError(err.message || "Unable to start investigation.");
    } finally {
      if (currentSubmit === submitSeqRef.current) {
        setLoading(false);
      }
    }
  };

  // Poll backend for investigation progress.
  useEffect(() => {
    if (!incidentId) return;

    const currentRunId = pollingRunIdRef.current;
    let active = true;
    let timer = null;
    let attempts = 0;
    let requestInProgress = false;

    const stopPolling = () => {
      active = false;

      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };

    const pollState = async () => {
      if (!active || requestInProgress || attempts >= 120) {
        return;
      }

      requestInProgress = true;

      try {
        const result = await getInvestigationState(incidentId);

        if (!active) return;

        if (result?.incident_id && result.incident_id !== incidentId) {
          return;
        }

        if (
          currentRunId &&
          result?.is_running === true &&
          result?.run_id &&
          result.run_id !== currentRunId
        ) {
          return;
        }

        setInvestigationState(result);
        attempts += 1;

        const outcome = classifyInvestigationOutcome(result);

        if (outcome === "PARTIAL") {
          setError(
            result?.contradiction_status === "FAILED"
              ? `Contradiction evaluation failed (${getBackendError(result) || "see details"}). Consolidated report is preserved below.`
              : ""
          );

          setNotice(
            "Investigation partially completed. Review available findings below."
          );

          stopPolling();
        } else if (outcome === "FAILED") {
          setError(
            getBackendError(result) ||
              "The backend investigation workflow failed."
          );

          setNotice("");
          stopPolling();
        } else if (outcome === "AWAITING_REVIEW") {
          setNotice(
            "Investigation workflow completed and is paused awaiting human review."
          );

          stopPolling();
        } else if (outcome === "COMPLETED") {
          setNotice("Investigation workflow finished.");
          stopPolling();
        } else if (
          outcome === "NO_RUN" &&
          result?.is_running === false
        ) {
          setNotice(
            "No completed investigation run state is available for this incident."
          );

          stopPolling();
        } else if (isTerminal(result)) {
          stopPolling();
        } else if (attempts >= 120) {
          setNotice(
            "Status polling limit reached. The incident is still available for review."
          );

          stopPolling();
        }
      } catch (err) {
        if (active) {
          setError(
            `Unable to refresh investigation status: ${err.message}`
          );

          stopPolling();
        }
      } finally {
        requestInProgress = false;
      }
    };

    timer = setInterval(pollState, 2500);
    pollState();

    return stopPolling;
  }, [incidentId]);

  const outcome = classifyInvestigationOutcome(investigationState);
  const status = getStatus(investigationState);
  const backendError = getBackendError(investigationState);

  const engineStatus = loading
    ? "STARTING"
    : outcome === "FAILED"
      ? "FAILED"
      : outcome === "PARTIAL"
        ? "PARTIALLY COMPLETED"
        : outcome === "AWAITING_REVIEW"
          ? "AWAITING REVIEW"
          : outcome === "COMPLETED"
            ? "COMPLETED"
            : outcome === "RUNNING"
              ? "INVESTIGATING"
              : "READY";

  const isFailed = outcome === "FAILED";
  const isPartial = outcome === "PARTIAL";

  return (
    <div className="assistant-workspace">
      {/* PAGE HEADING */}
      <div className="assistant-heading">
        <div>
          <div className="assistant-title-row">
            <Sparkles size={22} />
            <h1>RootWave Intelligence</h1>
          </div>

          <p>
            Investigate incidents, analyze evidence and discover
            possible root causes with AI-powered investigation.
          </p>
        </div>

        <div className="assistant-context">
          <Activity size={16} />
          Incident Investigation
        </div>
      </div>

      {/* MAIN INVESTIGATION LAYOUT */}
      <div className="investigation-layout">
        {/* INCIDENT FORM */}
        <div className="investigation-form-column">
          <form
            className="investigation-form"
            onSubmit={handleSubmit}
          >
            <div className="investigation-section-header">
              <div className="investigation-section-icon">
                <AlertTriangle size={19} />
              </div>

              <div>
                <h2>Incident Information</h2>
                <p>Provide the basic details of the incident.</p>
              </div>
            </div>

            <div className="investigation-field">
              <label htmlFor="incident-title">
                Incident Title <span>*</span>
              </label>

              <input
                id="incident-title"
                name="title"
                value={form.title}
                onChange={updateField}
                placeholder="e.g. Payment Gateway Failure"
                required
                disabled={loading}
              />
            </div>

            <div className="investigation-field">
              <label htmlFor="incident-description">
                Incident Description <span>*</span>
              </label>

              <textarea
                id="incident-description"
                name="original_text"
                value={form.original_text}
                onChange={updateField}
                placeholder="Describe what happened, observed symptoms, errors and operational impact..."
                rows={5}
                required
                disabled={loading}
              />
            </div>

            <div className="investigation-fields-grid">
              <div className="investigation-field">
                <label htmlFor="affected-service">
                  Affected Service <span>*</span>
                </label>

                <div className="investigation-input-icon">
                  <Server size={17} />

                  <input
                    id="affected-service"
                    name="affected_service"
                    value={form.affected_service}
                    onChange={updateField}
                    placeholder="e.g. payment-service"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="investigation-field">
                <label htmlFor="incident-severity">
                  Severity <span>*</span>
                </label>

                <select
                  id="incident-severity"
                  name="severity"
                  value={form.severity}
                  onChange={updateField}
                  required
                  disabled={loading}
                >
                  {severityOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="investigation-divider" />

            <div className="investigation-section-header">
              <div className="investigation-section-icon">
                <Clock3 size={19} />
              </div>

              <div>
                <h2>Incident Timeline</h2>
                <p>Define when the incident occurred.</p>
              </div>
            </div>

            <div className="investigation-fields-grid">
              <div className="investigation-field">
                <label htmlFor="incident-start">Started At</label>

                <input
                  id="incident-start"
                  type="datetime-local"
                  name="started_at"
                  value={form.started_at}
                  onChange={updateField}
                  disabled={loading}
                />
              </div>

              <div className="investigation-field">
                <label htmlFor="incident-end">Ended At</label>

                <input
                  id="incident-end"
                  type="datetime-local"
                  name="ended_at"
                  value={form.ended_at}
                  onChange={updateField}
                  disabled={loading}
                />
              </div>
            </div>

            <div className="investigation-divider" />

            <div className="investigation-section-header">
              <div className="investigation-section-icon">
                <ClipboardList size={19} />
              </div>

              <div>
                <h2>Evidence & Logs</h2>
                <p>Upload files to support the investigation.</p>
              </div>
            </div>

            <label
              className="evidence-upload-area"
              htmlFor="evidence-files"
            >
              <input
                id="evidence-files"
                type="file"
                accept=".json,.jsonl,.csv,.txt,.log"
                multiple
                onChange={handleFileChange}
                disabled={loading}
              />

              <div className="evidence-upload-icon">
                <Upload size={23} />
              </div>

              <h3>Upload investigation evidence</h3>

              <p>
                Select files here or <span>browse files</span>
              </p>

              <small>
                Supported formats: JSON, JSONL, CSV, TXT, LOG
              </small>
            </label>

            {files.length > 0 && (
              <div className="evidence-file-list">
                <div className="evidence-file-list-heading">
                  Selected files ({files.length})
                </div>

                {files.map((file, index) => (
                  <div
                    className="evidence-file-item"
                    key={`${file.name}-${file.size}-${index}`}
                  >
                    <FileText size={18} />

                    <div className="evidence-file-info">
                      <strong>{file.name}</strong>
                      <span>{(file.size / 1024).toFixed(1)} KB</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFile(index)}
                      aria-label={`Remove ${file.name}`}
                      disabled={loading}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {uploadSummary && (
              <div className="investigation-notice">
                <Info size={17} />

                <span>
                  Evidence upload: {uploadSummary.inserted_count ?? 0} inserted,
                  {" "}{uploadSummary.updated_count ?? 0} updated,
                  {" "}{uploadSummary.skipped_count ?? 0} skipped.
                </span>
              </div>
            )}

            {error && (
              <div className="investigation-notice">
                <AlertTriangle size={17} />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div className="investigation-notice">
                <CheckCircle2 size={17} />
                <span>{notice}</span>
              </div>
            )}

            <div className="investigation-submit-area">
              <div className="investigation-submit-note">
                <ShieldCheck size={16} />
                Review incident details before starting.
              </div>

              <button
                className="start-investigation-button"
                type="submit"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <LoaderCircle size={17} />
                    Starting...
                  </>
                ) : (
                  <>
                    <Play size={17} fill="currentColor" />
                    Start AI Investigation
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* RIGHT SIDE WORKSPACE */}
        <aside className="investigation-side-column">

          {/* AI ENGINE CARD */}
          <div className="investigation-ai-card">
            <div className="investigation-ai-card-top">
              <span>
                <Sparkles size={15} />
                ROOTWAVE INTELLIGENCE
              </span>

              <span className="ai-ready-indicator">
                {engineStatus}
              </span>
            </div>

            <div className="investigation-ai-visual">
              <AICore3D />
            </div>

            <h2>AI Investigation Engine</h2>

            <p>
              Analyze operational evidence, identify patterns
              and explore potential root causes.
            </p>

            <div className="investigation-capability">
              <div>
                <Activity size={17} />
                <span>Evidence Analysis</span>
              </div>

              <div>
                <BrainCircuit size={17} />
                <span>Hypothesis Generation</span>
              </div>

              <div>
                <ShieldCheck size={17} />
                <span>Root Cause Insights</span>
              </div>
            </div>
          </div>

          {/* INVESTIGATION PROGRESS CARD */}
          <div className="investigation-progress-card">
            <div className="investigation-progress-heading">
              <div className="investigation-section-icon">
                <Activity size={18} />
              </div>

              <div>
                <h3>Investigation Progress</h3>
                <span>Workflow status</span>
              </div>
            </div>

            <div className="investigation-empty-state">
              {incidentId ? (
                <>
                  <div className="investigation-empty-icon">
                    {isFailed || isPartial ? (
                      <AlertTriangle size={22} />
                    ) : outcome === "COMPLETED" ||
                      outcome === "AWAITING_REVIEW" ? (
                      <CheckCircle2 size={22} />
                    ) : outcome === "RUNNING" ? (
                      <LoaderCircle size={22} />
                    ) : (
                      <Clock3 size={22} />
                    )}
                  </div>

                  <h4>{status}</h4>
                  <p>Incident ID: {incidentId}</p>

                  {backendError && <p>{backendError}</p>}
                </>
              ) : (
                <>
                  <div className="investigation-empty-icon">
                    <Clock3 size={22} />
                  </div>

                  <h4>Awaiting Investigation</h4>

                  <p>
                    Investigation progress will appear here after
                    you start an investigation.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* NEW INVESTIGATION WORKFLOW CARD */}
          <div className="investigation-workflow-card">
            <div className="investigation-progress-heading">
              <div className="investigation-section-icon">
                <BrainCircuit size={18} />
              </div>

              <div>
                <h3>Investigation Workflow</h3>
                <span>How RootWave analyzes an incident</span>
              </div>
            </div>

            <div className="investigation-workflow-list">
              <div className="investigation-workflow-item">
                <div className="workflow-step-icon">
                  <ClipboardList size={16} />
                </div>

                <div>
                  <h4>Incident Received</h4>
                  <p>Incident details are collected.</p>
                </div>
              </div>

              <div className="investigation-workflow-item">
                <div className="workflow-step-icon">
                  <Activity size={16} />
                </div>

                <div>
                  <h4>Evidence Analysis</h4>
                  <p>Logs and evidence are examined.</p>
                </div>
              </div>

              <div className="investigation-workflow-item">
                <div className="workflow-step-icon">
                  <BrainCircuit size={16} />
                </div>

                <div>
                  <h4>Hypothesis Generation</h4>
                  <p>Potential root causes are explored.</p>
                </div>
              </div>

              <div className="investigation-workflow-item">
                <div className="workflow-step-icon">
                  <ShieldCheck size={16} />
                </div>

                <div>
                  <h4>Results Consolidation</h4>
                  <p>Findings are organized for review.</p>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* INVESTIGATION REPORT */}
      <div className="investigation-results-card">
        <div className="investigation-progress-heading">
          <div className="investigation-results-title">
            <h3>Investigation Results</h3>
            <span>Live investigation report</span>
          </div>
        </div>

        <div className="investigation-report-container">
          <InvestigationReport
            investigationState={investigationState}
          />
        </div>
      </div>

      {/* DISCLAIMER */}
      <p className="assistant-disclaimer">
        AI-generated investigation findings should be reviewed
        and verified before taking operational action.
      </p>
    </div>
  );
}
