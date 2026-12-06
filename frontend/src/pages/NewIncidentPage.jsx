
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { createIncident } from "../api/client";
import { ErrorBanner } from "../components/StateFeedback";

const SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4", "UNKNOWN"];

export default function NewIncidentPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [originalText, setOriginalText] = useState("");
  const [affectedService, setAffectedService] = useState("");
  const [severity, setSeverity] = useState("UNKNOWN");
  const [startedAt, setStartedAt] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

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

    setSubmitting(true);
    try {
      const created = await createIncident({
        title: title.trim(),
        original_text: originalText.trim(),
        affected_service: affectedService.trim() || undefined,
        severity,
        started_at: isoStartedAt,
      });
      navigate(`/incidents/${created.incident_id}`);
    } catch (err) {
      setError(err.message || "Failed to create incident");
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-[12px] text-muted hover:text-ink"
        >
          <ArrowLeft size={16} />
          <span>Back to incidents</span>
        </Link>

        <h1 className="rw-serif mt-2 text-[22px] font-normal text-ink tracking-tight">
          Register New Incident
        </h1>

        <p className="text-[12px] text-muted mt-0.5">
          Enter the incident details before adding supporting evidence.
        </p>
      </div>

      {error && <ErrorBanner error={error} />}

      <form
        onSubmit={handleSubmit}
        className="bg-surface border border-border rounded-[8px] p-4 space-y-4"
      >
        <div>
          <label
            htmlFor="incident-title"
            className="block text-[12px] font-medium text-ink mb-1"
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
            className="w-full px-3 py-1.5 text-[13px] bg-surface border border-border rounded-[4px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
          />
        </div>

        <div>
          <label
            htmlFor="incident-description"
            className="block text-[12px] font-medium text-ink mb-1"
          >
            Incident Description <span className="text-danger">*</span>
          </label>
          <textarea
            id="incident-description"
            required
            rows={4}
            value={originalText}
            onChange={(e) => setOriginalText(e.target.value)}
            placeholder="Describe what happened, the observed symptoms, and the impact..."
            className="w-full px-3 py-1.5 text-[13px] bg-surface border border-border rounded-[4px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="incident-service"
              className="block text-[12px] font-medium text-ink mb-1"
            >
              Affected Service
            </label>
            <input
              id="incident-service"
              type="text"
              value={affectedService}
              onChange={(e) => setAffectedService(e.target.value)}
              placeholder="e.g. order-service"
              className="w-full px-3 py-1.5 text-[13px] bg-surface border border-border rounded-[4px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="incident-severity"
              className="block text-[12px] font-medium text-ink mb-1"
            >
              Severity Level
            </label>
            <select
              id="incident-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              className="w-full px-2.5 py-1.5 text-[13px] bg-surface border border-border rounded-[4px] text-text focus:outline-none focus:border-accent"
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
              className="block text-[12px] font-medium text-ink mb-1"
            >
              Start Date & Time
            </label>
            <input
              id="incident-started-at"
              type="datetime-local"
              value={startedAt}
              onChange={(e) => setStartedAt(e.target.value)}
              className="w-full px-2.5 py-1.5 text-[13px] bg-surface border border-border rounded-[4px] text-text focus:outline-none focus:border-accent"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Link
            to="/incidents"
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

