"""Pydantic contracts for Orchestrator planning."""

from typing import List, Literal

from pydantic import BaseModel, ConfigDict, Field


TaskStatus = Literal["PENDING", "RUNNING", "COMPLETED", "FAILED"]


class StrictModel(BaseModel):
    """Base model that rejects unexpected fields and strips whitespace."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class InvestigationStrategy(StrictModel):
    """Overall investigation approach."""

    overview: str = Field(..., min_length=1)
    key_investigation_questions: List[str] = Field(..., min_length=1)


class AgentRole(StrictModel):
    """Specialist role assigned to a Hypothesis Agent."""

    role_name: str = Field(..., min_length=1)
    role_description: str = Field(..., min_length=1)


class TaskDefinition(StrictModel):
    """Specific investigation responsibility."""

    title: str = Field(..., min_length=1)
    objective: str = Field(..., min_length=1)
    investigation_question: str = Field(..., min_length=1)
    instructions: List[str] = Field(..., min_length=1)


class InvestigationScope(StrictModel):
    """Retrieval boundaries and focus for RAG investigation."""

    services: List[str] = Field(default_factory=list)
    telemetry_types: List[str] = Field(default_factory=list)
    time_window: str = ""
    focus_areas: List[str] = Field(default_factory=list)


class ExpectedOutput(StrictModel):
    """Required structure of a Hypothesis Agent's findings."""

    required_sections: List[
        Literal[
            "finding",
            "supporting_evidence",
            "contradicting_evidence",
            "evidence_gaps",
            "confidence",
        ]
    ] = Field(
        default_factory=lambda: [
            "finding",
            "supporting_evidence",
            "contradicting_evidence",
            "evidence_gaps",
            "confidence",
        ]
    )


class LLMTaskPayload(StrictModel):
    """Strict LLM output shape for a single task (before Python IDs/status)."""

    agent_role: AgentRole
    task: TaskDefinition
    investigation_scope: InvestigationScope = Field(default_factory=InvestigationScope)


class LLMPlanPayload(StrictModel):
    """Strict LLM output shape for the full plan."""

    investigation_strategy: InvestigationStrategy
    tasks: List[LLMTaskPayload] = Field(..., min_length=1)


class OrchestratorTask(StrictModel):
    """A dynamically generated investigation task."""

    task_id: str = Field(..., min_length=1)
    agent_role: AgentRole
    task: TaskDefinition
    investigation_scope: InvestigationScope
    expected_output: ExpectedOutput = Field(default_factory=ExpectedOutput)
    status: TaskStatus = "PENDING"


class OrchestratorPlan(StrictModel):
    """Complete validated Orchestrator investigation plan."""

    plan_id: str = Field(..., min_length=1)
    incident_id: str = Field(..., min_length=1)
    investigation_strategy: InvestigationStrategy
    tasks: List[OrchestratorTask] = Field(..., min_length=1)
    plan_status: Literal["GENERATED"] = "GENERATED"
