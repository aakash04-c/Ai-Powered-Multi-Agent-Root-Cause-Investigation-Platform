from datetime import datetime
from decimal import Decimal
import logging
import threading
import uuid
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from langgraph.types import Command
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.database import get_db
from app.db import repositories
from app.workflow.graph import build_investigation_graph
from app.workflow.checkpointer import _make_psycopg3_dsn, get_checkpointer
from app.workflow.state import RESET_SENTINEL

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/incidents", tags=["Investigations"])

_active_runs_lock = threading.Lock()
_active_runs: Dict[str, str] = {}
_run_errors: Dict[str, str] = {}
_latest_results: Dict[str, Dict[str, Any]] = {}


def _json_safe(value: Any) -> Any:
    """Recursively convert LangGraph/Python objects (e.g. Send, UUID, datetime) to JSON-safe types."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_json_safe(item) for item in value]
    if hasattr(value, "node") and hasattr(value, "arg"):
        return {"node": str(value.node), "arg": _json_safe(value.arg)}
    return str(value)


def clear_incident_cache(incident_id_str: str) -> None:
    """Remove any in-memory run state cached for a deleted incident."""
    with _active_runs_lock:
        _active_runs.pop(incident_id_str, None)
        _run_errors.pop(incident_id_str, None)
        _latest_results.pop(incident_id_str, None)


def _fetch_aggregated_report(db: Session, incident_id_str: str) -> Optional[Dict[str, Any]]:
    """Safely read the latest consolidated RCA report from aggregated_rca_reports."""
    try:
        row = db.execute(
            text("SELECT report FROM aggregated_rca_reports WHERE incident_id = :iid"),
            {"iid": incident_id_str},
        ).fetchone()
        return row[0] if row and isinstance(row[0], dict) else None
    except Exception:
        return None


class ReviewSubmitRequest(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    hypothesis_id: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("decision", mode="before")
    @classmethod
    def normalize_decision(cls, value: Any) -> str:
        return str(value or "").strip().upper()


class PostmortemReportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    report_id: UUID
    incident_id: UUID
    review_status: str
    approved_hypothesis_id: Optional[str] = None
    root_cause_title: Optional[str] = None
    investigation_summary: Optional[str] = None
    evaluation_summary: Optional[str] = None
    confidence_score: Optional[float] = None
    verdict: Optional[str] = None
    score_breakdown: Optional[Dict[str, Any]] = None
    validation_summary: Optional[Dict[str, Any]] = None
    claims_verified: List[str] = Field(default_factory=list)
    claims_contradicted: List[str] = Field(default_factory=list)
    supporting_evidence_ids: List[str] = Field(default_factory=list)
    contradicting_evidence_ids: List[str] = Field(default_factory=list)
    evidence_gaps: List[str] = Field(default_factory=list)
    reviewer_notes: Optional[str] = None
    report_markdown: Optional[str] = None
    reviewed_at: datetime
    created_at: datetime
    updated_at: datetime


def _run_background_investigation(
    incident_id_str: str,
    initial_state: Dict[str, Any],
    thread_id: str,
    use_postgres_saver: bool,
) -> None:
    """Execute the LangGraph workflow in a background thread with its own DB connection."""
    conn = None
    try:
        saver = None
        if use_postgres_saver:
            try:
                import psycopg
                from langgraph.checkpoint.postgres import PostgresSaver

                dsn = _make_psycopg3_dsn(settings.DATABASE_URL)
                conn = psycopg.connect(
                    dsn,
                    autocommit=True,
                    connect_timeout=10,
                    keepalives=1,
                    keepalives_idle=30,
                    keepalives_interval=10,
                    keepalives_count=5,
                )
                saver = PostgresSaver(conn)
            except Exception as exc:
                logger.warning("Background checkpointer fallback to in-memory: %s", exc)
                saver = None

        graph = build_investigation_graph(checkpointer=saver)
        final_state = graph.invoke(initial_state, config={"configurable": {"thread_id": thread_id}})
        if isinstance(final_state, dict):
            with _active_runs_lock:
                _latest_results[incident_id_str] = final_state
    except Exception as exc:
        logger.exception("Background investigation failed for %s", incident_id_str)
        with _active_runs_lock:
            _run_errors[incident_id_str] = str(exc)
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass
        with _active_runs_lock:
            _active_runs.pop(incident_id_str, None)

# Thread-id convention: one thread per incident UUID so that re-running
# /investigate on the same incident appends to the same checkpoint stream.
def _thread_id(incident_id: UUID) -> str:
    return f"investigation-{incident_id}"


@router.post(
    "/{incident_id}/investigate",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Execute LangGraph preparation workflow for incident",
)
def trigger_investigation(
    incident_id: UUID,
    background: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    incident_id_str = str(incident_id)
    thread_id = _thread_id(incident_id)
    checkpointer = get_checkpointer()

    if incident.status == "OPEN":
        try:
            incident.status = "INVESTIGATING"
            db.commit()
            db.refresh(incident)
        except Exception:
            db.rollback()

    if background:
        with _active_runs_lock:
            existing_run_id = _active_runs.get(incident_id_str)
            if existing_run_id:
                return {
                    "incident_id": incident_id_str,
                    "thread_id": thread_id,
                    "run_id": existing_run_id,
                    "status": "running",
                    "is_running": True,
                    "checkpointer_active": checkpointer is not None,
                }
            run_id = str(uuid.uuid4())
            _active_runs[incident_id_str] = run_id
            _run_errors.pop(incident_id_str, None)
            _latest_results.pop(incident_id_str, None)
    else:
        run_id = str(uuid.uuid4())

    evidences = repositories.list_all_evidence_for_incident(db, incident_id)

    initial_state = {
        "run_id": run_id,
        "incident_id": str(incident.incident_id),
        "incident": {
            "incident_id": str(incident.incident_id),
            "title": incident.title,
            "original_text": incident.original_text,
            "affected_service": incident.affected_service,
            "severity": incident.severity,
            "status": incident.status,
            "started_at": (
                incident.started_at.isoformat() if incident.started_at else None
            ),
            "ended_at": (
                incident.ended_at.isoformat() if incident.ended_at else None
            ),
        },
        "evidences": [
            {
                "evidence_id": str(ev.evidence_id),
                "incident_id": str(ev.incident_id),
                "evidence_type": ev.evidence_type,
                "source_type": ev.source_type,
                "source_name": ev.source_name,
                "source_record_id": ev.source_record_id,
                "event_time": (
                    ev.event_time.isoformat() if ev.event_time else None
                ),
                "excerpt": ev.excerpt,
                "original_ref": ev.original_ref,
                "reliability_score": (
                    float(ev.reliability_score)
                    if ev.reliability_score is not None
                    else None
                ),
                "payload": ev.payload,
            }
            for ev in evidences
        ],
        "chunks_count": 0,
        "completed_at": None,
        "context_summary": None,
        "orchestrator_plan": None,
        "orchestration_status": None,
        "orchestration_error": None,
        "pending_tasks": [],
        "running_tasks": [],
        "completed_tasks": [],
        "failed_tasks": [],
        "current_batch": 0,
        "aggregation_status": None,
        "aggregation_error": None,
        "contradiction_status": None,
        "contradiction_error": None,
        "top_ranked_hypotheses": [],
        "ranked_hypotheses": [],
        "hypothesis_findings": [RESET_SENTINEL],
        "api_limit_warnings": [RESET_SENTINEL],
        "status": "received",
        "errors": [],
    }

    if background:
        worker = threading.Thread(
            target=_run_background_investigation,
            args=(incident_id_str, initial_state, thread_id, checkpointer is not None),
            daemon=True,
        )
        worker.start()
        return {
            "incident_id": incident_id_str,
            "thread_id": thread_id,
            "run_id": run_id,
            "status": "running",
            "is_running": True,
            "checkpointer_active": checkpointer is not None,
        }

    graph = build_investigation_graph(checkpointer=checkpointer)
    result = graph.invoke(
        initial_state,
        config={"configurable": {"thread_id": thread_id}},
    )

    if isinstance(result, dict):
        with _active_runs_lock:
            _latest_results[incident_id_str] = result

    # Attach persistence metadata and aggregated report so callers can inspect all stages.
    result["thread_id"] = thread_id
    result["checkpointer_active"] = checkpointer is not None
    result["aggregated_report"] = (
        _fetch_aggregated_report(db, incident_id_str)
        if result.get("aggregation_status") == "completed"
        else None
    )
    return result


@router.get(
    "/{incident_id}/state",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Retrieve current investigation state from PostgreSQL checkpoint",
)
def get_investigation_state(
    incident_id: UUID,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    thread_id = _thread_id(incident_id)
    incident_id_str = str(incident.incident_id)
    checkpointer = get_checkpointer()
    with _active_runs_lock:
        active_run_id = _active_runs.get(incident_id_str)
        is_running = active_run_id is not None
        run_error = _run_errors.get(incident_id_str)
        cached_state = _latest_results.get(incident_id_str)
    aggregated_report = None if is_running else _fetch_aggregated_report(db, incident_id_str)

    # ------------------------------------------------------------------
    # Attempt to load the latest checkpoint snapshot from PostgreSQL.
    # ------------------------------------------------------------------
    if checkpointer is not None:
        try:
            config = {"configurable": {"thread_id": thread_id}}
            checkpoint_tuple = checkpointer.get_tuple(config)

            if checkpoint_tuple is not None:
                saved_state = checkpoint_tuple.checkpoint.get("channel_values", {})
                metadata = checkpoint_tuple.metadata or {}
                # If a new background run has started and the checkpoint still belongs
                # to a previous run_id, return a clean starting snapshot instead of stale data.
                if is_running and saved_state.get("run_id") != active_run_id:
                    return {
                        "incident_id": incident_id_str,
                        "thread_id": thread_id,
                        "run_id": active_run_id,
                        "status": "received",
                        "orchestration_status": None,
                        "orchestration_error": None,
                        "aggregation_status": None,
                        "aggregation_error": None,
                        "contradiction_status": None,
                        "contradiction_error": None,
                        "top_ranked_hypotheses": [],
                        "api_limit_warnings": [],
                        "is_running": True,
                        "run_error": run_error,
                        "evidence_count": len(saved_state.get("evidences", [])),
                        "errors": [],
                        "checkpoint_id": None,
                        "step": 0,
                        "source": "active_run_pending",
                        "checkpointer_active": True,
                        "state_snapshot": None,
                        "aggregated_report": None,
                    }

                agg_report_for_state = (
                    _fetch_aggregated_report(db, incident_id_str)
                    if saved_state.get("aggregation_status") == "completed"
                    else None
                )

                return {
                    "incident_id": incident_id_str,
                    "thread_id": thread_id,
                    "run_id": saved_state.get("run_id"),
                    "status": saved_state.get("status", incident.status),
                    "orchestration_status": saved_state.get("orchestration_status"),
                    "orchestration_error": saved_state.get("orchestration_error"),
                    "aggregation_status": saved_state.get("aggregation_status"),
                    "aggregation_error": saved_state.get("aggregation_error"),
                    "contradiction_status": saved_state.get("contradiction_status"),
                    "contradiction_error": saved_state.get("contradiction_error"),
                    "review_status": saved_state.get("review_status")
                    or (
                        "PENDING_REVIEW"
                        if saved_state.get("contradiction_status") == "COMPLETED"
                        and (
                            saved_state.get("top_ranked_hypotheses")
                            or saved_state.get("ranked_hypotheses")
                        )
                        else None
                    ),
                    "approved_hypothesis_id": saved_state.get("approved_hypothesis_id"),
                    "postmortem_report_id": saved_state.get("postmortem_report_id"),
                    "top_ranked_hypotheses": saved_state.get("top_ranked_hypotheses", []),
                    "api_limit_warnings": saved_state.get("api_limit_warnings", []),
                    "is_running": is_running,
                    "run_error": run_error,
                    "evidence_count": len(saved_state.get("evidences", [])),
                    "errors": saved_state.get("errors", []),
                    "checkpoint_id": checkpoint_tuple.config.get(
                        "configurable", {}
                    ).get("checkpoint_id"),
                    "step": metadata.get("step"),
                    "source": metadata.get("source"),
                    "checkpointer_active": True,
                    "state_snapshot": _json_safe(saved_state),
                    "aggregated_report": agg_report_for_state,
                }
        except Exception as exc:
            # Log but fall through to the lightweight fallback below.
            logger.warning(
                "Could not retrieve checkpoint for thread '%s': %s", thread_id, exc
            )

    # ------------------------------------------------------------------
    # Fallback: in-memory cached state (if checkpointer unavailable) or DB row data.
    # ------------------------------------------------------------------
    if cached_state is not None:
        cached_agg_report = (
            aggregated_report
            if cached_state.get("aggregation_status") == "completed"
            else None
        )
        return {
            "incident_id": incident_id_str,
            "thread_id": thread_id,
            "status": cached_state.get("status", incident.status),
            "orchestration_status": cached_state.get("orchestration_status"),
            "orchestration_error": cached_state.get("orchestration_error"),
            "aggregation_status": cached_state.get("aggregation_status"),
            "aggregation_error": cached_state.get("aggregation_error"),
            "contradiction_status": cached_state.get("contradiction_status"),
            "contradiction_error": cached_state.get("contradiction_error"),
            "top_ranked_hypotheses": cached_state.get("top_ranked_hypotheses", []),
            "api_limit_warnings": cached_state.get("api_limit_warnings", []),
            "is_running": is_running,
            "run_error": run_error,
            "evidence_count": len(cached_state.get("evidences", [])),
            "errors": cached_state.get("errors", []),
            "checkpoint_id": None,
            "step": None,
            "source": "in_memory_cache",
            "checkpointer_active": checkpointer is not None,
            "state_snapshot": _json_safe(cached_state),
            "aggregated_report": cached_agg_report,
        }

    evidences = repositories.list_all_evidence_for_incident(db, incident_id)
    return {
        "incident_id": incident_id_str,
        "thread_id": thread_id,
        "status": incident.status,
        "orchestration_status": None,
        "orchestration_error": None,
        "aggregation_status": None,
        "aggregation_error": None,
        "contradiction_status": None,
        "contradiction_error": None,
        "top_ranked_hypotheses": [],
        "api_limit_warnings": [],
        "is_running": is_running,
        "run_error": run_error,
        "evidence_count": len(evidences),
        "errors": [],
        "checkpoint_id": None,
        "step": None,
        "source": None,
        "checkpointer_active": checkpointer is not None,
        "state_snapshot": None,
        "aggregated_report": aggregated_report,
    }


@router.get(
    "/{incident_id}/orchestration",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Retrieve or generate Context Summary and Orchestrator Plan for an incident",
)
def get_orchestration_plan(
    incident_id: UUID,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    from app.context_summary import run_context_summary_from_state

    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    thread_id = _thread_id(incident_id)
    checkpointer = get_checkpointer()

    if checkpointer is not None:
        try:
            checkpoint_tuple = checkpointer.get_tuple({"configurable": {"thread_id": thread_id}})
            if checkpoint_tuple is not None:
                saved_state = checkpoint_tuple.checkpoint.get("channel_values", {})
                if saved_state.get("context_summary") and saved_state.get("orchestrator_plan"):
                    return {
                        "incident_id": str(incident.incident_id),
                        "thread_id": thread_id,
                        "source": "checkpoint",
                        "context_summary": saved_state["context_summary"],
                        "orchestrator_plan": saved_state["orchestrator_plan"],
                    }
        except Exception:
            pass

    evidences = repositories.list_all_evidence_for_incident(db, incident_id)
    incident_dict = {
        "incident_id": str(incident.incident_id),
        "title": incident.title,
        "original_text": incident.original_text,
        "affected_service": incident.affected_service,
        "severity": incident.severity,
        "status": incident.status,
        "started_at": incident.started_at.isoformat() if incident.started_at else None,
        "ended_at": incident.ended_at.isoformat() if incident.ended_at else None,
    }
    ev_dicts = [
        {
            "evidence_id": str(ev.evidence_id),
            "incident_id": str(ev.incident_id),
            "evidence_type": ev.evidence_type,
            "source_type": ev.source_type,
            "source_name": ev.source_name,
            "source_record_id": ev.source_record_id,
            "event_time": ev.event_time.isoformat() if ev.event_time else None,
            "excerpt": ev.excerpt,
            "original_ref": ev.original_ref,
            "payload": ev.payload,
        }
        for ev in evidences
    ]

    summary = run_context_summary_from_state(incident=incident_dict, evidences=ev_dicts)
    orchestration_error = None
    try:
        from app.orchestrator import OrchestratorError, generate_orchestrator_plan

        plan = generate_orchestrator_plan(summary)
    except OrchestratorError as exc:
        plan = None
        orchestration_error = str(exc)

    return {
        "incident_id": str(incident.incident_id),
        "thread_id": thread_id,
        "source": "computed",
        "context_summary": summary,
        "orchestrator_plan": plan,
        "orchestration_error": orchestration_error,
    }


def _save_postmortem_fallback(
    db: Session,
    *,
    incident_id: UUID,
    incident_id_str: str,
    saved_state: Dict[str, Any],
    decision: str,
    hypothesis_id: Optional[str],
    notes: Optional[str],
):
    """Persist a postmortem when no active LangGraph interrupt is pending."""
    candidates = (
        saved_state.get("top_ranked_hypotheses")
        or saved_state.get("ranked_hypotheses")
        or []
    )
    chosen: Dict[str, Any] = {}
    approved_id = hypothesis_id.strip() if isinstance(hypothesis_id, str) and hypothesis_id.strip() else None

    if decision == "APPROVED":
        if not candidates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No ranked hypotheses available to approve. Run the investigation first.",
            )
        if approved_id:
            for item in candidates:
                if isinstance(item, dict) and str(item.get("hypothesis_id") or "").strip() == approved_id:
                    chosen = item
                    break
            if not chosen:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Hypothesis '{approved_id}' was not found in ranked candidates.",
                )
        else:
            chosen = candidates[0] if isinstance(candidates[0], dict) else {}
            if chosen.get("hypothesis_id"):
                approved_id = str(chosen["hypothesis_id"]).strip()
    else:
        approved_id = None

    agg_report = _fetch_aggregated_report(db, incident_id_str)
    investigation_summary = (
        agg_report.get("investigation_summary")
        if isinstance(agg_report, dict)
        else None
    )
    evidence_gaps: List[str] = []
    if decision == "APPROVED":
        if isinstance(chosen.get("evidence_gaps"), list):
            evidence_gaps = list(chosen["evidence_gaps"])
        elif isinstance(agg_report, dict) and approved_id:
            for ch in agg_report.get("consolidated_hypotheses") or []:
                if isinstance(ch, dict) and str(ch.get("hypothesis_id") or "").strip() == approved_id:
                    evidence_gaps = list(ch.get("evidence_gaps") or [])
                    break

    eval_parts = [
        str(p).strip()
        for p in (chosen.get("summary"), chosen.get("reasoning"))
        if isinstance(p, str) and p.strip()
    ]
    evaluation_summary = "\n\n".join(eval_parts) if eval_parts else None
    raw_score = chosen.get("score")
    confidence_score = float(raw_score) if isinstance(raw_score, (int, float)) else None

    return repositories.upsert_postmortem_report(
        db,
        incident_id=incident_id,
        review_status=decision,
        approved_hypothesis_id=approved_id,
        root_cause_title=chosen.get("hypothesis") if decision == "APPROVED" else None,
        investigation_summary=investigation_summary,
        evaluation_summary=evaluation_summary if decision == "APPROVED" else None,
        confidence_score=confidence_score if decision == "APPROVED" else None,
        verdict=chosen.get("verdict") if decision == "APPROVED" else None,
        score_breakdown=chosen.get("score_breakdown") if decision == "APPROVED" else None,
        validation_summary=chosen.get("validation_summary") if decision == "APPROVED" else None,
        claims_verified=list(chosen.get("claims_verified") or []) if decision == "APPROVED" else [],
        claims_contradicted=list(chosen.get("claims_contradicted") or []) if decision == "APPROVED" else [],
        supporting_evidence_ids=list(chosen.get("supporting_evidence_ids") or []) if decision == "APPROVED" else [],
        contradicting_evidence_ids=list(chosen.get("contradicting_evidence_ids") or []) if decision == "APPROVED" else [],
        evidence_gaps=evidence_gaps if decision == "APPROVED" else [],
        reviewer_notes=notes.strip() if isinstance(notes, str) and notes.strip() else None,
    )


@router.post(
    "/{incident_id}/review",
    response_model=PostmortemReportResponse,
    status_code=status.HTTP_200_OK,
    summary="Submit human review decision (approve or reject) and finalize postmortem",
)
def submit_human_review(
    incident_id: UUID,
    payload: ReviewSubmitRequest,
    db: Session = Depends(get_db),
) -> PostmortemReportResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    incident_id_str = str(incident.incident_id)
    with _active_runs_lock:
        if incident_id_str in _active_runs:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Investigation is still running. Wait for it to finish before submitting review.",
            )
        cached_state = _latest_results.get(incident_id_str)

    thread_id = _thread_id(incident_id)
    checkpointer = get_checkpointer()
    saved_state: Dict[str, Any] = dict(cached_state or {})
    resumed_via_graph = False

    if checkpointer is not None:
        config = {"configurable": {"thread_id": thread_id}}
        graph = build_investigation_graph(checkpointer=checkpointer)
        try:
            snapshot = graph.get_state(config)
            if snapshot is not None and isinstance(snapshot.values, dict):
                saved_state = dict(snapshot.values)
            has_pending_interrupt = bool(
                snapshot is not None
                and getattr(snapshot, "next", None)
                and "human_review" in snapshot.next
            )
            if has_pending_interrupt:
                resume_payload = {
                    "decision": payload.decision,
                    "hypothesis_id": payload.hypothesis_id,
                    "notes": payload.notes,
                }
                result = graph.invoke(Command(resume=resume_payload), config=config)
                if isinstance(result, dict):
                    with _active_runs_lock:
                        _latest_results[incident_id_str] = result
                resumed_via_graph = True
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc
        except Exception as exc:
            logger.warning(
                "Graph resume failed for incident '%s', falling back to direct persistence: %s",
                incident_id_str,
                exc,
            )

    if resumed_via_graph:
        db.expire_all()
        report = repositories.get_postmortem_report(db, incident_id)
    else:
        report = _save_postmortem_fallback(
            db,
            incident_id=incident_id,
            incident_id_str=incident_id_str,
            saved_state=saved_state,
            decision=payload.decision,
            hypothesis_id=payload.hypothesis_id,
            notes=payload.notes,
        )

    if report is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save postmortem report.",
        )

    return PostmortemReportResponse.model_validate(report)


@router.get(
    "/{incident_id}/postmortem",
    response_model=PostmortemReportResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve the finalized postmortem report for an incident",
)
def get_postmortem_report(
    incident_id: UUID,
    db: Session = Depends(get_db),
) -> PostmortemReportResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    report = repositories.get_postmortem_report(db, incident_id)
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Postmortem report has not been created for this incident yet.",
        )

    return PostmortemReportResponse.model_validate(report)
