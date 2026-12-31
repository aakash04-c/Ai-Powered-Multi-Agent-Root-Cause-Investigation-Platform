
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  Server,
  FileText,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  AlertCircle,
  LoaderCircle,
  HelpCircle,
} from "lucide-react";

import { useState } from "react";
import "./InvestigationReport.css";

function formatScore(value) {
  if (typeof value !== "number" || Number.isNaN(value)) return null;
  const pct = value <= 1 ? Math.round(value * 100) : Math.round(value);
  return `${pct}%`;
}

function getVerdictClass(verdict) {
  const upper = String(verdict || "").toUpperCase();
  if (upper === "SUPPORTED" || upper === "CONFIRMED" || upper === "SURVIVED") {
    return "ir-verdict ir-verdict--supported";
  }
  if (upper === "CONTRADICTED" || upper === "REFUTED") {
    return "ir-verdict ir-verdict--contradicted";
  }
  if (upper === "WEAKENED") {
    return "ir-verdict ir-verdict--weakened";
  }
  return "ir-verdict ir-verdict--neutral";
}

function getEvidenceText(ev) {
  if (!ev) return "";
  if (typeof ev === "string") return ev;
  return (
    ev.content ||
    ev.excerpt ||
    ev.source_name ||
    ev.evidence_id ||
    ev.chunk_id ||
    ""
  );
}

export default function InvestigationReport({ investigationState }) {
  const [expandedHypotheses, setExpandedHypotheses] = useState(true);
  const [expandedEvidence, setExpandedEvidence] = useState(true);

  const state = investigationState || {};
  const snapshot = state.state_snapshot || {};
  const incident = snapshot.incident || {};

  const evidences = Array.isArray(snapshot.evidences) ? snapshot.evidences : [];

  const rankedHypotheses =
    Array.isArray(snapshot.top_ranked_hypotheses) &&
    snapshot.top_ranked_hypotheses.length > 0
      ? snapshot.top_ranked_hypotheses
      : Array.isArray(state.top_ranked_hypotheses) &&
          state.top_ranked_hypotheses.length > 0
        ? state.top_ranked_hypotheses
        : Array.isArray(snapshot.ranked_hypotheses)
          ? snapshot.ranked_hypotheses
          : [];

  const findings = Array.isArray(snapshot.hypothesis_findings)
    ? snapshot.hypothesis_findings
    : [];

  const aggregatedReport =
    state.aggregated_report || snapshot.aggregated_report || null;

  const contextSummary = snapshot.context_summary || {};
  const servicesCovered = Array.isArray(
    contextSummary.evidence_overview?.services_covered
  )
    ? contextSummary.evidence_overview.services_covered
    : [];

  // ConsolidatedRCAReport fields
  const investigationSummary = aggregatedReport?.investigation_summary || null;
  const consolidatedHypotheses = Array.isArray(
    aggregatedReport?.consolidated_hypotheses
  )
    ? aggregatedReport.consolidated_hypotheses
    : [];
  const causalRelationships = Array.isArray(
    aggregatedReport?.causal_relationships
  )
    ? aggregatedReport.causal_relationships
    : [];
  const commonFindings = Array.isArray(aggregatedReport?.common_findings)
    ? aggregatedReport.common_findings
    : [];
  const conflictingFindings = Array.isArray(
    aggregatedReport?.conflicting_findings
  )
    ? aggregatedReport.conflicting_findings
    : [];
  const commonEvidenceGaps = Array.isArray(
    aggregatedReport?.common_evidence_gaps
  )
    ? aggregatedReport.common_evidence_gaps
    : [];
  const unresolvedQuestions = Array.isArray(
    aggregatedReport?.unresolved_questions
  )
    ? aggregatedReport.unresolved_questions
    : [];

  const orchStatus = state.orchestration_status || snapshot.orchestration_status;
  const aggStatus = state.aggregation_status || snapshot.aggregation_status;
  const contraStatus =
    state.contradiction_status || snapshot.contradiction_status;

  const orchestrationFailed =
    orchStatus === "FAILED" || orchStatus === "BLOCKED";
  const aggregationFailed = aggStatus === "failed" || aggStatus === "FAILED";
  const contradictionFailed = contraStatus === "FAILED";
  const isRunning = Boolean(state.is_running);

  const topHypothesisScore =
    rankedHypotheses.length > 0 &&
    typeof rankedHypotheses[0]?.score === "number"
      ? rankedHypotheses[0].score
      : null;
  const displayTopScore = formatScore(topHypothesisScore);

  const evidenceItems = evidences.map((item, index) => ({
    id: item.evidence_id || index,
    name: item.source_name || `Evidence ${index + 1}`,
    finding:
      item.excerpt ||
      item.payload?.raw_line ||
      item.payload?.message ||
      "No description available.",
    type: item.evidence_type || "generic",
  }));

  const services = [
    ...new Set(
      [
        incident.affected_service,
        ...servicesCovered,
        ...evidences.map((item) => item.payload?.service),
      ].filter(Boolean)
    ),
  ];

  const severity = incident.severity || "Not available";
  const status = state.status || incident.status || "Waiting for data";
  const incidentTitle = incident.title || "Investigation Report";
  const incidentId =
    incident.incident_id || state.incident_id || "ID unavailable";

  const runError = state.run_error || null;
  const stateErrors =
    Array.isArray(state.errors) && state.errors.length > 0
      ? state.errors
      : Array.isArray(snapshot.errors) && snapshot.errors.length > 0
        ? snapshot.errors
        : [];
  const hasStateErrors = Boolean(runError) || stateErrors.length > 0;

  const isPartialContradictionFailure =
    contradictionFailed &&
    (aggStatus === "completed" || aggStatus === "COMPLETED") &&
    !orchestrationFailed &&
    !aggregationFailed &&
    !runError;

  const hasRunData = Boolean(
    isRunning ||
      orchestrationFailed ||
      aggregationFailed ||
      contradictionFailed ||
      hasStateErrors ||
      orchStatus ||
      aggStatus ||
      contraStatus ||
      state.review_status ||
      aggregatedReport ||
      rankedHypotheses.length > 0 ||
      findings.length > 0 ||
      evidences.length > 0 ||
      (state.status && !["OPEN", "Waiting for data"].includes(state.status))
  );

  const hasHardFailure =
    orchestrationFailed ||
    aggregationFailed ||
    (contradictionFailed && !isPartialContradictionFailure) ||
    Boolean(runError) ||
    (stateErrors.length > 0 && !isPartialContradictionFailure);

  const headerBadgeClass = hasHardFailure
    ? "ir-completed ir-completed--error"
    : isPartialContradictionFailure
      ? "ir-completed ir-completed--running"
      : isRunning
        ? "ir-completed ir-completed--running"
        : !hasRunData
          ? "ir-completed ir-completed--neutral"
          : "ir-completed";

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

        <div className={headerBadgeClass}>
          {orchestrationFailed ? (
            <>
              <AlertCircle size={16} />
              Orchestration {orchStatus}
            </>
          ) : aggregationFailed ? (
            <>
              <AlertCircle size={16} />
              Aggregation Failed
            </>
          ) : isPartialContradictionFailure ? (
            <>
              <AlertTriangle size={16} />
              Partially Completed (Contradiction Failed)
            </>
          ) : contradictionFailed ? (
            <>
              <AlertCircle size={16} />
              Contradiction Failed
            </>
          ) : hasStateErrors ? (
            <>
              <AlertCircle size={16} />
              Investigation Failed
            </>
          ) : isRunning ? (
            <>
              <LoaderCircle size={16} />
              Investigation Running
            </>
          ) : !hasRunData ? (
            <>
              <Clock3 size={16} />
              {status}
            </>
          ) : (
            <>
              <CheckCircle2 size={16} />
              {state.review_status === "PENDING_REVIEW"
                ? "Awaiting Review"
                : status}
            </>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="ir-summary-grid">
        <div className="ir-summary-card">
          <span>Top Hypothesis Score</span>

          <strong>{displayTopScore || "Not available"}</strong>

          {displayTopScore && (
            <div className="ir-progress-track">
              <div
                className="ir-progress-fill"
                style={{ width: displayTopScore }}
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

      {/* Processing / Partial Failure Notices */}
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
            The investigation is being processed. Results will appear as each
            stage completes.
          </p>
        </section>
      )}

      {hasStateErrors && !orchestrationFailed && !aggregationFailed && !contradictionFailed && (
        <section className="ir-section ir-warning-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon ir-section-icon--warn">
              <AlertCircle size={19} />
            </div>

            <div>
              <span>ERROR</span>
              <h3>Investigation encountered an error</h3>
            </div>
          </div>

          {runError && <p>{runError}</p>}
          {stateErrors.length > 0 && (
            <p>
              <strong>Details:</strong> {stateErrors.join("; ")}
            </p>
          )}
        </section>
      )}

      {orchestrationFailed && (
        <section className="ir-section ir-warning-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon ir-section-icon--warn">
              <AlertCircle size={19} />
            </div>

            <div>
              <span>PROCESSING STATUS</span>
              <h3>AI orchestration {orchStatus === "BLOCKED" ? "blocked" : "failed"}</h3>
            </div>
          </div>

          <p>
            Incident information and uploaded evidence are available, but AI
            orchestration did not complete.
          </p>

          {(state.orchestration_error || snapshot.orchestration_error) && (
            <p>
              <strong>Technical status:</strong>{" "}
              {state.orchestration_error || snapshot.orchestration_error}
            </p>
          )}
        </section>
      )}

      {aggregationFailed && (
        <section className="ir-section ir-warning-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon ir-section-icon--warn">
              <AlertCircle size={19} />
            </div>

            <div>
              <span>PARTIAL REPORT</span>
              <h3>Result aggregation failed</h3>
            </div>
          </div>

          <p>
            Showing available hypothesis findings and evidence below.
          </p>

          {(state.aggregation_error || snapshot.aggregation_error) && (
            <p>
              <strong>Error:</strong>{" "}
              {state.aggregation_error || snapshot.aggregation_error}
            </p>
          )}
        </section>
      )}

      {contradictionFailed && (
        <section className="ir-section ir-warning-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon ir-section-icon--warn">
              <AlertTriangle size={19} />
            </div>

            <div>
              <span>PARTIAL REPORT</span>
              <h3>Contradiction evaluation failed</h3>
            </div>
          </div>

          <p>
            The consolidated RCA report was preserved below, but hypotheses
            could not be challenged and ranked.
          </p>

          {(state.contradiction_error || snapshot.contradiction_error) && (
            <p>
              <strong>Error:</strong>{" "}
              {state.contradiction_error || snapshot.contradiction_error}
            </p>
          )}
        </section>
      )}

      {/* Consolidated Investigation Summary */}
      <section className="ir-section ir-root-cause">
        <div className="ir-section-heading">
          <div className="ir-section-icon">
            <ShieldCheck size={19} />
          </div>

          <div>
            <span>CONSOLIDATED REPORT</span>
            <h3>Investigation Summary</h3>
          </div>
        </div>

        {investigationSummary ? (
          <>
            <p className="ir-summary-copy">{investigationSummary}</p>
            {typeof aggregatedReport?.total_tasks === "number" && (
              <div className="ir-task-metrics">
                <span>Total tasks: {aggregatedReport.total_tasks}</span>
                <span>Completed: {aggregatedReport.completed_tasks ?? 0}</span>
                <span>Failed: {aggregatedReport.failed_tasks ?? 0}</span>
              </div>
            )}
          </>
        ) : (
          <p>
            Consolidated investigation summary is not available yet. Final
            findings will appear here once result aggregation completes.
          </p>
        )}
      </section>

      {/* Causal Relationships */}
      {causalRelationships.length > 0 && (
        <section className="ir-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon">
              <Activity size={19} />
            </div>

            <div>
              <span>CAUSAL CHAIN</span>
              <h3>Causal Relationships ({causalRelationships.length})</h3>
            </div>
          </div>

          <div className="ir-causal-list">
            {causalRelationships.map((rel, idx) => (
              <div className="ir-causal-item" key={idx}>
                <div className="ir-causal-flow">
                  <span className="ir-causal-node">{rel.cause}</span>
                  <ArrowRight size={14} className="ir-causal-arrow" />
                  <span className="ir-causal-node">{rel.event}</span>
                  <ArrowRight size={14} className="ir-causal-arrow" />
                  <span className="ir-causal-node ir-causal-node--impact">
                    {rel.impact}
                  </span>
                </div>
                {Array.isArray(rel.supporting_task_ids) &&
                  rel.supporting_task_ids.length > 0 && (
                    <small className="ir-meta-line">
                      Tasks: {rel.supporting_task_ids.join(", ")}
                    </small>
                  )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Ranked Hypotheses / Consolidated Hypotheses / Raw Findings */}
      <section className="ir-section">
        <button
          type="button"
          className="ir-section-toggle"
          onClick={() => setExpandedHypotheses(!expandedHypotheses)}
        >
          <div className="ir-section-heading">
            <div className="ir-section-icon">
              <Lightbulb size={19} />
            </div>

            <div>
              <span>AI REASONING</span>
              <h3>
                {rankedHypotheses.length > 0
                  ? `Ranked Hypotheses (${rankedHypotheses.length})`
                  : consolidatedHypotheses.length > 0
                    ? `Consolidated Hypotheses (${consolidatedHypotheses.length})`
                    : findings.length > 0
                      ? `Hypothesis Findings (${findings.length})`
                      : "Hypotheses"}
              </h3>
            </div>
          </div>

          {expandedHypotheses ? <ChevronUp /> : <ChevronDown />}
        </button>

        {expandedHypotheses && (
          <div className="ir-hypothesis-list">
            {rankedHypotheses.length > 0 ? (
              rankedHypotheses.map((item, index) => {
                const scoreText = formatScore(item.score);
                const rankNum = item.rank ?? index + 1;
                const breakdown = item.score_breakdown;

                return (
                  <div
                    className="ir-hypothesis"
                    key={item.hypothesis_id || index}
                  >
                    <div className="ir-hypothesis-top">
                      <div className="ir-rank">#{rankNum}</div>

                      <div className="ir-hypothesis-info">
                        <h4>
                          {item.hypothesis || "No hypothesis text provided."}
                        </h4>
                        {item.summary && <p>{item.summary}</p>}
                        {item.reasoning && (
                          <p className="ir-reasoning-copy">{item.reasoning}</p>
                        )}
                      </div>

                      <div className="ir-hypothesis-score-col">
                        <strong>
                          {scoreText
                            ? `${scoreText}`
                            : typeof item.score === "number"
                              ? item.score.toFixed(3)
                              : "N/A"}
                        </strong>
                        {typeof item.score === "number" && (
                          <small className="ir-score-raw">
                            {item.score.toFixed(3)}
                          </small>
                        )}
                      </div>
                    </div>

                    {scoreText && (
                      <div className="ir-progress-track">
                        <div
                          className="ir-progress-fill"
                          style={{ width: scoreText }}
                        />
                      </div>
                    )}

                    <div className="ir-hypothesis-meta">
                      {item.hypothesis_id && (
                        <span className="ir-id-pill">{item.hypothesis_id}</span>
                      )}
                      {item.verdict && (
                        <span className={getVerdictClass(item.verdict)}>
                          {item.verdict}
                        </span>
                      )}
                      {breakdown &&
                        ["R", "T", "C", "S", "D"].map((k) =>
                          typeof breakdown[k] === "number" ? (
                            <span className="ir-breakdown-pill" key={k}>
                              {k}: {breakdown[k].toFixed(2)}
                            </span>
                          ) : null
                        )}
                    </div>
                  </div>
                );
              })
            ) : consolidatedHypotheses.length > 0 ? (
              consolidatedHypotheses.map((item, index) => (
                <div
                  className="ir-hypothesis"
                  key={item.hypothesis_id || index}
                >
                  <div className="ir-hypothesis-top">
                    <div className="ir-rank">#{index + 1}</div>
                    <div className="ir-hypothesis-info">
                      <h4>{item.hypothesis}</h4>
                      {item.reasoning && <p>{item.reasoning}</p>}
                    </div>
                  </div>

                  <div className="ir-hypothesis-meta">
                    {item.hypothesis_id && (
                      <span className="ir-id-pill">{item.hypothesis_id}</span>
                    )}
                    <span className="ir-verdict ir-verdict--neutral">
                      {contradictionFailed
                        ? "UNRANKED (EVALUATION FAILED)"
                        : "CONSOLIDATED"}
                    </span>
                    {Array.isArray(item.source_task_ids) &&
                      item.source_task_ids.length > 0 && (
                        <span className="ir-breakdown-pill">
                          Tasks: {item.source_task_ids.join(", ")}
                        </span>
                      )}
                  </div>

                  {((Array.isArray(item.supporting_evidence) &&
                    item.supporting_evidence.length > 0) ||
                    (Array.isArray(item.contradicting_evidence) &&
                      item.contradicting_evidence.length > 0)) && (
                    <div className="ir-sub-evidence-stats">
                      <span>
                        Supporting:{" "}
                        {Array.isArray(item.supporting_evidence)
                          ? item.supporting_evidence.length
                          : 0}
                      </span>
                      <span>
                        Contradicting:{" "}
                        {Array.isArray(item.contradicting_evidence)
                          ? item.contradicting_evidence.length
                          : 0}
                      </span>
                    </div>
                  )}

                  {Array.isArray(item.evidence_gaps) &&
                    item.evidence_gaps.length > 0 && (
                      <ul className="ir-inline-list">
                        {item.evidence_gaps.map((gap, gIdx) => (
                          <li key={gIdx}>{gap}</li>
                        ))}
                      </ul>
                    )}
                </div>
              ))
            ) : findings.length > 0 ? (
              findings.map((item, index) => {
                const confText = formatScore(item.confidence);
                return (
                  <div
                    className="ir-hypothesis"
                    key={item.task_id || index}
                  >
                    <div className="ir-hypothesis-top">
                      <div className="ir-hypothesis-info">
                        <h4>
                          {item.hypothesis ||
                            item.finding ||
                            item.task_id ||
                            `Finding ${index + 1}`}
                        </h4>
                        {item.reasoning && <p>{item.reasoning}</p>}
                        {Array.isArray(item.errors) &&
                          item.errors.length > 0 && (
                            <p className="ir-error-text">
                              {item.errors.join("; ")}
                            </p>
                          )}
                      </div>
                      {confText && <strong>{confText}</strong>}
                    </div>
                    <div className="ir-hypothesis-meta">
                      {item.task_id && (
                        <span className="ir-id-pill">{item.task_id}</span>
                      )}
                      {item.status && (
                        <span className="ir-verdict ir-verdict--neutral">
                          {item.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <p>No AI-generated hypotheses are available yet.</p>
            )}
          </div>
        )}
      </section>

      {/* Consolidated Report Findings & Open Items */}
      {(commonFindings.length > 0 || conflictingFindings.length > 0) && (
        <section className="ir-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon">
              <CheckCircle2 size={19} />
            </div>

            <div>
              <span>CROSS-AGENT SYNTHESIS</span>
              <h3>Common &amp; Conflicting Findings</h3>
            </div>
          </div>

          <div className="ir-two-col">
            {commonFindings.length > 0 && (
              <div className="ir-list-card">
                <h4>Common Findings ({commonFindings.length})</h4>
                <ul>
                  {commonFindings.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {conflictingFindings.length > 0 && (
              <div className="ir-list-card ir-list-card--warn">
                <h4>Conflicting Findings ({conflictingFindings.length})</h4>
                <ul>
                  {conflictingFindings.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Evidence Gaps & Unresolved Questions */}
      {(commonEvidenceGaps.length > 0 || unresolvedQuestions.length > 0) && (
        <section className="ir-section">
          <div className="ir-section-heading">
            <div className="ir-section-icon">
              <HelpCircle size={19} />
            </div>

            <div>
              <span>OPEN ITEMS</span>
              <h3>Evidence Gaps &amp; Unresolved Questions</h3>
            </div>
          </div>

          <div className="ir-two-col">
            {commonEvidenceGaps.length > 0 && (
              <div className="ir-list-card">
                <h4>Common Evidence Gaps ({commonEvidenceGaps.length})</h4>
                <ul>
                  {commonEvidenceGaps.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {unresolvedQuestions.length > 0 && (
              <div className="ir-list-card">
                <h4>Unresolved Questions ({unresolvedQuestions.length})</h4>
                <ul>
                  {unresolvedQuestions.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Evidence */}
      <section className="ir-section">
        <button
          type="button"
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
                    <p>{getEvidenceText(item.finding)}</p>
                  </div>

                  <span className="ir-supporting">{item.type}</span>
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
                ? orchStatus
                : isRunning
                  ? "Running"
                  : orchStatus || "Pending"}
            </strong>
          </div>

          <div className="ir-timeline-item">
            {aggregationFailed ? (
              <AlertCircle size={17} />
            ) : aggStatus === "completed" ? (
              <CheckCircle2 size={17} />
            ) : (
              <Clock3 size={17} />
            )}
            <span>Result Aggregation</span>
            <strong>{aggStatus || "Pending"}</strong>
          </div>

          <div className="ir-timeline-item">
            {contradictionFailed ? (
              <AlertCircle size={17} />
            ) : contraStatus === "COMPLETED" ? (
              <CheckCircle2 size={17} />
            ) : (
              <Clock3 size={17} />
            )}
            <span>Contradiction &amp; Ranking</span>
            <strong>{contraStatus || "Pending"}</strong>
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
