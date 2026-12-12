"""State definition for the reusable 5-step Hypothesis Agent worker subgraph."""

from typing import Any, Dict, List, TypedDict


class HypothesisAgentState(TypedDict, total=False):
    """State carried across the 5 nodes of a single Hypothesis Agent execution.

    Parent graph (`InvestigationState`) dispatches one worker per task via `Send`
    with `incident_context` and `task`, and collects the final output via the
    `hypothesis_findings` list reducer.
    """

    # 1. Input from Parent Graph (Send API)
    incident_context: Dict[str, Any]
    task: Dict[str, Any]

    # 2. Step 1: Task Receiver (extracted & validated)
    incident_id: str
    task_id: str
    role_name: str
    task_title: str
    rag_filters: Dict[str, Any]

    # 3. Step 2: Context Receiver (Shared RAG Retrieval)
    rag_queries: List[str]
    retrieved_chunks: List[Dict[str, Any]]
    retrieved_evidence_ids: List[str]

    # 4. Step 3: Hypothesis Generator (LLM)
    candidate_hypotheses: List[Dict[str, Any]]

    # 5. Step 4: Evidence Mapper (aligned with orchestrator ExpectedOutput)
    mapped_finding: Dict[str, Any]

    # 6. Step 5: Post-Check & Execution Status
    post_check_passed: bool
    post_check_errors: List[str]
    status: str
    errors: List[str]

    # 7. Output merged back into Parent InvestigationState (via `add` reducer)
    hypothesis_findings: List[Dict[str, Any]]
