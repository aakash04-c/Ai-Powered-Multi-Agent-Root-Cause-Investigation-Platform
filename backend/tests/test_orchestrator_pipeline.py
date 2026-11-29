from pathlib import Path
from unittest.mock import patch

import pytest

from app.context_summary import (
    IncidentSummary,
    run_context_summary_from_state,
    run_context_summary_pipeline,
)
from app.orchestrator import (
    HypothesisTask,
    OrchestratorPlan,
    SchedulingSummary,
    TaskCheckReport,
)
from app.workflow.graph import build_investigation_graph
from app.workflow.nodes import generate_context_summary, orchestrate_tasks


SCENARIOS_DIR = Path(__file__).resolve().parents[2] / "data" / "scenarios"


@pytest.mark.parametrize("scenario_name", ["scenario_01", "scenario_02", "scenario_03"])
def test_context_summary_for_all_scenarios(scenario_name):
    """End-to-end verification of Context Summary on all benchmark scenario folders."""
    scenario_path = SCENARIOS_DIR / scenario_name

    with patch("app.context_summary.synthesizer.os.getenv", return_value=""):
        summary = run_context_summary_pipeline(scenario_path)

    validated = IncidentSummary(**summary)
    assert validated.readiness_verdict.can_dispatch_workers is True
    assert len(validated.available_evidence) >= 4
    assert len(validated.evidence_gaps) >= 1


def test_context_summary_from_state_without_rag_or_db():
    """Context Summary consumes in-memory state (incident + evidences) with zero RAG dependency."""
    incident = {
        "incident_id": "11111111-1111-1111-1111-111111111111",
        "title": "Checkout 502 spike after TLS rotation",
        "original_text": "Outbound calls failing SSL verification.",
        "affected_service": "payment-gateway-service",
        "severity": "SEV1",
        "started_at": "2026-10-25T11:15:00+05:30",
    }
    evidences = [
        {
            "evidence_id": "ev-1",
            "evidence_type": "application_log",
            "source_name": "app_tls_errors.log",
            "event_time": "2026-10-25T11:15:10+05:30",
            "excerpt": "SSLError: CERTIFICATE_VERIFY_FAILED against globalpay",
            "payload": {"service": "payment-gateway-service"},
        },
        {
            "evidence_id": "ev-2",
            "evidence_type": "metric",
            "source_name": "datadog_metrics.json",
            "event_time": "2026-10-25T11:15:00+05:30",
            "excerpt": "HTTP 502 error rate reached 78.5%",
            "payload": {"metric_name": "http.response.502_bad_gateway_rate", "value": 78.5},
        },
    ]

    with patch("app.context_summary.synthesizer.os.getenv", return_value=""):
        summary = run_context_summary_from_state(incident=incident, evidences=evidences)

    assert summary["incident_context"]["incident_id"] == incident["incident_id"]
    assert summary["evidence_overview"]["total_sources_available"] == 3
    assert summary["readiness_verdict"]["status"] == "READY"


def test_orchestrator_plan_schema_validation():
    """Verify current OrchestratorPlan Pydantic contracts."""
    plan = OrchestratorPlan(
        trace_id="trace-123",
        incident_id="INC-001",
        orchestration_status="SCHEDULED",
        orchestrator_summary="Dispatched initial wave",
        tasks=[
            HypothesisTask(
                task_id="TASK-001",
                agent_role="Config Change Investigator",
                hypothesis="Bad ConfigMap key caused crashloop",
                objective="Verify ConfigMap revision diff",
                priority="P0",
                priority_score=95,
                assigned_evidence_ids=["EVID-001"],
                target_services=["order-service"],
                focus_telemetry_types=["kubernetes_events"],
                time_window="2026-10-24T09:15:00+05:30 to 2026-10-24T10:00:00+05:30",
                schedule_status="DISPATCHED",
                allocated_token_budget=2500,
            )
        ],
        task_checks=TaskCheckReport(passed=True, errors=[], repair_attempts=0, used_fallback=False),
        scheduling_summary=SchedulingSummary(
            max_concurrent_hypotheses=3,
            total_token_budget=10000,
            reserved_token_budget=2000,
            allocated_token_budget=2500,
            dispatched_task_ids=["TASK-001"],
            queued_task_ids=[],
        ),
    )
    assert plan.orchestration_status == "SCHEDULED"
    assert plan.scheduling_summary.reserved_token_budget == 2000


def test_langgraph_workflow_runs_context_summary_and_orchestrate_hook():
    """Full LangGraph workflow runs prep -> mark_ready -> generate_context_summary -> orchestrate_tasks."""
    graph = build_investigation_graph()
    initial_state = {
        "incident": {
            "incident_id": "INC-WF-001",
            "title": "Order service CrashLoopBackOff",
            "original_text": "Pods crashing with ConfigurationError after ConfigMap hotfix",
            "affected_service": "order-service",
            "severity": "SEV1",
            "occurred_at": "2026-10-24T09:30:00+05:30",
            "status": "pending",
        },
        "evidences": [
            {
                "evidence_id": "ev-k8s-1",
                "evidence_type": "application_log",
                "source_name": "k8s_crashloop.json",
                "event_time": "2026-10-24T09:30:45+05:30",
                "excerpt": "ConfigurationError: required key DB_MAX_IDLE_TIMEOUT_MS not found",
                "payload": {"service": "order-service"},
            },
        ],
    }

    with patch("app.context_summary.synthesizer.os.getenv", return_value=""):
        result = graph.invoke(initial_state)

    assert result["status"] == "READY"
    assert result["errors"] == []
    assert "context_summary" in result
    assert result["context_summary"]["incident_context"]["incident_id"] == "INC-WF-001"
    assert result["orchestration_status"] == "PENDING_IMPLEMENTATION"


def test_workflow_nodes_fail_gracefully_on_missing_prerequisites():
    res_ctx = generate_context_summary({"status": "prepared"})
    assert res_ctx["status"] == "failed"

    res_orch = orchestrate_tasks({"status": "READY"})
    assert res_orch["status"] == "failed"
