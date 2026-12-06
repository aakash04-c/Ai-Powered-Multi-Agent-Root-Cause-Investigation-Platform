
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { listIncidents } from "../api/client";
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

export default function IncidentsListPage() {
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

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
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="rw-serif text-[22px] font-normal text-ink tracking-tight">
            Incident Records
          </h1>
          <p className="text-[12px] text-muted mt-0.5">
            View and manage active and previous incidents
          </p>
        </div>
        <Link
          to="/incidents/new"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] bg-accent hover:bg-accent-hover text-accent-contrast text-[13px] font-medium"
        >
          <Plus size={16} />
          <span>New Incident</span>
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-surface border border-border rounded-[8px] p-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={16}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by incident, service, or ID..."
            aria-label="Search incidents"
            className="w-full pl-8 pr-3 py-1.5 text-[13px] bg-bg border border-border rounded-[4px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
          />
        </div>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          aria-label="Filter by severity"
          className="px-2.5 py-1.5 text-[13px] bg-bg border border-border rounded-[4px] text-text focus:outline-none focus:border-accent"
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
          className="px-2.5 py-1.5 text-[13px] bg-bg border border-border rounded-[4px] text-text focus:outline-none focus:border-accent"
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
            className="px-2.5 py-1.5 text-[12px] text-muted hover:text-ink cursor-pointer"
          >
            Clear Filters
          </button>
        )}
      </div>

      {error && <ErrorBanner error={error} onRetry={() => fetchPage(offset)} />}

      {loading ? (
        <LoadingState message="Loading incident records..." />
      ) : incidents.length === 0 && !error ? (
        <EmptyState
          title="No incidents found"
          description="There are no incident records yet. Create a new incident to add details and upload supporting evidence."
          action={
            <Link
              to="/incidents/new"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[5px] bg-accent hover:bg-accent-hover text-accent-contrast text-[13px] font-medium"
            >
              <Plus size={16} />
              <span>New Incident</span>
            </Link>
          }
        />
      ) : filteredIncidents.length === 0 ? (
        <EmptyState
          title="No matching records"
          description="Try changing your search or adjusting the severity and status filters."
        />
      ) : (
        <div className="bg-surface border border-border rounded-[8px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-surface-muted text-[12px] font-medium text-muted">
                  <th className="py-2 px-3">Incident</th>
                  <th className="py-2 px-3 w-36">Affected Service</th>
                  <th className="py-2 px-3 w-24">Severity</th>
                  <th className="py-2 px-3 w-28">Status</th>
                  <th className="py-2 px-3 w-40">Start Time</th>
                  <th className="py-2 px-3 w-40">Date Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-[13px]">
                {filteredIncidents.map((inc) => (
                  <tr
                    key={inc.incident_id}
                    onClick={() => navigate(`/incidents/${inc.incident_id}`)}
                    className="hover:bg-bg cursor-pointer"
                  >
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <IdPill id={inc.incident_id} />
                        <Link
                          to={`/incidents/${inc.incident_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-ink hover:text-accent truncate"
                        >
                          {inc.title}
                        </Link>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-muted font-mono text-[12px] truncate max-w-[160px]">
                      {inc.affected_service || "—"}
                    </td>
                    <td className="py-2 px-3">
                      <SeverityBadge severity={inc.severity} />
                    </td>
                    <td className="py-2 px-3">
                      <IncidentStatusBadge status={inc.status} />
                    </td>
                    <td className="py-2 px-3 font-mono text-[12px] text-muted whitespace-nowrap">
                      {formatDateTime(inc.started_at)}
                    </td>
                    <td className="py-2 px-3 font-mono text-[12px] text-muted whitespace-nowrap">
                      {formatDateTime(inc.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between px-3 py-2 border-t border-border bg-surface-muted text-[12px] text-muted">
            <span>
              Showing {filteredIncidents.length} of {incidents.length} loaded
              {offset > 0 ? ` (offset ${offset})` : ""}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-surface border border-border text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-neutral-bg cursor-pointer"
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setOffset((prev) => prev + PAGE_LIMIT)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-[4px] bg-surface border border-border text-ink disabled:opacity-40 disabled:cursor-not-allowed hover:bg-neutral-bg cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
