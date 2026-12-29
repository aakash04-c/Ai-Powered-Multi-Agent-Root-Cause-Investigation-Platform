import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { EmptyState, ErrorBanner, LoadingState } from "./StateFeedback";
import { listEvidence } from "../api/client";
import "./ReviewTab.css";

function getVerdictStyle(verdict) {
  const upper = String(verdict || "").toUpperCase();
  if (upper === "SUPPORTED" || upper === "SURVIVED" || upper === "CONFIRMED") {
    return "bg-success-bg text-success border-success-border";
  }
  if (upper === "REFUTED") {
    return "bg-danger-bg text-danger border-danger-border";
  }
  if (upper === "WEAKENED") {
    return "bg-warning-bg text-warning border-warning-border";
  }
  return "bg-neutral-bg text-neutral border-border";
}

function formatConfidence(score) {
  if (typeof score !== "number" || Number.isNaN(score)) return null;
  const pct = score <= 1 ? Math.round(score * 100) : Math.round(score);
  return `${pct}%`;
}

function EvidenceList({ title, items, tone = "supporting" }) {
  if (!Array.isArray(items) || items.length === 0) {
    return (
      <div className="bg-bg border border-border rounded-[6px] p-3">
        <div className="text-[12px] font-medium text-ink mb-1">
          {title} (0)
        </div>
        <div className="text-[12px] text-muted">None cited.</div>
      </div>
    );
  }

  const badgeClass =
    tone === "contradicting"
      ? "text-danger bg-danger-bg border-danger-border"
      : "text-success bg-success-bg border-success-border";

  return (
    <div className="bg-bg border border-border rounded-[6px] p-3 space-y-2">
      <div className="text-[12px] font-medium text-ink">
        {title} ({items.length})
      </div>
      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
        {items.map((ev, idx) => {
          if (typeof ev === "string") {
            return (
              <div
                key={`${ev}-${idx}`}
                className="text-[12px] font-mono text-ink bg-surface border border-border rounded-[4px] px-2.5 py-1.5"
              >
                {ev}
              </div>
            );
          }
          const evId = ev.evidence_id || ev.chunk_id || `EV-${idx + 1}`;
          const metaParts = [
            ev.source_name,
            ev.representation_type || ev.evidence_type,
            ev.service,
            ev.event_time ? String(ev.event_time).replace("T", " ").slice(0, 19) : null,
          ].filter(Boolean);

          return (
            <div
              key={`${evId}-${idx}`}
              className="bg-surface border border-border rounded-[5px] p-2.5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border text-[11px] font-mono ${badgeClass}`}
                  title={String(evId)}
                >
                  {String(evId).slice(0, 12)}
                </span>
                {metaParts.length > 0 && (
                  <span className="text-[11px] font-mono text-muted">
                    {metaParts.join(" · ")}
                  </span>
                )}
              </div>
              {ev.content && (
                <p className="text-[12px] text-text leading-snug break-words">
                  {ev.content}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatEvidenceFallback(payload) {
  if (!payload || typeof payload !== "object") return null;
  const text =
    payload.message ||
    payload.summary ||
    payload.title ||
    payload.text ||
    payload.description;
  if (typeof text === "string" && text.trim()) return text.trim();
  try {
    const raw = JSON.stringify(payload);
    return raw.length > 260 ? `${raw.slice(0, 260)}...` : raw;
  } catch {
    return null;
  }
}

export default function ReviewTab({
  incidentId,
  stateData,
  loading,
  error,
  onRefresh,
}) {
  const [expandedIndex, setExpandedIndex] = useState(0);
  const [reviewDecision, setReviewDecision] = useState(null);
  const [apiEvidenceById, setApiEvidenceById] = useState({});

  useEffect(() => {
    if (!incidentId) return;
    let cancelled = false;

    async function loadEvidenceLookup() {
      try {
        const map = {};
        let offset = 0;
        const limit = 200;
        for (let page = 0; page < 5; page += 1) {
          const items = await listEvidence(incidentId, { limit, offset });
          if (!Array.isArray(items) || items.length === 0) break;
          for (const ev of items) {
            if (!ev?.evidence_id) continue;
            map[ev.evidence_id] = {
              evidence_id: ev.evidence_id,
              evidence_type: ev.evidence_type,
              source_name: ev.source_name,
              event_time: ev.event_time,
              service: ev.payload?.service || null,
              content: ev.excerpt || formatEvidenceFallback(ev.payload),
            };
          }
          if (items.length < limit) break;
          offset += limit;
        }
        if (!cancelled) {
          setApiEvidenceById(map);
        }
      } catch {
        // Non-fatal: fall back to showing evidence IDs if evidence lookup fails.
      }
    }

    loadEvidenceLookup();
    return () => {
      cancelled = true;
    };
  }, [incidentId]);

  const { hypotheses, sourceLabel, investigationSummary } = useMemo(() => {
    const snap = stateData?.state_snapshot || {};
    const report = stateData?.aggregated_report || snap.aggregated_report;
    const consolidated = Array.isArray(report?.consolidated_hypotheses)
      ? report.consolidated_hypotheses
      : [];

    const consolidatedById = {};
    const evidenceById = { ...apiEvidenceById };

    const indexEvidenceList = (list) => {
      if (!Array.isArray(list)) return;
      for (const ev of list) {
        if (!ev || typeof ev !== "object") continue;
        const key = ev.evidence_id || ev.chunk_id;
        if (key && !evidenceById[key]) {
          evidenceById[key] = ev;
        }
      }
    };

    for (const ch of consolidated) {
      if (!ch || typeof ch !== "object") continue;
      if (ch.hypothesis_id) consolidatedById[ch.hypothesis_id] = ch;
      indexEvidenceList(ch.supporting_evidence);
      indexEvidenceList(ch.contradicting_evidence);
    }

    if (Array.isArray(snap.hypothesis_findings)) {
      for (const hf of snap.hypothesis_findings) {
        if (!hf || typeof hf !== "object") continue;
        indexEvidenceList(hf.supporting_evidence);
        indexEvidenceList(hf.contradicting_evidence);
      }
    }

    const hydrateEvidence = (objs, ids, fallbackObjs) => {
      if (Array.isArray(objs) && objs.length > 0) return objs;
      if (Array.isArray(ids) && ids.length > 0) {
        return ids.map((id) => evidenceById[id] || id);
      }
      return Array.isArray(fallbackObjs) ? fallbackObjs : [];
    };

    const ranked =
      Array.isArray(snap.top_ranked_hypotheses) &&
      snap.top_ranked_hypotheses.length > 0
        ? snap.top_ranked_hypotheses
        : snap.ranked_hypotheses;

    if (Array.isArray(ranked) && ranked.length > 0) {
      return {
        hypotheses: ranked.slice(0, 3).map((h, i) => {
          const ch = consolidatedById[h.hypothesis_id] || null;
          const valSum = h.validation_summary || {};
          const timelineIssues = Array.isArray(valSum.timeline_issues)
            ? valSum.timeline_issues
            : [];
          const missingIds = Array.isArray(valSum.missing_ids)
            ? valSum.missing_ids.map((id) => `Unindexed ID: ${id}`)
            : [];

          return {
            id: h.hypothesis_id || `H-${i + 1}`,
            rank: h.rank || i + 1,
            hypothesis:
              h.hypothesis ||
              h.finding ||
              ch?.hypothesis ||
              "No hypothesis text provided.",
            evaluationSummary: h.summary || h.evaluation_reasoning || null,
            reasoning:
              h.reasoning || ch?.reasoning || "No reasoning provided.",
            verdict: h.verdict || "SUPPORTED",
            confidence:
              typeof h.score === "number"
                ? h.score
                : typeof h.final_score === "number"
                  ? h.final_score
                  : typeof h.confidence === "number"
                    ? h.confidence
                    : typeof ch?.confidence === "number"
                      ? ch.confidence
                      : null,
            scoreBreakdown: h.score_breakdown || null,
            supporting: hydrateEvidence(
              h.supporting_evidence,
              h.supporting_evidence_ids,
              ch?.supporting_evidence
            ),
            contradicting: hydrateEvidence(
              h.contradicting_evidence || h.counter_evidence,
              h.contradicting_evidence_ids,
              ch?.contradicting_evidence
            ),
            gaps:
              Array.isArray(h.evidence_gaps) && h.evidence_gaps.length > 0
                ? h.evidence_gaps
                : ch?.evidence_gaps || [],
            timelineValid:
              typeof valSum.timestamp_valid === "boolean"
                ? valSum.timestamp_valid
                : typeof h.timeline_valid === "boolean"
                  ? h.timeline_valid
                  : null,
            idValid:
              typeof valSum.id_valid === "boolean"
                ? valSum.id_valid
                : typeof h.id_grounded === "boolean"
                  ? h.id_grounded
                  : null,
            validationIssues: [...timelineIssues, ...missingIds],
            claimsVerified: Array.isArray(h.claims_verified)
              ? h.claims_verified
              : [],
            claimsContradicted: Array.isArray(h.claims_contradicted)
              ? h.claims_contradicted
              : [],
            contradictionsFound: Array.isArray(h.contradictions_found)
              ? h.contradictions_found
              : [],
            sourceTaskIds:
              Array.isArray(h.source_task_ids) && h.source_task_ids.length > 0
                ? h.source_task_ids
                : ch?.source_task_ids || [],
          };
        }),
        sourceLabel: "Contradiction Challenger Ranked Output",
        investigationSummary: report?.investigation_summary || null,
      };
    }

    if (consolidated.length > 0) {
      return {
        hypotheses: consolidated.slice(0, 3).map((h, i) => ({
          id: h.hypothesis_id || `H-${i + 1}`,
          rank: i + 1,
          hypothesis: h.hypothesis || "No hypothesis text provided.",
          reasoning: h.reasoning || "No reasoning provided.",
          verdict: "CONSOLIDATED",
          confidence: typeof h.confidence === "number" ? h.confidence : null,
          supporting: h.supporting_evidence || [],
          contradicting: h.contradicting_evidence || [],
          gaps: h.evidence_gaps || [],
          timelineValid: null,
          sourceTaskIds: h.source_task_ids || [],
        })),
        sourceLabel: "Aggregated Hypotheses (Contradiction Agent pending)",
        investigationSummary: report?.investigation_summary || null,
      };
    }

    const rawFindings = Array.isArray(snap.hypothesis_findings)
      ? snap.hypothesis_findings.filter((f) => f?.status === "COMPLETED")
      : [];
    const sorted = [...rawFindings].sort(
      (a, b) => (b.confidence || 0) - (a.confidence || 0)
    );
    return {
      hypotheses: sorted.slice(0, 3).map((f, i) => ({
        id: f.task_id || `H-${i + 1}`,
        rank: i + 1,
        hypothesis: f.hypothesis || f.finding || "No hypothesis text provided.",
        reasoning: f.reasoning || "No reasoning provided.",
        verdict: "PRELIMINARY",
        confidence: typeof f.confidence === "number" ? f.confidence : null,
        supporting: f.supporting_evidence || [],
        contradicting: f.contradicting_evidence || [],
        gaps: f.evidence_gaps || [],
        timelineValid: null,
        sourceTaskIds: f.task_id ? [f.task_id] : [],
      })),
      sourceLabel: "Hypothesis Agent Findings",
      investigationSummary: null,
    };
  }, [stateData, apiEvidenceById]);

  useEffect(() => {
    setExpandedIndex(0);
    setReviewDecision(null);
  }, [hypotheses.length]);

  if (loading && !stateData) {
    return <LoadingState message="Loading ranked hypotheses for review..." />;
  }

  if (error && !stateData) {
    return <ErrorBanner error={error} onRetry={onRefresh} />;
  }

  if (hypotheses.length === 0) {
    return (
      <EmptyState
        title="No Ranked Hypotheses Yet"
        description="Run the investigation workflow in the Investigation Pipeline tab first to generate hypotheses for review."
      />
    );
  }

  return (
     <div className="review-tab space-y-4">
      <div className="bg-surface border border-border rounded-[8px] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-accent" />
            <h2 className="text-[13px] font-semibold text-ink">
              Root Cause Review ({hypotheses.length} Ranked{" "}
              {hypotheses.length === 1 ? "Explanation" : "Explanations"})
            </h2>
          </div>
          <p className="text-[12px] text-muted">
            Source: <span className="font-mono">{sourceLabel}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            setReviewDecision({
              decision: "reject",
              hypothesisId: null,
              text: "All proposed explanations rejected. Marked for further manual investigation.",
            })
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-danger bg-danger-bg border border-danger-border rounded-[5px] hover:opacity-90 cursor-pointer"
        >
          <XCircle size={15} />
          <span>Reject All</span>
        </button>
      </div>

      {reviewDecision && (
        <div
          className={`px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-center gap-2 ${
            reviewDecision.decision === "approve"
              ? "bg-success-bg border-success-border text-success"
              : "bg-danger-bg border-danger-border text-danger"
          }`}
        >
          {reviewDecision.decision === "approve" ? (
            <CheckCircle2 size={16} />
          ) : (
            <XCircle size={16} />
          )}
          <span>
            {reviewDecision.text}{" "}
            <span className="font-mono text-[11px] opacity-80">
              (Review API hook pending)
            </span>
          </span>
        </div>
      )}

      {investigationSummary && (
        <div className="bg-surface border border-border rounded-[8px] p-4 space-y-1">
          <div className="text-[12px] font-medium text-muted">
            Consolidated Investigation Summary
          </div>
          <p className="text-[13px] text-text leading-relaxed">
            {investigationSummary}
          </p>
        </div>
      )}

      <div className="space-y-3">
        {hypotheses.map((item, idx) => {
          const isOpen = expandedIndex === idx;
          const confLabel = formatConfidence(item.confidence);
          const isApproved =
            reviewDecision?.decision === "approve" &&
            reviewDecision?.hypothesisId === item.id;

          return (
            <div
              key={`${item.id}-${idx}`}
              className={`bg-surface border rounded-[8px] overflow-hidden ${
                isApproved ? "border-success-border" : "border-border"
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedIndex(isOpen ? -1 : idx)}
                className="w-full text-left px-4 py-3 flex items-start justify-between gap-4 hover:bg-bg cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 text-muted shrink-0">
                    {isOpen ? (
                      <ChevronDown size={16} />
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </span>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded-[4px] bg-surface-muted border border-border font-mono text-[11px] font-semibold text-ink">
                        #{item.rank}
                      </span>
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border text-[11px] font-medium ${getVerdictStyle(
                          item.verdict
                        )}`}
                      >
                        {item.verdict}
                      </span>
                      {confLabel && (
                        <span className="font-mono text-[11px] font-medium text-ink">
                          Score: {confLabel}
                        </span>
                      )}
                      {item.idValid === true && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-success font-medium">
                          <CheckCircle2 size={12} />
                          <span>IDs Verified</span>
                        </span>
                      )}
                      {item.idValid === false && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-warning font-medium">
                          <AlertTriangle size={12} />
                          <span>ID Warning</span>
                        </span>
                      )}
                      {item.timelineValid === true && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-success font-medium">
                          <CheckCircle2 size={12} />
                          <span>Timeline Verified</span>
                        </span>
                      )}
                      {item.timelineValid === false && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-warning font-medium">
                          <AlertTriangle size={12} />
                          <span>Timeline Warning</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[14px] font-medium text-ink leading-snug">
                      {item.hypothesis}
                    </div>
                  </div>
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-3 border-t border-border space-y-4">
                  {item.evaluationSummary && (
                    <div className="space-y-1">
                      <div className="text-[12px] font-medium text-muted">
                        Challenge Evaluation
                      </div>
                      <p className="text-[13px] text-text leading-relaxed">
                        {item.evaluationSummary}
                      </p>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="text-[12px] font-medium text-muted">
                      Reasoning & Timeline
                    </div>
                    <p className="text-[13px] text-text leading-relaxed">
                      {item.reasoning}
                    </p>
                  </div>

                  {item.scoreBreakdown && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-medium text-muted mr-1">
                        Score Breakdown:
                      </span>
                      {Object.entries(item.scoreBreakdown).map(([k, v]) => (
                        <span
                          key={k}
                          className="px-2 py-0.5 rounded-[4px] bg-bg border border-border font-mono text-[11px] text-ink"
                        >
                          {k}: {typeof v === "number" ? v.toFixed(2) : v}
                        </span>
                      ))}
                    </div>
                  )}

                  {((item.claimsVerified && item.claimsVerified.length > 0) ||
                    (item.claimsContradicted &&
                      item.claimsContradicted.length > 0) ||
                    (item.contradictionsFound &&
                      item.contradictionsFound.length > 0)) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {item.claimsVerified.length > 0 && (
                        <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1.5">
                          <div className="text-[12px] font-medium text-ink">
                            Claims Verified ({item.claimsVerified.length})
                          </div>
                          <ul className="list-disc pl-4 space-y-1 text-[12px] text-text">
                            {item.claimsVerified.map((c, cIdx) => (
                              <li key={cIdx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {(item.claimsContradicted.length > 0 ||
                        item.contradictionsFound.length > 0) && (
                        <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1.5">
                          <div className="text-[12px] font-medium text-ink">
                            Contradictions / Unverified Claims (
                            {item.claimsContradicted.length +
                              item.contradictionsFound.length}
                            )
                          </div>
                          <ul className="list-disc pl-4 space-y-1 text-[12px] text-muted">
                            {[
                              ...item.claimsContradicted,
                              ...item.contradictionsFound,
                            ].map((c, cIdx) => (
                              <li key={cIdx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {item.validationIssues && item.validationIssues.length > 0 && (
                    <div className="bg-warning-bg border border-warning-border rounded-[6px] p-3 space-y-1">
                      <div className="text-[12px] font-medium text-warning">
                        Validation Notices ({item.validationIssues.length})
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[12px] text-warning">
                        {item.validationIssues.map((issue, vIdx) => (
                          <li key={vIdx}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <EvidenceList
                      title="Supporting Evidence"
                      items={item.supporting}
                      tone="supporting"
                    />
                    <EvidenceList
                      title="Contradicting Evidence"
                      items={item.contradicting}
                      tone="contradicting"
                    />
                  </div>

                  {Array.isArray(item.gaps) && item.gaps.length > 0 && (
                    <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1.5">
                      <div className="text-[12px] font-medium text-ink">
                        Evidence Gaps ({item.gaps.length})
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-[12px] text-muted">
                        {item.gaps.map((gap, gIdx) => (
                          <li key={gIdx}>{gap}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                    <div className="text-[11px] font-mono text-muted">
                      {item.sourceTaskIds.length > 0
                        ? `ID: ${item.id} · Tasks: ${item.sourceTaskIds.join(", ")}`
                        : `ID: ${item.id}`}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setReviewDecision({
                          decision: "approve",
                          hypothesisId: item.id,
                          text: `Approved Hypothesis #${item.rank} (${item.id}) as confirmed root cause.`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium text-accent-contrast bg-accent hover:bg-accent-hover rounded-[5px] cursor-pointer"
                    >
                      <CheckCircle2 size={15} />
                      <span>Approve Root Cause</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
