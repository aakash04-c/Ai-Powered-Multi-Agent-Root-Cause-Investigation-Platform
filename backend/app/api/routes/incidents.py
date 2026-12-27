from typing import Any, Dict, List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.routes.investigations import clear_incident_cache
from app.db.database import get_db
from app.db import repositories
from app.schemas.incident import IncidentCreate, IncidentResponse

router = APIRouter(prefix="/incidents", tags=["Incidents"])


@router.post(
    "",
    response_model=IncidentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new incident",
)
def create_incident(
    payload: IncidentCreate,
    db: Session = Depends(get_db),
) -> IncidentResponse:
    return repositories.create_incident(db, payload)


@router.get(
    "",
    response_model=List[IncidentResponse],
    status_code=status.HTTP_200_OK,
    summary="List all tracked incidents",
)
def list_incidents(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> List[IncidentResponse]:
    return repositories.list_incidents(db, limit=limit, offset=offset)


@router.get(
    "/{incident_id}",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve incident details",
)
def get_incident(
    incident_id: UUID,
    db: Session = Depends(get_db),
) -> IncidentResponse:
    incident = repositories.get_incident(db, incident_id)
    if not incident:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )
    return incident


@router.delete(
    "/{incident_id}",
    response_model=Dict[str, Any],
    status_code=status.HTTP_200_OK,
    summary="Delete an incident and all associated evidence and investigation state",
)
def delete_incident(
    incident_id: UUID,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    deleted = repositories.delete_incident(db, incident_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Incident '{incident_id}' not found",
        )
    clear_incident_cache(str(incident_id))
    return {"deleted": True, "incident_id": str(incident_id)}
