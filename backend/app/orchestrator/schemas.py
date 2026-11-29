from typing import List, Literal
from pydantic import BaseModel, Field


TaskPriority = Literal["P0", "P1", "P2", "P3"]
ScheduleStatus = Literal["QUEUED", "DISPATCHED", "BLOCKED"]
OrchestrationStatus = Literal["SCHEDULED", "PARTIAL_NEEDS_REVIEW", "BLOCKED"]


class HypothesisTask(BaseModel):
    """A single investigation task assigned to a dynamic Hypothesis Agent role."""

    task_id: str
    agent_role: str
    hypothesis: str
    objective: str
    priority: TaskPriority
    priority_score: int = Field(..., ge=1, le=100)
    assigned_evidence_ids: List[str] = Field(default_factory=list)
    target_services: List[str] = Field(default_factory=list)
    focus_telemetry_types: List[str] = Field(default_factory=list)
    time_window: str = ""
    depends_on: List[str] = Field(default_factory=list)
    schedule_status: ScheduleStatus = "QUEUED"
    allocated_token_budget: int = Field(default=1500, ge=0)
    is_exploratory: bool = False


class TaskCheckReport(BaseModel):
    """Deterministic Python verification result (never overridden by AI)."""

    passed: bool
    errors: List[str] = Field(default_factory=list)
    repair_attempts: int = Field(default=0, ge=0, le=1)
    used_fallback: bool = False


class SchedulingSummary(BaseModel):
    """Queue dispatch and shared token budget summary."""

    max_concurrent_hypotheses: int
    total_token_budget: int
    reserved_token_budget: int
    allocated_token_budget: int
    dispatched_task_ids: List[str] = Field(default_factory=list)
    queued_task_ids: List[str] = Field(default_factory=list)


class OrchestratorPlan(BaseModel):
    """Validated Phase 2 output handed from Orchestrator to Phase 3 Hypothesis Agents."""

    trace_id: str
    incident_id: str
    orchestration_status: OrchestrationStatus
    orchestrator_summary: str
    tasks: List[HypothesisTask] = Field(default_factory=list)
    task_checks: TaskCheckReport
    scheduling_summary: SchedulingSummary
