"""Batch Embedding Generator & Backfill Script.

Generates (or regenerates) vector embeddings for all `evidence_chunks` stored
in PostgreSQL using the configured embedding provider (`EMBEDDING_PROVIDER`).

Usage (from `backend/`):
    python -m scripts.generate_embeddings
    python -m scripts.generate_embeddings --missing-only
    python -m scripts.generate_embeddings --prepare-missing
    python -m scripts.generate_embeddings --incident-id <UUID>
"""

import argparse
from pathlib import Path
import sys
from typing import Optional
from uuid import UUID

SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import func, select

from app.core.config import settings
from app.db.database import SessionLocal
import app.db.models  # noqa: F401 - register SQLAlchemy models
from app.db.models import EvidenceChunk, EvidenceItem, Incident
from app.services.embedding_service import (
    EmbeddingClientError,
    _resolve_provider_config,
    generate_embeddings_batch,
)
from app.services.evidence_prep_service import prepare_evidence_for_incident


def _prepare_missing_incidents(
    session,
    incident_id: Optional[UUID],
) -> int:
    """Prepares chunks for incidents that have evidence_items but zero evidence_chunks."""
    stmt = select(Incident.incident_id)
    if incident_id is not None:
        stmt = stmt.where(Incident.incident_id == incident_id)

    incident_ids = list(session.execute(stmt).scalars().all())
    prepared_chunks = 0

    for inc_id in incident_ids:
        ev_count = session.execute(
            select(func.count(EvidenceItem.evidence_id)).where(EvidenceItem.incident_id == inc_id)
        ).scalar_one()
        chunk_count = session.execute(
            select(func.count(EvidenceChunk.chunk_id)).where(EvidenceChunk.incident_id == inc_id)
        ).scalar_one()

        if ev_count > 0 and chunk_count == 0:
            summary = prepare_evidence_for_incident(
                session, inc_id, generate_embeddings=False
            )
            created = summary.get("total_chunks", 0)
            prepared_chunks += created
            print(f"  -> Prepared {created} chunk(s) for incident {inc_id}")

    return prepared_chunks


def generate_all_embeddings(
    *,
    incident_id: Optional[UUID] = None,
    missing_only: bool = False,
    prepare_missing: bool = False,
    batch_size: int = 64,
    allow_fallback: bool = False,
) -> int:
    cfg = _resolve_provider_config()
    print("=" * 72)
    print("AI ROOT CAUSE PLATFORM - EMBEDDING GENERATOR")
    print("=" * 72)
    print(f"Database URL : {settings.DATABASE_URL}")
    print(f"Provider     : {cfg['provider']} (model={cfg['model']}, dim={settings.EMBEDDING_DIM})")
    print(f"Mode         : {'missing-only' if missing_only else 'all chunks'} | strict={not allow_fallback}")

    session = SessionLocal()
    try:
        if prepare_missing:
            print("\n[1/2] Preparing chunks for incidents with unchunked evidence...")
            _prepare_missing_incidents(session, incident_id)

        stmt = select(EvidenceChunk).order_by(EvidenceChunk.created_at.asc())
        if incident_id is not None:
            stmt = stmt.where(EvidenceChunk.incident_id == incident_id)
        if missing_only:
            stmt = stmt.where(EvidenceChunk.embedding.is_(None))

        chunks = list(session.execute(stmt).scalars().all())
        if not chunks:
            print("\nNo matching evidence_chunks found. Nothing to embed.")
            return 0

        print(f"\nGenerating embeddings for {len(chunks)} chunk(s)...")
        texts = [c.content or "" for c in chunks]
        vectors = generate_embeddings_batch(
            texts,
            dim=settings.EMBEDDING_DIM,
            strict=not allow_fallback,
            batch_size=batch_size,
        )

        for chunk, vec in zip(chunks, vectors):
            chunk.embedding = vec

        session.commit()
        print(f"SUCCESS: Updated embeddings for {len(chunks)} chunk(s).")
        return len(chunks)
    except EmbeddingClientError as exc:
        session.rollback()
        print(f"\nERROR: {exc}")
        print(
            "Hint: Set your provider API key in backend/.env, switch EMBEDDING_PROVIDER "
            "(e.g. ollama / mock), or pass --allow-fallback for deterministic dev embeddings."
        )
        return -1
    finally:
        session.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate embeddings for evidence_chunks.")
    parser.add_argument("--incident-id", type=str, default=None, help="Only process a single incident UUID.")
    parser.add_argument("--missing-only", action="store_true", help="Only generate embeddings where embedding is NULL.")
    parser.add_argument("--prepare-missing", action="store_true", help="Create chunks first for incidents with evidence but 0 chunks.")
    parser.add_argument("--batch-size", type=int, default=64, help="Batch size per embedding API request.")
    parser.add_argument("--allow-fallback", action="store_true", help="Allow deterministic mock fallback if provider fails or key is missing.")
    args = parser.parse_args()

    inc_uuid = UUID(args.incident_id) if args.incident_id else None
    updated = generate_all_embeddings(
        incident_id=inc_uuid,
        missing_only=args.missing_only,
        prepare_missing=args.prepare_missing,
        batch_size=args.batch_size,
        allow_fallback=args.allow_fallback,
    )
    return 1 if updated < 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
