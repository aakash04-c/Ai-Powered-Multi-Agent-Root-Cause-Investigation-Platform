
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
  ErrorBanner,
  LoadingState,
} from "../components/StateFeedback";
import { formatDateTime } from "../utils/format";

import "./IncidentsListPage.css";

const PAGE_LIMIT = 50;

const SEVERITY_OPTIONS = [
  "ALL",
  "SEV1",
  "SEV2",
  "SEV3",
  "SEV4",
  "UNKNOWN",
];

const STATUS_OPTIONS = [
  "ALL",
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
  "CLOSED",
];

function NewIncidentButton() {
  return (
    <Link to="/dashboard/incidents/new" className="incidents-primary-button">
      <Plus size={16} />
      <span>New Incident</span>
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

  // Fetch incidents from backend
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

  // Search and filter logic
  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return incidents.filter((item) => {
      if (
        severityFilter !== "ALL" &&
        item.severity !== severityFilter
      ) {
        return false;
      }

      if (
        statusFilter !== "ALL" &&
        item.status !== statusFilter
      ) {
        return false;
      }

      if (!q) return true;

      const title = (item.title || "").toLowerCase();
      const service = (item.affected_service || "").toLowerCase();
      const id = (item.incident_id || "").toLowerCase();

      return (
        title.includes(q) ||
        service.includes(q) ||
        id.includes(q)
      );
    });
  }, [incidents, searchQuery, severityFilter, statusFilter]);

  const hasFilters =
    searchQuery.trim() !== "" ||
    severityFilter !== "ALL" ||
    statusFilter !== "ALL";

  const hasPrev = offset > 0;
  const hasNext = incidents.length === PAGE_LIMIT;

  // Clear all active filters
  const clearFilters = () => {
    setSearchQuery("");
    setSeverityFilter("ALL");
    setStatusFilter("ALL");
  };

  // Delete incident
  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;

    setDeleting(true);
    setDeleteError("");
    setDeleteNotice("");

    try {
      await deleteIncident(deleteTarget.incident_id);

      const removedTitle =
        deleteTarget.title || deleteTarget.incident_id;

      setIncidents((prev) =>
        prev.filter(
          (item) =>
            item.incident_id !== deleteTarget.incident_id
        )
      );

      setDeleteTarget(null);
      setDeleteNotice(`Deleted incident "${removedTitle}".`);
    } catch (err) {
      setDeleteError(
        err.message || "Unable to delete incident."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="incidents-page">

      {/* PAGE HEADER */}
      <header className="incidents-heading">
        <div>
          <div className="incidents-eyebrow">
            RootWave / Operations
          </div>

          <h1 className="incidents-title">
            Incident Records
          </h1>

          <p className="incidents-subtitle">
            View, investigate and manage your production incidents.
          </p>
        </div>

        <NewIncidentButton />
      </header>

      {/* SEARCH AND FILTERS */}
      <section className="incidents-filter-panel">
        <div className="incidents-search">
          <Search
            size={16}
            className="incidents-search-icon"
          />

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by incident, service, or ID..."
            aria-label="Search incidents"
          />
        </div>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          aria-label="Filter by severity"
          className="incidents-filter-select"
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
          className="incidents-filter-select"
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
            onClick={clearFilters}
            className="incidents-clear-button"
          >
            Clear Filters
          </button>
        )}
      </section>

      {/* ERROR MESSAGE */}
      {error && (
        <ErrorBanner
          error={error}
          onRetry={() => fetchPage(offset)}
        />
      )}

      {deleteError && !deleteTarget && (
        <ErrorBanner error={deleteError} />
      )}

      {/* DELETE SUCCESS NOTIFICATION */}
      {deleteNotice && (
        <div className="incidents-notice" role="status">
          <div className="incidents-notice-content">
            <CheckCircle2 size={16} />
            <span>{deleteNotice}</span>
          </div>

          <button
            type="button"
            className="incidents-notice-dismiss"
            onClick={() => setDeleteNotice("")}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* INCIDENT CONTENT */}
      {loading ? (
        <LoadingState message="Loading incident records..." />
      ) : incidents.length === 0 && !error ? (
        <div className="incidents-empty">
          <div className="incidents-empty-icon">
            <Plus size={23} />
          </div>

          <h3 className="incidents-empty-title">
            No incidents found
          </h3>

          <p className="incidents-empty-description">
            There are no incident records yet. Create a new incident
            to add details and upload supporting evidence.
          </p>

          <div style={{ marginTop: 20 }}>
            <NewIncidentButton />
          </div>
        </div>
      ) : filteredIncidents.length === 0 ? (
        <div className="incidents-empty">
          <div className="incidents-empty-icon">
            <Search size={22} />
          </div>

          <h3 className="incidents-empty-title">
            No matching records
          </h3>

          <p className="incidents-empty-description">
            No incidents match your current search or filters.
            Try changing your search or adjusting severity and status.
          </p>

          <button
            type="button"
            className="incidents-clear-button"
            onClick={clearFilters}
            style={{ marginTop: 12 }}
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <section className="incidents-table-panel">

          {/* INCIDENT TABLE */}
          <div className="incidents-table-scroll">
            <table className="incidents-table">
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Affected Service</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Start Time</th>
                  <th>Date Created</th>
                  <th style={{ textAlign: "right" }}>
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredIncidents.map((inc) => (
                  <tr
                    key={inc.incident_id}
                    onClick={() =>
                      navigate(`/dashboard/incidents/${inc.incident_id}`)
                    }
                  >
                    <td>
                      <div className="incidents-table-incident">
                        <IdPill id={inc.incident_id} />

                        <Link
                          to={`/dashboard/incidents/${inc.incident_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="incidents-table-title"
                        >
                          {inc.title}
                        </Link>
                      </div>
                    </td>

                    <td className="incidents-table-service">
                      {inc.affected_service || "—"}
                    </td>

                    <td>
                      <SeverityBadge severity={inc.severity} />
                    </td>

                    <td>
                      <IncidentStatusBadge status={inc.status} />
                    </td>

                    <td className="incidents-table-date">
                      {formatDateTime(inc.started_at)}
                    </td>

                    <td className="incidents-table-date">
                      {formatDateTime(inc.created_at)}
                    </td>

                    <td
                      style={{ textAlign: "right" }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="incidents-delete-button"
                        onClick={() => {
                          setDeleteError("");
                          setDeleteTarget(inc);
                        }}
                        title="Delete incident"
                        aria-label={`Delete incident ${
                          inc.title || inc.incident_id
                        }`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* PAGINATION */}
          <div className="incidents-pagination">
            <span>
              Showing {filteredIncidents.length} of{" "}
              {incidents.length} loaded
              {offset > 0 ? ` (offset ${offset})` : ""}
            </span>

            <div className="incidents-pagination-controls">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() =>
                  setOffset((prev) =>
                    Math.max(0, prev - PAGE_LIMIT)
                  )
                }
                className="incidents-page-button"
              >
                <ChevronLeft size={15} />
                Previous
              </button>

              <button
                type="button"
                disabled={!hasNext}
                onClick={() =>
                  setOffset((prev) => prev + PAGE_LIMIT)
                }
                className="incidents-page-button"
              >
                Next
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* DELETE CONFIRMATION DIALOG */}
      {deleteTarget && (
        <div
          className="incidents-dialog-backdrop"
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm incident deletion"
            className="incidents-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="incidents-dialog-title">
              Delete incident?
            </div>

            <p className="incidents-dialog-description">
              This will permanently remove{" "}
              <strong>
                {deleteTarget.title || "this incident"}
              </strong>
              , along with all uploaded evidence, chunks, and
              investigation state.
            </p>

            <div className="incidents-dialog-id">
              {deleteTarget.incident_id}
            </div>

            {deleteError && (
              <p className="incidents-dialog-description">
                {deleteError}
              </p>
            )}

            <div className="incidents-dialog-actions">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="incidents-dialog-button"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="incidents-dialog-button incidents-dialog-button-danger"
              >
                {deleting ? (
                  <>
                    <Loader2
                      size={14}
                      className="animate-spin"
                    />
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
