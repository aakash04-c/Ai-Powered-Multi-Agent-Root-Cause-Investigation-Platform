
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock3,
  Loader2,
  Plus,
  RefreshCw,
  ArrowUpRight,
  Trash2,
  X,
} from "lucide-react";

import { deleteIncident, listIncidents } from "../api/client";
import { SeverityBadge, IncidentStatusBadge } from "../components/StatusBadge";
import "./DashboardPage.css";

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function MetricCard({ label, value, description, icon: Icon }) {
  return (
    <article className="dashboard-metric">
      <div className="dashboard-metric-top">
        <p className="dashboard-metric-label">{label}</p>

        <div className="dashboard-metric-icon">
          <Icon size={19} />
        </div>
      </div>

      <p className="dashboard-metric-value">{value}</p>
      <p className="dashboard-metric-description">{description}</p>
    </article>
  );
}

function NewIncidentButton({ children = "New Incident" }) {
  return (
    <Link
      to="/dashboard/incidents/new"
      className="dashboard-action dashboard-action-primary"
    >
      <Plus size={16} />
      {children}
    </Link>
  );
}

/* Custom geometric AI-core symbol */
function AICoreSymbol() {
  return (
    <svg
      viewBox="0 0 100 100"
      width="48"
      height="48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="RootWave AI core"
      role="img"
    >
      {/* Outer hexagonal structure */}
      <path
        d="M50 5 L87 26.5 L87 69.5 L50 91 L13 69.5 L13 26.5 Z"
        stroke="white"
        strokeWidth="3"
        strokeLinejoin="round"
        opacity="0.95"
      />

      {/* Inner geometric structure */}
      <path
        d="M50 20 L74 34 L74 62 L50 76 L26 62 L26 34 Z"
        stroke="white"
        strokeWidth="2"
        strokeLinejoin="round"
        opacity="0.65"
      />

      {/* Connected nodes */}
      <path
        d="M50 20 V39 M74 34 L61 43 M74 62 L61 57 M50 76 V61 M26 62 L39 57 M26 34 L39 43"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
      />

      {/* Central AI core */}
      <circle
        cx="50"
        cy="50"
        r="11"
        fill="white"
        fillOpacity="0.18"
        stroke="white"
        strokeWidth="2.5"
      />

      <circle cx="50" cy="50" r="4" fill="white" />

      {/* Outer connection points */}
      <circle cx="50" cy="5" r="3" fill="white" />
      <circle cx="87" cy="26.5" r="3" fill="white" />
      <circle cx="87" cy="69.5" r="3" fill="white" />
      <circle cx="50" cy="91" r="3" fill="white" />
      <circle cx="13" cy="69.5" r="3" fill="white" />
      <circle cx="13" cy="26.5" r="3" fill="white" />
    </svg>
  );
}

export default function DashboardPage() {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteNotice, setDeleteNotice] = useState("");
  const [deleteError, setDeleteError] = useState("");

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setDeleteError("");
    setDeleteNotice("");

    try {
      await deleteIncident(deleteTarget.incident_id);

      const removedTitle = deleteTarget.title || deleteTarget.incident_id;

      setIncidents((prev) =>
        prev.filter(
          (item) => item.incident_id !== deleteTarget.incident_id
        )
      );

      setDeleteTarget(null);
      setDeleteNotice(`Deleted incident "${removedTitle}".`);
    } catch (err) {
      setDeleteError(err.message || "Unable to delete incident.");
    } finally {
      setDeleting(false);
    }
  };

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await listIncidents({ limit: 100, offset: 0 });
      setIncidents(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Unable to load incidents.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  const metrics = useMemo(
    () => ({
      total: incidents.length,
      open: incidents.filter((item) => item.status === "OPEN").length,
      investigating: incidents.filter(
        (item) => item.status === "INVESTIGATING"
      ).length,
      resolved: incidents.filter(
        (item) => item.status === "RESOLVED" || item.status === "CLOSED"
      ).length,
    }),
    [incidents]
  );

  const recentIncidents = [...incidents]
    .sort(
      (a, b) =>
        new Date(b.created_at || 0) - new Date(a.created_at || 0)
    )
    .slice(0, 5);

  return (
    <div className="dashboard-page">

      {/* Dashboard heading */}
      <section className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">
            RootWave / Operations Center
          </p>

          <h1 className="dashboard-title">
            Dashboard Overview
          </h1>

          <p className="dashboard-subtitle">
            Monitor production incidents and investigation activity.
          </p>
        </div>

        <div className="dashboard-actions">
          <button
            type="button"
            onClick={loadIncidents}
            disabled={loading}
            className="dashboard-action"
          >
            <RefreshCw
              size={15}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>

          <NewIncidentButton />
        </div>
      </section>

      {/* Error message */}
      {error && (
        <div className="dashboard-message dashboard-message-error">
          <AlertCircle size={18} />

          <div>
            <p className="font-semibold">
              Unable to load dashboard data
            </p>

            <p className="mt-1">{error}</p>

            <button
              type="button"
              onClick={loadIncidents}
              className="mt-2 font-semibold underline"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Delete error */}
      {deleteError && (
        <div className="dashboard-message dashboard-message-error justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{deleteError}</span>
          </div>

          <button
            type="button"
            onClick={() => setDeleteError("")}
            aria-label="Dismiss delete error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Delete success */}
      {deleteNotice && (
        <div
          role="status"
          className="dashboard-message dashboard-message-success justify-between"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>{deleteNotice}</span>
          </div>

          <button
            type="button"
            onClick={() => setDeleteNotice("")}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Metrics */}
      <section className="dashboard-metrics">
        <MetricCard
          label="Total incidents"
          value={loading ? "—" : metrics.total}
          description="Incidents recorded"
          icon={Activity}
        />

        <MetricCard
          label="Open incidents"
          value={loading ? "—" : metrics.open}
          description="Awaiting investigation"
          icon={AlertCircle}
        />

        <MetricCard
          label="Investigating"
          value={loading ? "—" : metrics.investigating}
          description="Currently being investigated"
          icon={Clock3}
        />

        <MetricCard
          label="Resolved / Closed"
          value={loading ? "—" : metrics.resolved}
          description="Completed incidents"
          icon={CheckCircle2}
        />
      </section>

      {/* Operations feature panel */}
      <section className="dashboard-feature">
        <div className="dashboard-feature-copy">
          <p className="dashboard-feature-label">
            <Activity size={13} className="inline mr-2" />
            RootWave Intelligence
          </p>

          <h2 className="dashboard-feature-title">
            Your operations, connected.
            <br />
            Your incidents, understood.
          </h2>

          <p className="dashboard-feature-description">
            Track production incidents, follow investigation progress
            and bring operational intelligence into one workspace.
          </p>
        </div>

        <div className="dashboard-feature-visual">
          <div className="dashboard-orbit">
            <div className="dashboard-orbit-core">
              <AICoreSymbol />
            </div>
          </div>
        </div>
      </section>

      {/* Recent incidents */}
      <section className="dashboard-recent">
        <div className="dashboard-recent-header">
          <div>
            <h2 className="dashboard-recent-title">
              Recent incidents
            </h2>

            <p className="dashboard-recent-subtitle">
              Latest production incidents from your records
            </p>
          </div>

          <Link to="/dashboard/incidents" className="dashboard-view-all">
            View all incidents
            <ArrowUpRight size={15} />
          </Link>
        </div>

        {loading ? (
          <div className="dashboard-empty">
            <Loader2
              size={24}
              className="mx-auto animate-spin text-accent"
            />

            <p className="mt-3 text-sm text-muted">
              Loading incident records...
            </p>
          </div>
        ) : recentIncidents.length === 0 ? (
          <div className="dashboard-empty">
            <div className="dashboard-empty-icon">
              <Activity size={25} />
            </div>

            <h3 className="dashboard-empty-title">
              No incidents recorded yet
            </h3>

            <p className="dashboard-empty-text">
              Create an incident to begin your first investigation.
            </p>

            <div className="mt-5">
              <NewIncidentButton>
                Create incident
              </NewIncidentButton>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="dashboard-table">
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Service</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>

              <tbody>
                {recentIncidents.map((incident) => (
                  <tr key={incident.incident_id}>
                    <td>
                      <Link
                        to={`/dashboard/incidents/${incident.incident_id}`}
                        className="dashboard-incident-link"
                      >
                        {incident.title || "Untitled incident"}
                      </Link>

                      <p className="dashboard-incident-id">
                        {incident.incident_id}
                      </p>
                    </td>

                    <td className="text-muted">
                      {incident.affected_service || "—"}
                    </td>

                    <td>
                      <SeverityBadge severity={incident.severity} />
                    </td>

                    <td>
                      <IncidentStatusBadge status={incident.status} />
                    </td>

                    <td className="text-muted text-xs">
                      {formatDate(incident.created_at)}
                    </td>

                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError("");
                          setDeleteTarget(incident);
                        }}
                        title="Delete incident"
                        aria-label={`Delete incident ${
                          incident.title || incident.incident_id
                        }`}
                        className="dashboard-delete-button"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Delete confirmation */}
      {deleteTarget && (
        <div
          className="dashboard-dialog-backdrop"
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm incident deletion"
            className="dashboard-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-ink">
                  Delete incident?
                </h3>

                <p className="mt-2 text-sm text-muted leading-6">
                  This will permanently remove{" "}
                  <span className="font-semibold text-ink">
                    {deleteTarget.title || "this incident"}
                  </span>
                  , along with all uploaded evidence, chunks, and
                  investigation state.
                </p>
              </div>

              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close dialog"
                className="p-1 text-muted hover:text-ink"
              >
                <X size={17} />
              </button>
            </div>

            <p className="mt-4 rounded-lg border border-border bg-surface-muted px-3 py-3 font-mono text-xs text-muted break-all">
              {deleteTarget.incident_id}
            </p>

            {deleteError && (
              <p className="mt-3 text-xs text-danger">
                {deleteError}
              </p>
            )}

            <div className="dashboard-dialog-actions">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="dashboard-action"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="dashboard-action dashboard-action-primary"
                style={{
                  background: "linear-gradient(145deg, #bd5550, #963b38)",
                  borderColor: "#963b38",
                  boxShadow: "0 4px 0 #78302e !important",
                }}
              >
                {deleting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Delete incident
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
