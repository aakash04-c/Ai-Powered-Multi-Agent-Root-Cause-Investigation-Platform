"""Layer 2: Context Summary Synthesizer.

Calls Groq LLM to synthesize evidence summaries, chronological observations,
evidence gaps, and readiness verdict, with a minimal fallback when offline.
"""

import json
import os
import re
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv

from app.services.groq_client import (
    format_rate_limit_notice,
    is_rate_limit_error,
    reload_env_if_changed,
)

_resolved_parents = Path(__file__).resolve().parents
for _env_path in (
    *(_resolved_parents[i] / ".env" for i in (2, 3, 4) if i < len(_resolved_parents)),
    None,
):
    load_dotenv(_env_path, override=True)


def _truncate_value(val: Any, max_str_chars: int = 240) -> Any:
    if isinstance(val, str):
        return val[:max_str_chars] + "..." if len(val) > max_str_chars else val
    if isinstance(val, dict):
        return {k: _truncate_value(v, max_str_chars) for k, v in val.items()}
    if isinstance(val, list):
        return [_truncate_value(v, max_str_chars) for v in val]
    return val


_LEVEL_KEYS = ("level", "severity", "log_level", "loglevel", "lvl")
_TEXT_KEYS = ("message", "msg", "text", "error", "body", "description", "summary", "excerpt", "content")
_ERROR_LEVELS = {"ERROR", "ERR", "FATAL", "CRITICAL", "CRIT", "SEVERE", "ALERT", "EMERGENCY", "PANIC"}
_WARN_LEVELS = {"WARN", "WARNING"}
_QUIET_LEVELS = {"INFO", "DEBUG", "TRACE", "NOTICE"}
_ERROR_WORDS = re.compile(
    r"\b(error|fatal|critical|exception|traceback|fail(?:ed|ure|ing)?|timeout|timed out|"
    r"refused|panic|crash\w*|backoff|oomkilled|out of memory|unavailable|denied)\b|\b50[0-4]\b",
    re.IGNORECASE,
)
_MAX_FLAGGED_KINDS = 10  # error/warning kinds always kept per source, even in the smallest tier
_NUMBERS = re.compile(r"0x[0-9a-f]+|\b[0-9a-f]{8,}\b|\d+", re.IGNORECASE)


def _record_text(record: Any) -> str:
    if isinstance(record, dict):
        for key in _TEXT_KEYS:
            value = record.get(key)
            if isinstance(value, str) and value.strip():
                return value
        return json.dumps(record, default=str, sort_keys=True)
    return str(record)


def _record_severity(record: Any) -> int:
    """0 = error-like, 1 = warning, 2 = normal. An explicit INFO/DEBUG level is trusted."""
    if isinstance(record, dict):
        for key in _LEVEL_KEYS:
            level = record.get(key)
            if isinstance(level, str) and level.strip():
                level = level.strip().upper()
                if level in _ERROR_LEVELS:
                    return 0
                if level in _WARN_LEVELS:
                    return 1
                if level in _QUIET_LEVELS:
                    return 2
                break
    return 0 if _ERROR_WORDS.search(_record_text(record)) else 2


def _pattern_key(record: Any) -> str:
    """Same message with different numbers or ids gets the same key."""
    return re.sub(r"\s+", " ", _NUMBERS.sub("<n>", _record_text(record).lower())).strip()


def _select_records(records: List[Any], slots: int, max_str_chars: int) -> Dict[str, Any]:
    """Pick up to `slots` records: first/last, then errors, then warnings, then fill inward.

    Repeats of the same message are counted (not listed), and the result stays in original order.
    """
    total = len(records)
    severity = [_record_severity(r) for r in records]
    keys = [_pattern_key(r) for r in records]
    occurrences = Counter(keys)

    first_flagged: Dict[str, int] = {}
    for i, (sev, key) in enumerate(zip(severity, keys)):
        if sev < 2 and key not in first_flagged:
            first_flagged[key] = i

    reserve = 4 if slots >= 12 else (2 if slots >= 4 else 0)
    # When the prompt budget forces small tiers, every distinct error/warning kind must still fit.
    slots = max(slots, reserve + min(len(first_flagged), _MAX_FLAGGED_KINDS))
    chosen = set(range(reserve - reserve // 2)) | set(range(total - reserve // 2, total))
    shown_keys = {keys[i] for i in chosen}
    for wanted in (0, 1):
        for i in sorted(first_flagged.values()):
            if severity[i] == wanted and len(chosen) < slots and keys[i] not in shown_keys:
                chosen.add(i)
                shown_keys.add(keys[i])
    low, high = 0, total - 1
    while len(chosen) < slots and low <= high:
        for idx in (low, high):
            if len(chosen) < slots and idx not in chosen and keys[idx] not in shown_keys:
                chosen.add(idx)
                shown_keys.add(keys[idx])
        low, high = low + 1, high - 1

    selected = []
    for i in sorted(chosen):
        record = records[i]
        if occurrences[keys[i]] > 1 and isinstance(record, dict):
            record = {**record, "_occurrences_in_source": occurrences[keys[i]]}
        selected.append(_truncate_value(record, max_str_chars))
    represented = sum(1 for key in keys if key in shown_keys)
    return {
        "_truncated": True,
        "total_records": total,
        "records_shown": len(chosen),
        "records_not_represented": total - represented,
        "how_selected": "errors first, then warnings, plus first and last records; repeats are counted",
        "records": selected,
    }


def _compact_raw_for_prompt(
    raw_files_data: Dict[str, Any],
    max_total_chars: int = 14000,
) -> Dict[str, Any]:
    """Progressively compact telemetry lists so Context Summary stays under Groq 8000 TPM.

    Long lists are not cut by position. Errors and warnings are kept first (one example per
    distinct message, with a repeat count), then the first and last records.
    """
    tiers = [
        (8, 5, 240),
        (4, 3, 180),
        (2, 2, 120),
    ]
    compacted: Dict[str, Any] = {}
    for head_n, tail_n, max_str in tiers:
        compacted = {}
        limit = head_n + tail_n
        for source_name, content in raw_files_data.items():
            if isinstance(content, list) and len(content) > limit:
                compacted[source_name] = _select_records(content, limit, max_str)
            else:
                compacted[source_name] = _truncate_value(content, max_str)
        if len(json.dumps(compacted, separators=(",", ":"), default=str)) <= max_total_chars:
            return compacted
    return compacted


def _coverage_warnings(raw_files_data: Dict[str, Any]) -> List[str]:
    """Plain-Python warnings for sources whose records could not be shown to the summary."""
    warnings: List[str] = []
    for source_name, content in _compact_raw_for_prompt(raw_files_data).items():
        if isinstance(content, dict) and content.get("_truncated"):
            missing = int(content.get("records_not_represented", 0))
            if missing > 0:
                warnings.append(
                    f"Context Summary reviewed only part of '{source_name}': {missing} of "
                    f"{content.get('total_records')} records have no similar record shown "
                    "(errors and warnings were shown first)."
                )
    return warnings


def _add_warnings(result: Dict[str, Any], warnings: List[str]) -> Dict[str, Any]:
    """Appends coverage warnings to readiness_verdict.quality_warnings without duplicates."""
    if not warnings:
        return result
    verdict = result.get("readiness_verdict")
    if not isinstance(verdict, dict):
        verdict = {}
        result["readiness_verdict"] = verdict
    existing = verdict.get("quality_warnings")
    existing = list(existing) if isinstance(existing, list) else []
    verdict["quality_warnings"] = existing + [w for w in warnings if w not in existing]
    return result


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
{json.dumps(evidence_manifest, separators=(",", ":"))}

RAW TELEMETRY DATA:
{json.dumps(compacted_raw, separators=(",", ":"), default=str)}

INSTRUCTIONS:
1. Provide a concise, highly informative summary for each item in `available_evidence` using its assigned `evidence_id`.
2. Extract 3-8 chronological `key_observations` directly linking each observation to its corresponding `evidence_id`.
3. Identify 1-4 `evidence_gaps` (deep forensic artifacts that are missing, e.g., packet captures or raw config diffs, if any).
4. Formulate a `readiness_verdict`:
   - `status = "READY"` and `can_dispatch_workers = true`: Sufficient telemetry exists across the available logs/metrics/tickets/chats to investigate the incident (missing nice-to-have forensic artifacts like PCAPs do NOT block `READY`).
   - `status = "PARTIALLY_READY"` and `can_dispatch_workers = true`: Usable clues exist to dispatch workers, but a major primary telemetry source or critical incident timeframe is missing.
   - `status = "BLOCKED"` and `can_dispatch_workers = false`: Telemetry is empty or unusable to investigate.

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


def _call_groq_api(prompt: str, api_key: str) -> tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Calls Groq chat completions API and returns `(parsed_json, error_message)`."""
    groq_model = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
    print(f"[*] Calling Groq API (model: {groq_model})...")
    try:
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        payload: Dict[str, Any] = {
            "model": groq_model,
            "messages": [
                {"role": "system", "content": "You are an expert SRE and RCA system assistant. You output only valid JSON."},
                {"role": "user", "content": prompt},
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.1,
            "max_completion_tokens": 8192,
        }
        if "gpt-oss" in groq_model.lower():
            payload["reasoning_effort"] = "low"
        resp = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers=headers,
            json=payload,
            timeout=60.0,
        )
        if resp.status_code == 200:
            print("[+] Groq API call successful!")
            return json.loads(resp.json()["choices"][0]["message"]["content"]), None
        err_msg = f"Groq API returned {resp.status_code}: {resp.text}"
        print(f"[!] {err_msg}")
        return None, err_msg
    except Exception as exc:
        err_msg = f"Exception calling Groq API: {exc}"
        print(f"[!] {err_msg}")
        return None, err_msg


def _minimal_fallback(
    preprocessed: Dict[str, Any],
    api_error: Optional[str] = None,
) -> Dict[str, Any]:
    """Minimal fallback when GROQ_API_KEY is missing or the LLM call fails."""
    inventory = preprocessed.get("evidence_inventory", [])
    has_supporting = preprocessed.get("has_supporting_telemetry", len(inventory) > 1)
    status = "BLOCKED" if not inventory else ("READY" if has_supporting else "PARTIALLY_READY")
    warnings = ["LLM synthesis unavailable; using minimal preprocessed fallback."]
    if api_error:
        if is_rate_limit_error(api_error):
            warnings.insert(0, format_rate_limit_notice("Context Summary", api_error))
        else:
            warnings.append(f"Context Summary LLM error: {api_error[:220]}")
    return {
        "readiness_verdict": {
            "status": status,
            "can_dispatch_workers": bool(inventory),
            "quality_warnings": warnings,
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
    reload_env_if_changed()
    groq_api_key = os.getenv("GROQ_API_KEY", "").strip().strip('"').strip("'")
    coverage_warnings = _coverage_warnings(preprocessed.get("raw_files_data") or {})
    api_error: Optional[str] = None
    if groq_api_key:
        prompt = _build_synthesizer_prompt(preprocessed)
        llm_result, api_error = _call_groq_api(prompt, groq_api_key)
        if llm_result is not None:
            return _add_warnings(llm_result, coverage_warnings)
    else:
        print("[!] No GROQ_API_KEY found in environment or .env file. Using minimal fallback.")

    return _add_warnings(_minimal_fallback(preprocessed, api_error=api_error), coverage_warnings)
