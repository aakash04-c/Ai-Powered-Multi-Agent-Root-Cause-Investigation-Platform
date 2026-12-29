
import { FileText, Activity, Clock3, Database, Server, Layers } from "lucide-react";
import IdPill from "./IdPill";
import {
  IncidentStatusBadge,
  SeverityBadge,
  WorkflowStatusBadge,
} from "./StatusBadge";
import { ErrorBanner, LoadingState } from "./StateFeedback";
import { formatDateTime } from "../utils/format";
import "./OverviewTab.css";

function DetailCard({ icon: Icon, label, children }) {
  return (
    <div className="overview-detail-card">
      <div className="overview-detail-icon">
        <Icon size={17} />
      </div>
      <span className="overview-detail-label">{label}</span>
      <div className="overview-detail-value">{children}</div>
    </div>
  );
}

export default function OverviewTab({
  incident,
  stateData,
  stateLoading,
  stateError,
  onRefreshState,
}) {
  return (
    <div className="overview-layout">
      <section className="overview-panel overview-description">
        <div className="overview-section-heading">
          <div className="overview-heading-icon">
            <FileText size={19} />
          </div>
          <div>
            <h2>Incident Description</h2>
            <p>Original incident report and context</p>
          </div>
        </div>
        <div className="overview-description-content">
          {incident.original_text || "No incident description available."}
        </div>
      </section>

      <section className="overview-panel">
        <div className="overview-section-heading">
          <div className="overview-heading-icon">
            <Activity size={19} />
          </div>
          <div>
            <h2>Incident Details</h2>
            <p>Key information about this incident</p>
          </div>
        </div>

        <div className="overview-details-grid">
          <DetailCard icon={Database} label="Incident ID">
            <IdPill id={incident.incident_id} />
          </DetailCard>

          <DetailCard icon={Server} label="Affected Service">
            {incident.affected_service || "—"}
          </DetailCard>

          <DetailCard icon={Activity} label="Severity Level">
            <SeverityBadge severity={incident.severity} />
          </DetailCard>

          <DetailCard icon={Layers} label="Current Status">
            <IncidentStatusBadge status={incident.status} />
          </DetailCard>

          <DetailCard icon={Clock3} label="Start Time">
            {formatDateTime(incident.started_at)}
          </DetailCard>

          <DetailCard icon={Clock3} label="End Time">
            {formatDateTime(incident.ended_at)}
          </DetailCard>

          <DetailCard icon={Clock3} label="Date Created">
            {formatDateTime(incident.created_at)}
          </DetailCard>

          <DetailCard icon={Clock3} label="Last Updated">
            {formatDateTime(incident.updated_at)}
          </DetailCard>
        </div>
      </section>

      <section className="overview-panel overview-workflow">
        <div className="overview-section-heading">
          <div className="overview-heading-icon">
            <Activity size={19} />
          </div>
          <div>
            <h2>Investigation Workflow</h2>
            <p>Live workflow and persistence information</p>
          </div>
        </div>

        {stateLoading ? (
          <LoadingState message="Loading investigation status..." />
        ) : stateError ? (
          <ErrorBanner error={stateError} onRetry={onRefreshState} />
        ) : stateData ? (
          <div className="overview-workflow-grid">
            <div className="overview-workflow-card">
              <span className="overview-workflow-label">Workflow Status</span>
              <WorkflowStatusBadge status={stateData.status} />
            </div>

            {stateData.orchestration_status && (
              <div className="overview-workflow-card">
                <span className="overview-workflow-label">Orchestration</span>
                <WorkflowStatusBadge status={stateData.orchestration_status} />
              </div>
            )}

            {stateData.aggregation_status && (
              <div className="overview-workflow-card">
                <span className="overview-workflow-label">Aggregation</span>
                <WorkflowStatusBadge status={stateData.aggregation_status} />
              </div>
            )}

            <div className="overview-workflow-card">
              <span className="overview-workflow-label">Evidence Items</span>
              <strong>{stateData.evidence_count ?? 0}</strong>
            </div>

            <div className="overview-workflow-card">
              <span className="overview-workflow-label">Checkpointer</span>
              <strong>{stateData.checkpointer_active ? "Active" : "Inactive"}</strong>
            </div>

            <div className="overview-workflow-card">
              <span className="overview-workflow-label">State Snapshot</span>
              <strong>{stateData.state_snapshot ? "Persisted" : "Not yet available"}</strong>
            </div>

            <div className="overview-workflow-card overview-workflow-wide">
              <span className="overview-workflow-label">Thread ID</span>
              <IdPill id={stateData.thread_id} short={false} />
            </div>

            {stateData.checkpoint_id && (
              <div className="overview-workflow-card overview-workflow-wide">
                <span className="overview-workflow-label">Checkpoint ID</span>
                <IdPill id={stateData.checkpoint_id} />
              </div>
            )}
          </div>
        ) : (
          <p className="overview-empty">
            No investigation state is available yet.
          </p>
        )}

        {Array.isArray(stateData?.api_limit_warnings) &&
          stateData.api_limit_warnings.length > 0 && (
            <ErrorBanner
              error={`API Limit Reached: ${stateData.api_limit_warnings.join(" | ")}`}
            />
          )}

        {stateData?.errors && stateData.errors.length > 0 && (
          <ErrorBanner error={stateData.errors.join("; ")} />
        )}
      </section>
    </div>
  );
}
