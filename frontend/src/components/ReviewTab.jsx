import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { EmptyState, ErrorBanner, LoadingState } from "./StateFeedback";
import { getPostmortem, listEvidence, submitReview } from "../api/client";
import "./ReviewTab.css";

const SCORE_METRICS = [
  {
    key: "C",
    label: "Contradiction Resistance",
    weight: "30%",
    describe: (val) =>
      val >= 0.9
        ? "No contradicting evidence found"
        : val >= 0.5
          ? "Minor conflicting signals noted"
          : "Strong counter-evidence weakened this hypothesis",
  },
  {
    key: "S",
    label: "Support Strength",
    weight: "25%",
    describe: (val) =>
      val >= 0.8
        ? "Strong evidence backing verified claims"
        : val >= 0.5
          ? "Moderate supporting evidence"
          : "Limited direct evidence",
  },
  {
    key: "T",
    label: "Timeline Validity",
    weight: "20%",
    describe: (val) =>
      val >= 0.95
        ? "Cause occurred before incident started"
        : val >= 0.5
          ? "Partial or unverified event timestamps"
          : "Timing conflict (cause after incident start)",
  },
  {
    key: "R",
    label: "Reference Integrity",
    weight: "15%",
    describe: (val) =>
      val >= 0.95
        ? "All cited evidence IDs verified in DB"
        : val >= 0.4
          ? "Some unindexed IDs were filtered out"
          : "No verified evidence IDs",
  },
  {
    key: "D",
    label: "Evidence Diversity",
    weight: "10%",
    describe: (val) =>
      val >= 0.95
        ? "Backed by 3+ independent evidence items"
        : val >= 0.6
          ? "Backed by 2 evidence items"
          : "Single evidence source",
  },
];

function ScoreBreakdownPanel({ breakdown }) {
  if (!breakdown || typeof breakdown !== "object") return null;

  return (
    <div className="bg-bg border border-border rounded-[6px] p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-ink">
          Confidence Score Breakdown
        </span>
        <span className="text-[11px] text-muted">
          Weighted across 5 verification checks
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {SCORE_METRICS.map((m) => {
          const raw = breakdown[m.key];
          if (typeof raw !== "number" || Number.isNaN(raw)) return null;
          const clamped = Math.max(0, Math.min(1, raw));
          const pct = Math.round(clamped * 100);
          const barColor =
            pct >= 80
              ? "bg-success"
              : pct >= 50
                ? "bg-warning"
                : "bg-danger";

          return (
            <div
              key={m.key}
              className="bg-surface border border-border rounded-[5px] p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <span className="font-medium text-ink">
                  {m.label}{" "}
                  <span className="font-mono text-[11px] text-muted">
                    ({m.weight})
                  </span>
                </span>
                <span className="font-mono font-semibold text-ink">
                  {pct}%
                </span>
              </div>
              <div className="h-1.5 w-full bg-surface-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${barColor}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-[11px] text-muted">{m.describe(clamped)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function getEvidenceTypeLabel(rawType) {
  const t = String(rawType || "").toLowerCase();
  if (t.includes("git") || t.includes("pr")) return "Code Change (PR)";
  if (t.includes("slack")) return "Team Chat (Slack)";
  if (t.includes("jira") || t.includes("ticket")) return "Issue Ticket";
  if (t.includes("metric")) return "System Metric";
  if (t.includes("log")) return "Application Log";
  return rawType ? String(rawType).replace(/_/g, " ") : "Evidence Record";
}

function formatEvidenceHuman(ev) {
  if (!ev || typeof ev === "string") {
    return { headline: String(ev || ""), detail: "" };
  }
  const p = ev.payload && typeof ev.payload === "object" ? ev.payload : {};
  const t = String(ev.evidence_type || ev.representation_type || "").toLowerCase();

  if (t.includes("git") || t.includes("pr")) {
    const num = p.pr_number || p.number || p.id;
    const title = p.title || ev.content || "";
    const author = p.author || p.user || p.merged_by;
    const prefix = num ? `PR #${num}` : "Pull Request";
    return {
      headline: title ? `${prefix}: ${title}` : prefix,
      detail: [
        author ? `Merged/authored by ${author}` : null,
        p.description && p.description !== title ? p.description : null,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  }

  if (t.includes("slack")) {
    const channel = p.channel ? `#${String(p.channel).replace(/^#/, "")}` : "Slack";
    const user = p.user || p.author || p.username;
    const msg = p.text || p.message || ev.content || "";
    return {
      headline: user ? `${channel} · ${user}` : channel,
      detail: msg,
    };
  }

  if (t.includes("jira") || t.includes("ticket")) {
    const key = p.key || p.ticket_id || p.id;
    const title = p.summary || p.title || ev.content || "";
    const meta = [p.status, p.priority ? `Priority: ${p.priority}` : null]
      .filter(Boolean)
      .join(" · ");
    return {
      headline: key ? `${key}: ${title}` : title || "Incident Ticket",
      detail: meta || (p.description && p.description !== title ? p.description : ""),
    };
  }

  if (t.includes("metric")) {
    const name = p.metric || p.metric_name || p.name;
    const val = p.value !== undefined ? p.value : p.val;
    const svc = ev.service || p.service;
    if (name && val !== undefined) {
      return {
        headline: `${svc ? `${svc} · ` : ""}${name} = ${val}${p.unit ? ` ${p.unit}` : ""}`,
        detail: ev.content && !String(ev.content).includes(String(name)) ? ev.content : "",
      };
    }
  }

  if (t.includes("log")) {
    const level = p.level || p.severity;
    const svc = ev.service || p.service;
    const msg = p.message || p.msg || ev.content || "";
    return {
      headline: [level ? String(level).toUpperCase() : "LOG", svc].filter(Boolean).join(" · "),
      detail: msg,
    };
  }

  return {
    headline: getEvidenceTypeLabel(ev.evidence_type || ev.representation_type),
    detail: ev.content || formatEvidenceFallback(p) || "",
  };
}

function EventTimelinePanel({ supporting, contradicting, incident }) {
  const events = [];
  const startMs = incident?.started_at ? new Date(incident.started_at).getTime() : null;

  if (incident?.started_at) {
    events.push({
      id: "incident-start",
      time: incident.started_at,
      kind: "incident",
      stage: "Incident Started",
      source: incident.affected_service || "Service Impact",
      detail: incident.title || "Production failure began",
    });
  }

  if (incident?.ended_at) {
    events.push({
      id: "incident-end",
      time: incident.ended_at,
      kind: "incident",
      stage: "Incident Resolved / Ended",
      source: "Recovery",
      detail: "Impact window ended",
    });
  }

  const pushEvidence = (list, kind) => {
    if (!Array.isArray(list)) return;
    for (const ev of list) {
      if (!ev || typeof ev !== "object" || !ev.event_time) continue;
      const evMs = new Date(ev.event_time).getTime();
      const human = formatEvidenceHuman(ev);
      let stage = kind === "contradicting" ? "Counter-Signal" : "Supporting Signal";
      if (startMs && !Number.isNaN(evMs)) {
        if (evMs < startMs) stage = "Before Incident (Potential Trigger)";
        else if (evMs === startMs) stage = "At Incident Start";
        else stage = "During Incident";
      }
      events.push({
        id: ev.evidence_id || ev.chunk_id || `${kind}-${events.length}`,
        time: ev.event_time,
        kind,
        stage,
        source: getEvidenceTypeLabel(ev.evidence_type || ev.representation_type),
        detail: [human.headline, human.detail].filter(Boolean).join(" — "),
      });
    }
  };

  pushEvidence(supporting, "supporting");
  pushEvidence(contradicting, "contradicting");

  if (events.length === 0) return null;

  events.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

  return (
    <div className="bg-bg border border-border rounded-[6px] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
          <Clock size={13} className="text-accent" />
          <span>How It Happened (Step-by-Step Timeline)</span>
        </div>
        <span className="text-[11px] text-muted">{events.length} events</span>
      </div>
      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
        {events.map((ev, idx) => {
          const dotClass =
            ev.kind === "incident"
              ? "bg-warning border-warning-border"
              : ev.kind === "contradicting"
                ? "bg-danger border-danger-border"
                : "bg-success border-success-border";
          const tagClass =
            ev.kind === "incident"
              ? "bg-warning-bg text-warning border-warning-border"
              : ev.kind === "contradicting"
                ? "bg-danger-bg text-danger border-danger-border"
                : "bg-success-bg text-success border-success-border";

          return (
            <div
              key={`${ev.id}-${idx}`}
              className="flex items-start gap-2.5 bg-surface border border-border rounded-[5px] px-2.5 py-2"
            >
              <span
                className={`mt-1.5 h-2 w-2 rounded-full shrink-0 border ${dotClass}`}
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border text-[11px] font-medium ${tagClass}`}
                    >
                      {ev.stage}
                    </span>
                    <span className="text-[11px] font-medium text-muted">
                      {ev.source}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-muted">
                    {String(ev.time).replace("T", " ").slice(0, 19)} UTC
                  </span>
                </div>
                {ev.detail && (
                  <p className="text-[12px] text-text leading-snug break-words line-clamp-2">
                    {ev.detail}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function getVerdictStyle(verdict) {
  const upper = String(verdict || "").toUpperCase();
  if (upper === "SUPPORTED" || upper === "SURVIVED" || upper === "CONFIRMED") {
    return "bg-success-bg text-success border-success-border";
  }
  if (upper === "REFUTED" || upper === "CONTRADICTED") {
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
          const human = formatEvidenceHuman(ev);
          const typeLabel = getEvidenceTypeLabel(
            ev.evidence_type || ev.representation_type
          );
          const timeStr = ev.event_time
            ? `${String(ev.event_time).replace("T", " ").slice(0, 19)} UTC`
            : null;

          return (
            <div
              key={`${evId}-${idx}`}
              className="bg-surface border border-border rounded-[5px] p-2.5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border text-[11px] font-medium ${badgeClass}`}
                >
                  {typeLabel}
                </span>
                {timeStr && (
                  <span className="text-[11px] font-mono text-muted">
                    {timeStr}
                  </span>
                )}
              </div>
              {human.headline && (
                <div className="text-[12px] font-medium text-ink leading-snug break-words">
                  {human.headline}
                </div>
              )}
              {human.detail && (
                <p className="text-[12px] text-text leading-snug break-words">
                  {human.detail}
                </p>
              )}
              <div className="text-[10px] font-mono text-muted/80">
                {[ev.source_name, `ref:${String(evId).slice(0, 8)}`]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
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

function PostmortemReportPanel({
  postmortem,
  loading,
  error,
  onRefresh,
}) {
  const [showMarkdown, setShowMarkdown] = useState(false);

  if (loading && !postmortem) {
    return (
      <div className="bg-surface border border-border rounded-[8px] p-4 flex items-center gap-2 text-[12px] text-muted">
        <Loader2 size={14} className="animate-spin" />
        <span>Checking for finalized postmortem report...</span>
      </div>
    );
  }

  if (error && !postmortem) {
    return <ErrorBanner error={error} onRetry={onRefresh} />;
  }

  if (!postmortem) {
    return null;
  }

  const isApproved =
    String(postmortem.review_status || "").toUpperCase() === "APPROVED";
  const scoreLabel = formatConfidence(postmortem.confidence_score);
  const valSummary = postmortem.validation_summary || null;

  return (
    <section
      className={`bg-surface border rounded-[8px] p-4 space-y-4 ${
        isApproved ? "border-success-border" : "border-danger-border"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <FileText
              size={16}
              className={isApproved ? "text-success" : "text-danger"}
            />
            <h3 className="text-[14px] font-semibold text-ink">
              Finalized Postmortem Report
            </h3>
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border text-[11px] font-medium ${
                isApproved
                  ? "bg-success-bg text-success border-success-border"
                  : "bg-danger-bg text-danger border-danger-border"
              }`}
            >
              {postmortem.review_status}
            </span>
            {postmortem.verdict && (
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border text-[11px] font-medium ${getVerdictStyle(
                  postmortem.verdict
                )}`}
              >
                {postmortem.verdict}
              </span>
            )}
            {scoreLabel && (
              <span className="font-mono text-[11px] font-medium text-ink">
                Confidence: {scoreLabel}
              </span>
            )}
          </div>
          <p className="text-[11px] font-mono text-muted">
            Report ID: {postmortem.report_id}
            {postmortem.approved_hypothesis_id
              ? ` · Approved: ${postmortem.approved_hypothesis_id}`
              : ""}
            {postmortem.reviewed_at
              ? ` · Reviewed: ${String(postmortem.reviewed_at).replace("T", " ").slice(0, 19)} UTC`
              : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium text-ink bg-bg border border-border rounded-[5px] hover:bg-neutral-bg cursor-pointer disabled:opacity-60"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {postmortem.root_cause_title && (
        <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1">
          <div className="text-[11px] font-medium text-muted">
            Confirmed Root Cause
          </div>
          <div className="text-[13px] font-medium text-ink leading-snug">
            {postmortem.root_cause_title}
          </div>
        </div>
      )}

      {postmortem.investigation_summary && (
        <div className="space-y-1">
          <div className="text-[12px] font-medium text-muted">
            Investigation Summary
          </div>
          <p className="text-[13px] text-text leading-relaxed">
            {postmortem.investigation_summary}
          </p>
        </div>
      )}

      {postmortem.evaluation_summary && (
        <div className="space-y-1">
          <div className="text-[12px] font-medium text-muted">
            Evaluation Summary
          </div>
          <p className="text-[13px] text-text leading-relaxed whitespace-pre-line">
            {postmortem.evaluation_summary}
          </p>
        </div>
      )}

      {postmortem.reviewer_notes && (
        <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1">
          <div className="text-[11px] font-medium text-muted">
            Reviewer Notes
          </div>
          <p className="text-[12px] text-text whitespace-pre-wrap">
            {postmortem.reviewer_notes}
          </p>
        </div>
      )}

      <ScoreBreakdownPanel breakdown={postmortem.score_breakdown} />

      {valSummary && (
        <div className="bg-bg border border-border rounded-[6px] p-3 flex flex-wrap items-center gap-3 text-[12px]">
          <span className="font-medium text-ink">Validation:</span>
          {typeof valSummary.id_valid === "boolean" && (
            <span className={valSummary.id_valid ? "text-success" : "text-warning"}>
              IDs {valSummary.id_valid ? "Verified" : "Warning"}
            </span>
          )}
          {typeof valSummary.timestamp_valid === "boolean" && (
            <span
              className={
                valSummary.timestamp_valid ? "text-success" : "text-warning"
              }
            >
              Timeline {valSummary.timestamp_valid ? "Verified" : "Warning"}
            </span>
          )}
        </div>
      )}

      {((Array.isArray(postmortem.claims_verified) &&
        postmortem.claims_verified.length > 0) ||
        (Array.isArray(postmortem.claims_contradicted) &&
          postmortem.claims_contradicted.length > 0)) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Array.isArray(postmortem.claims_verified) &&
            postmortem.claims_verified.length > 0 && (
              <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1.5">
                <div className="text-[12px] font-medium text-ink">
                  Claims Verified ({postmortem.claims_verified.length})
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[12px] text-text">
                  {postmortem.claims_verified.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
          {Array.isArray(postmortem.claims_contradicted) &&
            postmortem.claims_contradicted.length > 0 && (
              <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1.5">
                <div className="text-[12px] font-medium text-ink">
                  Claims Contradicted ({postmortem.claims_contradicted.length})
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[12px] text-muted">
                  {postmortem.claims_contradicted.map((c, idx) => (
                    <li key={idx}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
        </div>
      )}

      {((Array.isArray(postmortem.supporting_evidence_ids) &&
        postmortem.supporting_evidence_ids.length > 0) ||
        (Array.isArray(postmortem.contradicting_evidence_ids) &&
          postmortem.contradicting_evidence_ids.length > 0)) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <EvidenceList
            title="Supporting Evidence IDs"
            items={postmortem.supporting_evidence_ids || []}
            tone="supporting"
          />
          <EvidenceList
            title="Contradicting Evidence IDs"
            items={postmortem.contradicting_evidence_ids || []}
            tone="contradicting"
          />
        </div>
      )}

      {Array.isArray(postmortem.evidence_gaps) &&
        postmortem.evidence_gaps.length > 0 && (
          <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1.5">
            <div className="text-[12px] font-medium text-ink">
              Evidence Gaps ({postmortem.evidence_gaps.length})
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[12px] text-muted">
              {postmortem.evidence_gaps.map((gap, idx) => (
                <li key={idx}>{gap}</li>
              ))}
            </ul>
          </div>
        )}

      {postmortem.report_markdown && (
        <div className="border border-border rounded-[6px] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowMarkdown((prev) => !prev)}
            className="w-full px-3 py-2 bg-bg flex items-center justify-between text-[12px] font-medium text-ink cursor-pointer"
          >
            <span>Postmortem Markdown Report</span>
            {showMarkdown ? (
              <ChevronDown size={15} />
            ) : (
              <ChevronRight size={15} />
            )}
          </button>
          {showMarkdown && (
            <pre className="p-3 m-0 text-[12px] font-mono text-text bg-surface border-t border-border whitespace-pre-wrap overflow-x-auto max-h-96">
              {postmortem.report_markdown}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}

export default function ReviewTab({
  incidentId,
  incident,
  stateData,
  loading,
  error,
  onRefresh,
  onReviewSubmitted,
}) {
  const [expandedIndex, setExpandedIndex] = useState(0);
  const [reviewerNotes, setReviewerNotes] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitNotice, setSubmitNotice] = useState(null);
  const [postmortem, setPostmortem] = useState(null);
  const [postmortemLoading, setPostmortemLoading] = useState(false);
  const [postmortemError, setPostmortemError] = useState(null);
  const [apiEvidenceById, setApiEvidenceById] = useState({});
  const postmortemReqIdRef = useRef(0);
  const reviewReqIdRef = useRef(0);

  const loadPostmortem = useCallback(async () => {
    if (!incidentId) return;
    const reqId = ++postmortemReqIdRef.current;
    setPostmortemLoading(true);
    setPostmortemError(null);
    try {
      const data = await getPostmortem(incidentId);
      if (reqId !== postmortemReqIdRef.current) return;
      setPostmortem(data);
    } catch (err) {
      if (reqId !== postmortemReqIdRef.current) return;
      if (err?.status === 404) {
        setPostmortem(null);
      } else {
        setPostmortemError(
          err?.message || "Unable to load finalized postmortem report."
        );
      }
    } finally {
      if (reqId === postmortemReqIdRef.current) {
        setPostmortemLoading(false);
      }
    }
  }, [incidentId]);

  useEffect(() => {
    postmortemReqIdRef.current += 1;
    reviewReqIdRef.current += 1;
    setPostmortem(null);
    setPostmortemError(null);
    setSubmitError(null);
    setSubmitNotice(null);
    setReviewerNotes("");
    setSubmittingReview(false);
    loadPostmortem();

    return () => {
      postmortemReqIdRef.current += 1;
      reviewReqIdRef.current += 1;
    };
  }, [incidentId, loadPostmortem]);

  const handleSubmitReview = async ({ decision, hypothesisId = null }) => {
    if (!incidentId || submittingReview) return;
    const reqId = ++reviewReqIdRef.current;
    setSubmittingReview(true);
    setSubmitError(null);
    setSubmitNotice(null);

    try {
      const saved = await submitReview(incidentId, {
        decision,
        hypothesis_id: decision === "APPROVED" ? hypothesisId : null,
        notes: reviewerNotes.trim() || null,
      });
      if (reqId !== reviewReqIdRef.current) return;

      setPostmortem(saved);
      setPostmortemError(null);
      setSubmitNotice(
        decision === "APPROVED"
          ? `Approved ${saved.approved_hypothesis_id || hypothesisId || "root cause"} and saved postmortem report.`
          : "Rejected all proposed explanations and saved postmortem report."
      );

      if (onReviewSubmitted) {
        await onReviewSubmitted();
      } else if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      if (reqId !== reviewReqIdRef.current) return;
      setSubmitError(err?.message || "Failed to submit human review decision.");
    } finally {
      if (reqId === reviewReqIdRef.current) {
        setSubmittingReview(false);
      }
    }
  };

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
              payload: ev.payload || null,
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

  const {
    hypotheses,
    sourceLabel,
    investigationSummary,
    causalRelationships,
    canApproveRanked,
  } = useMemo(() => {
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
        causalRelationships: Array.isArray(report?.causal_relationships)
          ? report.causal_relationships
          : [],
        canApproveRanked: true,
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
        causalRelationships: Array.isArray(report?.causal_relationships)
          ? report.causal_relationships
          : [],
        canApproveRanked: false,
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
      causalRelationships: [],
      canApproveRanked: false,
    };
  }, [stateData, apiEvidenceById]);

  useEffect(() => {
    setExpandedIndex(0);
  }, [hypotheses.length]);

  if (loading && !stateData) {
    return <LoadingState message="Loading ranked hypotheses for review..." />;
  }

  if (error && !stateData) {
    return <ErrorBanner error={error} onRetry={onRefresh} />;
  }

  if (hypotheses.length === 0) {
    return (
      <div className="review-tab space-y-4">
        <PostmortemReportPanel
          postmortem={postmortem}
          loading={postmortemLoading}
          error={postmortemError}
          onRefresh={loadPostmortem}
        />
        {!postmortem && !postmortemLoading && (
          <EmptyState
            title="No Ranked Hypotheses Yet"
            description="Run the investigation workflow in the Investigation Pipeline tab first to generate hypotheses for review."
          />
        )}
      </div>
    );
  }

  return (
     <div className="review-tab space-y-4">
      <PostmortemReportPanel
        postmortem={postmortem}
        loading={postmortemLoading}
        error={postmortemError}
        onRefresh={loadPostmortem}
      />

      <div className="bg-surface border border-border rounded-[8px] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
            disabled={submittingReview || Boolean(stateData?.is_running)}
            onClick={() =>
              handleSubmitReview({ decision: "REJECTED", hypothesisId: null })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-danger bg-danger-bg border border-danger-border rounded-[5px] hover:opacity-90 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submittingReview ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <XCircle size={15} />
            )}
            <span>Reject All</span>
          </button>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="reviewer-notes"
            className="block text-[11px] font-medium text-muted"
          >
            Reviewer Notes (Optional)
          </label>
          <textarea
            id="reviewer-notes"
            rows={2}
            value={reviewerNotes}
            disabled={submittingReview}
            onChange={(e) => setReviewerNotes(e.target.value)}
            placeholder="Add context for approving or rejecting the proposed root cause..."
            className="w-full px-3 py-2 text-[12px] bg-bg border border-border rounded-[5px] text-text placeholder:text-muted focus:outline-none focus:border-accent"
          />
        </div>
      </div>

      {submitError && <ErrorBanner error={submitError} />}

      {submitNotice && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-[6px] border text-[13px] flex items-center gap-2 ${
            postmortem?.review_status === "APPROVED"
              ? "bg-success-bg border-success-border text-success"
              : "bg-danger-bg border-danger-border text-danger"
          }`}
        >
          {postmortem?.review_status === "APPROVED" ? (
            <CheckCircle2 size={16} />
          ) : (
            <XCircle size={16} />
          )}
          <span>{submitNotice}</span>
        </div>
      )}

      {investigationSummary && (
        <div className="bg-surface border border-border rounded-[8px] p-4 space-y-2.5">
          <div className="text-[12px] font-medium text-muted">
            Consolidated Investigation Summary
          </div>
          <p className="text-[13px] text-text leading-relaxed">
            {investigationSummary}
          </p>
          {causalRelationships.length > 0 && (
            <div className="pt-2 border-t border-border space-y-1.5">
              <div className="text-[11px] font-medium text-muted">
                Causal Chain (Cause → Event → Impact)
              </div>
              <div className="space-y-1.5">
                {causalRelationships.slice(0, 3).map((rel, rIdx) => (
                  <div
                    key={rIdx}
                    className="flex flex-wrap items-center gap-1.5 text-[12px] bg-bg border border-border rounded-[5px] px-2.5 py-1.5"
                  >
                    <span className="font-medium text-ink">{rel.cause}</span>
                    <ArrowRight size={13} className="text-accent shrink-0" />
                    <span className="text-text">{rel.event}</span>
                    <ArrowRight size={13} className="text-accent shrink-0" />
                    <span className="text-muted">{rel.impact}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {hypotheses.length > 1 && (
        <div className="bg-surface border border-border rounded-[8px] p-3 space-y-2">
          <div className="text-[12px] font-medium text-muted">
            Ranked Candidates Comparison ({hypotheses.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {hypotheses.map((h, idx) => {
              const scoreText = formatConfidence(h.confidence);
              const isSelected = expandedIndex === idx;
              return (
                <button
                  key={`${h.id}-cmp-${idx}`}
                  type="button"
                  onClick={() => setExpandedIndex(idx)}
                  className={`text-left p-2.5 rounded-[6px] border cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-bg border-accent"
                      : "bg-bg border-border hover:border-accent/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono text-[11px] font-semibold text-ink">
                      #{h.rank} · {scoreText || "N/A"}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-[4px] border text-[10px] font-medium ${getVerdictStyle(
                        h.verdict
                      )}`}
                    >
                      {h.verdict}
                    </span>
                  </div>
                  <div className="text-[12px] text-text line-clamp-2 leading-snug">
                    {h.hypothesis}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {hypotheses.map((item, idx) => {
          const isOpen = expandedIndex === idx;
          const confLabel = formatConfidence(item.confidence);
          const isApproved =
            postmortem?.review_status === "APPROVED" &&
            postmortem?.approved_hypothesis_id === item.id;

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
                  <div className="bg-bg border border-border rounded-[6px] p-3 space-y-1.5">
                    <div className="text-[12px] font-medium text-ink">
                      Why This Happened (Plain Summary)
                    </div>
                    <p className="text-[13px] text-text leading-relaxed">
                      {item.reasoning}
                    </p>
                  </div>

                  <EventTimelinePanel
                    supporting={item.supporting}
                    contradicting={item.contradicting}
                    incident={incident}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <EvidenceList
                      title="Supporting Proof"
                      items={item.supporting}
                      tone="supporting"
                    />
                    <EvidenceList
                      title="Contradicting Proof"
                      items={item.contradicting}
                      tone="contradicting"
                    />
                  </div>

                  <div className="border border-border rounded-[6px] overflow-hidden">
                    <div className="w-full px-3 py-2 bg-bg flex items-center justify-between text-[12px] font-medium text-muted">
                      <span>Technical Verification & Audit Details</span>
                    </div>

                    <div className="p-3 space-y-3 border-t border-border bg-surface">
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

                      <ScoreBreakdownPanel breakdown={item.scoreBreakdown} />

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

                      {item.validationIssues &&
                        item.validationIssues.length > 0 && (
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
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                    <div className="text-[11px] font-mono text-muted">
                      {item.sourceTaskIds.length > 0
                        ? `ID: ${item.id} · Tasks: ${item.sourceTaskIds.join(", ")}`
                        : `ID: ${item.id}`}
                    </div>

                    <button
                      type="button"
                      disabled={
                        submittingReview ||
                        Boolean(stateData?.is_running) ||
                        !canApproveRanked
                      }
                      title={
                        !canApproveRanked
                          ? "Approval requires ranked hypotheses from Contradiction & Ranking."
                          : "Approve this hypothesis and finalize postmortem report"
                      }
                      onClick={() =>
                        handleSubmitReview({
                          decision: "APPROVED",
                          hypothesisId: item.id,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium text-accent-contrast bg-accent hover:bg-accent-hover rounded-[5px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {submittingReview ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={15} />
                      )}
                      <span>
                        {isApproved ? "Approved (Update)" : "Approve Root Cause"}
                      </span>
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
