# Orchestrator Contracts & LangGraph Workflow
## AI-Powered Root Cause Investigation Platform

---

## 1. Purpose & Current Scope

This document describes the **currently implemented** LangGraph investigation workflow (`backend/app/workflow/`) and Orchestrator data contracts (`backend/app/orchestrator/schemas.py`).

> **Scope Note:** Only the components currently present in the repository are documented here. The Orchestrator data contracts are defined in `schemas.py` and wired as an integration boundary from the LangGraph workflow, while the internal Orchestrator execution modules (planner/checks/dispatcher implementation) are currently left open pending team alignment.

---

## 2. Repository Structure

```text
backend/app/
├── orchestrator/
│   ├── __init__.py       # Package export boundary (expects run_orchestrator_pipeline)
│   └── schemas.py        # Authoritative Pydantic contracts for Phase 2 Orchestrator output
└── workflow/
    ├── __init__.py
    ├── state.py          # InvestigationState TypedDict shared across all LangGraph nodes
    ├── nodes.py          # 6 workflow node functions (preparation, context summary, orchestration hook)
    ├── graph.py          # StateGraph definition and conditional error-routing edges
    └── checkpointer.py   # Synchronous PostgresSaver singleton lifecycle
```

---

## 3. LangGraph Workflow (`backend/app/workflow/`)

### 3.1 Shared Workflow State (`state.py`)

`InvestigationState` (`TypedDict`, `total=False`) carries data across nodes:

| Field | Type | Description |
| :--- | :--- | :--- |
| `incident_id` | `str` | UUID string of the incident being investigated. |
| `incident` | `dict` | Normalized incident metadata (`title`, `original_text`, `affected_service`, `severity`, `status`, timestamps). |
| `evidences` | `list[dict]` | List of normalized evidence items loaded for the incident. |
| `chunks_count` | `int` | Count of prepared `evidence_chunks` written during `prepare_investigation`. |
| `status` | `str` | Preparation status progression (`received` → `validated` → `prepared` → `READY`, or `failed`). |
| `errors` | `list[str]` | Error messages recorded if any node fails. |
| `completed_at` | `str` | UTC ISO-8601 timestamp recorded by `mark_ready`. |
| `context_summary` | `Dict[str, Any]` | Output produced by `generate_context_summary` (`IncidentSummary`). |
| `orchestrator_plan` | `Dict[str, Any]` | Output produced by `orchestrate_tasks` (`OrchestratorPlan`). |
| `orchestration_status` | `str` | Orchestration outcome (`SCHEDULED`, `PARTIAL_NEEDS_REVIEW`, or `BLOCKED`). |

---

### 3.2 Graph Topology (`graph.py`)

`build_investigation_graph(checkpointer=None)` compiles a 6-node `StateGraph(InvestigationState)` with conditional short-circuit routing after each of the first 5 nodes: if `state.get("status") == "failed"`, execution exits immediately to `END`.

```text
Entry: receive_incident
         │  (status != "failed")
         ▼
   validate_incident
         │  (status != "failed")
         ▼
 prepare_investigation
         │  (status != "failed")
         ▼
     mark_ready
         │  (status != "failed")
         ▼
generate_context_summary
         │  (status != "failed")
         ▼
   orchestrate_tasks
         │
         ▼
        END
```

---

### 3.3 Node-by-Node Behavior (`nodes.py`)

1. **`receive_incident(state)`**
   - Validates that `state["incident"]` is a non-empty `dict` containing a non-empty `incident_id` string.
   - Preserves any `evidences` list already passed into `state` (or initializes `[]`).
   - Sets `status = "received"`.

2. **`validate_incident(state)`**
   - Calls `validate_incident_data(incident)` from `app/services/incident_validator.py`.
   - On validation errors, sets `status = "failed"` and populates `errors`.
   - On success, preserves `incident` and `evidences` and sets `status = "validated"`.

3. **`prepare_investigation(state)`**
   - Requires `status == "validated"` and valid `incident` / `incident_id`.
   - Opens a `SessionLocal` DB session and runs `prepare_evidence_for_incident(db, UUID(incident_id), generate_embeddings=True)` to preprocess, chunk, and embed telemetry into `evidence_chunks`.
   - Logs a warning and proceeds gracefully (`chunks_count = 0`) if the DB is unavailable or `incident_id` is not a UUID (e.g., unit tests).
   - Sets `status = "prepared"`.

4. **`mark_ready(state)`**
   - Requires `status == "prepared"`.
   - Records `completed_at` in UTC ISO-8601 format and sets `status = "READY"`.

5. **`generate_context_summary(state)`**
   - Requires `status == "READY"` and a valid `incident` dict.
   - Calls `run_context_summary_from_state(incident=incident, evidences=evidences)` from `app/context_summary/` (operates strictly on `incident` + `evidences`, independent of RAG/`evidence_chunks`).
   - Stores the validated `IncidentSummary` dictionary in `context_summary` without altering `status` (`"READY"`).

6. **`orchestrate_tasks(state)`**
   - Requires `context_summary` to be a non-empty `dict`.
   - Calls `run_orchestrator_pipeline(context_summary)` from `app/orchestrator/`.
   - Stores the returned plan in `orchestrator_plan` and sets `orchestration_status`.
   - *(Note: `orchestrate_tasks` depends on `app.orchestrator.run_orchestrator_pipeline`, which is currently unimplemented while the orchestrator module design is being finalized.)*

---

### 3.4 PostgreSQL State Checkpointing (`checkpointer.py`)

- Uses LangGraph's synchronous **`PostgresSaver`** initialized once during FastAPI startup (`setup_checkpointer()`) and closed on shutdown (`teardown_checkpointer()`).
- Converts SQLAlchemy DSNs (`postgresql+psycopg2://`, `postgresql+asyncpg://`) into a plain `postgresql://` psycopg3 DSN via `_make_psycopg3_dsn`.
- Connects with `autocommit=True` and runs `.setup()` idempotently to create `checkpoints`, `checkpoint_blobs`, and `checkpoint_writes`.
- If PostgreSQL is unreachable at startup, `get_checkpointer()` returns `None` and the graph runs in-memory without failing application boot.

---

## 4. Orchestrator Output Contract (`backend/app/orchestrator/schemas.py`)

`schemas.py` defines the validated Pydantic v2 contract that the Orchestrator produces from `context_summary` for downstream Hypothesis Agents.

### 4.1 Status & Priority Literals

| Type | Allowed Values | Purpose |
| :--- | :--- | :--- |
| `TaskPriority` | `"P0"`, `"P1"`, `"P2"`, `"P3"` | Urgency tier assigned to an investigation task. |
| `ScheduleStatus` | `"QUEUED"`, `"DISPATCHED"`, `"BLOCKED"` | Queue state of an individual task. |
| `OrchestrationStatus` | `"SCHEDULED"`, `"PARTIAL_NEEDS_REVIEW"`, `"BLOCKED"` | Overall orchestration run outcome. |

### 4.2 Models

#### `HypothesisTask`
Represents one focused investigation task assigned to a dynamic Hypothesis Agent role:

| Field | Type | Default / Constraint | Description |
| :--- | :--- | :--- | :--- |
| `task_id` | `str` | Required | Unique task identifier (e.g., `TASK-001`). |
| `agent_role` | `str` | Required | Dynamic specialist role suited to the task. |
| `hypothesis` | `str` | Required | Falsifiable hypothesis statement to investigate. |
| `objective` | `str` | Required | Concrete verification/refutation objective. |
| `priority` | `TaskPriority` | Required (`P0`–`P3`) | Priority tier. |
| `priority_score` | `int` | `1 <= score <= 100` | Numeric urgency score for deterministic ordering. |
| `assigned_evidence_ids` | `List[str]` | `[]` | Evidence anchors (`EVID-xxx`) from `context_summary.available_evidence`. |
| `target_services` | `List[str]` | `[]` | Services scoped to this task. |
| `focus_telemetry_types` | `List[str]` | `[]` | Telemetry categories targeted by this task. |
| `time_window` | `str` | `""` | Scoped time window for the investigation task. |
| `depends_on` | `List[str]` | `[]` | `task_id` dependencies that must complete before dispatch. |
| `schedule_status` | `ScheduleStatus` | `"QUEUED"` | Current dispatch state in the queue. |
| `allocated_token_budget` | `int` | `1500` (`>= 0`) | Token allowance assigned to this task. |
| `is_exploratory` | `bool` | `False` | `True` when created as a broad exploratory fallback task. |

#### `TaskCheckReport`
Captures deterministic Python verification results (never overridden by an AI model):

| Field | Type | Default / Constraint | Description |
| :--- | :--- | :--- | :--- |
| `passed` | `bool` | Required | Whether all deterministic task checks passed. |
| `errors` | `List[str]` | `[]` | Validation/check failures recorded. |
| `repair_attempts` | `int` | `0` (`0 <= x <= 1`) | Bounded repair retries used. |
| `used_fallback` | `bool` | `False` | Whether deterministic fallback logic was triggered. |

#### `SchedulingSummary`
Tracks queue dispatch state and shared token budget allocation:

| Field | Type | Description |
| :--- | :--- | :--- |
| `max_concurrent_hypotheses` | `int` | Maximum parallel Hypothesis Agents allowed per batch. |
| `total_token_budget` | `int` | Shared token budget from `investigation_constraints`. |
| `reserved_token_budget` | `int` | Portion of the shared budget held in reserve. |
| `allocated_token_budget` | `int` | Total tokens allocated across created tasks. |
| `dispatched_task_ids` | `List[str]` | Task IDs released in the active dispatch batch. |
| `queued_task_ids` | `List[str]` | Task IDs waiting in the queue for subsequent batches. |

#### `OrchestratorPlan`
Top-level output stored in `InvestigationState["orchestrator_plan"]`:

| Field | Type | Description |
| :--- | :--- | :--- |
| `trace_id` | `str` | Audit trace identifier for the orchestration run. |
| `incident_id` | `str` | Incident UUID matching `context_summary.incident_context.incident_id`. |
| `orchestration_status` | `OrchestrationStatus` | `SCHEDULED`, `PARTIAL_NEEDS_REVIEW`, or `BLOCKED`. |
| `orchestrator_summary` | `str` | High-level summary of the orchestration strategy or block reason. |
| `tasks` | `List[HypothesisTask]` | Ordered list of tasks in the plan/queue. |
| `task_checks` | `TaskCheckReport` | Deterministic verification audit record. |
| `scheduling_summary` | `SchedulingSummary` | Concurrency, budget reserve, and queue snapshot. |

---

## 5. REST API Integration (`backend/app/api/routes/investigations.py`)

All workflow runs use the thread convention `thread_id = f"investigation-{incident_id}"`:

| Method | Endpoint | Behavior |
| :--- | :--- | :--- |
| `POST` | `/api/incidents/{incident_id}/investigate` | Loads incident & evidences from PostgreSQL, runs `build_investigation_graph(checkpointer)`, and returns the final `InvestigationState` with `thread_id` and `checkpointer_active`. |
| `GET` | `/api/incidents/{incident_id}/state` | Reads the latest checkpoint via `checkpointer.get_tuple` (returning `status`, `orchestration_status`, `checkpoint_id`, `step`, and `state_snapshot`), falling back to live DB counts if no checkpoint exists. |
| `GET` | `/api/incidents/{incident_id}/orchestration` | Returns `context_summary` and `orchestrator_plan` from the saved checkpoint if present, or computes them from DB records. |
