"""Interactive script to choose an incident and evidences from PostgreSQL and run Context Summary."""

import json
import sys
from pathlib import Path
from typing import List

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.context_summary import run_context_summary_from_state
from app.db import repositories
from app.db.database import SessionLocal


def _parse_selection(raw: str, max_idx: int) -> List[int]:
    """Parses inputs like '1,3,5', '1-4', or 'all' into 0-based indices."""
    cleaned = raw.strip().lower()
    if cleaned in ("all", "*"):
        return list(range(max_idx))

    indices: List[int] = []
    for part in cleaned.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            start_s, end_s = token.split("-", 1)
            start, end = int(start_s.strip()), int(end_s.strip())
            for num in range(start, end + 1):
                if 1 <= num <= max_idx and (num - 1) not in indices:
                    indices.append(num - 1)
        else:
            num = int(token)
            if 1 <= num <= max_idx and (num - 1) not in indices:
                indices.append(num - 1)
    return indices


def main() -> None:
    with SessionLocal() as db:
        incidents = repositories.list_incidents(db, limit=50)
        if not incidents:
            print("No incidents found in the database.")
            return

        print("\n=== Available Incidents in PostgreSQL ===")
        for idx, inc in enumerate(incidents, start=1):
            print(f"[{idx}] {inc.severity} | {inc.affected_service} | {inc.title}")
            print(f"    ID: {inc.incident_id}")

        choice = input(f"\nSelect incident number (1-{len(incidents)}): ").strip()
        inc_idx = int(choice) - 1
        if not (0 <= inc_idx < len(incidents)):
            print("Invalid incident selection.")
            return

        chosen_incident = incidents[inc_idx]
        evs = repositories.list_evidence_for_incident(db, chosen_incident.incident_id, limit=200)
        if not evs:
            print("No evidence items found for this incident.")

        print(f"\n=== Evidence Items for '{chosen_incident.title}' ({len(evs)} total) ===")
        for idx, ev in enumerate(evs, start=1):
            ts = ev.event_time.isoformat() if ev.event_time else "No timestamp"
            preview = (ev.excerpt or "").replace("\n", " ")[:60]
            print(f"[{idx:2d}] {ev.evidence_type:<15} | {ev.source_name:<28} | {ts} | {preview}")

        selected_evidences = []
        if evs:
            ev_choice = input(
                "\nEnter evidence numbers (e.g. 1,5,12,20 or 1-4 or 'all'): "
            )
            selected_indices = _parse_selection(ev_choice, len(evs))
            selected_evidences = [evs[i] for i in selected_indices]
            if not selected_evidences:
                print("No valid evidence items selected.")
                return

        incident_dict = {
            "incident_id": str(chosen_incident.incident_id),
            "title": chosen_incident.title,
            "original_text": chosen_incident.original_text,
            "affected_service": chosen_incident.affected_service,
            "severity": chosen_incident.severity,
            "status": chosen_incident.status,
            "started_at": chosen_incident.started_at.isoformat() if chosen_incident.started_at else None,
            "ended_at": chosen_incident.ended_at.isoformat() if chosen_incident.ended_at else None,
        }

        ev_dicts = [
            {
                "evidence_id": str(ev.evidence_id),
                "incident_id": str(ev.incident_id),
                "evidence_type": ev.evidence_type,
                "source_type": ev.source_type,
                "source_name": ev.source_name,
                "source_record_id": ev.source_record_id,
                "event_time": ev.event_time.isoformat() if ev.event_time else None,
                "excerpt": ev.excerpt,
                "original_ref": ev.original_ref,
                "payload": ev.payload,
            }
            for ev in selected_evidences
        ]

    print(f"\n[+] Running Context Summary for incident {incident_dict['incident_id']} with {len(ev_dicts)} selected evidence(s)...")
    summary = run_context_summary_from_state(incident=incident_dict, evidences=ev_dicts)
    print("\n[+] Context Summary Output:")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
