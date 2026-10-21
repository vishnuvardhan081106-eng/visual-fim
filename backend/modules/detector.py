"""
modules/detector.py  -  Module 3: Change Detection and Analysis
Re-hashes files, generates unified diffs, scans for suspicious patterns,
assigns severity, persists events and alerts, broadcasts over WebSocket.
"""
import difflib, fnmatch, hashlib, json, logging, os, re
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Awaitable, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from config import CRITICAL_FILE_PATTERNS, HASH_CHUNK_BYTES, SUSPICIOUS_PATTERNS
from models import Alert, AlertStatus, Baseline, Event, EventType, FileRecord, Severity

logger = logging.getLogger(__name__)
_PATTERNS: list[tuple[str, re.Pattern]] = [(p, re.compile(p)) for p in SUSPICIOUS_PATTERNS]


def _is_ignored(rel: str, patterns: list[str]) -> bool:
    return any(
        fnmatch.fnmatch(rel, pattern) or any(fnmatch.fnmatch(part, pattern) for part in Path(rel).parts)
        for pattern in patterns
    )


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(HASH_CHUNK_BYTES):
            h.update(chunk)
    return h.hexdigest()

def _is_text(path: Path) -> bool:
    try:
        with path.open("rb") as fh:
            return b"\x00" not in fh.read(8192)
    except OSError:
        return False

def _unified_diff(clean: Path, current: Path) -> str:
    try:
        old = clean.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)
        new = current.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)
    except OSError:
        return "(Could not read file for diffing)"
    return "".join(difflib.unified_diff(old, new, fromfile=f"baseline/{clean.name}", tofile=f"current/{current.name}"))

def _scan_suspicious(diff_text: str) -> list[str]:
    added = "\n".join(l[1:] for l in diff_text.splitlines() if l.startswith("+") and not l.startswith("+++"))
    return [name for name, pat in _PATTERNS if pat.search(added)]

def _severity(event_type: EventType, rel_path: str, flags: list[str], recent_count: int) -> Severity:
    if recent_count >= 10:
        return Severity.CRITICAL
    is_critical = any(p.lower() in rel_path.lower() for p in CRITICAL_FILE_PATTERNS)
    # The project evaluation plan treats any monitored-file deletion as a red
    # alert because the original trusted content is no longer present.
    if event_type == EventType.DELETED:
        return Severity.CRITICAL
    if event_type == EventType.MOVED:
        return Severity.HIGH if is_critical else Severity.MEDIUM
    if event_type == EventType.CREATED:
        return Severity.MEDIUM
    if event_type == EventType.MODIFIED:
        if is_critical and flags:
            return Severity.HIGH
        if is_critical:
            return Severity.MEDIUM
    return Severity.LOW


async def analyse_event(
    db: AsyncSession,
    file_path: str,
    event_type_str: str,
    baseline_id: int,
    ws_broadcaster: Callable[..., Awaitable[None]],
    dest_path: Optional[str] = None,
    recent_event_count: int = 1,
) -> Optional[Alert]:
    try:
        event_type = EventType(event_type_str.lower())
    except ValueError:
        event_type = EventType.MODIFIED

    bl = await db.get(Baseline, baseline_id)
    if bl is None:
        logger.error("Baseline %d not found", baseline_id)
        return None

    path = Path(file_path)
    root    = Path(bl.root_path)
    source_rel = str(path.relative_to(root)).replace("\\", "/") if path.is_relative_to(root) else path.name
    destination_path = Path(dest_path) if event_type == EventType.MOVED and dest_path else None
    destination_rel = (
        str(destination_path.relative_to(root)).replace("\\", "/")
        if destination_path and destination_path.is_relative_to(root)
        else source_rel
    )
    rel_str = destination_rel if event_type == EventType.MOVED else source_rel

    try:
        ignore_patterns = json.loads(bl.ignore_patterns or "[]")
    except json.JSONDecodeError:
        ignore_patterns = []
    if _is_ignored(rel_str, ignore_patterns):
        return None

    res = await db.execute(
        select(FileRecord).where(FileRecord.baseline_id == baseline_id, FileRecord.rel_path == source_rel)
    )
    fr: Optional[FileRecord] = res.scalar_one_or_none()

    observed_path = destination_path if destination_path else path
    new_hash: Optional[str] = _sha256_file(observed_path) if observed_path and observed_path.exists() else None
    old_hash: Optional[str] = fr.sha256 if fr else None

    # Watchdog can report the same save more than once. Avoid duplicate open
    # alerts for the same file, event type, and observed hash.
    duplicate_query = (
        select(Alert)
        .join(Event, Alert.event_id == Event.id)
        .where(
            Alert.status == AlertStatus.OPEN,
            Alert.file_record_id == (fr.id if fr else None),
            Event.event_type == event_type,
            Event.new_hash == new_hash,
            Event.file_path == file_path,
        )
        .order_by(Alert.created_at.desc())
    )
    duplicate = (await db.execute(duplicate_query)).scalars().first()
    if duplicate is not None:
        return duplicate

    if event_type == EventType.MODIFIED and new_hash and new_hash == old_hash:
        return None   # debounce noise

    diff_text = ""
    flags: list[str] = []
    if event_type in {EventType.MODIFIED, EventType.MOVED} and fr and fr.clean_copy_path and observed_path and observed_path.exists() and _is_text(observed_path):
        clean = Path(fr.clean_copy_path)
        if clean.exists():
            diff_text = _unified_diff(clean, observed_path)
            flags = _scan_suspicious(diff_text)

    sev = _severity(event_type, rel_str, flags, recent_event_count)

    event = Event(
        file_path=file_path, event_type=event_type,
        old_hash=old_hash, new_hash=new_hash,
        detected_at=datetime.now(timezone.utc), dest_path=dest_path,
    )
    db.add(event)
    await db.flush()

    alert = Alert(
        event_id=event.id, file_record_id=fr.id if fr else None,
        status=AlertStatus.OPEN, severity=sev,
        diff_text=diff_text or None,
        suspicious_flags=",".join(flags) or None,
        created_at=datetime.now(timezone.utc),
    )
    db.add(alert)
    await db.commit()
    await db.refresh(alert)
    logger.info("Alert %d | %s | %s | sev=%s", alert.id, event_type.value, rel_str, sev.value)

    await ws_broadcaster({
        "type": "alert",
        "data": {
            "alert_id": alert.id, "event_id": event.id,
            "file_path": file_path, "rel_path": rel_str,
            "event_type": event_type.value, "severity": sev.value,
            "status": AlertStatus.OPEN.value, "suspicious_flags": flags,
            "detected_at": event.detected_at.isoformat(),
            "diff_preview": diff_text[:500] if diff_text else None,
        },
    })
    return alert


async def get_diff_for_file(db: AsyncSession, file_record_id: int, current_path: str) -> dict:
    fr = await db.get(FileRecord, file_record_id)
    if fr is None:
        raise ValueError(f"FileRecord {file_record_id} not found")
    path = Path(current_path)
    diff_text = "(File does not exist on disk)"
    flags: list[str] = []
    new_hash: Optional[str] = None
    if path.exists():
        new_hash = _sha256_file(path)
        if fr.clean_copy_path:
            clean = Path(fr.clean_copy_path)
            if clean.exists() and _is_text(path):
                diff_text = _unified_diff(clean, path)
                flags = _scan_suspicious(diff_text)
    return {"file_id": fr.id, "rel_path": fr.rel_path, "old_sha256": fr.sha256, "new_sha256": new_hash, "diff_text": diff_text, "suspicious_flags": flags}


async def scan_baseline(
    db: AsyncSession,
    baseline_id: int,
    ws_broadcaster: Callable[..., Awaitable[None]],
) -> dict:
    """Perform an on-demand scan using the same analysis path as watchdog."""
    bl = await db.get(Baseline, baseline_id)
    if bl is None:
        raise ValueError(f"Baseline {baseline_id} not found")

    result = await db.execute(select(FileRecord).where(FileRecord.baseline_id == baseline_id))
    records = {record.rel_path: record for record in result.scalars().all()}
    root = Path(bl.root_path)
    try:
        ignore_patterns = json.loads(bl.ignore_patterns or "[]")
    except json.JSONDecodeError:
        ignore_patterns = []
    seen: set[str] = set()
    detected = 0
    deleted = 0
    added = 0

    for rel_path, record in records.items():
        current = root / rel_path
        seen.add(rel_path)
        if not current.exists():
            event = await analyse_event(
                db, str(current), "deleted", baseline_id, ws_broadcaster,
            )
            deleted += int(event is not None)
            detected += int(event is not None)
            continue
        if current.is_file() and _sha256_file(current) != record.sha256:
            event = await analyse_event(
                db, str(current), "modified", baseline_id, ws_broadcaster,
            )
            detected += int(event is not None)

    if root.exists():
        for dirpath, dirnames, filenames in os.walk(root):
            rel_dir = str(Path(dirpath).relative_to(root)).replace("\\", "/") if Path(dirpath) != root else ""
            dirnames[:] = [name for name in dirnames if not _is_ignored(f"{rel_dir}/{name}".lstrip("/"), ignore_patterns)]
            for filename in filenames:
                current = Path(dirpath) / filename
                rel_path = str(current.relative_to(root)).replace("\\", "/")
                if _is_ignored(rel_path, ignore_patterns):
                    continue
                if rel_path in seen:
                    continue
                event = await analyse_event(
                    db, str(current), "created", baseline_id, ws_broadcaster,
                )
                added += int(event is not None)
                detected += int(event is not None)

    return {
        "baseline_id": baseline_id,
        "scanned_files": len(records),
        "changes_detected": detected,
        "new_files": added,
        "deleted_files": deleted,
        "message": f"Scan complete. {detected} new or changed item(s) detected.",
    }
