"""Tests for Orchestrator Agent and LangGraph 3-slot parallel batch dispatch."""

from copy import deepcopy
from unittest.mock import patch

import pytest

from app.orchestrator import (
    OrchestratorBlockedError,
    OrchestratorValidationError,
    generate_orchestrator_plan,
    validate_orchestrator_plan,
)
from app.services.groq_client import GroqClientError
from app.workflow.graph import build_investigation_graph
from app.workflow.nodes import (
    dispatch_tasks,
    generate_context_summary,
    merge_findings,
    orchestrate_tasks,
    route_batch_to_agents,
)


def _make_context_summary(
    incident_id: str = "11111111-1111-1111-1111-111111111111",
    title: str = "Order service CrashLoopBackOff following bad ConfigMap deployment",
    affected_service: str = "order-service",
    severity: str = "SEV1",
    can_dispatch: bool = True,
    readiness_status: str = "READY",
):
    return {
        "incident_context": {
            "incident_id": incident_id,
            "title": title,
            "severity": severity,
            "affected_service": affected_service,
            "reported_window": "2026-10-24T09:15:00+05:30 to 2026-10-24T10:00:00+05:30",
            "clock_skew_notes": "All timestamps provided in +05:30 timezone.",
        },
        "readiness_verdict": {
            "status": readiness_status,
            "can_dispatch_workers": can_dispatch,
            "quality_warnings": [],
        },
        "evidence_overview": {
            "total_sources_available": 3,
            "services_covered": [affected_service, "kubernetes"],
            "telemetry_types": ["incident_metadata", "kubernetes_events", "audit_logs"],
        },
        "available_evidence": [
            {
                "evidence_id": "EVID-001",
                "source_name": "incident.json",
                "type": "incident_metadata",
                "service": affected_service,
                "summary": title,
            },
            {
                "evidence_id": "EVID-002",
                "source_name": "k8s_crashloop.json",
                "type": "kubernetes_events",
                "service": "kubernetes",
                "summary": "ConfigurationError in pods",
            },
        ],
        "key_observations": [
            {
                "timestamp": "2026-10-24T09:30:45+05:30",
                "observation": "Container exited with ConfigurationError",
                "evidence_id": "EVID-002",
            }
        ],
        "evidence_gaps": ["Missing ConfigMap revision diff"],
        "investigation_constraints": {
            "max_concurrent_hypotheses": 3,
            "token_budget": 10000,
        },
    }


def _make_llm_task(idx: int, role_name: str = None, title: str = None, objective: str = None, question: str = None):
    return {
        "agent_role": {
            "role_name": role_name or f"Dynamic Specialist {idx}",
            "role_description": f"Investigates technical area {idx}",
        },
        "task": {
            "title": title or f"Investigation Area {idx}",
            "objective": objective or f"Verify failure hypothesis {idx}",
            "investigation_question": question or f"Did mechanism {idx} trigger the incident?",
            "instructions": [f"Retrieve RAG chunks for area {idx}", "Check supporting and contradicting evidence"],
        },
        "investigation_scope": {
            "services": ["order-service"],
            "telemetry_types": ["kubernetes_events"],
            "time_window": "2026-10-24T09:15:00+05:30 to 2026-10-24T10:00:00+05:30",
            "focus_areas": [f"Focus area {idx}"],
        },
    }


def _make_state_task(idx: int):
    return {
        "task_id": f"TASK-{idx:03d}",
        **_make_llm_task(idx),
        "expected_output": {"required_sections": ["finding", "supporting_evidence", "contradicting_evidence", "evidence_gaps", "confidence"]},
        "status": "PENDING",
    }


def test_orchestrator_receives_context_summary_and_generates_dynamic_tasks():
    ctx = _make_context_summary()
    mock_llm = {
        "investigation_strategy": {
            "overview": "ConfigMap hotfix crashloop investigation",
            "key_investigation_questions": ["Was a bad ConfigMap deployed?", "Were reviews bypassed?"],
        },
        "tasks": [
            _make_llm_task(1, "Kubernetes Configuration Investigator", "Kubernetes Configuration Investigation"),
            _make_llm_task(2, "Change Audit Analyst", "Deployment and Change Audit"),
            _make_llm_task(3, "Application Failure Correlator", "Application Failure Correlation"),
            _make_llm_task(4, "Rollback Verification Analyst", "Post-Rollback Recovery Check"),
        ],
    }

    with patch("app.orchestrator.agent.call_groq_json", return_value=mock_llm) as mock_call:
        plan = generate_orchestrator_plan(ctx)

    assert mock_call.called
    assert plan["incident_id"] == ctx["incident_context"]["incident_id"]
    assert plan["plan_status"] == "GENERATED"
    assert len(plan["tasks"]) == 4  # Not capped at 3
    assert [t["task_id"] for t in plan["tasks"]] == ["TASK-001", "TASK-002", "TASK-003", "TASK-004"]
    assert all(t["status"] == "PENDING" for t in plan["tasks"])
    for t in plan["tasks"]:
        assert "priority" not in t
        assert "priority_score" not in t
        assert "allocated_token_budget" not in t
        assert "incident_context" not in t


def test_different_incidents_produce_different_roles_and_tasks():
    k8s_ctx = _make_context_summary(incident_id="INC-K8S", title="Order service CrashLoopBackOff", affected_service="order-service")
    tls_ctx = _make_context_summary(incident_id="INC-TLS", title="Payment gateway 502 due to TLS rotation", affected_service="payment-gateway-service")

    k8s_llm = {
        "investigation_strategy": {"overview": "ConfigMap issue", "key_investigation_questions": ["Bad config?"]},
        "tasks": [
            _make_llm_task(1, "Kubernetes ConfigMap Investigator", "Kubernetes Configuration Investigation"),
            _make_llm_task(2, "Hotfix Deployment Auditor", "Deployment and Change Audit"),
        ],
    }
    tls_llm = {
        "investigation_strategy": {"overview": "TLS cert issue", "key_investigation_questions": ["Root CA mismatch?"]},
        "tasks": [
            _make_llm_task(1, "TLS Certificate Chain Investigator", "TLS Certificate Chain Investigation"),
            _make_llm_task(2, "Third-Party Dependency Analyst", "Third-Party Dependency Investigation"),
        ],
    }

    with patch("app.orchestrator.agent.call_groq_json", side_effect=[k8s_llm, tls_llm]):
        k8s_plan = generate_orchestrator_plan(k8s_ctx)
        tls_plan = generate_orchestrator_plan(tls_ctx)

    k8s_roles = {t["agent_role"]["role_name"] for t in k8s_plan["tasks"]}
    tls_roles = {t["agent_role"]["role_name"] for t in tls_plan["tasks"]}
    assert k8s_roles != tls_roles


def test_invalid_llm_output_and_unexpected_fields_handled_safely():
    ctx = _make_context_summary()

    # 1. Missing required fields
    with patch("app.orchestrator.agent.call_groq_json", return_value={"investigation_strategy": {"overview": "x", "key_investigation_questions": ["q"]}}):
        with pytest.raises(OrchestratorValidationError):
            generate_orchestrator_plan(ctx)

    # 2. Unsupported/unexpected fields rejected by StrictModel
    bad_extra_plan = {
        "investigation_strategy": {"overview": "x", "key_investigation_questions": ["q"]},
        "tasks": [{**_make_llm_task(1), "task_id": "TASK-999"}],
    }
    with patch("app.orchestrator.agent.call_groq_json", return_value=bad_extra_plan):
        with pytest.raises(OrchestratorValidationError):
            generate_orchestrator_plan(ctx)

    # 3. Groq client error inside orchestrate_tasks node: explicit FAILED, no fake plan
    with patch("app.orchestrator.agent.call_groq_json", side_effect=GroqClientError("API down")):
        res = orchestrate_tasks({"status": "READY", "context_summary": ctx})
    assert res["orchestration_status"] == "FAILED"
    assert res["orchestrator_plan"] is None
    assert "API down" in res["orchestration_error"]


def test_duplicate_tasks_rejected():
    ctx = _make_context_summary()

    dup_plan = {
        "investigation_strategy": {"overview": "Dup test", "key_investigation_questions": ["Q1"]},
        "tasks": [
            _make_llm_task(1, objective="Same objective", question="Same question"),
            _make_llm_task(2, objective="Same objective", question="Same question"),
        ],
    }
    with pytest.raises(OrchestratorValidationError, match="duplicates an existing"):
        validate_orchestrator_plan(dup_plan, ctx)


def test_empty_or_missing_context_summary_handled_safely():
    with pytest.raises(OrchestratorValidationError):
        generate_orchestrator_plan({})

    with pytest.raises(OrchestratorValidationError):
        generate_orchestrator_plan(None)  # type: ignore[arg-type]

    blocked_ctx = _make_context_summary(can_dispatch=False, readiness_status="BLOCKED")
    with pytest.raises(OrchestratorBlockedError):
        generate_orchestrator_plan(blocked_ctx)

    node_res = orchestrate_tasks({"status": "READY"})
    assert node_res["status"] == "failed"
    assert node_res["orchestration_status"] == "FAILED"


def test_dispatch_max_three_concurrent_and_remaining_stay_pending():
    ctx = _make_context_summary()
    tasks = [_make_state_task(i) for i in range(1, 8)]  # 7 tasks

    state = {
        "context_summary": ctx,
        "pending_tasks": tasks,
        "running_tasks": [],
        "current_batch": 0,
    }
    after_dispatch = dispatch_tasks(state)

    assert len(after_dispatch["running_tasks"]) == 3
    assert [t["task_id"] for t in after_dispatch["running_tasks"]] == ["TASK-001", "TASK-002", "TASK-003"]
    assert all(t["status"] == "RUNNING" for t in after_dispatch["running_tasks"])

    assert len(after_dispatch["pending_tasks"]) == 4
    assert [t["task_id"] for t in after_dispatch["pending_tasks"]] == [
        "TASK-004", "TASK-005", "TASK-006", "TASK-007"
    ]
    assert all(t["status"] == "PENDING" for t in after_dispatch["pending_tasks"])

    # Verify Send payloads pass ONLY incident_context and individual task (NOT full context_summary)
    sends = route_batch_to_agents({**state, **after_dispatch})
    assert len(sends) == 3
    for send_obj in sends:
        assert sorted(send_obj.arg.keys()) == ["incident_context", "task"]
        assert send_obj.arg["incident_context"] == ctx["incident_context"]


def test_langgraph_batches_of_three_parallel_merge_and_state_preservation():
    """Verifies 7 tasks run across 3 batches (3, 3, 1), next batch waits, findings merge, and statuses preserve."""
    mock_llm = {
        "investigation_strategy": {
            "overview": "7-task investigation across 3 batches",
            "key_investigation_questions": [f"Question {i}" for i in range(1, 8)],
        },
        "tasks": [_make_llm_task(i) for i in range(1, 8)],
    }

    observed_batches = []

    def tracking_agent(agent_input):
        assert sorted(agent_input.keys()) == ["incident_context", "task"]
        task = agent_input["task"]
        observed_batches.append(task["task_id"])
        is_fail = task["task_id"] == "TASK-005"
        return {
            "hypothesis_findings": [
                {
                    "task_id": task["task_id"],
                    "role_name": task["agent_role"]["role_name"],
                    "task_title": task["task"]["title"],
                    "incident_id": agent_input["incident_context"]["incident_id"],
                    "status": "FAILED" if is_fail else "COMPLETED",
                    "summary": "Simulated failure" if is_fail else f"Completed {task['task_id']}",
                }
            ]
        }

    initial_state = {
        "incident": {
            "incident_id": "INC-BATCH-001",
            "title": "Order service CrashLoopBackOff following bad ConfigMap deployment",
            "original_text": "Pods crashing after hotfix",
            "affected_service": "order-service",
            "severity": "SEV1",
            "occurred_at": "2026-10-24T09:30:00+05:30",
            "status": "pending",
        },
        "evidences": [
            {
                "evidence_id": "ev-1",
                "evidence_type": "application_log",
                "source_name": "k8s_crashloop.json",
                "event_time": "2026-10-24T09:30:45+05:30",
                "excerpt": "ConfigurationError: missing key",
                "payload": {"service": "order-service"},
            }
        ],
    }

    with patch("app.context_summary.synthesizer.os.getenv", return_value=""), \
         patch("app.orchestrator.agent.call_groq_json", return_value=mock_llm), \
         patch("app.workflow.graph.hypothesis_agent_execution", side_effect=tracking_agent):
        graph = build_investigation_graph()
        result = graph.invoke(initial_state)

    assert result["current_batch"] == 3
    assert set(observed_batches[:3]) == {"TASK-001", "TASK-002", "TASK-003"}
    assert set(observed_batches[3:6]) == {"TASK-004", "TASK-005", "TASK-006"}
    assert observed_batches[6:] == ["TASK-007"]

    assert result["status"] == "READY"
    assert result["orchestration_status"] == "COMPLETED"
    assert result["context_summary"]["incident_context"]["incident_id"] == "INC-BATCH-001"
    assert len(result["orchestrator_plan"]["tasks"]) == 7

    assert len(result["hypothesis_findings"]) == 7
    assert {f["task_id"] for f in result["hypothesis_findings"]} == {f"TASK-{i:03d}" for i in range(1, 8)}

    assert result["pending_tasks"] == []
    assert result["running_tasks"] == []
    assert len(result["completed_tasks"]) == 6
    assert len(result["failed_tasks"]) == 1
    assert result["failed_tasks"][0]["task_id"] == "TASK-005"
    assert result["failed_tasks"][0]["status"] == "FAILED"
    assert all(t["status"] == "COMPLETED" for t in result["completed_tasks"])


def test_merge_findings_waits_and_accumulates_across_batches():
    state = {
        "pending_tasks": [_make_state_task(4)],
        "running_tasks": [dict(_make_state_task(1), status="RUNNING"), dict(_make_state_task(2), status="RUNNING")],
        "completed_tasks": [],
        "failed_tasks": [],
        "hypothesis_findings": [
            {"task_id": "TASK-001", "status": "COMPLETED"},
            {"task_id": "TASK-002", "status": "FAILED"},
        ],
    }
    merged = merge_findings(deepcopy(state))
    assert merged["running_tasks"] == []
    assert [t["task_id"] for t in merged["completed_tasks"]] == ["TASK-001"]
    assert [t["task_id"] for t in merged["failed_tasks"]] == ["TASK-002"]
    assert merged["orchestration_status"] == "IN_PROGRESS"


def test_generate_context_summary_prerequisite_guard():
    res_ctx = generate_context_summary({"status": "prepared"})
    assert res_ctx["status"] == "failed"
