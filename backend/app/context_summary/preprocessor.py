"""Layer 1: Deterministic Context Summary Preprocessor.

Normalizes either a scenario directory on disk or in-memory InvestigationState
(`incident` + `evidences`) into a uniform preprocessed dictionary. Does NOT read
RAG or `evidence_chunks`.
"""

import json
import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

# ISO-8601 regex (supports 'T' or space separator).
ISO_TIMESTAMP_RE = re.compile(
    r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?"
)

_TIMESTAMP_KEYS = {"event_time", "started_at", "timestamp", "merged_at", "occurred_at"}
_SERVICE_KEYS = {"system", "affected_service", "service", "service_name"}
_SUPPORTED_FILE_EXTS = {".json", ".jsonl", ".log", ".txt"}

# Table mapping (filename keywords, evidence_type hints) -> (telemetry_type, default_service).
_SOURCE_RULES: List[Tuple[Tuple[str, ...], Tuple[str, ...], str, str]] = [
    (("jira",), ("ticket", "jira"), "audit_logs", "jira"),
    (("k8s", "kubernetes", "oom"), ("kubernetes_event", "kubernetes_events"), "kubernetes_events", "kubernetes"),
    (("slack", "chat"), ("slack_message", "slack", "chat_logs"), "chat_logs", "slack"),
    (("prometheus", "datadog", "metric"), ("metric", "metrics"), "metrics", "metrics-system"),
    (("pr", "github"), ("pull_request", "code_change", "code_changes", "github_pr"), "code_changes", "github"),
    (("advisory", "third_party"), ("advisory", "external_advisory"), "external_advisories", "external-dependency"),
    (("deploy",), ("deployment", "deployment_log"), "deployment_logs", "deployment-system"),
]


def detect_source_metadata(
    filename: str,
    content: Any,
    evidence_type_hint: Optional[str] = None,
) -> Tuple[str, str]:
    """Deterministically identifies telemetry type and primary service from filename/hint."""
    fname = (filename or "").lower()
    hint = (evidence_type_hint or "").lower()

    if "incident" in fname or hint == "incident_metadata":
        service = content.get("affected_service", "unknown") if isinstance(content, dict) else "unknown"
        return "incident_metadata", service

    for name_keywords, hint_values, tel_type, default_service in _SOURCE_RULES:
        if any(kw in fname for kw in name_keywords) or hint in hint_values:
            return tel_type, default_service

    if fname.endswith(".log") or "log" in fname or hint in ("application_log", "log", "logs"):
        return "application_logs", "application"

    return "system_logs", "infrastructure"


def extract_timestamps_and_services(content: Any) -> Tuple[List[str], List[str]]:
    """Recursively extracts ISO timestamps and service names from nested JSON records."""
    timestamps: List[str] = []
    services: List[str] = []

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if isinstance(value, str):
                    if key in _TIMESTAMP_KEYS or ISO_TIMESTAMP_RE.search(value):
                        match = ISO_TIMESTAMP_RE.search(value)
                        if match:
                            timestamps.append(match.group(0).replace(" ", "T"))
                    if key in _SERVICE_KEYS and value.strip():
                        services.append(value.strip())
                elif isinstance(value, (dict, list)):
                    walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(content)
    return timestamps, services


def check_clock_skew(timestamps: List[str]) -> str:
    """Checks whether all extracted timestamps share a consistent timezone offset."""
    if not timestamps:
        return "No timestamps available to assess clock skew."

    timezones = set()
    for ts in timestamps:
        if ts.endswith("Z"):
            timezones.add("UTC")
        elif "+" in ts[10:] or (len(ts) > 19 and "-" in ts[19:]):
            timezones.add(ts[-6:])
        else:
            timezones.add("Local/Unspecified")

    if len(timezones) == 1:
        tz = next(iter(timezones))
        return f"All timestamps provided in {tz} timezone. No evidence of clock skew detected across sources."
    return (
        f"Multiple timezone formats detected: {', '.join(sorted(timezones))}. "
        "Timestamps should be normalized to UTC."
    )


def _load_telemetry_file(file_path: Path) -> Any:
    """Loads a .json, .jsonl, .log, or .txt file into structured Python objects."""
    suffix = file_path.suffix.lower()
    raw_text = file_path.read_text(encoding="utf-8")

    if suffix == ".json":
        try:
            return json.loads(raw_text)
        except Exception as exc:
            return {"error": f"Failed to parse JSON: {exc}"}

    if suffix == ".jsonl":
        records = []
        for line in raw_text.splitlines():
            stripped = line.strip()
            if not stripped:
                continue
            try:
                records.append(json.loads(stripped))
            except Exception:
                records.append({"message": stripped})
        return records

    return [{"message": line.strip()} for line in raw_text.splitlines() if line.strip()]


def _collect_sources_from_folder(
    data_folder: Path,
) -> Tuple[Dict[str, Any], List[Tuple[str, Any, Optional[str], Optional[str]]]]:
    """Reads supported telemetry files from a scenario directory into source entries."""
    if not data_folder.exists() or not data_folder.is_dir():
        raise FileNotFoundError(f"Scenario directory not found: {data_folder}")

    files = sorted(
        p for p in data_folder.iterdir()
        if p.is_file() and p.suffix.lower() in _SUPPORTED_FILE_EXTS
    )
    if not files:
        raise ValueError(f"No supported telemetry files found in {data_folder}")

    source_entries: List[Tuple[str, Any, Optional[str], Optional[str]]] = []
    incident_content: Dict[str, Any] = {}

    for file_path in files:
        content = _load_telemetry_file(file_path)
        if file_path.name == "incident.json" and isinstance(content, dict):
            incident_content = content
        source_entries.append((file_path.name, content, None, None))

    return incident_content, source_entries


def _normalize_state_record(item: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[str]]:
    """Normalizes a single in-memory evidence item dict and extracts its service if present."""
    rec: Dict[str, Any] = {}
    payload = item.get("payload")
    if isinstance(payload, dict) and payload:
        rec.update(payload)

    if item.get("event_time") and "event_time" not in rec and "timestamp" not in rec:
        rec["event_time"] = item["event_time"]
    if item.get("excerpt") and "message" not in rec and "excerpt" not in rec:
        rec["message"] = item["excerpt"]
    if item.get("source_record_id") and "source_record_id" not in rec:
        rec["source_record_id"] = item["source_record_id"]
    if item.get("evidence_id"):
        rec["raw_evidence_id"] = str(item["evidence_id"])
    if not rec and item.get("content"):
        rec["message"] = item["content"]

    svc = rec.get("service") or rec.get("service_name") or rec.get("affected_service")
    detected_svc = svc.strip() if isinstance(svc, str) and svc.strip() else None
    return rec, detected_svc


def _collect_sources_from_state(
    incident: Dict[str, Any],
    evidences: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[Dict[str, Any], List[Tuple[str, Any, Optional[str], Optional[str]]]]:
    """Groups in-memory InvestigationState incident + evidences into uniform source entries."""
    affected_service = incident.get("affected_service") or "unknown"
    source_entries: List[Tuple[str, Any, Optional[str], Optional[str]]] = [
        ("incident.json", incident, "incident_metadata", affected_service)
    ]

    grouped_sources: Dict[str, List[Dict[str, Any]]] = {}
    for ev in evidences or []:
        if not isinstance(ev, dict):
            continue
        source_name = (
            ev.get("source_name")
            or ev.get("source")
            or ev.get("evidence_type")
            or "unknown_source"
        )
        grouped_sources.setdefault(str(source_name), []).append(ev)

    for source_name, items in grouped_sources.items():
        hint = items[0].get("evidence_type")
        records: List[Dict[str, Any]] = []
        service_override: Optional[str] = None

        for item in items:
            rec, detected_svc = _normalize_state_record(item)
            if detected_svc:
                service_override = detected_svc
            records.append(rec)

        source_entries.append((source_name, records, hint, service_override))

    return incident, source_entries


def _resolve_reported_window(valid_timestamps: List[str], incident_content: Dict[str, Any]) -> str:
    """Computes the incident time window from sorted timestamps or incident start time."""
    if valid_timestamps:
        return f"{valid_timestamps[0]} to {valid_timestamps[-1]}"
    if incident_content.get("started_at"):
        return f"{incident_content['started_at']} to ongoing"
    return "Unknown"


def preprocess_context(
    data_folder: Optional[Union[str, Path]] = None,
    incident: Optional[Dict[str, Any]] = None,
    evidences: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Unified Layer 1 preprocessor accepting either a scenario folder or InvestigationState."""
    if data_folder is None and incident is None:
        raise ValueError("Provide either 'data_folder' or 'incident' to preprocess_context.")

    if data_folder is not None:
        incident_content, source_entries = _collect_sources_from_folder(Path(data_folder))
    else:
        incident_content, source_entries = _collect_sources_from_state(
            incident=incident or {},
            evidences=evidences,
        )

    raw_files_data: Dict[str, Any] = {}
    evidence_inventory: List[Dict[str, Any]] = []
    all_timestamps: List[str] = []
    all_services = set()
    telemetry_types = set()

    base_service = incident_content.get("affected_service")
    if isinstance(base_service, str) and base_service.strip() and base_service != "unknown":
        all_services.add(base_service.strip())

    for idx, (source_name, content, hint, service_override) in enumerate(source_entries, start=1):
        evidence_id = f"EVID-{idx:03d}"
        tel_type, detected_service = detect_source_metadata(
            source_name, content, evidence_type_hint=hint
        )
        service = service_override or detected_service

        telemetry_types.add(tel_type)
        if service and service != "unknown":
            all_services.add(service)

        ts_list, svc_list = extract_timestamps_and_services(content)
        all_timestamps.extend(ts_list)
        all_services.update(svc_list)

        raw_files_data[source_name] = content
        evidence_inventory.append({
            "evidence_id": evidence_id,
            "source_name": source_name,
            "type": tel_type,
            "service": service,
            "raw_content": content,
        })

    valid_ts = sorted(all_timestamps)
    affected_service = (
        incident_content.get("affected_service")
        or (sorted(all_services)[0] if all_services else "unknown")
    )

    return {
        "incident_id": str(incident_content.get("incident_id") or uuid.uuid4()),
        "title": incident_content.get("title") or "Service incident",
        "severity": incident_content.get("severity") or ("SEV1" if data_folder is not None else "UNKNOWN"),
        "affected_service": affected_service,
        "reported_window": _resolve_reported_window(valid_ts, incident_content),
        "clock_skew_notes": check_clock_skew(valid_ts),
        "total_sources": len(evidence_inventory),
        "services_covered": sorted(all_services),
        "telemetry_types": sorted(telemetry_types),
        "evidence_inventory": evidence_inventory,
        "raw_files_data": raw_files_data,
        "has_supporting_telemetry": any(name != "incident.json" for name, *_ in source_entries),
    }
