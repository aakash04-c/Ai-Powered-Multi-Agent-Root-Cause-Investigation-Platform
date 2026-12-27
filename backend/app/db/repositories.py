
from typing import List, Optional, Sequence, Tuple
from uuid import UUID

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.db.models import EvidenceChunk, EvidenceItem, Incident
from app.schemas.evidence import EvidenceCreate
from app.schemas.incident import IncidentCreate, IncidentUpdate


def create_incident(db: Session, incident_data: IncidentCreate) -> Incident:
    incident = Incident(**incident_data.model_dump())
    db.add(incident)
    db.commit()
    db.refresh(incident)
    return incident


def get_incident(db: Session, incident_id: UUID) -> Optional[Incident]:
    statement = select(Incident).where(
        Incident.incident_id == incident_id
    )
    return db.execute(statement).scalar_one_or_none()


def list_incidents(db: Session, limit: int = 50, offset: int = 0) -> List[Incident]:
    statement = (
        select(Incident)
        .order_by(Incident.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.execute(statement).scalars().all())


def update_incident(
    db: Session,
    incident_id: UUID,
    incident_data: IncidentUpdate,
) -> Optional[Incident]:
    incident = get_incident(db, incident_id)

    if incident is None:
        return None

    updates = incident_data.model_dump(exclude_unset=True)

    for field, value in updates.items():
        setattr(incident, field, value)

    db.commit()
    db.refresh(incident)
    return incident


def delete_incident(db: Session, incident_id: UUID) -> bool:
    """Delete an incident and all dependent records in a single transaction."""
    incident = get_incident(db, incident_id)
    if incident is None:
        return False

    incident_id_str = str(incident_id)
    thread_id = f"investigation-{incident_id_str}"

    # Remove relational children first (FKs use ON DELETE RESTRICT)
    db.execute(
        delete(EvidenceChunk).where(EvidenceChunk.incident_id == incident_id)
    )
    db.execute(
        delete(EvidenceItem).where(EvidenceItem.incident_id == incident_id)
    )

    # Clean up optional tables created outside SQLAlchemy metadata using savepoints
    for stmt, params in (
        ("DELETE FROM aggregated_rca_reports WHERE incident_id = :iid", {"iid": incident_id_str}),
        ("DELETE FROM checkpoint_writes WHERE thread_id = :tid", {"tid": thread_id}),
        ("DELETE FROM checkpoint_blobs WHERE thread_id = :tid", {"tid": thread_id}),
        ("DELETE FROM checkpoints WHERE thread_id = :tid", {"tid": thread_id}),
    ):
        try:
            with db.begin_nested():
                db.execute(text(stmt), params)
        except Exception:
            # Table may not exist yet in environments without aggregator/checkpointer setup
            pass

    db.delete(incident)
    db.commit()
    return True


def create_evidence(
    db: Session,
    evidence_data: EvidenceCreate,
) -> EvidenceItem:
    evidence = EvidenceItem(**evidence_data.model_dump())
    db.add(evidence)
    db.commit()
    db.refresh(evidence)
    return evidence


def create_evidence_batch(
    db: Session,
    incident_id: UUID,
    evidence_items_data: List[EvidenceCreate],
    deduplicate: bool = True,
) -> tuple[List[EvidenceItem], int]:
    """
    Inserts a batch of evidence items in a single transaction.
    Optionally deduplicates by content_hash against existing records for the incident.
    Returns (created_items, skipped_count).
    """
    if not evidence_items_data:
        return [], 0

    existing_hashes = set()
    if deduplicate:
        hashes = [
            item.content_hash
            for item in evidence_items_data
            if item.content_hash
        ]
        if hashes:
            stmt = select(EvidenceItem.content_hash).where(
                EvidenceItem.incident_id == incident_id,
                EvidenceItem.content_hash.in_(hashes),
            )
            existing_hashes = set(db.execute(stmt).scalars().all())

    to_insert: List[EvidenceItem] = []
    skipped_count = 0
    seen_in_batch = set()

    for item_data in evidence_items_data:
        ch = item_data.content_hash
        if deduplicate and ch:
            if ch in existing_hashes or ch in seen_in_batch:
                skipped_count += 1
                continue
            seen_in_batch.add(ch)

        dump = item_data.model_dump()
        dump["incident_id"] = incident_id
        to_insert.append(EvidenceItem(**dump))

    if to_insert:
        db.add_all(to_insert)
        db.flush()
        inserted_ids = [item.evidence_id for item in to_insert]
        db.commit()
        refreshed = list(
            db.execute(
                select(EvidenceItem).where(EvidenceItem.evidence_id.in_(inserted_ids))
            )
            .scalars()
            .all()
        )
        refreshed_by_id = {it.evidence_id: it for it in refreshed}
        to_insert = [
            refreshed_by_id.get(eid, orig)
            for eid, orig in zip(inserted_ids, to_insert)
        ]

    return to_insert, skipped_count


def upsert_evidence_batch(
    db: Session,
    incident_id: UUID,
    evidence_entries: Sequence[Tuple[EvidenceCreate, bool]],
    deduplicate: bool = True,
    update_on_type_change: bool = True,
) -> Tuple[List[EvidenceItem], List[EvidenceItem], int]:
    """
    Insert new evidence items and optionally re-normalize/update existing duplicate
    items when an explicit file_type was supplied that differs from the stored type.

    Each entry in ``evidence_entries`` is ``(evidence_create, has_explicit_type)``.
    Returns ``(created_items, updated_items, skipped_count)``.
    """
    if not evidence_entries:
        return [], [], 0

    existing_by_hash = {}
    if deduplicate:
        hashes = [item.content_hash for item, _ in evidence_entries if item.content_hash]
        if hashes:
            stmt = select(EvidenceItem).where(
                EvidenceItem.incident_id == incident_id,
                EvidenceItem.content_hash.in_(hashes),
            )
            for row in db.execute(stmt).scalars().all():
                if row.content_hash and row.content_hash not in existing_by_hash:
                    existing_by_hash[row.content_hash] = row

    to_insert: List[EvidenceItem] = []
    updated_items: List[EvidenceItem] = []
    skipped_count = 0
    seen_in_batch = set()

    for item_data, has_explicit_type in evidence_entries:
        ch = item_data.content_hash
        if deduplicate and ch:
            if ch in seen_in_batch:
                skipped_count += 1
                continue
            existing = existing_by_hash.get(ch)
            if existing is not None:
                seen_in_batch.add(ch)
                if (
                    update_on_type_change
                    and has_explicit_type
                    and existing.evidence_type != item_data.evidence_type
                ):
                    dump = item_data.model_dump(exclude={"incident_id"})
                    for field, value in dump.items():
                        setattr(existing, field, value)
                    updated_items.append(existing)
                else:
                    skipped_count += 1
                continue
            seen_in_batch.add(ch)

        dump = item_data.model_dump()
        dump["incident_id"] = incident_id
        to_insert.append(EvidenceItem(**dump))

    if to_insert:
        db.add_all(to_insert)

    if to_insert or updated_items:
        db.flush()
        inserted_ids = [item.evidence_id for item in to_insert]
        updated_ids = [item.evidence_id for item in updated_items]
        db.commit()

        if inserted_ids:
            refreshed = list(
                db.execute(
                    select(EvidenceItem).where(EvidenceItem.evidence_id.in_(inserted_ids))
                )
                .scalars()
                .all()
            )
            refreshed_by_id = {it.evidence_id: it for it in refreshed}
            to_insert = [
                refreshed_by_id.get(eid, orig)
                for eid, orig in zip(inserted_ids, to_insert)
            ]

        if updated_ids:
            refreshed_upd = list(
                db.execute(
                    select(EvidenceItem).where(EvidenceItem.evidence_id.in_(updated_ids))
                )
                .scalars()
                .all()
            )
            updated_by_id = {it.evidence_id: it for it in refreshed_upd}
            updated_items = [
                updated_by_id.get(eid, orig)
                for eid, orig in zip(updated_ids, updated_items)
            ]

    return to_insert, updated_items, skipped_count


def list_evidence_by_source(
    db: Session,
    incident_id: UUID,
    source_name: str,
) -> List[EvidenceItem]:
    statement = (
        select(EvidenceItem)
        .where(
            EvidenceItem.incident_id == incident_id,
            EvidenceItem.source_name == source_name,
        )
        .order_by(EvidenceItem.event_time.asc().nulls_last())
    )
    return list(db.execute(statement).scalars().all())


def update_evidence_item(
    db: Session,
    evidence_item: EvidenceItem,
    normalized: EvidenceCreate,
) -> EvidenceItem:
    dump = normalized.model_dump(exclude={"incident_id"})
    for field, value in dump.items():
        setattr(evidence_item, field, value)
    db.commit()
    db.refresh(evidence_item)
    return evidence_item


def update_evidence_items_bulk(
    db: Session,
    updates: Sequence[Tuple[EvidenceItem, EvidenceCreate]],
) -> List[EvidenceItem]:
    if not updates:
        return []
    for evidence_item, normalized in updates:
        dump = normalized.model_dump(exclude={"incident_id"})
        for field, value in dump.items():
            setattr(evidence_item, field, value)
    ids = [item.evidence_id for item, _ in updates]
    db.commit()
    refreshed = list(
        db.execute(select(EvidenceItem).where(EvidenceItem.evidence_id.in_(ids)))
        .scalars()
        .all()
    )
    by_id = {it.evidence_id: it for it in refreshed}
    return [by_id.get(eid, orig) for eid, (orig, _) in zip(ids, updates)]


def delete_evidence_item(
    db: Session,
    incident_id: UUID,
    evidence_id: UUID,
) -> bool:
    statement = select(EvidenceItem).where(
        EvidenceItem.incident_id == incident_id,
        EvidenceItem.evidence_id == evidence_id,
    )
    item = db.execute(statement).scalar_one_or_none()
    if item is None:
        return False
    db.delete(item)
    db.commit()
    return True


def delete_evidence_by_source(
    db: Session,
    incident_id: UUID,
    source_name: str,
) -> int:
    result = db.execute(
        delete(EvidenceItem).where(
            EvidenceItem.incident_id == incident_id,
            EvidenceItem.source_name == source_name,
        )
    )
    db.commit()
    return int(result.rowcount or 0)


def get_evidence(
    db: Session,
    evidence_id: UUID,
) -> Optional[EvidenceItem]:
    statement = select(EvidenceItem).where(
        EvidenceItem.evidence_id == evidence_id
    )
    return db.execute(statement).scalar_one_or_none()


def list_evidence_for_incident(
    db: Session,
    incident_id: UUID,
    limit: int = 100,
    offset: int = 0,
) -> List[EvidenceItem]:
    statement = (
        select(EvidenceItem)
        .where(EvidenceItem.incident_id == incident_id)
        .order_by(EvidenceItem.event_time.asc().nulls_last())
        .limit(limit)
        .offset(offset)
    )
    return list(db.execute(statement).scalars().all())


def list_chunks_for_incident(
    db: Session,
    incident_id: UUID,
    representation_type: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
) -> List[EvidenceChunk]:
    statement = select(EvidenceChunk).where(EvidenceChunk.incident_id == incident_id)
    if representation_type:
        statement = statement.where(
            EvidenceChunk.representation_type == representation_type
        )
    statement = (
        statement.order_by(EvidenceChunk.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return list(db.execute(statement).scalars().all())

