# NODE 1 receive_incident
from app.workflow.state import RESET_SENTINEL


def receive_incident (state:dict)-> dict:
    incident=state.get("incident")

    if not isinstance(incident , dict) or not incident:
        return{
            "status":"failed",
            "errors":["Incident data is missing or invalid !"]
        }


    incident_id=incident.get("incident_id")

    if not isinstance(incident_id,str) or not incident_id.strip():
        return{
            "status" : "failed",
            "errors":["Incident ID is missing"]
        }

    existing_evidences = state.get("evidences")
    return{
        "incident_id":incident_id,
        "incident":incident,
        "evidences":existing_evidences if isinstance(existing_evidences, list) else [],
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
        "review_status": None,
        "approved_hypothesis_id": None,
        "reviewer_notes": None,
        "postmortem_report_id": None,
        "ranked_hypotheses": [],
        "hypothesis_findings": [RESET_SENTINEL],
        "api_limit_warnings": [RESET_SENTINEL],
        "status":"received",
        "errors":[]
    }


# NODE 2 

from app.services.incident_validator import validate_incident_data
def validate_incident(state:dict)->dict:

    # get incident from the workflow
    incident=state.get("incident")

    # handle missing incident data
    if not isinstance(incident , dict) or not incident:
        return{
            "status":"failed",
            "errors": ["Incident data is missing or invalid"]
        }

    # validate incident with the validator function
    errors=validate_incident_data(incident)

    # when validation fails

    if errors:
        return{
            "status" : "failed",
            "errors" : errors
        }

    # if validation succeeds preserve the current state

    return{
        "incident_id" : incident["incident_id"],
        "incident": incident,
        "evidences" : state.get("evidences" , []),
        "status": "validated",
        "errors" :[]
    }


# NODE 3
from uuid import UUID
from app.db.database import SessionLocal
from app.services.evidence_prep_service import prepare_evidence_for_incident


def prepare_investigation(state: dict) -> dict:

    # check whether previous node has failed or not
    if state.get("status") == "failed":
        return {
            "status": "failed",
            "errors": state.get(
                "errors",
                ["Incident Validation Failed"],
            ),
        }

    # get incident
    incident = state.get("incident")

    # handle missing or invalid data
    if not isinstance(incident, dict) or not incident:
        return {
            "status": "failed",
            "errors": ["cannot prepare investigation: incident data is missing or invalid"],
        }

    # ensure the incident ID exists
    incident_id = state.get("incident_id")
    if not isinstance(incident_id, str) or not incident_id.strip():
        return {
            "status": "failed",
            "errors": ["Cannot prepare investigation: incident ID is missing"],
        }

    # ensure the incident has passed the validation
    if state.get("status") != "validated":
        return {
            "status": "failed",
            "errors": [
                "Cannot prepare investigation: incident has not been validated"
            ],
        }

    # Execute evidence preparation pipeline (clustering, anomalies, embeddings, chunks)
    chunks_count = 0
    try:
        with SessionLocal() as db:
            prep_summary = prepare_evidence_for_incident(
                db=db,
                incident_id=UUID(incident_id),
                generate_embeddings=True,
            )
            db.commit()
            chunks_count = prep_summary.get("total_chunks", 0)
    except Exception as exc:
        # If DB connection fails or table doesn't exist, we log and proceed gracefully
        import logging
        logging.getLogger(__name__).warning("Evidence prep encountered non-fatal error: %s", exc)

    # prepare the incident for the next node
    return {
        "incident_id": incident_id,
        "incident": incident,
        "evidences": state.get("evidences", []),
        "chunks_count": chunks_count,
        "status": "prepared",
        "errors": [],
    }


# NODE 4
from datetime import datetime, timezone
def mark_ready(state: dict)->dict:

    # check the status of previous node
    if state.get("status")=="failed":
        return{
            "status":"failed",
            "errors":state.get("errors" , ["previous node failed"])
        }

    # ensure the investigation was prepared or not
    if state.get("status") != "prepared":
        return{
            "status":"failed",
            "errors":[
                "Cannot make ready : investigation has not been prepared "
            ]
        }

    # record completion time in utc
    completed_at = datetime.now(timezone.utc).isoformat()

    # update the workflow status
    return{
        "status":"READY",
        "completed_at":completed_at,
        "errors":[]
    }


# NODE 5: Generate Context Summary (independent of RAG / chunks)
from app.context_summary import run_context_summary_from_state
from app.services.groq_client import format_rate_limit_notice, is_rate_limit_error


def generate_context_summary(state: dict) -> dict:
    if state.get("status") == "failed":
        return {
            "status": "failed",
            "errors": state.get("errors", ["Previous node failed"]),
        }

    if state.get("status") != "READY":
        return {
            "status": "failed",
            "errors": ["Cannot generate context summary: investigation is not READY"],
        }

    incident = state.get("incident")
    if not isinstance(incident, dict) or not incident:
        return {
            "status": "failed",
            "errors": ["Cannot generate context summary: incident data is missing"],
        }

    evidences = state.get("evidences", [])
    try:
        summary = run_context_summary_from_state(
            incident=incident,
            evidences=evidences if isinstance(evidences, list) else [],
        )
    except Exception as exc:
        err_str = str(exc)
        out: dict = {
            "status": "failed",
            "errors": [f"Context summary generation failed: {err_str}"],
        }
        if is_rate_limit_error(err_str):
            out["api_limit_warnings"] = [format_rate_limit_notice("Context Summary", err_str)]
        return out

    summary_constraints = summary.get("investigation_constraints", {})
    token_budget = int(summary_constraints.get("token_budget", 10000))
    quality_warnings = (summary.get("readiness_verdict") or {}).get("quality_warnings") or []
    limit_warnings = [str(w) for w in quality_warnings if is_rate_limit_error(w)]

    result: dict = {
        "context_summary": summary,
        "remaining_token_budget": token_budget,
        "errors": [],
    }
    if limit_warnings:
        result["api_limit_warnings"] = limit_warnings
    return result



# NODE 6: Orchestrate Tasks (consumes ONLY context_summary; never retrieves RAG chunks)
from langgraph.graph import END
from langgraph.types import Send, interrupt

from app.orchestrator import (
    OrchestratorBlockedError,
    OrchestratorError,
    generate_orchestrator_plan,
)

MAX_CONCURRENT_HYPOTHESES = 3


def orchestrate_tasks(state: dict) -> dict:
    if state.get("status") == "failed":
        return {
            "status": "failed",
            "orchestration_status": "FAILED",
            "errors": state.get("errors", ["Previous node failed"]),
        }

    context_summary = state.get("context_summary")
    if not isinstance(context_summary, dict) or not context_summary:
        return {
            "status": "failed",
            "orchestration_status": "FAILED",
            "orchestration_error": "Cannot orchestrate tasks: context_summary is missing",
            "errors": ["Cannot orchestrate tasks: context_summary is missing"],
        }

    constraints = context_summary.get("investigation_constraints", {})
    token_budget = int(state.get("remaining_token_budget") or constraints.get("token_budget", 10000))

    try:
        plan = generate_orchestrator_plan(context_summary)
    except OrchestratorBlockedError as exc:
        return {
            "orchestrator_plan": None,
            "orchestration_status": "BLOCKED",
            "orchestration_error": str(exc),
            "pending_tasks": [],
            "running_tasks": [],
            "completed_tasks": [],
            "failed_tasks": [],
            "current_batch": 0,
            "remaining_token_budget": token_budget,
        }
    except OrchestratorError as exc:
        err_str = str(exc)
        out: dict = {
            "orchestrator_plan": None,
            "orchestration_status": "FAILED",
            "orchestration_error": err_str,
            "pending_tasks": [],
            "running_tasks": [],
            "completed_tasks": [],
            "failed_tasks": [],
            "current_batch": 0,
            "remaining_token_budget": token_budget,
        }
        if is_rate_limit_error(err_str):
            out["api_limit_warnings"] = [format_rate_limit_notice("Orchestrator", err_str)]
        return out

    pending = [dict(task, status="PENDING") for task in plan.get("tasks", [])]
    return {
        "orchestrator_plan": plan,
        "orchestration_status": "IN_PROGRESS" if pending else "COMPLETED",
        "orchestration_error": None,
        "pending_tasks": pending,
        "running_tasks": [],
        "completed_tasks": [],
        "failed_tasks": [],
        "current_batch": 0,
        "remaining_token_budget": token_budget,
        "errors": [],
    }


# NODE 7: Dispatch Next Batch (max 3 concurrent Hypothesis Agent slots)
def dispatch_tasks(state: dict) -> dict:
    pending = list(state.get("pending_tasks") or [])
    if not pending:
        return {"running_tasks": []}

    constraints = (state.get("context_summary") or {}).get("investigation_constraints", {})
    max_slots = min(
        MAX_CONCURRENT_HYPOTHESES,
        max(1, int(constraints.get("max_concurrent_hypotheses", MAX_CONCURRENT_HYPOTHESES))),
    )

    batch = [dict(task, status="RUNNING") for task in pending[:max_slots]]
    remaining = pending[max_slots:]

    return {
        "pending_tasks": remaining,
        "running_tasks": batch,
        "current_batch": int(state.get("current_batch", 0)) + 1,
    }


def route_batch_to_agents(state: dict):
    """Fans out at most 3 parallel tasks, passing ONLY incident_context + single task."""
    running = state.get("running_tasks") or []
    if not running:
        return END

    incident_context = dict((state.get("context_summary") or {}).get("incident_context") or {})
    return [
        Send(
            "hypothesis_agent_execution",
            {
                "incident_context": incident_context,
                "task": task,
            },
        )
        for task in running
    ]


# NODE 8: Hypothesis Agent Execution Slot (5-step reusable LangGraph worker subgraph)
from app.workflow.hypothesis_agent import run_hypothesis_agent_task


def hypothesis_agent_execution(agent_input: dict) -> dict:
    """Executes one assigned task slot with ONLY `incident_context` and `task`."""
    incident_context = agent_input.get("incident_context") or {}
    task = agent_input.get("task") or {}
    res = run_hypothesis_agent_task(incident_context=incident_context, task=task)

    limit_warnings = []
    for finding in res.get("hypothesis_findings") or []:
        if isinstance(finding, dict) and finding.get("status") == "FAILED":
            err_text = "; ".join(str(e) for e in (finding.get("errors") or []))
            if is_rate_limit_error(err_text):
                task_label = finding.get("task_id") or "Hypothesis Agent"
                limit_warnings.append(format_rate_limit_notice(task_label, err_text))

    if limit_warnings:
        res["api_limit_warnings"] = limit_warnings
    return res


# NODE 9: Merge Findings & Transition Batch Task Statuses
def merge_findings(state: dict) -> dict:
    """Transitions running tasks to COMPLETED/FAILED and checks if more batches remain."""
    running = list(state.get("running_tasks") or [])
    completed = list(state.get("completed_tasks") or [])
    failed = list(state.get("failed_tasks") or [])

    findings_by_id = {
        f.get("task_id"): f
        for f in (state.get("hypothesis_findings") or [])
        if isinstance(f, dict) and f.get("task_id")
    }

    for task in running:
        updated = dict(task)
        finding = findings_by_id.get(updated.get("task_id"), {})
        if finding.get("status") == "FAILED":
            updated["status"] = "FAILED"
            failed.append(updated)
        else:
            updated["status"] = "COMPLETED"
            completed.append(updated)

    remaining_pending = state.get("pending_tasks") or []
    if remaining_pending:
        orch_status = "IN_PROGRESS"
    elif failed and not completed:
        orch_status = "FAILED"
    else:
        orch_status = "COMPLETED"

    return {
        "running_tasks": [],
        "completed_tasks": completed,
        "failed_tasks": failed,
        "orchestration_status": orch_status,
    }


# NODE 11: Contradiction & Hypothesis Ranking Subgraph
from app.workflow.contradiction_agent import run_contradiction_agent_nodes


def contradiction_agent(state: dict) -> dict:
    """Challenge consolidated hypotheses with RAG + ID/timeline checks and rank Top 3."""
    incident_id = str(state.get("incident_id") or "").strip()
    if not incident_id:
        return {
            "contradiction_status": "FAILED",
            "contradiction_error": "Missing incident_id for contradiction analysis.",
            "top_ranked_hypotheses": [],
            "ranked_hypotheses": [],
        }

    incident = state.get("incident") if isinstance(state.get("incident"), dict) else {}
    incident_window = {
        "started_at": incident.get("started_at"),
        "ended_at": incident.get("ended_at"),
    }

    try:
        result = run_contradiction_agent_nodes(
            incident_id=incident_id,
            incident_window=incident_window,
        )
    except Exception as exc:
        err_str = str(exc)
        out: dict = {
            "contradiction_status": "FAILED",
            "contradiction_error": err_str,
            "top_ranked_hypotheses": [],
            "ranked_hypotheses": [],
        }
        if is_rate_limit_error(err_str):
            out["api_limit_warnings"] = [format_rate_limit_notice("Contradiction Agent", err_str)]
        return out

    sub_status = str(result.get("status") or "FAILED").upper()
    sub_errors = [str(e) for e in (result.get("errors") or []) if str(e).strip()]
    warnings = list(result.get("api_limit_warnings") or [])

    out = {
        "contradiction_status": sub_status,
        "contradiction_error": "; ".join(sub_errors) if sub_status == "FAILED" and sub_errors else None,
        "top_ranked_hypotheses": list(result.get("top_hypotheses") or []),
        "ranked_hypotheses": list(result.get("ranked_hypotheses") or []),
    }
    if warnings:
        out["api_limit_warnings"] = warnings
    return out

# NODE 12: Human Review (interrupt & resume checkpoint)
def human_review(state: dict) -> dict:
    """Pause workflow execution for a human reviewer's decision on ranked hypotheses."""
    incident_id = state.get("incident_id")
    candidates = (
        state.get("top_ranked_hypotheses")
        or state.get("ranked_hypotheses")
        or []
    )

    # 1. Early exit if no hypotheses exist (do not wait for human input)
    if not candidates:
        return {
            "review_status": "REJECTED",
            "approved_hypothesis_id": None,
            "reviewer_notes": None,
        }

    # 2. Pause execution and send incident ID + candidates to the reviewer
    decision = interrupt(
        {
            "incident_id": incident_id,
            "hypotheses": candidates,
        }
    )

    # 3. Validate resumed payload
    if not isinstance(decision, dict):
        raise ValueError("Human review decision must be a dictionary.")

    raw_decision = str(decision.get("decision") or "").strip().upper()
    if raw_decision not in ("APPROVED", "REJECTED"):
        raise ValueError(
            f"Invalid review decision '{raw_decision}'. Expected 'APPROVED' or 'REJECTED'."
        )

    # 4. Extract and normalize optional reviewer notes
    raw_notes = decision.get("notes")
    notes = (
        raw_notes.strip()
        if isinstance(raw_notes, str) and raw_notes.strip()
        else None
    )

    # 5. Determine approved_hypothesis_id
    if raw_decision == "APPROVED":
        requested_id = decision.get("hypothesis_id")
        if isinstance(requested_id, str) and requested_id.strip():
            chosen_id = requested_id.strip()
            candidate_ids = {
                str(c.get("hypothesis_id")).strip()
                for c in candidates
                if isinstance(c, dict) and c.get("hypothesis_id")
            }
            if candidate_ids and chosen_id not in candidate_ids:
                raise ValueError(
                    f"Selected hypothesis_id '{chosen_id}' is not in ranked candidates."
                )
        else:
            # Default to top-ranked hypothesis when no ID is supplied
            first = candidates[0] if isinstance(candidates[0], dict) else {}
            default_id = first.get("hypothesis_id")
            chosen_id = str(default_id).strip() if default_id else None
    else:
        chosen_id = None

    # 6. Write back to InvestigationState
    return {
        "review_status": raw_decision,
        "approved_hypothesis_id": chosen_id,
        "reviewer_notes": notes,
    }


# NODE 13: Finalize Postmortem Report (DB persistence, no LLM)
def finalize_postmortem(state: dict) -> dict:
    """Persist the human-reviewed postmortem report and update incident status."""
    from datetime import datetime, timezone
    from uuid import UUID

    from sqlalchemy import text

    from app.db.database import SessionLocal
    from app.db.repositories import upsert_postmortem_report

    incident_id_raw = str(state.get("incident_id") or "").strip()
    if not incident_id_raw:
        return {
            "status": "failed",
            "errors": list(state.get("errors") or [])
            + ["finalize_postmortem: Missing incident_id in state."],
        }

    try:
        incident_uuid = UUID(incident_id_raw)
    except ValueError:
        return {
            "status": "failed",
            "errors": list(state.get("errors") or [])
            + [f"finalize_postmortem: Invalid incident_id '{incident_id_raw}'."],
        }

    review_status = str(state.get("review_status") or "REJECTED").strip().upper()
    if review_status not in ("APPROVED", "REJECTED"):
        review_status = "REJECTED"

    approved_id = state.get("approved_hypothesis_id")
    if isinstance(approved_id, str):
        approved_id = approved_id.strip() or None
    if review_status != "APPROVED":
        approved_id = None

    reviewer_notes = state.get("reviewer_notes")
    candidates = (
        state.get("top_ranked_hypotheses")
        or state.get("ranked_hypotheses")
        or []
    )

    chosen: dict = {}
    if review_status == "APPROVED" and isinstance(candidates, list) and candidates:
        if approved_id:
            for item in candidates:
                if isinstance(item, dict) and str(item.get("hypothesis_id") or "").strip() == approved_id:
                    chosen = item
                    break
        if not chosen and isinstance(candidates[0], dict):
            chosen = candidates[0]
            if not approved_id and chosen.get("hypothesis_id"):
                approved_id = str(chosen.get("hypothesis_id")).strip()

    db = SessionLocal()
    try:
        aggregated_report = None
        try:
            row = db.execute(
                text("SELECT report FROM aggregated_rca_reports WHERE incident_id = :iid"),
                {"iid": incident_id_raw},
            ).fetchone()
            if row and isinstance(row[0], dict):
                aggregated_report = row[0]
        except Exception:
            aggregated_report = None

        investigation_summary = (
            aggregated_report.get("investigation_summary")
            if isinstance(aggregated_report, dict)
            else None
        )

        evidence_gaps = []
        if review_status == "APPROVED":
            if isinstance(chosen.get("evidence_gaps"), list):
                evidence_gaps = list(chosen["evidence_gaps"])
            elif isinstance(aggregated_report, dict) and approved_id:
                for ch in aggregated_report.get("consolidated_hypotheses") or []:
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

        report = upsert_postmortem_report(
            db,
            incident_id=incident_uuid,
            review_status=review_status,
            approved_hypothesis_id=approved_id,
            root_cause_title=chosen.get("hypothesis") if review_status == "APPROVED" else None,
            investigation_summary=investigation_summary,
            evaluation_summary=evaluation_summary if review_status == "APPROVED" else None,
            confidence_score=confidence_score if review_status == "APPROVED" else None,
            verdict=chosen.get("verdict") if review_status == "APPROVED" else None,
            score_breakdown=chosen.get("score_breakdown") if review_status == "APPROVED" else None,
            validation_summary=chosen.get("validation_summary") if review_status == "APPROVED" else None,
            claims_verified=list(chosen.get("claims_verified") or []) if review_status == "APPROVED" else [],
            claims_contradicted=list(chosen.get("claims_contradicted") or []) if review_status == "APPROVED" else [],
            supporting_evidence_ids=list(chosen.get("supporting_evidence_ids") or []) if review_status == "APPROVED" else [],
            contradicting_evidence_ids=list(chosen.get("contradicting_evidence_ids") or []) if review_status == "APPROVED" else [],
            evidence_gaps=evidence_gaps if review_status == "APPROVED" else [],
            reviewer_notes=reviewer_notes,
        )
    finally:
        db.close()

    if report is None:
        return {
            "status": "failed",
            "errors": list(state.get("errors") or [])
            + [f"finalize_postmortem: Incident '{incident_id_raw}' not found."],
        }

    return {
        "postmortem_report_id": str(report.report_id),
        "status": "completed",
        "completed_at": datetime.now(timezone.utc).isoformat(),
    }
