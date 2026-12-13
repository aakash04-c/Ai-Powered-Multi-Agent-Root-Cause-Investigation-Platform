# Hypothesis Agent Worker Subgraph & Fixes
## AI-Powered Root Cause Investigation Platform

---

## 1. Purpose & Architecture Overview

This document details what was added and fixed in `backend/app/workflow/hypothesis_agent/`, how the 5-step LangGraph worker subgraph is built, and how it integrates with the parent `InvestigationState` workflow (`backend/app/workflow/`).

Each Orchestrator task is executed independently in parallel (up to 3 concurrent slots via LangGraph's `Send` API) inside a reusable 5-node worker subgraph:

```mermaid
flowchart LR
    P["Parent Graph: dispatch_tasks (Send API, max 3)"] --> N1["1. task_receiver"]
    subgraph Subgraph["Hypothesis Agent Subgraph (StateGraph: HypothesisAgentState)"]
        N1 --> N2["2. context_receiver"]
        N2 --> N3["3. hypothesis_generator"]
        N3 --> N4["4. evidence_mapper"]
        N4 --> N5["5. post_check"]
    end
    N2 <--> RAG[("Shared RAG: search_chunks / evidence_chunks")]
    N5 --> M["Parent Graph: merge_findings (add reducer)"]
```

---

## 2. Files Added & Updated

| File | Change Type | Purpose |
| :--- | :--- | :--- |
| `backend/app/workflow/hypothesis_agent/nodes.py` | Fixed & Completed | Fixed Nodes 1, 3, 4, 5 and implemented missing Node 2 (`context_receiver`). |
| `backend/app/workflow/hypothesis_agent/graph.py` | Added | Builds & compiles the 5-node `StateGraph(HypothesisAgentState)` and provides `run_hypothesis_agent_task`. |
| `backend/app/workflow/hypothesis_agent/__init__.py` | Updated | Exports `HypothesisAgentState`, `build_hypothesis_agent_subgraph`, and `run_hypothesis_agent_task`. |
| `backend/app/workflow/nodes.py` | Updated | Wired `hypothesis_agent_execution` (Node 8) to call `run_hypothesis_agent_task`. |
| `backend/tests/test_hypothesis_agent.py` | Expanded | Added unit and end-to-end subgraph tests for all 5 nodes and parent-graph merge behavior. |

---

## 3. What Was Broken & How It Was Fixed

1. **Missing Node 2 (`context_receiver`)**
   - **Before**: `state.py` defined `rag_queries`, `retrieved_chunks`, and `retrieved_evidence_ids`, but `nodes.py` jumped straight from `task_receiver` (Node 1) to `hypothesis_generator` (Node 3).
   - **Fix**: Implemented `context_receiver` in `nodes.py` to build queries from the task, query `app.services.rag_retriever.search_chunks`, deduplicate chunks, and collect `retrieved_evidence_ids`.

2. **Broken `.env` and Groq Client Setup in `hypothesis_generator`**
   - **Before**: `nodes.py` loaded `BACKEND_DIR / ".env.example"` with `override=True`, imported `from groq import Groq` (not installed in `venv`, causing `ModuleNotFoundError` at import time), and required `GROQ_API_KEY1` + `HYPOTHESIS_GROQ_MODEL`.
   - **Fix**:
     - Changed dotenv loading to `BACKEND_DIR / ".env"` with `override=False`.
     - Replaced `from groq import Groq` with the shared `call_groq_json` client from `app.services.groq_client` (uses `httpx`, handles HTTP `429`/transient retries, and parses JSON cleanly).
     - Supports `HYPOTHESIS_GROQ_MODEL` or `GROQ_MODEL` (defaulting via `call_groq_json`), and falls back to `GROQ_API_KEY1` if `GROQ_API_KEY` is unset.
     - Enforced `min_length=1` on `HypothesisOutput.hypothesis` and `HypothesisOutput.reasoning`, and stripped `_usage` before Pydantic validation.

3. **Missing `incident_id` Extraction & Filter Mapping in `task_receiver`**
   - **Before**: `task_receiver` ignored `incident_context` / `incident_id` and returned raw `investigation_scope` as `rag_filters` (which `search_chunks` could not use directly because `telemetry_types` like `"application_logs"` do not match `EvidenceChunk.representation_type` values like `"log_cluster"`).
   - **Fix**: Validates `incident_context` and extracts `incident_id`, maps `telemetry_types` to `representation_types` via `_TELEMETRY_TO_REP_TYPE`, and parses ISO-8601 `time_window` strings into `time_range` (`from`/`to`).

4. **Downstream Compatibility in `evidence_mapper` & `post_check`**
   - **Before**: `mapped_finding` only included `"finding"` (without `"hypothesis"`), while `findings_aggregator` checks `REQUIRED_FINDING_FIELDS = ["task_id", "hypothesis", "reasoning", "supporting_evidence", "contradicting_evidence", "evidence_gaps"]`. Also, when a worker failed, `post_check` returned `hypothesis_findings = []`, which caused parent `merge_findings` to treat a failed task as `COMPLETED`.
   - **Fix**:
     - `evidence_mapper` now sets both `"finding"` and `"hypothesis"` (plus `role_name`, `task_title`, `incident_id` when present).
     - `post_check` trims whitespace when checking `"finding"` and keeps `errors` synchronized with `post_check_errors`.
     - `run_hypothesis_agent_task` in `graph.py` wraps subgraph execution so any exception or `post_check_passed=False` returns `{"hypothesis_findings": [{"task_id": ..., "status": "FAILED", "errors": [...]}]}` for `merge_findings`.

---

## 4. How the Subgraph Is Built (`graph.py`)

### 4.1 Worker State (`HypothesisAgentState` in `state.py`)
Each worker instance receives an isolated state slice (`incident_context` and `task`) from `route_batch_to_agents` via LangGraph `Send`:
- **Input**: `incident_context`, `task`
- **Node 1 (`task_receiver`)**: `incident_id`, `task_id`, `role_name`, `task_title`, `rag_filters`
- **Node 2 (`context_receiver`)**: `rag_queries`, `retrieved_chunks`, `retrieved_evidence_ids`
- **Node 3 (`hypothesis_generator`)**: `candidate_hypotheses`
- **Node 4 (`evidence_mapper`)**: `mapped_finding`
- **Node 5 (`post_check`)**: `post_check_passed`, `post_check_errors`, `status`, `errors`, `hypothesis_findings`

### 4.2 Constructing & Compiling the Graph
In `backend/app/workflow/hypothesis_agent/graph.py`:

```python
from langgraph.graph import END, StateGraph
from .nodes import (
    context_receiver,
    evidence_mapper,
    hypothesis_generator,
    post_check,
    task_receiver,
)
from .state import HypothesisAgentState


def build_hypothesis_agent_subgraph():
    graph = StateGraph(HypothesisAgentState)

    graph.add_node("task_receiver", task_receiver)
    graph.add_node("context_receiver", context_receiver)
    graph.add_node("hypothesis_generator", hypothesis_generator)
    graph.add_node("evidence_mapper", evidence_mapper)
    graph.add_node("post_check", post_check)

    graph.set_entry_point("task_receiver")
    graph.add_edge("task_receiver", "context_receiver")
    graph.add_edge("context_receiver", "hypothesis_generator")
    graph.add_edge("hypothesis_generator", "evidence_mapper")
    graph.add_edge("evidence_mapper", "post_check")
    graph.add_edge("post_check", END)

    return graph.compile()
```

### 4.3 Node-by-Node Execution Flow
1. **`task_receiver`**: Validates `task` (`task_id`, `agent_role.role_name`, `task.title`), validates `incident_context.incident_id`, and builds `rag_filters`.
2. **`context_receiver`**: Builds up to 4 unique queries (`investigation_question`, `objective`, `title + focus_areas`, `incident_context.title`), queries `search_chunks(db, UUID(incident_id), ...)` with `rag_filters`, falls back to unfiltered `search_chunks` if strict filters match 0 rows, keeps the top 12 deduplicated chunks sorted by `similarity_score`, and collects `retrieved_evidence_ids`.
3. **`hypothesis_generator`**: Formats `build_hypothesis_prompt(...)`, calls Groq (`call_groq_json`), validates JSON against `HypothesisOutput`, and verifies `task_id` matches, all cited evidence IDs exist in `retrieved_evidence_ids`, and no ID is both supporting and contradicting.
4. **`evidence_mapper`**: Indexes `retrieved_chunks` by `source_evidence_ids`, resolves every cited ID to full chunk payloads, computes preliminary confidence `round((supporting + 1) / (supporting + contradicting + 2), 2)`, and outputs `mapped_finding`.
5. **`post_check`**: Validates `mapped_finding` fields, IDs, non-overlapping references, and `0 <= confidence <= 1`, setting `status="completed"` (`hypothesis_findings=[mapped_finding]`) or `status="failed"` (`hypothesis_findings=[]`).

### 4.4 Parent Graph Integration (`backend/app/workflow/nodes.py`)
`route_batch_to_agents` fans out up to 3 tasks via `Send("hypothesis_agent_execution", {"incident_context": ..., "task": ...})`. Node 8 (`hypothesis_agent_execution`) delegates directly to `run_hypothesis_agent_task(incident_context, task)`, which invokes the compiled subgraph and returns `{"hypothesis_findings": [finding]}` with `status="COMPLETED"` or `"FAILED"` for Node 9 (`merge_findings`).

---

## 5. Verification Summary

- **Unit & Subgraph Suite (`pytest`)**:
  ```bash
  ./venv/bin/pytest backend/tests/test_hypothesis_agent.py backend/tests/test_orchestrator_pipeline.py backend/tests/test_workflow_nodes.py backend/tests/test_embedding_service.py backend/tests/test_evidence_prep_service.py backend/tests/test_rag_retriever.py backend/tests/test_health.py backend/tests/test_invoking.py -v
  ```
  Result: **60 passed** (with `SessionLocal`, `search_chunks`, and `call_groq_json` mocked in unit tests).
- **Live Supabase RAG Check (Nodes 1 & 2)**:
  Verified `task_receiver` → `context_receiver` against seeded Supabase incident `9dbd63be-52bd-4f31-9632-29ced0b2fb1e` (`12` chunks and `25` `retrieved_evidence_ids` returned).
- **Runtime Requirements for Full Live Runs**:
  - Start Ollama (`ollama serve`) for live `nomic-embed-text:latest` query embeddings (falls back to mock embeddings if unreachable).
  - Set `GROQ_API_KEY` in `backend/.env` for live `hypothesis_generator` and Orchestrator LLM calls.
