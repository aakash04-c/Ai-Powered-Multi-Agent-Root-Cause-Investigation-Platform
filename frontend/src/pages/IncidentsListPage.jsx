
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { deleteIncident, listIncidents } from "../api/client";
import IdPill from "../components/IdPill";
import {
  IncidentStatusBadge,
  SeverityBadge,
} from "../components/StatusBadge";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "../components/StateFeedback";
import { formatDateTime } from "../utils/format";

const PAGE_LIMIT = 50;
const SEVERITY_OPTIONS = ["ALL", "SEV1", "SEV2", "SEV3", "SEV4", "UNKNOWN"];
const STATUS_OPTIONS = ["ALL", "OPEN", "INVESTIGATING", "RESOLVED", "CLOSED"];

function NewIncidentButton() {
  return (
    <Link
      to="/incidents/new"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "8px",
        padding: "10px 16px",
        backgroundColor: "#263e5b",
        color: "#ffffff",
        fontSize: "13px",
        fontWeight: 600,
        borderRadius: "5px",
        textDecoration: "none",
        minWidth: "140px",
        position: "relative",
        zIndex: 10,
      }}
    >
      <Plus size={16} color="#ffffff" />
      <span
        style={{
          color: "#ffffff",
          display: "inline-block",
          visibility: "visible",
          opacity: 1,
        }}
      >
        New Incident
      </span>
    </Link>
  );
}

export default function IncidentsListPage() {
  const navigate = useNavigate();

  const [incidents, setIncidents] = useState([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteNotice, setDeleteNotice] = useState("");

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError("");
    setDeleteNotice("");

    try {
      await deleteIncident(deleteTarget.incident_id);
      const removedTitle = deleteTarget.title || deleteTarget.incident_id;
      setIncidents((prev) =>
        prev.filter((item) => item.incident_id !== deleteTarget.incident_id)
      );
      setDeleteTarget(null);
      setDeleteNotice(`Deleted incident "${removedTitle}".`);
    } catch (err) {
      setDeleteError(err.message || "Unable to delete incident.");
    } finally {
      setDeleting(false);
    }
  };

  const fetchPage = useCallback(async (targetOffset) => {
    setLoading(true);
    setError(null);

    try {
      const data = await listIncidents({
        limit: PAGE_LIMIT,
        offset: targetOffset,
      });

      setIncidents(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Unable to load incident records");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(offset);
  }, [fetchPage, offset]);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return incidents.filter((item) => {
      if (severityFilter !== "ALL" && item.severity !== severityFilter) {
        return false;
      }

      if (statusFilter !== "ALL" && item.status !== statusFilter) {
        return false;
      }

      if (!q) return true;

      const title = (item.title || "").toLowerCase();
      const service = (item.affected_service || "").toLowerCase();
      const id = (item.incident_id || "").toLowerCase();

      return title.includes(q) || service.includes(q) || id.includes(q);
    });
  }, [incidents, searchQuery, severityFilter, statusFilter]);

  const hasFilters =
    searchQuery.trim() !== "" ||
    severityFilter !== "ALL" ||
    statusFilter !== "ALL";

  const hasPrev = offset > 0;
  const hasNext = incidents.length === PAGE_LIMIT;

  return (
    <div className="space-y-4">
      {/* Page heading */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="rw-serif text-[22px] font-normal text-ink tracking-tight">
            Incident Records
          </h1>

          <p className="mt-0.5 text-[12px] text-muted">
            View and manage active and previous incidents
          </p>
        </div>

        <NewIncidentButton />
      </div>

      {/* Search and filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-border bg-surface p-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
          />

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by incident, service, or ID..."
            aria-label="Search incidents"
            className="w-full rounded-[4px] border border-border bg-bg py-1.5 pl-8 pr-3 text-[13px] text-text placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          aria-label="Filter by severity"
          className="rounded-[4px] border border-border bg-bg px-2.5 py-1.5 text-[13px] text-text focus:border-accent focus:outline-none"
        >
          {SEVERITY_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt === "ALL" ? "All Severities" : opt}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="rounded-[4px] border border-border bg-bg px-2.5 py-1.5 text-[13px] text-text focus:border-accent focus:outline-none"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt === "ALL" ? "All Statuses" : opt}
            </option>
          ))}
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setSeverityFilter("ALL");
              setStatusFilter("ALL");
            }}
            className="cursor-pointer px-2.5 py-1.5 text-[12px] text-muted hover:text-ink"
          >
            Clear Filters
          </button>
        )}
      </div>

      {error && (
        <ErrorBanner error={error} onRetry={() => fetchPage(offset)} />
      )}

      {deleteError && <ErrorBanner error={deleteError} />}

      {deleteNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-[6px] border border-success-border bg-success-bg px-3.5 py-2.5 text-[13px] text-success"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{deleteNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setDeleteNotice("")}
            aria-label="Dismiss notification"
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading incident records..." />
      ) : incidents.length === 0 && !error ? (
        <EmptyState
          title="No incidents found"
          description="There are no incident records yet. Create a new incident to add details and upload supporting evidence."
          action={<NewIncidentButton />}
        />
      ) : filteredIncidents.length === 0 ? (
        <EmptyState
          title="No matching records"
          description="Try changing your search or adjusting the severity and status filters."
        />
      ) : (
        <div className="overflow-hidden rounded-[8px] border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-surface-muted text-[12px] font-medium text-muted">
                  <th className="px-3 py-2">Incident</th>
                  <th className="w-36 px-3 py-2">Affected Service</th>
                  <th className="w-24 px-3 py-2">Severity</th>
                  <th className="w-28 px-3 py-2">Status</th>
                  <th className="w-40 px-3 py-2">Start Time</th>
                  <th className="w-40 px-3 py-2">Date Created</th>
                  <th className="w-16 px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border text-[13px]">
                {filteredIncidents.map((inc) => (
                  <tr
                    key={inc.incident_id}
                    onClick={() => navigate(`/incidents/${inc.incident_id}`)}
                    className="cursor-pointer hover:bg-bg"
                  >
                    <td className="px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <IdPill id={inc.incident_id} />

                        <Link
                          to={`/incidents/${inc.incident_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="truncate font-medium text-ink hover:text-accent"
                        >
                          {inc.title}
                        </Link>
                      </div>
                    </td>

                    <td className="max-w-[160px] truncate px-3 py-2 font-mono text-[12px] text-muted">
                      {inc.affected_service || "—"}
                    </td>

                    <td className="px-3 py-2">
                      <SeverityBadge severity={inc.severity} />
                    </td>

                    <td className="px-3 py-2">
                      <IncidentStatusBadge status={inc.status} />
                    </td>

                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[12px] text-muted">
                      {formatDateTime(inc.started_at)}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[12px] text-muted">
                      {formatDateTime(inc.created_at)}
                    </td>

                    <td
                      className="px-3 py-2 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError("");
                          setDeleteTarget(inc);
                        }}
                        title="Delete incident"
                        aria-label={`Delete incident ${inc.title || inc.incident_id}`}
                        className="inline-flex items-center justify-center rounded-[4px] border border-border bg-surface p-1.5 text-muted hover:border-danger-border hover:bg-danger-bg hover:text-danger cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-border bg-surface-muted px-3 py-2 text-[12px] text-muted">
            <span>
              Showing {filteredIncidents.length} of {incidents.length} loaded
              {offset > 0 ? ` (offset ${offset})` : ""}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() =>
                  setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-border bg-surface px-2 py-1 text-ink hover:bg-neutral-bg disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>

              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setOffset((prev) => prev + PAGE_LIMIT)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-border bg-surface px-2 py-1 text-ink hover:bg-neutral-bg disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(32, 38, 45, 0.35)" }}
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm incident deletion"
            className="w-full max-w-md rounded-lg border border-border bg-surface p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-ink">
                  Delete incident?
                </h3>
                <p className="mt-1 text-sm text-muted">
                  This will permanently remove{" "}
                  <span className="font-medium text-ink">
                    {deleteTarget.title || "this incident"}
                  </span>
                  , along with all uploaded evidence, chunks, and investigation state.
                </p>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                aria-label="Close dialog"
                className="p-1 text-muted hover:text-ink disabled:opacity-50 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <p className="mt-3 rounded-md border border-border bg-surface-muted px-3 py-2 font-mono text-xs text-muted break-all">
              {deleteTarget.incident_id}
            </p>

            {deleteError && (
              <p className="mt-3 text-xs text-danger">{deleteError}</p>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-border bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 rounded-md bg-danger px-3.5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {deleting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Delete Incident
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
