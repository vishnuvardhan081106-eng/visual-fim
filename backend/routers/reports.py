"""
routers/reports.py
REST endpoints for PDF incident report generation and retrieval.
"""
import logging

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import REPORTS_DIR
from database import get_db
from models import Report
from modules.responder import generate_pdf_report
from schemas import ReportCreateRequest, ReportResponse
from auth import get_current_user, user_label

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/reports", tags=["Reports"])


@router.post("", response_model=ReportResponse, status_code=201)
async def create_report(
    body: ReportCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """
    Generate a PDF incident report for a list of alert IDs.
    Returns the Report record; the PDF file is served via GET /reports/{id}/pdf.
    """
    try:
        report = await generate_pdf_report(
            db=db,
            alert_ids=body.alert_ids,
            title=body.title or "Visual FIM Incident Report",
            generated_by=user_label(current_user),
        )
    except ImportError as exc:
        raise HTTPException(501, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        logger.exception("Report generation failed: %s", exc)
        raise HTTPException(500, "Report generation failed")

    return ReportResponse.model_validate(report)


@router.get("", response_model=list[ReportResponse])
async def list_reports(db: AsyncSession = Depends(get_db)):
    """Return all generated reports, newest first."""
    result = await db.execute(select(Report).order_by(Report.generated_at.desc()))
    return [ReportResponse.model_validate(r) for r in result.scalars().all()]


@router.get("/{report_id}", response_model=ReportResponse)
async def get_report(report_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Report).where(Report.id == report_id))
    r = result.scalar_one_or_none()
    if r is None:
        raise HTTPException(404, "Report not found")
    return ReportResponse.model_validate(r)


@router.get("/{report_id}/pdf")
async def download_report_pdf(report_id: int, db: AsyncSession = Depends(get_db)):
    """Download the PDF file for a specific report."""
    result = await db.execute(select(Report).where(Report.id == report_id))
    r = result.scalar_one_or_none()
    if r is None:
        raise HTTPException(404, "Report not found")
    if not r.file_path:
        raise HTTPException(404, "PDF file not found for this report")

    from pathlib import Path
    path = Path(r.file_path).resolve()
    reports_root = REPORTS_DIR.resolve()
    if reports_root not in path.parents or not path.exists():
        raise HTTPException(404, "PDF file missing from disk")

    return FileResponse(
        path=str(path),
        media_type="application/pdf",
        filename=path.name,
    )
