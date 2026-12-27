
import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { getIncident, getInvestigationState } from "../api/client";
import EvidenceTab from "../components/EvidenceTab";
import IdPill from "../components/IdPill";
import OverviewTab from "../components/OverviewTab";
import PipelineTab from "../components/PipelineTab";
import ReviewTab from "../components/ReviewTab";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "../components/StateFeedback";
import StateTab from "../components/StateTab";
import {
  IncidentStatusBadge,
  SeverityBadge,
} from "../components/StatusBadge";
import { formatDateTime } from "../utils/format";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "evidence", label: "Evidence" },
  { id: "pipeline", label: "Investigation Pipeline" },
  { id: "review", label: "Review" },
  { id: "state", label: "Investigation State" },
];

export default function IncidentDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = TABS.some((t) => t.id === searchParams.get("tab"))
    ? searchParams.get("tab")
    : "overview";

  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [stateData, setStateData] = useState(null);
  const [stateLoading, setStateLoading] = useState(true);
  const [stateError, setStateError] = useState(null);

  const loadIncident = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getIncident(id);
      setIncident(data);
    } catch (err) {
      setError(err.message || "Unable to load incident details");
      setIncident(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadState = useCallback(async () => {
    setStateLoading(true);
    setStateError(null);
    try {
      const data = await getInvestigationState(id);
      setStateData(data);
    } catch (err) {
      setStateError(err.message || "Unable to load investigation state");
    } finally {
      setStateLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadIncident();
    loadState();
  }, [loadIncident, loadState]);

  const setTab = (tabId) => {
    setSearchParams({ tab: tabId }, { replace: true });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-[12px] text-muted hover:text-ink"
        >
          <ArrowLeft size={16} />
          <span>Back to incidents</span>
        </Link>
        <LoadingState message="Loading incident details..." />
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="space-y-4">
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-[12px] text-muted hover:text-ink"
        >
          <ArrowLeft size={16} />
          <span>Back to incidents</span>
        </Link>
        {error ? (
          <ErrorBanner error={error} onRetry={loadIncident} />
        ) : (
          <EmptyState
            title="Incident not found"
            description="This incident record could not be found."
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-[12px] text-muted hover:text-ink"
        >
          <ArrowLeft size={16} />
          <span>All Incidents</span>
        </Link>

        <div className="mt-2 bg-surface border border-border rounded-[8px] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <IdPill id={incident.incident_id} />
            <h1 className="rw-serif text-[20px] font-normal text-ink tracking-tight">
              {incident.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted">
            <div className="inline-flex items-center gap-1.5">
              <span>Severity</span>
              <SeverityBadge severity={incident.severity} />
            </div>
            <div className="inline-flex items-center gap-1.5">
              <span>Status</span>
              <IncidentStatusBadge status={incident.status} />
            </div>
            <div>
              <span>Affected Service </span>
              <span className="font-mono text-ink">
                {incident.affected_service || "—"}
              </span>
            </div>
            <div>
              <span>Started At </span>
              <span className="font-mono text-ink">
                {formatDateTime(incident.started_at)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="border-b border-border flex items-center gap-5">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTab(tab.id)}
              className={`pb-2 text-[13px] font-medium border-b-2 -mb-px cursor-pointer ${
                isActive
                  ? "border-accent text-ink"
                  : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "overview" && (
        <OverviewTab
          incident={incident}
          stateData={stateData}
          stateLoading={stateLoading}
          stateError={stateError}
          onRefreshState={loadState}
        />
      )}

      {activeTab === "evidence" && (
        <EvidenceTab
          incidentId={incident.incident_id}
          onEvidenceUploaded={loadState}
        />
      )}

      {activeTab === "pipeline" && (
        <PipelineTab
          incidentId={incident.incident_id}
          stateData={stateData}
          onInvestigationComplete={loadState}
        />
      )}

      {activeTab === "review" && (
        <ReviewTab
          incidentId={incident.incident_id}
          stateData={stateData}
          loading={stateLoading}
          error={stateError}
          onRefresh={loadState}
        />
      )}

      {activeTab === "state" && (
        <StateTab
          incidentId={incident.incident_id}
          stateData={stateData}
          loading={stateLoading}
          error={stateError}
          onRefresh={loadState}
        />
      )}
    </div>
  );
}
