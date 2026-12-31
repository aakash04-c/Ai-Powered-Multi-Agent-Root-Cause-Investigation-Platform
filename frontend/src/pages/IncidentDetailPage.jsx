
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
import "./IncidentDetailPage.css";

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
      <div className="incident-detail-page">
        <Link to="/dashboard/incidents" className="incident-back-link">
          <ArrowLeft size={16} />
          <span>Back to incidents</span>
        </Link>
        <LoadingState message="Loading incident details..." />
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="incident-detail-page">
        <Link to="/dashboard/incidents" className="incident-back-link">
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
    <div className="incident-detail-page">
      <div className="incident-detail-heading">
        <Link to="/dashboard/incidents" className="incident-back-link">
          <ArrowLeft size={16} />
          <span>All Incidents</span>
        </Link>

        <section className="incident-hero-card">
          <div className="incident-hero-top">
            <div className="incident-hero-identity">
              <span className="incident-hero-label">INCIDENT DETAILS</span>
              <div className="incident-hero-title-row">
                <IdPill id={incident.incident_id} />
                <h1>{incident.title}</h1>
              </div>
            </div>
          </div>

          <div className="incident-hero-metadata">
            <div className="incident-meta-item">
              <span className="incident-meta-label">Severity</span>
              <SeverityBadge severity={incident.severity} />
            </div>

            <div className="incident-meta-item">
              <span className="incident-meta-label">Status</span>
              <IncidentStatusBadge status={incident.status} />
            </div>

            <div className="incident-meta-item">
              <span className="incident-meta-label">Affected Service</span>
              <span className="incident-meta-value">
                {incident.affected_service || "—"}
              </span>
            </div>

            <div className="incident-meta-item">
              <span className="incident-meta-label">Started At</span>
              <span className="incident-meta-value">
                {formatDateTime(incident.started_at)}
              </span>
            </div>
          </div>
        </section>
      </div>

      <nav className="incident-tabs" aria-label="Incident sections">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTab(tab.id)}
              className={`incident-tab ${isActive ? "active" : ""}`}
              aria-current={isActive ? "page" : undefined}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div className="incident-tab-content">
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
            incident={incident}
            stateData={stateData}
            loading={stateLoading}
            error={stateError}
            onRefresh={loadState}
            onReviewSubmitted={async () => {
              await Promise.all([loadIncident(), loadState()]);
            }}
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
    </div>
  );
}
