
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  FileJson,
  Loader2,
  UploadCloud,
  Activity,
  Server,
  ShieldAlert,
  CalendarClock,
  FileText,
  Sparkles,
  CheckCircle2,
} from "lucide-react";

import { createIncident } from "../api/client";
import { ErrorBanner } from "../components/StateFeedback";
import "./NewIncidentPage.css";

const SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4", "UNKNOWN"];

function normalizeSeverity(raw) {
  if (!raw || typeof raw !== "string") return "UNKNOWN";

  const upper = raw.trim().toUpperCase();

  if (SEVERITIES.includes(upper)) return upper;
  if (["CRITICAL", "P0", "1"].includes(upper)) return "SEV1";
  if (["HIGH", "P1", "2"].includes(upper)) return "SEV2";
  if (["MEDIUM", "P2", "3"].includes(upper)) return "SEV3";
  if (["LOW", "P3", "4"].includes(upper)) return "SEV4";

  return "UNKNOWN";
}

function toDatetimeLocalValue(raw) {
  if (!raw) return "";

  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";

  const pad = (n) => String(n).padStart(2, "0");

  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
    d.getDate()
  )}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function NewIncidentPage() {
  const navigate = useNavigate();
  const jsonInputRef = useRef(null);

  const [title, setTitle] = useState("");
  const [originalText, setOriginalText] = useState("");
  const [affectedService, setAffectedService] = useState("");
  const [severity, setSeverity] = useState("UNKNOWN");
  const [startedAt, setStartedAt] = useState("");
  const [endedAt, setEndedAt] = useState("");

  const [autoFillInfo, setAutoFillInfo] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleJsonUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setAutoFillInfo(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const record = Array.isArray(parsed) ? parsed[0] : parsed;

      if (!record || typeof record !== "object") {
        setError("JSON file must contain an object or an array of objects.");
        return;
      }

      const nextTitle =
        record.title ||
        record.summary ||
        record.name ||
        record.alert_name ||
        "";

      const nextDesc =
        record.original_text ||
        record.description ||
        record.message ||
        record.details ||
        record.summary ||
        JSON.stringify(record, null, 2);

      const nextService =
        record.affected_service ||
        record.service ||
        record.service_name ||
        record.app ||
        "";

      const nextSeverity = normalizeSeverity(
        record.severity || record.priority
      );

      const nextStartedAt = toDatetimeLocalValue(
        record.started_at ||
          record.event_time ||
          record.timestamp ||
          record.created_at
      );

      const nextEndedAt = toDatetimeLocalValue(
        record.ended_at || record.resolved_at
      );

      if (nextTitle) setTitle(String(nextTitle).slice(0, 200));
      if (nextDesc) setOriginalText(String(nextDesc));

      setAffectedService(nextService ? String(nextService) : "");
      setSeverity(nextSeverity);
      setStartedAt(nextStartedAt);
      setEndedAt(nextEndedAt);

      setAutoFillInfo(`Auto-filled from ${file.name}`);
    } catch {
      setError(`Could not parse "${file.name}" as valid JSON.`);
    } finally {
      if (jsonInputRef.current) {
        jsonInputRef.current.value = "";
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Title is required.");
      return;
    }

    if (!originalText.trim()) {
      setError("Description is required.");
      return;
    }

    let isoStartedAt = undefined;

    if (startedAt) {
      const parsed = new Date(startedAt);

      if (Number.isNaN(parsed.getTime())) {
        setError("Started at must be a valid date and time.");
        return;
      }

      isoStartedAt = parsed.toISOString();
    }

    let isoEndedAt = undefined;

    if (endedAt) {
      const parsedEnd = new Date(endedAt);

      if (Number.isNaN(parsedEnd.getTime())) {
        setError("Ended at must be a valid date and time.");
        return;
      }

      if (
        isoStartedAt &&
        parsedEnd.getTime() < new Date(isoStartedAt).getTime()
      ) {
        setError("End date & time must be after or equal to start date & time.");
        return;
      }

      isoEndedAt = parsedEnd.toISOString();
    }

    setSubmitting(true);

    try {
      const created = await createIncident({
        title: title.trim(),
        original_text: originalText.trim(),
        affected_service: affectedService.trim() || undefined,
        severity,
        started_at: isoStartedAt,
        ended_at: isoEndedAt,
      });

      navigate(`/dashboard/incidents/${created.incident_id}`);
    } catch (err) {
      setError(err.message || "Failed to create incident");
      setSubmitting(false);
    }
  };

  return (
    <div className="new-incident-page">
      <div className="ni-page-header">
        <div>
          <Link to="/dashboard/incidents" className="ni-back-link">
            <ArrowLeft size={16} />
            Back to incidents
          </Link>

          <div className="ni-heading-row">
            <div className="ni-heading-icon">
              <Activity size={24} />
            </div>

            <div>
              <h1>Register New Incident</h1>
              <p>
                Capture the incident details and prepare it for AI-powered
                investigation.
              </p>
            </div>
          </div>
        </div>

        <div className="ni-status-chip">
          <span className="ni-status-dot" />
          New incident
        </div>
      </div>

      <div className="ni-intro-card">
        <div className="ni-intro-icon">
          <Sparkles size={21} />
        </div>

        <div>
          <h3>Start an investigation with RootWave AI</h3>
          <p>
            Provide accurate incident information so the investigation
            workflow can analyze the event and its potential impact.
          </p>
        </div>
      </div>

      {autoFillInfo && (
        <div className="ni-success-message">
          <CheckCircle2 size={18} />
          <span>{autoFillInfo}</span>
        </div>
      )}

      {error && <ErrorBanner error={error} />}

      <form onSubmit={handleSubmit} className="ni-form">
        <div className="ni-form-section">
          <div className="ni-section-heading">
            <div className="ni-section-icon">
              <FileText size={19} />
            </div>

            <div>
              <h2>Incident information</h2>
              <p>Describe what happened and how the incident affects your system.</p>
            </div>
          </div>

          <div className="ni-field">
            <label htmlFor="incident-title">
              Incident title <span>*</span>
            </label>

            <input
              id="incident-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Payment Gateway Failure"
            />

            <small>Give your incident a short, descriptive title.</small>
          </div>

          <div className="ni-field">
            <label htmlFor="incident-description">
              Incident description <span>*</span>
            </label>

            <textarea
              id="incident-description"
              required
              rows={6}
              value={originalText}
              onChange={(e) => setOriginalText(e.target.value)}
              placeholder="Describe what happened, observed symptoms, error messages and business impact..."
            />

            <small>
              Include relevant details that can help with root-cause investigation.
            </small>
          </div>
        </div>

        <div className="ni-form-divider" />

        <div className="ni-form-section">
          <div className="ni-section-heading">
            <div className="ni-section-icon">
              <Server size={19} />
            </div>

            <div>
              <h2>Service and severity</h2>
              <p>Identify the affected service and incident priority.</p>
            </div>
          </div>

          <div className="ni-field-grid">
            <div className="ni-field">
              <label htmlFor="incident-service">
                Affected service
              </label>

              <div className="ni-input-with-icon">
                <Server size={17} />
                <input
                  id="incident-service"
                  type="text"
                  value={affectedService}
                  onChange={(e) => setAffectedService(e.target.value)}
                  placeholder="e.g. payment-service"
                />
              </div>
            </div>

            <div className="ni-field">
              <label htmlFor="incident-severity">
                Severity level
              </label>

              <div className="ni-input-with-icon">
                <ShieldAlert size={17} />

                <select
                  id="incident-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                >
                  {SEVERITIES.map((sev) => (
                    <option key={sev} value={sev}>
                      {sev}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="ni-form-divider" />

        <div className="ni-form-section">
          <div className="ni-section-heading">
            <div className="ni-section-icon">
              <CalendarClock size={19} />
            </div>

            <div>
              <h2>Incident timeline</h2>
              <p>Specify when the incident started and ended, if known.</p>
            </div>
          </div>

          <div className="ni-field-grid">
            <div className="ni-field">
              <label htmlFor="incident-started-at">
                Start date & time
              </label>

              <input
                id="incident-started-at"
                type="datetime-local"
                value={startedAt}
                onChange={(e) => setStartedAt(e.target.value)}
              />
            </div>

            <div className="ni-field">
              <label htmlFor="incident-ended-at">
                End date & time
                <span className="ni-optional">Optional</span>
              </label>

              <input
                id="incident-ended-at"
                type="datetime-local"
                value={endedAt}
                onChange={(e) => setEndedAt(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="ni-form-divider" />

        <div className="ni-import-section">
          <div className="ni-section-heading">
            <div className="ni-section-icon">
              <FileJson size={19} />
            </div>

            <div>
              <h2>Import incident data</h2>
              <p>Already have incident information in JSON format?</p>
            </div>
          </div>

          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleJsonUpload}
            hidden
          />

          <button
            type="button"
            className="ni-upload-area"
            onClick={() => jsonInputRef.current?.click()}
          >
            <div className="ni-upload-icon">
              <UploadCloud size={25} />
            </div>

            <strong>Upload JSON file</strong>
            <span>Click to browse and auto-fill incident details</span>
            <small>Supported format: .json</small>
          </button>
        </div>

        <div className="ni-form-footer">
          <p>
            <span>*</span> Required fields
          </p>

          <div className="ni-form-actions">
            <Link to="/dashboard/incidents" className="ni-cancel-btn">
              Cancel
            </Link>

            <button
              type="submit"
              className="ni-submit-btn"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 size={17} className="ni-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <Activity size={17} />
                  Create Incident
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      <div className="ni-bottom-note">
        <ShieldAlert size={16} />
        <span>
          Incident information will be submitted to the RootWave investigation
          workflow.
        </span>
      </div>
    </div>
  );
}
