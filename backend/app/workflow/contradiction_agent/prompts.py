"""Prompt builders for the Contradiction Agent (Node 1 & Node 4)."""

import json
from typing import Any, Dict, List, Optional

from app.workflow.findings_aggregator.node import build_compact_contradiction_payload


TEST_QUESTIONS_SYSTEM_PROMPT = (
    "You are a rigorous Site Reliability Engineer (SRE) acting as an adversarial "
    "reviewer in a root cause analysis pipeline. Your goal is to challenge and test "
    "each proposed hypothesis by generating falsifiable test questions, targeted "
    "retrieval queries, and the core claims that must hold true for each hypothesis. "
    "Return valid JSON only matching the requested schema. Never invent or modify "
    "hypothesis_id values."
)

EVALUATION_SYSTEM_PROMPT = (
    "You are a rigorous Site Reliability Engineer (SRE) performing adversarial "
    "hypothesis evaluation in a root cause investigation pipeline. Evaluate each "
    "candidate hypothesis strictly against its own linked evidence IDs, retrieved "
    "evidence chunks, and ID/timestamp validation results. Do not transfer evidence "
    "between hypotheses. Then assess whether hypotheses are contradictory, overlapping, "
    "or compatible (for example, one hypothesis may be a downstream effect of another "
    "rather than a competing root cause). Penalize hypotheses with contradicted claims, "
    "invalid timestamps, or missing evidence. Return valid JSON only matching the "
    "requested schema. Only cite evidence IDs present in the supplied inputs, and "
    "never invent or modify hypothesis_id values."
)


def _compact_shared_chunks(
    hypotheses: List[Dict[str, Any]],
    retrieved_chunks: Dict[str, List[Dict[str, Any]]],
    *,
    max_chunks_per_hyp: int = 4,
    chunk_max_chars: int = 200,
) -> tuple[Dict[str, List[str]], Dict[str, Dict[str, Any]]]:
    """Deduplicate retrieved RAG chunks globally across hypotheses."""
    hyp_chunk_ids: Dict[str, List[str]] = {}
    shared_chunks: Dict[str, Dict[str, Any]] = {}

    for hyp in hypotheses:
        hid = str(hyp.get("hypothesis_id") or "").strip()
        if not hid:
            continue
        ids: List[str] = []
        if max_chunks_per_hyp > 0:
            for chunk in ((retrieved_chunks or {}).get(hid) or [])[:max_chunks_per_hyp]:
                if not isinstance(chunk, dict):
                    continue
                cid = str(chunk.get("chunk_id") or "").strip()
                if not cid:
                    continue
                if cid not in ids:
                    ids.append(cid)
                if cid not in shared_chunks:
                    content = str(chunk.get("content") or "").strip()
                    if chunk_max_chars > 0 and len(content) > chunk_max_chars:
                        content = content[: max(0, chunk_max_chars - 3)].rstrip() + "..."
                    entry: Dict[str, Any] = {
                        "source_evidence_ids": chunk.get("source_evidence_ids") or [],
                    }
                    if chunk.get("evidence_type"):
                        entry["type"] = chunk.get("evidence_type")
                    if chunk_max_chars > 0 and content:
                        entry["excerpt"] = content
                    shared_chunks[cid] = entry
        hyp_chunk_ids[hid] = ids

    return hyp_chunk_ids, shared_chunks


def build_test_questions_prompt(
    incident_id: str,
    hypotheses: List[Dict[str, Any]],
    incident_window: Optional[Dict[str, Any]] = None,
    *,
    max_supporting: int = 3,
    max_contradicting: int = 2,
    excerpt_max_chars: int = 220,
    include_reasoning: bool = True,
    max_claim_words: int = 80,
) -> str:
    """Build the Node 1 prompt using a compact deduplicated hypotheses/evidence map."""
    expected_ids = [
        str(h.get("hypothesis_id")).strip()
        for h in hypotheses
        if isinstance(h, dict) and str(h.get("hypothesis_id") or "").strip()
    ]
    window_text = (
        json.dumps(incident_window, separators=(",", ":"), default=str)
        if incident_window
        else "Not provided"
    )
    compact_payload = build_compact_contradiction_payload(
        hypotheses,
        max_supporting=max_supporting,
        max_contradicting=max_contradicting,
        max_claim_words=max_claim_words,
        excerpt_max_chars=excerpt_max_chars,
        include_reasoning=include_reasoning,
    )

    return f"""
INCIDENT ID: {incident_id}
INCIDENT WINDOW: {window_text}
EXPECTED HYPOTHESIS IDs: {json.dumps(expected_ids)}

COMPACT HYPOTHESES AND SHARED EVIDENCE:
{json.dumps(compact_payload, separators=(",", ":"), default=str)}

TASK:
For EVERY hypothesis listed above (using ONLY its own linked `evidence_ids`), produce a targeted falsification test plan:
1. Generate 1 to 2 specific, falsifiable `test_questions` that would confirm or disprove the hypothesis.
2. Generate concise semantic `search_queries` (2 to 3 recommended) optimized for searching logs, metrics, deployments, Jira, and Slack.
3. Extract `required_claims`: the key factual claims that MUST hold true (at least 1 claim per hypothesis).

STRICT REQUIREMENTS:
- Include EVERY hypothesis_id from EXPECTED HYPOTHESIS IDs exactly once.
- Do NOT add, drop, rename, or duplicate any hypothesis_id.
- Each hypothesis must have 1 or 2 non-empty `test_questions`.
- Each hypothesis must have at least 1 non-empty `search_queries` entry.
- Each hypothesis must have at least 1 non-empty `required_claims` entry.
- Base all questions and claims strictly on the supplied hypotheses and linked evidence.

OUTPUT FORMAT (return valid JSON only, no markdown or extra text):
{{
  "hypotheses": [
    {{
      "hypothesis_id": "H1",
      "test_questions": ["Question 1", "Question 2"],
      "search_queries": ["Query 1", "Query 2"],
      "required_claims": ["Claim 1"]
    }}
  ]
}}
""".strip()


def build_evaluation_prompt(
    incident_id: str,
    hypotheses: List[Dict[str, Any]],
    test_questions: List[Dict[str, Any]],
    retrieved_chunks: Dict[str, List[Dict[str, Any]]],
    validation_results: Dict[str, Dict[str, Any]],
    incident_window: Optional[Dict[str, Any]] = None,
    *,
    max_supporting: int = 3,
    max_contradicting: int = 2,
    excerpt_max_chars: int = 220,
    include_reasoning: bool = True,
    max_claim_words: int = 80,
    max_chunks_per_hyp: int = 4,
    chunk_max_chars: int = 200,
) -> str:
    """Build the Node 4 prompt with shared deduplicated evidence and chunk maps."""
    expected_ids = [
        str(h.get("hypothesis_id")).strip()
        for h in hypotheses
        if isinstance(h, dict) and str(h.get("hypothesis_id") or "").strip()
    ]
    plans_by_id = {
        str(p.get("hypothesis_id") or "").strip(): p
        for p in (test_questions or [])
        if isinstance(p, dict) and str(p.get("hypothesis_id") or "").strip()
    }

    compact_payload = build_compact_contradiction_payload(
        hypotheses,
        max_supporting=max_supporting,
        max_contradicting=max_contradicting,
        max_claim_words=max_claim_words,
        excerpt_max_chars=excerpt_max_chars,
        include_reasoning=include_reasoning,
    )
    hyp_chunk_ids, shared_chunks = _compact_shared_chunks(
        hypotheses,
        retrieved_chunks,
        max_chunks_per_hyp=max_chunks_per_hyp,
        chunk_max_chars=chunk_max_chars,
    )

    for hyp_entry in compact_payload["hypotheses"]:
        hid = hyp_entry["id"]
        plan = plans_by_id.get(hid, {})
        val = (validation_results or {}).get(hid, {})
        hyp_entry["test_questions"] = plan.get("test_questions") or []
        hyp_entry["required_claims"] = plan.get("required_claims") or []
        hyp_entry["validation_result"] = {
            "id_valid": val.get("id_valid"),
            "missing_ids": val.get("missing_ids") or [],
            "timestamp_valid": val.get("timestamp_valid"),
            "timeline_issues": val.get("timeline_issues") or [],
        }
        hyp_entry["chunk_ids"] = hyp_chunk_ids.get(hid, [])

    compact_payload["chunks"] = shared_chunks

    window_text = (
        json.dumps(incident_window, separators=(",", ":"), default=str)
        if incident_window
        else "Not provided"
    )

    return f"""
INCIDENT ID: {incident_id}
INCIDENT WINDOW: {window_text}
EXPECTED HYPOTHESIS IDs: {json.dumps(expected_ids)}

EVALUATION INPUTS:
{json.dumps(compact_payload, separators=(",", ":"), default=str)}

TASK:
1. Evaluate EVERY hypothesis strictly against its own linked `evidence_ids`, `chunk_ids`, `required_claims`, and `validation_result`. Do NOT silently transfer evidence between hypotheses.
2. Identify whether hypotheses are contradictory, overlapping, or compatible — a hypothesis (e.g., H2) may be a downstream effect of another (e.g., H1 or H3), so do NOT assume all hypotheses are competing root causes. Note any relationship in `summary`.

For each hypothesis, produce:
1. `hypothesis_id`: exact ID from EXPECTED HYPOTHESIS IDs.
2. `verdict`: strictly one of "SUPPORTED", "WEAKENED", "CONTRADICTED", or "INCONCLUSIVE".
3. `claims_verified`: list of required claims or causal facts supported by evidence.
4. `claims_contradicted`: list of required claims disproved or undermined by evidence.
5. `contradictions_found`: list of specific contradictions or timeline/ID conflicts observed.
6. `supporting_evidence_ids`: list of original evidence IDs (from `source_evidence_ids` or linked `evidence_ids`) that support the hypothesis.
7. `contradicting_evidence_ids`: list of original evidence IDs (from `source_evidence_ids` or linked `evidence_ids`) that contradict or weaken the hypothesis.
8. `strength_score`: float between 0.0 and 1.0 indicating explanatory & evidential support.
9. `contradiction_score`: float between 0.0 and 1.0 (0.0 = no contradictions, 1.0 = strongly contradicted).
10. `summary`: clear 3-5 sentence evaluation rationale explaining what was verified, what counter-evidence or gaps were found, timeline validity, and whether it overlaps, contradicts, or is a downstream effect of another hypothesis.

STRICT REQUIREMENTS:
- Include EVERY hypothesis_id from EXPECTED HYPOTHESIS IDs exactly once.
- Do NOT invent, drop, rename, or duplicate any hypothesis_id.
- Only cite evidence IDs that actually appear in the supplied inputs (`source_evidence_ids` or `evidence_ids`). Never invent evidence IDs.
- Keep `strength_score` and `contradiction_score` strictly between 0.0 and 1.0.

OUTPUT FORMAT (return valid JSON only, no markdown or extra text):
{{
  "evaluations": [
    {{
      "hypothesis_id": "H1",
      "verdict": "SUPPORTED",
      "claims_verified": ["Claim 1"],
      "claims_contradicted": [],
      "contradictions_found": [],
      "supporting_evidence_ids": ["ev-1"],
      "contradicting_evidence_ids": [],
      "strength_score": 0.85,
      "contradiction_score": 0.1,
      "summary": "Evidence confirms the hypothesis with valid timestamps."
    }}
  ]
}}
""".strip()