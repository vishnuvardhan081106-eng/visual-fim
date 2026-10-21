"""
routers/baseline.py  -  REST endpoints for Module 1 (Baseline) and the file tree.
"""
import logging
from typing import Optional
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from database import get_db
from models import Alert, Baseline, Event, FileRecord
from modules.baseline import create_baseline, verify_baseline_integrity
from modules.detector import scan_baseline
from routers.ws import manager as ws_manager
from schemas import (
    BaselineCreateRequest, BaselineIntegrityResponse, BaselineResponse,
    BaselineScanResponse,
    FileRecordResponse, FileTreeNode, OKResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/baseline", tags=["Baseline"])


@router.post("", response_model=BaselineResponse, status_code=status.HTTP_201_CREATED)
async def create_new_baseline(body: BaselineCreateRequest, db: AsyncSession = Depends(get_db)):
    """Create a fresh baseline for a target directory."""
    try:
        baseline = await create_baseline(db=db, root_path=body.root_path,
                                         ignore_patterns=body.ignore_patterns, notes=body.notes)
    except (FileNotFoundError, NotADirectoryError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Baseline creation failed: %s", exc)
        raise HTTPException(status_code=500, detail="Baseline creation failed")
    return BaselineResponse.model_validate(baseline)


@router.get("", response_model=list[BaselineResponse])
async def list_baselines(db: AsyncSession = Depends(get_db)):
    """Return all baselines ordered newest first."""
    result = await db.execute(select(Baseline).order_by(Baseline.created_at.desc()))
    return [BaselineResponse.model_validate(b) for b in result.scalars().all()]


@router.get("/{baseline_id}", response_model=BaselineResponse)
async def get_baseline(baseline_id: int, db: AsyncSession = Depends(get_db)):
    b = await db.get(Baseline, baseline_id)
    if b is None:
        raise HTTPException(404, "Baseline not found")
    return BaselineResponse.model_validate(b)


@router.delete("/{baseline_id}", response_model=OKResponse)
async def delete_baseline(baseline_id: int, db: AsyncSession = Depends(get_db)):
    b = await db.get(Baseline, baseline_id)
    if b is None:
        raise HTTPException(404, "Baseline not found")
    await db.delete(b)
    await db.commit()
    return OKResponse(message=f"Baseline {baseline_id} deleted")


@router.get("/{baseline_id}/integrity", response_model=BaselineIntegrityResponse)
async def check_integrity(baseline_id: int, db: AsyncSession = Depends(get_db)):
    """Verify baseline master hash for database tampering."""
    try:
        result = await verify_baseline_integrity(db, baseline_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc))
    return BaselineIntegrityResponse(**result)


@router.post("/{baseline_id}/scan", response_model=BaselineScanResponse)
async def scan_current_files(baseline_id: int, db: AsyncSession = Depends(get_db)):
    """Hash the current directory and create alerts for detected changes."""
    try:
        result = await scan_baseline(db, baseline_id, ws_manager.broadcast)
    except ValueError as exc:
        raise HTTPException(404, str(exc))
    except OSError as exc:
        raise HTTPException(400, f"Unable to scan baseline directory: {exc}")
    return BaselineScanResponse(**result)


@router.get("/{baseline_id}/files", response_model=list[FileRecordResponse])
async def list_files(baseline_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(FileRecord).where(FileRecord.baseline_id == baseline_id).order_by(FileRecord.rel_path)
    )
    return [FileRecordResponse.model_validate(f) for f in result.scalars().all()]


@router.get("/{baseline_id}/tree", response_model=FileTreeNode)
async def get_file_tree(baseline_id: int, db: AsyncSession = Depends(get_db)):
    """Build a nested file tree with per-node alert status/severity annotations."""
    result = await db.execute(select(FileRecord).where(FileRecord.baseline_id == baseline_id))
    records = result.scalars().all()

    bl = await db.get(Baseline, baseline_id)
    if bl is None:
        raise HTTPException(404, "Baseline not found")

    # Build rel_path -> (status, severity) map from most-recent alert per file.
    alert_result = await db.execute(
        select(Alert, Event)
        .join(Event, Alert.event_id == Event.id)
        .join(FileRecord, Alert.file_record_id == FileRecord.id)
        .where(FileRecord.baseline_id == baseline_id)
        .order_by(Alert.created_at.desc())
    )
    status_map: dict[str, tuple[str, Optional[str]]] = {}
    for alert_row, event_row in alert_result.all():
        paths = [event_row.file_path]
        if event_row.dest_path:
            paths.append(event_row.dest_path)
        for fp in paths:
            try:
                rel = str(Path(fp).relative_to(bl.root_path)).replace("\\", "/")
            except ValueError:
                rel = Path(fp).name
            if rel not in status_map:
                status_map[rel] = (alert_row.status.value, alert_row.severity.value)

    root_node = FileTreeNode(name=Path(bl.root_path).name, rel_path="", is_dir=True)

    def _get_or_create_dir(parts: list[str], parent: FileTreeNode) -> FileTreeNode:
        if not parts:
            return parent
        name = parts[0]
        for child in parent.children:
            if child.is_dir and child.name == name:
                return _get_or_create_dir(parts[1:], child)
        new_dir = FileTreeNode(
            name=name,
            rel_path="/".join([parent.rel_path, name]).lstrip("/"),
            is_dir=True,
        )
        parent.children.append(new_dir)
        return _get_or_create_dir(parts[1:], new_dir)

    for rec in sorted(records, key=lambda r: r.rel_path):
        parts  = rec.rel_path.split("/")
        parent = _get_or_create_dir(parts[:-1], root_node)
        s, sev = status_map.get(rec.rel_path, ("unchanged", None))
        parent.children.append(FileTreeNode(
            name=parts[-1], rel_path=rec.rel_path, is_dir=False, status=s, severity=sev,
        ))

    return root_node
