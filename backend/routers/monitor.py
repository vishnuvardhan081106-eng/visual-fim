"""
routers/monitor.py
REST endpoints for controlling the file watcher (Module 2).
"""
import logging

from fastapi import APIRouter, HTTPException

from modules.watcher import file_monitor
from schemas import MonitorStartRequest, MonitorStatusResponse, OKResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/monitor", tags=["Monitor"])


@router.post("/start", response_model=OKResponse)
async def start_monitor(body: MonitorStartRequest):
    """
    Start the real-time file watcher for a specific baseline.
    Stops any currently running monitor first.
    """
    from sqlalchemy import select
    from database import AsyncSessionLocal
    from models import Baseline

    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Baseline).where(Baseline.id == body.baseline_id))
        bl = result.scalar_one_or_none()

    if bl is None:
        raise HTTPException(404, f"Baseline {body.baseline_id} not found")

    try:
        await file_monitor.start(
            baseline_id=body.baseline_id,
            watched_path=bl.root_path,
        )
    except Exception as exc:
        logger.exception("Failed to start monitor: %s", exc)
        raise HTTPException(500, "Failed to start file monitor")

    return OKResponse(message=f"Monitoring started for baseline {body.baseline_id}")


@router.post("/stop", response_model=OKResponse)
async def stop_monitor():
    """Stop the currently running file watcher."""
    if not file_monitor.is_running:
        return OKResponse(message="Monitor is not running")
    await file_monitor.stop()
    return OKResponse(message="Monitor stopped")


@router.get("/status", response_model=MonitorStatusResponse)
async def monitor_status():
    """Return the current state of the file monitor."""
    return MonitorStatusResponse(
        is_running=file_monitor.is_running,
        baseline_id=file_monitor.baseline_id,
        watched_path=file_monitor.watched_path,
        uptime_seconds=file_monitor.uptime_seconds,
    )
