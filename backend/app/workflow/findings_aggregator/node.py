
import json
import logging

from workflow.state import InvestigationState

from .llm import structured_aggregator_llm
from .prompts import aggregator_prompt
from .database import save_report


logger = logging.getLogger(__name__)


REQUIRED_FINDING_FIELDS = [
    "task_id",
    "hypothesis",
    "reasoning",
    "supporting_evidence",
    "contradicting_evidence",
    "evidence_gaps"
]


def get_task_ids(tasks: list) -> set:

    return {
        task["task_id"]
        for task in tasks
        if isinstance(task, dict) and task.get("task_id")
    }


def collect_findings(findings: list) -> dict:

    unique_findings = {}

    for finding in findings:

        if not isinstance(finding, dict):
            raise ValueError("Finding must be a dictionary")

        missing_fields = [
            field
            for field in REQUIRED_FINDING_FIELDS
            if field not in finding
        ]

        if missing_fields:
            raise ValueError(
                f"Task {finding.get('task_id')} has missing "
                f"fields: {missing_fields}"
            )

        task_id = finding["task_id"]

        if not isinstance(task_id, str) or not task_id:
            raise ValueError("Invalid task_id")

        for field in (
            "supporting_evidence",
            "contradicting_evidence",
            "evidence_gaps"
        ):
            if not isinstance(finding[field], list):
                raise ValueError(
                    f"{field} must be a list for task {task_id}"
                )

        # Keep the latest result if a task was retried.
        unique_findings[task_id] = finding

    return unique_findings


def check_completion(
    state: InvestigationState,
    findings: dict
) -> tuple:

    pending = state.get("pending_tasks", [])
    running = state.get("running_tasks", [])
    completed = state.get("completed_tasks", [])
    failed = state.get("failed_tasks", [])

    pending_ids = get_task_ids(pending)
    running_ids = get_task_ids(running)
    completed_ids = get_task_ids(completed)
    failed_ids = get_task_ids(failed)

    plan = state.get("orchestrator_plan") or {}
    planned_tasks = plan.get("tasks", [])

    planned_ids = get_task_ids(planned_tasks)

    expected_ids = (
        planned_ids
        if planned_ids
        else (
            pending_ids
            | running_ids
            | completed_ids
            | failed_ids
        )
    )

    received_ids = set(findings.keys())

    unknown_ids = received_ids - expected_ids

    if unknown_ids:
        raise ValueError(
            f"Findings received for unknown tasks: {unknown_ids}"
        )

    missing_results = completed_ids - received_ids

    if missing_results:
        raise ValueError(
            f"Completed tasks have no findings: {missing_results}"
        )

    terminal_ids = completed_ids | failed_ids

    all_finished = (
        bool(expected_ids)
        and not pending_ids
        and not running_ids
        and expected_ids.issubset(terminal_ids)
    )

    return (
        all_finished,
        expected_ids,
        completed_ids,
        failed_ids
    )


def findings_aggregator(
    state: InvestigationState
) -> dict:

    logger.info("Findings Aggregator started")

    try:

        # 1. Collect accumulated Hypothesis Agent findings

        raw_findings = state.get(
            "hypothesis_findings",
            []
        )

        findings = collect_findings(raw_findings)

        # 2. Check whether all investigation tasks are finished

        (
            all_finished,
            expected_ids,
            completed_ids,
            failed_ids
        ) = check_completion(state, findings)

        logger.info(
            "Expected: %d | Completed: %d | Failed: %d | Findings: %d",
            len(expected_ids),
            len(completed_ids),
            len(failed_ids),
            len(findings)
        )

        # 3. Wait for remaining batches

        if not all_finished:

            logger.info(
                "Investigation incomplete. Waiting for next batch."
            )

            return {
                "aggregation_status": "collecting"
            }

        # 4. Prepare successful findings

        successful_findings = [
            finding
            for task_id, finding in findings.items()
            if task_id in completed_ids
        ]

        if not successful_findings:
            raise ValueError(
                "No successful Hypothesis Agent findings available"
            )

        incident_id = state.get("incident_id")

        if not incident_id:
            raise ValueError("Missing incident_id")

        incident_context = state.get(
            "context_summary",
            {}
        )

        # 5. Consolidate using the dedicated LLM

        chain = aggregator_prompt | structured_aggregator_llm

        report = chain.invoke({

            "incident_id": incident_id,

            "incident_context": json.dumps(
                incident_context,
                default=str
            ),

            "total_tasks": len(expected_ids),

            "completed_tasks": len(completed_ids),

            "failed_tasks": len(failed_ids),

            "hypothesis_findings": json.dumps(
                successful_findings,
                default=str
            )
        })

        # 6. Prepare report for PostgreSQL

        report_data = report.model_dump()

        report_data["incident_id"] = incident_id
        report_data["total_tasks"] = len(expected_ids)
        report_data["completed_tasks"] = len(completed_ids)
        report_data["failed_tasks"] = len(failed_ids)

        # 7. Persist the consolidated report

        save_report(
            incident_id,
            report_data
        )

        logger.info(
            "Consolidated report persisted for incident %s",
            incident_id
        )

        return {
            "aggregation_status": "completed"
        }

    except Exception:

        logger.exception("Findings Aggregator failed")

        return {
            "aggregation_status": "failed"
        }
