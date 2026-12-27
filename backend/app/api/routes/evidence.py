import csv
import io
import json
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from app.db import repositories
from app.db.database import get_db
from app.schemas.evidence import (
    EvidenceBatchResponse,
    EvidenceDeleteResponse,
    EvidenceReclassifyResponse,
    EvidenceResponse,
    EvidenceUpdate,
)
from app.services.evidence_normalizer import (
    EVIDENCE_CATEGORIES,
    normalize_evidence_by_type,
)

router = APIRouter(prefix="/incidents", tags=["Evidence"])


@router.post(
    "/{incident_id}/evidence",
    response_model=EvidenceBatchResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload one or multiple evidence files for an incident (JSON, JSONL, CSV, or text logs)",
)
async def upload_evidence(
    incident_id: UUID,
    files: List[UploadFile] = File(
        ..., description="One or more evidence files (JSON, JSONL, CSV, or text)"
    ),
    evidence_types: Optional[List[str]] = Form(
        default=None,
        description=(
            "Optional per-file category matching the order of `files`: "
            + ", ".join(EVIDENCE_CATEGORIES)
        ),
    ),
    deduplicate: bool = Query(
        default=True,
        description="Skip items whose content_hash already exists for this incident",
    ),
    update_on_type_change: bool = Query(
        default=True,
        description=(
            "When deduplicating, re-normalize and update an existing record if an "
            "explicit evidence_type differs from the stored type"
        ),
    ),
    db: Session = Depends(get_db),
) -> EvidenceBatchResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Cannot associate evidence: Incident '{incident_id}' not found",
        )

    if evidence_types is not None:
        if len(evidence_types) != len(files):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"evidence_types count ({len(evidence_types)}) must match "
                    f"files count ({len(files)})"
                ),
            )
        file_types: List[Optional[str]] = []
        for raw_type in evidence_types:
            cleaned = (raw_type or "").strip().lower()
            if not cleaned:
                file_types.append(None)
            elif cleaned not in EVIDENCE_CATEGORIES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Unsupported evidence file type '{raw_type}'. "
                        f"Allowed values: {', '.join(EVIDENCE_CATEGORIES)}"
                    ),
                )
            else:
                file_types.append(cleaned)
    else:
        file_types = [None] * len(files)

    parsed_records: List[Tuple[Dict[str, Any], Optional[str]]] = []

    for file, file_type in zip(files, file_types):
        raw_bytes = await file.read()
        filename = file.filename or "uploaded_file"
        text_content = raw_bytes.decode("utf-8", errors="replace").strip()

        if not text_content:
            continue

        # 1. Try CSV parsing if file is a .csv
        if filename.lower().endswith(".csv"):
            try:
                reader = csv.DictReader(io.StringIO(text_content))
                csv_records = []
                for row in reader:
                    row_dict = {
                        k.strip(): (v.strip() if isinstance(v, str) else v)
                        for k, v in row.items()
                        if k is not None
                    }
                    if any(row_dict.values()):
                        row_dict.setdefault("source_name", filename)
                        csv_records.append((row_dict, file_type))
                if csv_records:
                    parsed_records.extend(csv_records)
                    continue
            except Exception:
                pass

        # 2. Try standard JSON parsing (array or object)
        try:
            parsed = json.loads(text_content)
            if isinstance(parsed, list):
                for item in parsed:
                    if isinstance(item, dict):
                        item.setdefault("source_name", filename)
                        parsed_records.append((item, file_type))
                    else:
                        parsed_records.append(({
                            "excerpt": str(item),
                            "source_name": filename,
                        }, file_type))
            elif isinstance(parsed, dict):
                parsed.setdefault("source_name", filename)
                parsed_records.append((parsed, file_type))
            continue
        except json.JSONDecodeError:
            pass

        # 3. Try JSON Lines (JSONL)
        lines = text_content.splitlines()
        is_jsonl = False
        jsonl_records = []
        for line in lines:
            line_str = line.strip()
            if not line_str:
                continue
            try:
                item = json.loads(line_str)
                if isinstance(item, dict):
                    item.setdefault("source_name", filename)
                    jsonl_records.append((item, file_type))
                else:
                    jsonl_records.append(({
                        "excerpt": str(item),
                        "source_name": filename,
                    }, file_type))
                is_jsonl = True
            except json.JSONDecodeError:
                is_jsonl = False
                break

        if is_jsonl and jsonl_records:
            parsed_records.extend(jsonl_records)
            continue

        # 4. Fallback: treat as raw text log lines
        for line in lines:
            line_str = line.strip()
            if line_str:
                raw_entry: Dict[str, Any] = {
                    "excerpt": line_str,
                    "source_name": filename,
                    "payload": {"raw_line": line_str},
                }
                if file_type is None:
                    raw_entry["evidence_type"] = "application_log"
                parsed_records.append((raw_entry, file_type))

    normalized_entries = [
        (
            normalize_evidence_by_type(item, file_type=file_type, incident_id=incident_id),
            file_type is not None,
        )
        for item, file_type in parsed_records
    ]

    inserted, updated, skipped = repositories.upsert_evidence_batch(
        db,
        incident_id,
        normalized_entries,
        deduplicate=deduplicate,
        update_on_type_change=update_on_type_change,
    )

    return EvidenceBatchResponse(
        inserted_count=len(inserted),
        updated_count=len(updated),
        skipped_count=skipped,
        items=[EvidenceResponse.model_validate(it) for it in (*inserted, *updated)],
    )


def _validate_category(raw_type: str) -> str:
    cleaned = (raw_type or "").strip().lower()
    if cleaned not in EVIDENCE_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Unsupported evidence file type '{raw_type}'. "
                f"Allowed values: {', '.join(EVIDENCE_CATEGORIES)}"
            ),
        )
    return cleaned


def _renormalize_existing_item(existing_item: Any, target_type: str, incident_id: UUID):
    """Rebuild raw dict from stored evidence row and re-run the target normalizer."""
    raw_data: Dict[str, Any] = {}
    if isinstance(existing_item.payload, dict):
        raw_data.update(existing_item.payload)

    if existing_item.source_name is not None:
        raw_data["source_name"] = existing_item.source_name
    if existing_item.source_type is not None:
        raw_data["source_type"] = existing_item.source_type
    if existing_item.original_ref is not None:
        raw_data["original_ref"] = existing_item.original_ref
    if existing_item.content_hash is not None:
        raw_data["content_hash"] = existing_item.content_hash
    if existing_item.reliability_score is not None:
        raw_data["reliability_score"] = str(existing_item.reliability_score)
    if existing_item.event_time is not None and not any(
        k in raw_data for k in ("event_time", "timestamp", "time", "@timestamp", "created_at", "merged_at", "deployed_at")
    ):
        raw_data["event_time"] = existing_item.event_time.isoformat()
    if existing_item.excerpt is not None and not any(
        k in raw_data for k in ("excerpt", "message", "summary", "title", "description", "text", "body", "log")
    ):
        raw_data["excerpt"] = existing_item.excerpt

    raw_data["evidence_type"] = target_type
    return normalize_evidence_by_type(
        raw_data, file_type=target_type, incident_id=incident_id
    )


@router.patch(
    "/{incident_id}/evidence/{evidence_id}",
    response_model=EvidenceResponse,
    status_code=status.HTTP_200_OK,
    summary="Re-classify and re-normalize a single evidence item",
)
def reclassify_evidence_item(
    incident_id: UUID,
    evidence_id: UUID,
    body: EvidenceUpdate,
    db: Session = Depends(get_db),
) -> EvidenceResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    target_type = _validate_category(body.evidence_type)
    existing = repositories.get_evidence(db, evidence_id)
    if not existing or existing.incident_id != incident_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evidence '{evidence_id}' not found for incident '{incident_id}'",
        )

    normalized = _renormalize_existing_item(existing, target_type, incident_id)
    updated = repositories.update_evidence_item(db, existing, normalized)
    return EvidenceResponse.model_validate(updated)


@router.patch(
    "/{incident_id}/evidence",
    response_model=EvidenceReclassifyResponse,
    status_code=status.HTTP_200_OK,
    summary="Bulk re-classify and re-normalize all evidence items for a source file",
)
def reclassify_evidence_by_source(
    incident_id: UUID,
    body: EvidenceUpdate,
    source_name: str = Query(..., min_length=1, description="Uploaded source filename"),
    db: Session = Depends(get_db),
) -> EvidenceReclassifyResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    target_type = _validate_category(body.evidence_type)
    existing_items = repositories.list_evidence_by_source(db, incident_id, source_name)
    if not existing_items:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No evidence found for source '{source_name}' in incident '{incident_id}'",
        )

    updates = [
        (item, _renormalize_existing_item(item, target_type, incident_id))
        for item in existing_items
    ]
    updated_items = repositories.update_evidence_items_bulk(db, updates)
    return EvidenceReclassifyResponse(
        updated_count=len(updated_items),
        items=[EvidenceResponse.model_validate(it) for it in updated_items],
    )


@router.delete(
    "/{incident_id}/evidence/{evidence_id}",
    response_model=EvidenceDeleteResponse,
    status_code=status.HTTP_200_OK,
    summary="Delete a single evidence item",
)
def delete_evidence_item(
    incident_id: UUID,
    evidence_id: UUID,
    db: Session = Depends(get_db),
) -> EvidenceDeleteResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    deleted = repositories.delete_evidence_item(db, incident_id, evidence_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Evidence '{evidence_id}' not found for incident '{incident_id}'",
        )
    return EvidenceDeleteResponse(deleted_count=1)


@router.delete(
    "/{incident_id}/evidence",
    response_model=EvidenceDeleteResponse,
    status_code=status.HTTP_200_OK,
    summary="Delete all evidence items for a source file",
)
def delete_evidence_by_source(
    incident_id: UUID,
    source_name: str = Query(..., min_length=1, description="Uploaded source filename"),
    db: Session = Depends(get_db),
) -> EvidenceDeleteResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )

    deleted_count = repositories.delete_evidence_by_source(db, incident_id, source_name)
    return EvidenceDeleteResponse(deleted_count=deleted_count)


@router.get(
    "/{incident_id}/evidence",
    response_model=List[EvidenceResponse],
    status_code=status.HTTP_200_OK,
    summary="List evidence associated with an incident",
)
def list_evidence(
    incident_id: UUID,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> List[EvidenceResponse]:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )
    return repositories.list_evidence_for_incident(
        db, incident_id, limit=limit, offset=offset
    )
