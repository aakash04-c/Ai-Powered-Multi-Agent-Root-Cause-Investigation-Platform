"""Layer 2: Context Summary Synthesizer.

Calls Groq LLM to synthesize evidence summaries, chronological observations,
evidence gaps, and readiness verdict, with a minimal fallback when offline.
"""

import json
import os
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv

for _env_path in (
    Path(__file__).resolve().parents[2] / ".env",
    Path(__file__).resolve().parents[4] / ".env",
    None,
):
    load_dotenv(_env_path, override=True)


def _compact_raw_for_prompt(
    raw_files_data: Dict[str, Any],
    max_records_per_source: int = 25,
) -> Dict[str, Any]:
    """Caps large telemetry lists so LLM prompts stay within context limits."""
    compacted: Dict[str, Any] = {}
    for source_name, content in raw_files_data.items():
        if isinstance(content, list) and len(content) > max_records_per_source:
            compacted[source_name] = {
                "_truncated": True,
                "total_records": len(content),
                "sample_head": content[:15],
                "sample_tail": content[-10:],
            }
        else:
            compacted[source_name] = content
    return compacted


def _build_synthesizer_prompt(preprocessed: Dict[str, Any]) -> str:
    """Builds the structured SRE prompt for Groq LLM synthesis."""
    evidence_manifest = [
        {
            "evidence_id": ev["evidence_id"],
            "source_name": ev["source_name"],
            "type": ev["type"],
            "service": ev["service"],
        }
        for ev in preprocessed["evidence_inventory"]
    ]
    compacted_raw = _compact_raw_for_prompt(preprocessed["raw_files_data"])

    return f"""You are a Principal SRE and Root Cause Investigation Specialist.
Generate a structured Incident Context Summary for an Orchestration Agent.

INCIDENT CONTEXT:
- Incident ID: {preprocessed['incident_id']}
- Title: {preprocessed['title']}
- Severity: {preprocessed['severity']}
- Affected Service: {preprocessed['affected_service']}
- Reported Window: {preprocessed['reported_window']}
- Timezone/Clock Skew: {preprocessed['clock_skew_notes']}

AVAILABLE EVIDENCE INVENTORY:
{json.dumps(evidence_manifest, indent=2)}

RAW TELEMETRY DATA:
{json.dumps(compacted_raw, indent=2)}

INSTRUCTIONS:
1. Provide a concise, highly informative summary for each item in `available_evidence` using its assigned `evidence_id`.
2. Extract 3-8 chronological `key_observations` directly linking each observation to its corresponding `evidence_id`.
3. Identify 2-4 critical `evidence_gaps` (what information/logs/diffs are missing that would conclusively prove the failure path?).
4. Formulate a `readiness_verdict` with status ('READY', 'PARTIALLY_READY', or 'BLOCKED'), `can_dispatch_workers` (boolean), and `quality_warnings`.

Respond ONLY with valid JSON matching this schema:
{{
  "readiness_verdict": {{
    "status": "READY",
    "can_dispatch_workers": true,
    "quality_warnings": ["..."]
  }},
  "available_evidence": [
    {{
      "evidence_id": "EVID-001",
      "source_name": "...",
      "type": "...",
      "service": "...",
      "summary": "..."
    }}
  ],
  "key_observations": [
    {{
      "timestamp": "ISO-8601 timestamp",
      "observation": "...",
      "evidence_id": "EVID-..."
    }}
  ],
  "evidence_gaps": [
    "..."
  ]
}}
"""


def _call_groq_api(prompt: str, api_key: str) -> Optional[Dict[str, Any]]:
    """Calls Groq chat completions API and returns parsed JSON or None on failure."""
    groq_model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
    print(f"[*] Calling Groq API (model: {groq_model})...")
    try:
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": groq_model,
            "messages": [
                {"role": "system", "content": "You are an expert SRE and RCA system assistant. You output only valid JSON."},
                {"role": "user", "content": prompt},
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.1,
        }
        resp = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers=headers,
            json=payload,
            timeout=60.0,
        )
        if resp.status_code == 200:
            print("[+] Groq API call successful!")
            return json.loads(resp.json()["choices"][0]["message"]["content"])
        print(f"[!] Groq API Error ({resp.status_code}): {resp.text}")
    except Exception as exc:
        print(f"[!] Exception calling Groq API: {exc}")
    return None


def _minimal_fallback(preprocessed: Dict[str, Any]) -> Dict[str, Any]:
    """Minimal fallback when GROQ_API_KEY is missing or the LLM call fails."""
    inventory = preprocessed.get("evidence_inventory", [])
    has_supporting = preprocessed.get("has_supporting_telemetry", len(inventory) > 1)
    status = "BLOCKED" if not inventory else ("READY" if has_supporting else "PARTIALLY_READY")
    return {
        "readiness_verdict": {
            "status": status,
            "can_dispatch_workers": bool(inventory),
            "quality_warnings": ["LLM synthesis unavailable; using minimal preprocessed fallback."],
        },
        "available_evidence": [
            {
                "evidence_id": ev["evidence_id"],
                "source_name": ev["source_name"],
                "type": ev["type"],
                "service": ev["service"],
                "summary": f"Telemetry source '{ev['source_name']}' ({ev['type']}) for '{ev['service']}'.",
            }
            for ev in inventory
        ],
        "key_observations": [],
        "evidence_gaps": ["LLM synthesis did not run; detailed semantic gaps unavailable."],
    }


def generate_with_llm(preprocessed: Dict[str, Any]) -> Dict[str, Any]:
    """Layer 2 coordinator: calls Groq LLM when configured, else uses minimal fallback."""
    groq_api_key = os.getenv("GROQ_API_KEY", "").strip().strip('"').strip("'")
    if groq_api_key:
        prompt = _build_synthesizer_prompt(preprocessed)
        llm_result = _call_groq_api(prompt, groq_api_key)
        if llm_result is not None:
            return llm_result
    else:
        print("[!] No GROQ_API_KEY found in environment or .env file. Using minimal fallback.")

    return _minimal_fallback(preprocessed)
