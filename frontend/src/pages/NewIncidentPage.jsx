
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, FileJson, Loader2 } from "lucide-react";
import { createIncident } from "../api/client";
import { ErrorBanner } from "../components/StateFeedback";

const SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4", "UNKNOWN"];

function normalizeSeverity(raw) {
  if (!raw || typeof raw !== "string") return "UNKNOWN";
  const upper = raw.trim().toUpperCase();
  if (SEVERITIES.includes(upper)) return upper;
  if (upper === "CRITICAL" || upper === "P0" || upper === "1") return "SEV1";
  if (upper === "HIGH" || upper === "P1" || upper === "2") return "SEV2";
  if (upper === "MEDIUM" || upper === "P2" || upper === "3") return "SEV3";
  if (upper === "LOW" || upper === "P3" || upper === "4") return "SEV4";
  return "UNKNOWN";
}

function toDatetimeLocalValue(raw) {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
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
        record.title || record.summary || record.name || record.alert_name || "";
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
      if (isoStartedAt && parsedEnd.getTime() < new Date(isoStartedAt).getTime()) {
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
    <div className="max-w-4xl mx-auto space-y-5 py-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            to="/dashboard/incidents"
            className="inline-flex items-center gap-1.5 text-[12px] text-muted hover:text-ink"
          >
            <ArrowLeft size={16} />
            <span>Back to incidents</span>
          </Link>

          <h1 className="rw-serif mt-2 text-[22px] font-normal text-ink tracking-tight">
            Register New Incident
          </h1>

          <p className="text-[12px] text-muted mt-0.5">
            Enter incident details manually or auto-fill from a JSON file for demo.
          </p>
        </div>

        <div>
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleJsonUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-ink bg-surface border border-border-strong rounded-[5px] hover:bg-neutral-bg cursor-pointer"
          >
            <FileJson size={15} className="text-accent" />
            <span>Auto-Fill from JSON</span>
          </button>
        </div>
      </div>

      {autoFillInfo && (
        <div className="px-3 py-2 bg-success-bg border border-success-border rounded-[6px] text-[12px] font-medium text-success">
          {autoFillInfo}
        </div>
      )}

      {error && <ErrorBanner error={error} />}

      <form
        onSubmit={handleSubmit}
        className="bg-surface border border-border rounded-[8px] p-6 space-y-5"
      >
        <div>
          <label
            htmlFor="incident-title"
            className="block text-[13px] font-medium text-ink mb-1.5"
          >
            Incident Title <span className="text-danger">*</span>
          </label>
          <input
            id="incident-title"
            type="text"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Order service unavailable after deployment"
            className="w-full px-3.5 py-2 text-[14px] bg-surface border border-border rounded-[5px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
          />
        </div>

        <div>
          <label
            htmlFor="incident-description"
            className="block text-[13px] font-medium text-ink mb-1.5"
          >
            Incident Description <span className="text-danger">*</span>
          </label>
          <textarea
            id="incident-description"
            required
            rows={6}
            value={originalText}
            onChange={(e) => setOriginalText(e.target.value)}
            placeholder="Describe what happened, the observed symptoms, and the impact..."
            className="w-full px-3.5 py-2 text-[14px] bg-surface border border-border rounded-[5px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="incident-service"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Affected Service
            </label>
            <input
              id="incident-service"
              type="text"
              value={affectedService}
              onChange={(e) => setAffectedService(e.target.value)}
              placeholder="e.g. order-service"
              className="w-full px-3.5 py-2 text-[14px] bg-surface border border-border rounded-[5px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="incident-severity"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Severity Level
            </label>
            <select
              id="incident-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full px-3 py-2 text-[14px] bg-surface border border-border rounded-[5px] text-text focus:outline-none focus:border-accent"
            >
              {SEVERITIES.map((sev) => (
                <option key={sev} value={sev}>
                  {sev}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="incident-started-at"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              Start Date & Time
            </label>
            <input
              id="incident-started-at"
              type="datetime-local"
              value={startedAt}
              onChange={(e) => setStartedAt(e.target.value)}
              className="w-full px-3 py-2 text-[14px] bg-surface border border-border rounded-[5px] text-text focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="incident-ended-at"
              className="block text-[13px] font-medium text-ink mb-1.5"
            >
              End Date & Time <span className="text-muted font-normal">(Optional)</span>
            </label>
            <input
              id="incident-ended-at"
              type="datetime-local"
              value={endedAt}
              onChange={(e) => setEndedAt(e.target.value)}
              className="w-full px-3 py-2 text-[14px] bg-surface border border-border rounded-[5px] text-text focus:outline-none focus:border-accent"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Link
            to="/dashboard/incidents"
            className="px-3 py-1.5 text-[13px] font-medium text-muted bg-surface border border-border rounded-[5px] hover:bg-neutral-bg hover:text-ink"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium text-accent-contrast bg-accent hover:bg-accent-hover rounded-[5px] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            <span>{submitting ? "Creating..." : "Create Incident"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

