
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  Server,
  FileText,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  AlertCircle,
  LoaderCircle,
} from "lucide-react";

import { useState } from "react";
import "./InvestigationReport.css";

export default function InvestigationReport({ investigationState }) {
  const [expandedHypotheses, setExpandedHypotheses] = useState(true);
  const [expandedEvidence, setExpandedEvidence] = useState(true);

  // Extract actual investigation response
  const state = investigationState || {};
  const snapshot = state.state_snapshot || {};
  const incident = snapshot.incident || {};

  const evidences = snapshot.evidences || [];

  const hypotheses =
    snapshot.top_ranked_hypotheses?.length
      ? snapshot.top_ranked_hypotheses
      : snapshot.ranked_hypotheses || [];

  const findings = snapshot.hypothesis_findings || [];

  const aggregatedReport = state.aggregated_report || null;

  const contextSummary = snapshot.context_summary || {};
  const readiness = contextSummary.readiness_verdict || {};

  const orchestrationFailed =
    state.orchestration_status === "FAILED";

  const isRunning = Boolean(state.is_running);

  const hasReport = Boolean(aggregatedReport);

  // Read report fields without inventing values
  const rootCause =
    aggregatedReport?.root_cause ||
    aggregatedReport?.rootCause ||
    null;

  const explanation =
    aggregatedReport?.explanation ||
    aggregatedReport?.summary ||
    null;

  const recommendations =
    aggregatedReport?.recommendations ||
    aggregatedReport?.recommended_actions ||
    [];

  const confidence =
    aggregatedReport?.confidence ??
    aggregatedReport?.overall_confidence ??
    null;

  // Convert actual evidence into displayable items
  const evidenceItems = evidences.map((item, index) => ({
    id: item.evidence_id || index,
    name: item.source_name || `Evidence ${index + 1}`,
    finding: item.excerpt || item.payload?.raw_line || "No description available.",
    type: item.evidence_type || item.type || "Evidence",
  }));

  // Use only services available in actual incident/evidence data
  const services = [
    ...new Set(
      [
        incident.affected_service,
        ...evidences.map((item) => item.service),
      ].filter(Boolean)
    ),
  ];

  const severity = incident.severity || state.severity || "Not available";

  const status = state.status || incident.status || "Waiting for data";

  const incidentTitle =
    incident.title || "Investigation Report";

  const incidentId =
    incident.incident_id || state.incident_id || "ID unavailable";

  const getHypothesisTitle = (item) =>
    item.title || item.hypothesis || item.name || "Untitled hypothesis";

  const getHypothesisDescription = (item) =>
    item.description || item.reasoning || item.explanation || "";

  const getHypothesisConfidence = (item) =>
    item.confidence ?? item.confidence_score ?? null;

  const getHypothesisStatus = (item) =>
    item.status || item.evidence_status || "AI generated";

  const formatConfidence = (value) => {
    if (value === null || value === undefined) return null;

    const number = Number(value);
    if (Number.isNaN(number)) return null;

    return `${Math.round(number > 0 && number <= 1 ? number * 100 : number)}%`;
  };

  const displayConfidence = formatConfidence(confidence);

  const reportHasFindings =
    Boolean(rootCause || explanation || recommendations.length);

  return (
    <div className="ir-report">

      {/* Report Header */}
      <div className="ir-header">
        <div>
          <div className="ir-eyebrow">
            <Activity size={15} />
            AI INVESTIGATION REPORT
          </div>

          <h2>{incidentTitle}</h2>

          <p>
            {incidentId} · {severity}
          </p>
        </div>

        <div className="ir-completed">
          {orchestrationFailed ? (
            <>
              <AlertCircle size={16} />
              AI Processing Failed
            </>
          ) : isRunning ? (
            <>
              <LoaderCircle size={16} />
              Investigation Running
            </>
          ) : (
            <>
              <CheckCircle2 size={16} />
              {status}
            </>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="ir-summary-grid">
        <div className="ir-summary-card">
          <span>AI Confidence</span>

          <strong>
            {displayConfidence || "Not available"}
          </strong>

          {displayConfidence && (
            <div className="ir-progress-track">
              <div
                className="ir-progress-fill"
                style={{ width: displayConfidence }}
              />
            </div>
          )}
        </div>

        <div className="ir-summary-card">
          <span>Severity</span>

          <strong className="ir-severity">
            <AlertTriangle size={17} />
            {severity}
          </strong>
        </div>

        <div className="ir-summary-card">
          <span>Evidence Sources</span>
          <strong>{evidenceItems.length}</strong>
        </div>
      </div>

      {/* Processing / Failure Status */}
      {isRunning && (
        <section className="ir-section">
          <div className="ir-section-heading">
            <LoaderCircle size={19} />
            <div>
              <span>PROCESSING</span>
              <h3>Investigation in progress</h3>
            </div>
          </div>

          <p>
            The investigation is being processed. Results will appear
            when the analysis is available.
          </p>
        </section>
      )}

      {orchestrationFailed && (
        <section className="ir-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon">
              <AlertCircle size={19} />
            </div>

            <div>
              <span>PROCESSING STATUS</span>
              <h3>AI analysis unavailable</h3>
            </div>
          </div>

          <p>
            Incident information and uploaded evidence are available,
            but AI orchestration did not complete. Final findings
            cannot be displayed yet.
          </p>

          {state.orchestration_error && (
            <p>
              <strong>Technical status:</strong>{" "}
              {state.orchestration_error}
            </p>
          )}
        </section>
      )}

      {/* Root Cause */}
      <section className="ir-section ir-root-cause">
        <div className="ir-section-heading">
          <div className="ir-section-icon">
            <ShieldCheck size={19} />
          </div>

          <div>
            <span>PRIMARY FINDING</span>
            <h3>Root Cause Analysis</h3>
          </div>
        </div>

        {rootCause || explanation ? (
          <>
            {rootCause && <h4>{rootCause}</h4>}
            {explanation && <p>{explanation}</p>}
          </>
        ) : (
          <p>
            Root cause analysis is not available yet.
            Final findings will appear here when the AI report is generated.
          </p>
        )}
      </section>

      {/* Hypotheses */}
      <section className="ir-section">
        <button
          className="ir-section-toggle"
          onClick={() =>
            setExpandedHypotheses(!expandedHypotheses)
          }
        >
          <div className="ir-section-heading">
            <div className="ir-section-icon">
              <Lightbulb size={19} />
            </div>

            <div>
              <span>AI REASONING</span>
              <h3>Ranked Hypotheses</h3>
            </div>
          </div>

          {expandedHypotheses ? <ChevronUp /> : <ChevronDown />}
        </button>

        {expandedHypotheses && (
          <div className="ir-hypothesis-list">
            {hypotheses.length > 0 ? (
              hypotheses.map((item, index) => {
                const itemConfidence = formatConfidence(
                  getHypothesisConfidence(item)
                );

                return (
                  <div
                    className="ir-hypothesis"
                    key={item.hypothesis_id || item.id || index}
                  >
                    <div className="ir-hypothesis-top">
                      <div className="ir-rank">#{index + 1}</div>

                      <div className="ir-hypothesis-info">
                        <h4>{getHypothesisTitle(item)}</h4>
                        <p>{getHypothesisDescription(item)}</p>
                      </div>

                      <strong>
                        {itemConfidence || "N/A"}
                      </strong>
                    </div>

                    {itemConfidence && (
                      <div className="ir-progress-track">
                        <div
                          className="ir-progress-fill"
                          style={{ width: itemConfidence }}
                        />
                      </div>
                    )}

                    <span className="ir-evidence-label">
                      {getHypothesisStatus(item)}
                    </span>
                  </div>
                );
              })
            ) : findings.length > 0 ? (
              findings.map((item, index) => (
                <div className="ir-hypothesis" key={item.id || index}>
                  <div className="ir-hypothesis-info">
                    <h4>{getHypothesisTitle(item)}</h4>
                    <p>{getHypothesisDescription(item)}</p>
                  </div>
                </div>
              ))
            ) : (
              <p>
                No AI-generated hypotheses are available yet.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Evidence */}
      <section className="ir-section">
        <button
          className="ir-section-toggle"
          onClick={() => setExpandedEvidence(!expandedEvidence)}
        >
          <div className="ir-section-heading">
            <div className="ir-section-icon">
              <FileText size={19} />
            </div>

            <div>
              <span>INVESTIGATION DATA</span>
              <h3>Evidence Analysis</h3>
            </div>
          </div>

          {expandedEvidence ? <ChevronUp /> : <ChevronDown />}
        </button>

        {expandedEvidence && (
          <div className="ir-evidence-list">
            {evidenceItems.length > 0 ? (
              evidenceItems.map((item) => (
                <div className="ir-evidence-item" key={item.id}>
                  <FileText size={19} />

                  <div>
                    <strong>{item.name}</strong>
                    <p>{item.finding}</p>
                  </div>

                  <span className="ir-supporting">
                    {item.type}
                  </span>
                </div>
              ))
            ) : (
              <p>No uploaded evidence is available yet.</p>
            )}
          </div>
        )}
      </section>

      {/* Service Impact */}
      <section className="ir-section">
        <div className="ir-section-heading">
          <div className="ir-section-icon">
            <Server size={19} />
          </div>

          <div>
            <span>OPERATIONAL IMPACT</span>
            <h3>Affected Services</h3>
          </div>
        </div>

        <div className="ir-service-list">
          {services.length > 0 ? (
            services.map((service) => (
              <div className="ir-service-item" key={service}>
                <div>
                  <Server size={17} />
                  <strong>{service}</strong>
                </div>

                <span>Identified</span>
              </div>
            ))
          ) : (
            <p>No affected service information available.</p>
          )}
        </div>
      </section>

      {/* Recommendations */}
      <section className="ir-section">
        <div className="ir-section-heading">
          <div className="ir-section-icon">
            <TrendingUp size={19} />
          </div>

          <div>
            <span>AI SUGGESTIONS</span>
            <h3>Recommended Actions</h3>
          </div>
        </div>

        <div className="ir-recommendation-list">
          {recommendations.length > 0 ? (
            recommendations.map((item, index) => {
              const recommendation =
                typeof item === "string"
                  ? item
                  : item.description || item.action || item.title;

              return (
                <div
                  className="ir-recommendation"
                  key={item.id || index}
                >
                  <span>{index + 1}</span>
                  <p>{recommendation}</p>
                </div>
              );
            })
          ) : (
            <p>
              Recommendations will appear after the final AI report
              becomes available.
            </p>
          )}
        </div>
      </section>

      {/* Investigation Timeline */}
      <section className="ir-section">
        <div className="ir-section-heading">
          <div className="ir-section-icon">
            <Clock3 size={19} />
          </div>

          <div>
            <span>WORKFLOW HISTORY</span>
            <h3>Investigation Status</h3>
          </div>
        </div>

        <div className="ir-timeline">
          <div className="ir-timeline-item">
            <CheckCircle2 size={17} />
            <span>Incident Received</span>
            <strong>Available</strong>
          </div>

          <div className="ir-timeline-item">
            <CheckCircle2 size={17} />
            <span>Evidence Collection</span>
            <strong>
              {evidenceItems.length > 0 ? "Available" : "Pending"}
            </strong>
          </div>

          <div className="ir-timeline-item">
            {orchestrationFailed ? (
              <AlertCircle size={17} />
            ) : isRunning ? (
              <LoaderCircle size={17} />
            ) : (
              <Clock3 size={17} />
            )}

            <span>AI Orchestration</span>

            <strong>
              {orchestrationFailed
                ? "Failed"
                : isRunning
                ? "Running"
                : state.orchestration_status || "Pending"}
            </strong>
          </div>

          <div className="ir-timeline-item">
            <Clock3 size={17} />
            <span>Result Aggregation</span>
            <strong>
              {state.aggregation_status || "Pending"}
            </strong>
          </div>
        </div>
      </section>

      <div className="ir-disclaimer">
        <ShieldCheck size={16} />
        AI-generated findings should be reviewed before operational action.
      </div>

    </div>
  );
}
