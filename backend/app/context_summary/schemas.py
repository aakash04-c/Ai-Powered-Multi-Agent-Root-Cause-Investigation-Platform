from typing import List
from pydantic import BaseModel, Field


class IncidentContext(BaseModel):
    """Core deterministic metadata describing the incident and time window."""

    incident_id: str
    title: str
    severity: str
    affected_service: str
    reported_window: str
    clock_skew_notes: str


class ReadinessVerdict(BaseModel):
    """Readiness gate evaluated by the Orchestrator before dispatching workers."""

    status: str = Field(..., description="READY, PARTIALLY_READY, or BLOCKED")
    can_dispatch_workers: bool
    quality_warnings: List[str] = Field(default_factory=list)


class EvidenceOverview(BaseModel):
    """High-level counts and coverage across all available telemetry sources."""

    total_sources_available: int
    services_covered: List[str]
    telemetry_types: List[str]


class AvailableEvidence(BaseModel):
    """Normalized summary of a single telemetry source keyed by EVID-xxx."""

    evidence_id: str
    source_name: str
    type: str
    service: str
    summary: str


class KeyObservation(BaseModel):
    """Chronological observation linked back to a verified evidence_id."""

    timestamp: str
    observation: str
    evidence_id: str


class InvestigationConstraints(BaseModel):
    """Execution guardrails enforced for downstream Orchestration & Hypothesis Agents."""

    max_concurrent_hypotheses: int = 3
    token_budget: int = 10000


class IncidentSummary(BaseModel):
    """Validated Context Summary contract consumed by the Orchestrator Agent."""

    incident_context: IncidentContext
    readiness_verdict: ReadinessVerdict
    evidence_overview: EvidenceOverview
    available_evidence: List[AvailableEvidence]
    key_observations: List[KeyObservation]
    evidence_gaps: List[str] = Field(default_factory=list)
    investigation_constraints: InvestigationConstraints
