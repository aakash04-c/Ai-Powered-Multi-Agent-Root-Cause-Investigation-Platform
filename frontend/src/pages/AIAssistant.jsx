
import { useEffect, useState } from "react";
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
];

function getStatus(data) {
  if (!data || typeof data !== "object") {
    return "Processing";
  }

  const stageStatuses = [
    data.orchestration_status,
    data.aggregation_status,
    data.contradiction_status,
  ];

  const hasFailedStage = stageStatuses.some(
    (value) =>
      typeof value === "string" &&
      ["FAILED", "ERROR", "CANCELLED"].includes(value.toUpperCase())
  );

  if (hasFailedStage) {
    return "FAILED";
  }

  if (
    data.run_error ||
    data.orchestration_error ||
    data.aggregation_error ||
    data.contradiction_error
  ) {
    return "FAILED";
  }

  if (data.is_running === true) {
    return "INVESTIGATING";
  }

  const value =
    data.workflow_status ||
    data.status ||
    data.state ||
    data.workflow?.status;

  return typeof value === "string" ? value : "Processing";
}

function isTerminal(data) {
  if (!data || typeof data !== "object") {
    return false;
  }

  const status = getStatus(data).toLowerCase();

  if (terminalStatuses.some((item) => status.includes(item))) {
    return true;
  }

  if (data.is_running === false) {
    const stages = [
      data.orchestration_status,
      data.aggregation_status,
      data.contradiction_status,
    ];

    const hasFailedStage = stages.some(
      (value) =>
        typeof value === "string" &&
        ["FAILED", "ERROR", "CANCELLED"].includes(value.toUpperCase())
    );

    if (hasFailedStage || data.run_error) {
      return true;
    }
  }

  return false;
}

function getBackendError(data) {
  if (!data || typeof data !== "object") {
    return "";
  }

  return (
    data.run_error ||
    data.orchestration_error ||
    data.aggregation_error ||
    data.contradiction_error ||
    data.error ||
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

      const newIncidentId = created.incident_id;

      if (!newIncidentId) {
        throw new Error(
          "Incident was created but no incident ID was returned."
        );
      }

      setIncidentId(newIncidentId);

      // 2. Upload evidence if files were selected.
      if (files.length > 0) {
        const uploadResult = await uploadEvidence(
          newIncidentId,
          files,
          { deduplicate: true }
        );

        setUploadSummary(uploadResult);
      }

      // 3. Start background investigation.
      const startResult = await runInvestigation(
        newIncidentId,
        { background: true }
      );

      setInvestigationState(startResult);

      if (isTerminal(startResult) && getStatus(startResult) === "FAILED") {
        setError(
          getBackendError(startResult) ||
          "The investigation workflow failed."
        );
      } else {
        setNotice("Investigation request accepted by the backend.");
      }
    } catch (err) {
      setError(err.message || "Unable to start investigation.");
    } finally {
      setLoading(false);
    }
  };

  // 4. Poll backend for investigation progress.
  useEffect(() => {
    if (!incidentId) return;

    let active = true;
    let timer = null;
    let attempts = 0;
    let requestInProgress = false;

    const pollState = async () => {
      if (!active || requestInProgress || attempts >= 120) {
        return;
      }

      requestInProgress = true;

      try {
        const result = await getInvestigationState(incidentId);

        if (!active) return;

        setInvestigationState(result);
        attempts += 1;

        const failed = getStatus(result) === "FAILED";

        if (failed) {
          setError(
            getBackendError(result) ||
            "The backend investigation workflow failed."
          );
          setNotice("");
          clearInterval(timer);
        } else if (isTerminal(result)) {
          setNotice("Investigation workflow finished.");
          clearInterval(timer);
        } else if (attempts >= 120) {
          setNotice(
            "Status polling limit reached. The incident is still available for review."
          );
          clearInterval(timer);
        }
      } catch (err) {
        if (active) {
          setError(
            `Unable to refresh investigation status: ${err.message}`
          );
          clearInterval(timer);
        }
      } finally {
        requestInProgress = false;
      }
    };

    timer = setInterval(pollState, 2500);
    pollState();

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [incidentId]);

  const status = getStatus(investigationState);
  const backendError = getBackendError(investigationState);

  const engineStatus = loading
    ? "STARTING"
    : status === "FAILED"
      ? "FAILED"
      : investigationState
        ? isTerminal(investigationState)
          ? "COMPLETED"
          : "INVESTIGATING"
        : "READY";

  const isFailed = status === "FAILED";

  return (
    <div className="assistant-workspace">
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

      <div className="investigation-layout">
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

        <aside className="investigation-side-column">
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
              <div><Activity size={17} /><span>Evidence Analysis</span></div>
              <div><BrainCircuit size={17} /><span>Hypothesis Generation</span></div>
              <div><ShieldCheck size={17} /><span>Root Cause Insights</span></div>
            </div>
          </div>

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
                    {isFailed ? (
                      <AlertTriangle size={22} />
                    ) : isTerminal(investigationState) ? (
                      <CheckCircle2 size={22} />
                    ) : (
                      <LoaderCircle size={22} />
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

          <div className="investigation-results-card">
            <div className="investigation-progress-heading">
              <div className="investigation-section-icon">
                <CheckCircle2 size={18} />
              </div>
              <div>
                <h3>Investigation Results</h3>
                <span>Backend response</span>
              </div>
            </div>

            <div className="investigation-empty-state compact">
              {investigationState ? (
                <pre className="assistant-json-result">
                  {JSON.stringify(investigationState, null, 2)}
                </pre>
              ) : (
                <p>
                  Root cause hypotheses, evidence correlations,
                  confidence scores and recommendations will appear
                  here when the backend returns them.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      <p className="assistant-disclaimer">
        AI-generated investigation findings should be reviewed
        and verified before taking operational action.
      </p>
    </div>
  );
}
