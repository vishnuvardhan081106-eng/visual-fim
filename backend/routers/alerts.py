"""
routers/alerts.py
REST endpoints for alerts, diffs, and admin response actions.
"""
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from database import get_db
from models import Alert, AlertStatus, Event, Severity
from modules.detector import get_diff_for_file
from modules.responder import approve_alert, restore_file, dismiss_alert
from schemas import (
    ActionRequest,
    ActionResponse,
    AlertListResponse,
    AlertResponse,
    DiffResponse,
    OKResponse,
)
from auth import get_current_user, user_label

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/alerts", tags=["Alerts"])


@router.get("", response_model=AlertListResponse)
async def list_alerts(
    status_filter: Optional[AlertStatus] = Query(None, alias="status"),
    severity_filter: Optional[Severity] = Query(None, alias="severity"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """
    List alerts with optional filtering by status and severity.
    Supports pagination.
    """
    query = select(Alert).options(selectinload(Alert.event)).order_by(Alert.created_at.desc())

    if status_filter:
        query = query.where(Alert.status == status_filter)
    if severity_filter:
        query = query.where(Alert.severity == severity_filter)

    # Total count.
    count_q = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_q)).scalar_one()

    # Paginated results.
    offset = (page - 1) * page_size
    result = await db.execute(query.offset(offset).limit(page_size))
    alerts = result.scalars().all()

    return AlertListResponse(
        total=total,
        items=[AlertResponse.model_validate(a) for a in alerts],
    )


@router.get("/{alert_id}", response_model=AlertResponse)
async def get_alert(alert_id: int, db: AsyncSession = Depends(get_db)):
    """Retrieve a single alert by ID with its event details."""
    result = await db.execute(
        select(Alert)
        .options(selectinload(Alert.event))
        .where(Alert.id == alert_id)
    )
    alert = result.scalar_one_or_none()
    if alert is None:
        raise HTTPException(404, "Alert not found")
    return AlertResponse.model_validate(alert)


@router.get("/{alert_id}/diff", response_model=DiffResponse)
async def get_alert_diff(alert_id: int, db: AsyncSession = Depends(get_db)):
    """
    Return a fresh diff between the stored clean copy and current on-disk state
    for the file associated with this alert.
    """
    result = await db.execute(
        select(Alert).options(selectinload(Alert.event)).where(Alert.id == alert_id)
    )
    alert = result.scalar_one_or_none()
    if alert is None:
        raise HTTPException(404, "Alert not found")

    if not alert.file_record_id:
        raise HTTPException(400, "Alert has no associated file record")

    if not alert.event or not alert.event.file_path:
        raise HTTPException(400, "Alert has no associated event or file path")

    try:
        diff_data = await get_diff_for_file(db, alert.file_record_id, alert.event.file_path)
    except ValueError as exc:
        raise HTTPException(404, str(exc))

    return DiffResponse(**diff_data)


@router.post("/{alert_id}/approve", response_model=AlertResponse)
async def approve(
    alert_id: int,
    body: ActionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """
    Approve a legitimate file change.
    Updates the baseline hash for this file and marks the alert as resolved.
    """
    try:
        alert = await approve_alert(db, alert_id, user_label(current_user), body.notes)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return AlertResponse.model_validate(alert)


@router.post("/{alert_id}/restore", response_model=AlertResponse)
async def restore(
    alert_id: int,
    body: ActionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """
    Restore the original file from its stored clean copy.
    Overwrites the current on-disk file and marks the alert as restored.
    """
    try:
        alert = await restore_file(db, alert_id, user_label(current_user), body.notes)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(400, str(exc))
    return AlertResponse.model_validate(alert)


@router.post("/{alert_id}/dismiss", response_model=AlertResponse)
async def dismiss(
    alert_id: int,
    body: ActionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """Mark an alert as dismissed (false positive) without taking file action."""
    try:
        alert = await dismiss_alert(db, alert_id, user_label(current_user), body.notes)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return AlertResponse.model_validate(alert)
