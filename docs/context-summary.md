# Context Summary (Incident Context Window)
## AI-Powered Root Cause Investigation Platform

---

## 1. Overview & Purpose

The **Context Summary** module (`backend/app/context_summary/`) builds a compact, structured **situational briefing (`IncidentSummary`)** for an incident before the **Orchestrator Agent** plans and schedules Hypothesis Agents.

Instead of feeding thousands of raw log lines or asking the Orchestrator to query a vector database, the Context Summary produces a single validated JSON briefing answering:
- **What is the incident?** (`incident_context`: ID, title, severity, affected service, time window, timezone/clock-skew status)
- **Is the data ready to investigate?** (`readiness_verdict`: `READY`, `PARTIALLY_READY`, or `BLOCKED` + `can_dispatch_workers` gate)
- **Which evidence sources exist?** (`evidence_overview` + `available_evidence`, each assigned a stable `EVID-xxx` ID)
- **What happened chronologically?** (`key_observations`, each grounded to a valid `EVID-xxx` ID)
- **What is missing?** (`evidence_gaps`)
- **What limits apply to downstream agents?** (`investigation_constraints`: concurrency & token budget)

> **Key Architectural Boundary — No RAG / No Chunks:**
> The Context Summary operates purely on normalized incident metadata and raw telemetry sources (from either `InvestigationState` or a scenario folder on disk). It **does not** read `evidence_chunks` or call the RAG retrieval service (`rag_retriever.py`). RAG vector search is reserved strictly for downstream **Hypothesis Agents** during deep investigation.

---

## 2. Where It Fits in the Platform

```text
  Option A: Live FastAPI + LangGraph Workflow        Option B: Standalone Scenario Folder
  ───────────────────────────────────────────        ────────────────────────────────────
  PostgreSQL (incidents + evidence_items)            data/scenarios/scenario_01..03/
         │                                                  │
         ▼                                                  ▼
  InvestigationState (incident + evidences)          Folder (.json, .jsonl, .log, .txt)
         │                                                  │
         └──────────────►  preprocess_context(...)  ◄───────┘
                                  │
                                  ▼
                    [Layer 1] Deterministic Preprocessor
                      - Assigns EVID-001..N source IDs
                      - Extracts timestamps & services
                      - Checks timezone / clock skew
                                  │
                                  ▼
                    [Layer 2] Groq LLM Synthesizer
                      - Summarizes each evidence source
                      - Extracts chronological key_observations
                      - Identifies evidence_gaps & readiness_verdict
                      - Falls back to _minimal_fallback if offline
                                  │
                                  ▼
                    [Layer 3] Python Guardrails & Pydantic
                      - Restores any dropped EVID sources
                      - Repairs invalid observation evidence_id refs
                      - Enforces investigation_constraints
                      - Validates IncidentSummary schema
                                  │
                                  ▼
                        IncidentSummary (JSON)
                                  │
                                  ▼
                    Orchestrator Agent (orchestrate_tasks)
                      - Checks readiness gate
                      - Assigns Hypothesis Agent roles & priorities
                      - Schedules execution waves within constraints
```

---

## 3. The 3-Layer Hybrid Design

The pipeline combines deterministic Python for facts/constraints with LLM reasoning for semantic synthesis so that the Orchestrator receives reliable, hallucination-guarded output.

### Layer 1: Deterministic Preprocessor (`preprocessor.py`)
Responsible for all **factual metadata**—never left to the LLM:
- **Unified Entrypoint (`preprocess_context`)**:
  - Accepts **either** `data_folder` (for CLI/scenario demos via `_collect_sources_from_folder`, supporting `.json`, `.jsonl`, `.log`, `.txt`) **or** in-memory `incident` + `evidences` from LangGraph's `InvestigationState` (via `_collect_sources_from_state`, grouping flat DB rows by `source_name`).
- **Source Identification (`detect_source_metadata`)**: Maps each source to a telemetry category (`incident_metadata`, `audit_logs`, `kubernetes_events`, `chat_logs`, `metrics`, `code_changes`, `external_advisories`, `deployment_logs`, `application_logs`, `system_logs`) and default service.
- **Timeline & Clock Skew (`extract_timestamps_and_services`, `check_clock_skew`)**: Recursively extracts ISO-8601 timestamps and service names, computes `reported_window` (`earliest to latest`), and flags mixed timezone offsets.
- **Stable Source IDs**: Assigns deterministic `EVID-001`, `EVID-002`, … IDs to every source.

### Layer 2: LLM Synthesizer (`synthesizer.py`)
Responsible for **semantic comprehension**:
- **`_compact_raw_for_prompt`**: Prevents context-window overflow by capping large record arrays (default 25 records per source: head 15 + tail 10).
- **`_build_synthesizer_prompt` & `_call_groq_api`**: Sends the incident context, `EVID-xxx` manifest, and compacted telemetry to Groq's chat completions API (`GROQ_API_KEY`, `GROQ_MODEL`) requesting structured JSON.
- **`_minimal_fallback`**: If `GROQ_API_KEY` is not set or the API call fails, returns a deterministic minimal summary preserving all preprocessed `available_evidence` sources and setting `readiness_verdict` (`READY`, `PARTIALLY_READY`, or `BLOCKED`) so workflows and tests still succeed gracefully.

### Layer 3: Python Safety & Guardrails (`validator.py` & `schemas.py`)
Responsible for **strict contract enforcement**:
- **`_sanitize_available_evidence`**: Guarantees every source discovered in Layer 1 appears in `available_evidence` with its exact `evidence_id`, `source_name`, `type`, and `service`.
- **`_sanitize_observations`**: Drops empty observations and repairs any hallucinated `evidence_id` in `key_observations` to a valid `EVID-xxx` ID.
- **`_sanitize_readiness_verdict`**: Normalizes status to `READY | PARTIALLY_READY | BLOCKED` and enforces `can_dispatch_workers = False` whenever status is `BLOCKED`.
- **Constraint Injection**: Injects `InvestigationConstraints` (`max_concurrent_hypotheses = 3`, `token_budget = 10000`) deterministically.
- **Pydantic Validation**: Validates the final payload against `IncidentSummary`.

---

## 4. Output Contract (`IncidentSummary`)

Defined in `backend/app/context_summary/schemas.py`:

| Section | Key Fields | Description |
| :--- | :--- | :--- |
| `incident_context` | `incident_id`, `title`, `severity`, `affected_service`, `reported_window`, `clock_skew_notes` | Deterministic incident identity, window, and timezone consistency notes. |
| `readiness_verdict` | `status`, `can_dispatch_workers`, `quality_warnings` | Gate checked by the Orchestrator (`READY`, `PARTIALLY_READY`, or `BLOCKED`). |
| `evidence_overview` | `total_sources_available`, `services_covered`, `telemetry_types` | High-level coverage counts across services and telemetry categories. |
| `available_evidence` | `evidence_id`, `source_name`, `type`, `service`, `summary` | One concise summary entry per `EVID-xxx` source. |
| `key_observations` | `timestamp`, `observation`, `evidence_id` | Chronological events linked directly to verified `EVID-xxx` IDs. |
| `evidence_gaps` | `list[str]` | Missing logs, metrics, or diffs that would conclusively confirm root cause. |
| `investigation_constraints` | `max_concurrent_hypotheses`, `token_budget` | Scheduling limits enforced by the Orchestrator (`3` concurrent workers, `10000` tokens). |

### Example Output

```json
{
  "incident_context": {
    "incident_id": "e495b936-4f12-477c-82c8-d8985aa2ae2d",
    "title": "Gradual memory exhaustion and service crash caused by unclosed DB connection in batch loop",
    "severity": "SEV2",
    "affected_service": "inventory-sync-service",
    "reported_window": "2026-10-26T08:30:00+05:30 to 2026-10-26T10:30:15+05:30",
    "clock_skew_notes": "All timestamps provided in +05:30 timezone. No evidence of clock skew detected across sources."
  },
  "readiness_verdict": {
    "status": "READY",
    "can_dispatch_workers": true,
    "quality_warnings": []
  },
  "evidence_overview": {
    "total_sources_available": 4,
    "services_covered": ["github", "inventory-sync-service", "kubernetes"],
    "telemetry_types": ["code_changes", "incident_metadata", "kubernetes_events", "metrics"]
  },
  "available_evidence": [
    {
      "evidence_id": "EVID-001",
      "source_name": "incident.json",
      "type": "incident_metadata",
      "service": "inventory-sync-service",
      "summary": "Defines SEV2 memory exhaustion affecting inventory-sync-service."
    }
  ],
  "key_observations": [
    {
      "timestamp": "2026-10-26T08:30:00+05:30",
      "observation": "Commit b1c4021 introduced the ledger batch worker loop without closing database connections.",
      "evidence_id": "EVID-002"
    }
  ],
  "evidence_gaps": [
    "Detailed per-iteration DB connection open/close logs."
  ],
  "investigation_constraints": {
    "max_concurrent_hypotheses": 3,
    "token_budget": 10000
  }
}
```

---

## 5. Module Structure & Public Entrypoints

```text
backend/app/context_summary/
├── __init__.py       # Exports run_context_summary_pipeline, run_context_summary_from_state, IncidentSummary
├── schemas.py        # Pydantic models for IncidentSummary
├── preprocessor.py   # Layer 1: preprocess_context (folder & InvestigationState support)
├── synthesizer.py    # Layer 2: Groq LLM synthesis + _minimal_fallback
├── validator.py      # Layer 3: validate_and_enforce_guardrails
└── pipeline.py       # Pipeline runners + CLI entrypoint
```

### Python Entrypoints
- **`run_context_summary_pipeline(scenario_dir, output_file=None)`** — Runs the 3-layer pipeline on a scenario directory on disk (`data/scenarios/scenario_01`).
- **`run_context_summary_from_state(incident, evidences=None, output_file=None)`** — Runs the 3-layer pipeline directly from LangGraph `InvestigationState` inside node `generate_context_summary` (`backend/app/workflow/nodes.py`).

### LangGraph & REST API Integration
In `backend/app/workflow/graph.py`:
```text
receive_incident → validate_incident → prepare_investigation → mark_ready → generate_context_summary → orchestrate_tasks → END
```
- `POST /api/incidents/{incident_id}/investigate` runs the full workflow and includes `context_summary` and `orchestrator_plan` in the response.
- `GET /api/incidents/{incident_id}/state` surfaces `state_snapshot.context_summary` from the PostgreSQL LangGraph checkpoint.
- `GET /api/incidents/{incident_id}/orchestration` returns both `context_summary` and `orchestrator_plan` (loaded from checkpoint if available, or computed on demand from DB records).

---

## 6. Configuration, Running & Testing

### Environment Variables (`backend/.env`)
```env
GROQ_API_KEY=<your-groq-api-key>
GROQ_MODEL=openai/gpt-oss-120b
```
*(If `GROQ_API_KEY` is omitted, the pipeline automatically falls back to `_minimal_fallback` without failing.)*

### Run via CLI
```bash
cd backend
python3 -m app.context_summary.pipeline ../data/scenarios/scenario_01
```

### Run Context Summary + Orchestrator Together
```bash
cd backend
python3 -m app.orchestrator.pipeline ../data/scenarios/scenario_01
```

### Run Automated Tests
```bash
cd backend
python3 -m pytest tests/test_orchestrator_pipeline.py tests/test_workflow_nodes.py tests/test_invoking.py -v
```
