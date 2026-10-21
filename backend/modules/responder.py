"""
modules/responder.py
Module 4 – Incident Response and Reporting

Responsibilities:
  1. Approve a change: marks the alert as approved, updates the baseline FileRecord hash.
  2. Restore a file: copies the clean copy back onto the disk, marks alert as restored.
  3. Record an immutable audit Action row for every admin decision.
  4. Generate a PDF incident report via WeasyPrint.
"""
import json
import logging
import shutil
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from config import REPORTS_DIR
from models import (
    Action,
    ActionType,
    Alert,
    AlertStatus,
    Baseline,
    FileRecord,
    Report,
)

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────
# Internal helpers
# ──────────────────────────────────────────────

async def _get_alert(db: AsyncSession, alert_id: int) -> Alert:
    # Response endpoints return AlertResponse, which includes the related
    # event. Load it before commit/refresh so Pydantic never triggers an
    # async lazy-load outside SQLAlchemy's greenlet context.
    result = await db.execute(
        select(Alert).options(selectinload(Alert.event)).where(Alert.id == alert_id)
    )
    alert = result.scalar_one_or_none()
    if alert is None:
        raise ValueError(f"Alert {alert_id} not found")
    return alert


async def _get_file_record(db: AsyncSession, file_record_id: int) -> FileRecord:
    result = await db.execute(select(FileRecord).where(FileRecord.id == file_record_id))
    fr = result.scalar_one_or_none()
    if fr is None:
        raise ValueError(f"FileRecord {file_record_id} not found")
    return fr


def _record_action(db: AsyncSession, alert_id: int, action_type: ActionType, performed_by: str, notes: str | None) -> Action:
    action = Action(
        alert_id=alert_id,
        action_type=action_type,
        performed_by=performed_by,
        performed_at=datetime.now(timezone.utc),
        notes=notes,
    )
    db.add(action)
    return action


# ──────────────────────────────────────────────
# Public API
# ──────────────────────────────────────────────

async def approve_alert(
    db: AsyncSession,
    alert_id: int,
    performed_by: str = "admin",
    notes: str | None = None,
) -> Alert:
    """
    Approve a legitimate change:
      - Update alert status to APPROVED.
      - Update the FileRecord's sha256 to the new hash (so future detections
        treat this version as the new baseline).
      - Record an immutable Action.
    """
    alert = await _get_alert(db, alert_id)

    if alert.status != AlertStatus.OPEN:
        raise ValueError(f"Alert {alert_id} is already {alert.status.value}")

    # Update the file record hash so this becomes the new trusted hash.
    if alert.file_record_id and alert.event:
        fr = await _get_file_record(db, alert.file_record_id)
        if alert.event.new_hash:
            fr.sha256 = alert.event.new_hash

    alert.status = AlertStatus.APPROVED
    alert.resolved_at = datetime.now(timezone.utc)

    _record_action(db, alert_id, ActionType.APPROVE, performed_by, notes)

    await db.commit()
    await db.refresh(alert)
    logger.info("Alert %d approved by %s", alert_id, performed_by)
    return alert


async def restore_file(
    db: AsyncSession,
    alert_id: int,
    performed_by: str = "admin",
    notes: str | None = None,
) -> Alert:
    """
    Restore a tampered / deleted file from its clean copy:
      - Copy the clean copy back to the original path.
      - Update alert status to RESTORED.
      - Record an immutable Action.
    """
    alert = await _get_alert(db, alert_id)

    if alert.status not in (AlertStatus.OPEN, AlertStatus.APPROVED):
        raise ValueError(f"Cannot restore alert {alert_id} with status {alert.status.value}")

    if not alert.file_record_id:
        raise ValueError(f"Alert {alert_id} has no associated file record; cannot restore")

    fr = await _get_file_record(db, alert.file_record_id)

    if not fr.clean_copy_path:
        raise ValueError(f"No clean copy stored for file record {fr.id}")

    clean_path = Path(fr.clean_copy_path)
    if not clean_path.exists():
        raise FileNotFoundError(f"Clean copy missing: {clean_path}")

    # Derive the original path from the Baseline root_path + rel_path.
    bl_result = await db.execute(select(Baseline).where(Baseline.id == fr.baseline_id))
    bl = bl_result.scalar_one_or_none()
    if bl is None:
        raise ValueError(f"Baseline {fr.baseline_id} not found")

    dest = Path(bl.root_path) / fr.rel_path
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(clean_path, dest)

    alert.status = AlertStatus.RESTORED
    alert.resolved_at = datetime.now(timezone.utc)

    _record_action(db, alert_id, ActionType.RESTORE, performed_by, notes)

    await db.commit()
    await db.refresh(alert)
    logger.info("Alert %d: file restored from clean copy by %s", alert_id, performed_by)
    return alert


async def dismiss_alert(
    db: AsyncSession,
    alert_id: int,
    performed_by: str = "admin",
    notes: str | None = None,
) -> Alert:
    """Dismiss a false-positive alert without taking file action."""
    alert = await _get_alert(db, alert_id)
    if alert.status != AlertStatus.OPEN:
        raise ValueError(f"Alert {alert_id} is already {alert.status.value}")
    alert.status = AlertStatus.DISMISSED
    alert.resolved_at = datetime.now(timezone.utc)
    _record_action(db, alert_id, ActionType.DISMISS, performed_by, notes)
    await db.commit()
    await db.refresh(alert)
    return alert


# ──────────────────────────────────────────────
# PDF Report Generation (WeasyPrint)
# ──────────────────────────────────────────────

def _build_report_html(alerts: list[Alert], title: str) -> str:
    """Build a minimal HTML string that WeasyPrint will convert to PDF."""

    def _row(label: str, value: str) -> str:
        return f"<tr><td><strong>{label}</strong></td><td>{value}</td></tr>"

    alert_sections = []
    for a in alerts:
        event = a.event
        flags = a.suspicious_flags or "None"
        diff_block = f"<pre>{a.diff_text or '(no diff)'}</pre>"

        section = f"""
        <div class="alert-section">
            <h3>Alert #{a.id} — {a.severity.value.upper()}</h3>
            <table>
                {_row("Status", a.status.value)}
                {_row("File", event.file_path if event else "—")}
                {_row("Event Type", event.event_type.value if event else "—")}
                {_row("Old Hash (SHA-256)", event.old_hash or "—" if event else "—")}
                {_row("New Hash (SHA-256)", event.new_hash or "—" if event else "—")}
                {_row("Detected At", a.created_at.strftime("%Y-%m-%d %H:%M:%S UTC"))}
                {_row("Resolved At", a.resolved_at.strftime("%Y-%m-%d %H:%M:%S UTC") if a.resolved_at else "Open")}
                {_row("Suspicious Flags", flags)}
            </table>
            <h4>Diff</h4>
            {diff_block}
        </div>
        <hr>
        """
        alert_sections.append(section)

    generated = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    html = f"""<!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <title>{title}</title>
        <style>
            body {{ font-family: monospace; font-size: 12px; margin: 40px; }}
            h1 {{ font-size: 20px; }}
            h2 {{ font-size: 16px; border-bottom: 1px solid #ccc; }}
            h3 {{ font-size: 14px; margin-top: 24px; }}
            table {{ border-collapse: collapse; width: 100%; margin: 8px 0; }}
            td {{ padding: 4px 8px; border: 1px solid #ddd; vertical-align: top; }}
            pre {{ background: #f4f4f4; padding: 12px; overflow-wrap: break-word;
                   white-space: pre-wrap; font-size: 11px; border: 1px solid #ccc; }}
            .alert-section {{ page-break-inside: avoid; }}
            hr {{ border: none; border-top: 1px solid #ddd; margin: 16px 0; }}
        </style>
    </head>
    <body>
        <h1>{title}</h1>
        <p>Generated: {generated}</p>
        <p>Total alerts: {len(alerts)}</p>
        <hr>
        {''.join(alert_sections)}
    </body>
    </html>"""
    return html


async def generate_pdf_report(
    db: AsyncSession,
    alert_ids: list[int],
    title: str = "Visual FIM Incident Report",
    generated_by: str = "admin",
) -> Report:
    """
    Fetch specified alerts, render an HTML report, convert to PDF via WeasyPrint,
    and persist a Report record.

    Raises ImportError if WeasyPrint is not installed.
    """
    try:
        from weasyprint import HTML as WP_HTML
    except ImportError as exc:
        raise ImportError(
            "WeasyPrint is not installed. Run: pip install weasyprint"
        ) from exc

    # Fetch alerts with their events eagerly.
    from sqlalchemy.orm import selectinload
    result = await db.execute(
        select(Alert)
        .options(selectinload(Alert.event))
        .where(Alert.id.in_(alert_ids))
        .order_by(Alert.created_at)
    )
    alerts = result.scalars().all()

    if not alerts:
        raise ValueError("No alerts found for the provided IDs")

    # Build HTML.
    html_content = _build_report_html(list(alerts), title)

    # Output path.
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    out_path = REPORTS_DIR / f"fim_report_{ts}.pdf"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    # Render PDF.
    WP_HTML(string=html_content).write_pdf(str(out_path))

    # Persist Report record.
    report = Report(
        alert_ids=json.dumps(alert_ids),
        file_path=str(out_path),
        generated_by=generated_by,
        title=title,
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)

    logger.info("PDF report %d generated: %s", report.id, out_path)
    return report
