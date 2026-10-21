"""
modules/baseline.py  -  Module 1: Baseline Generation
Scans target directory, computes SHA-256 per file (chunk-read),
stores clean copies, and builds a tamper-detectable master hash.
"""
import fnmatch, hashlib, json, logging, os, shutil
from datetime import datetime, timezone
from pathlib import Path
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from config import CLEAN_COPY_DIR, HASH_CHUNK_BYTES
from models import Baseline, FileRecord

logger = logging.getLogger(__name__)


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(HASH_CHUNK_BYTES):
            h.update(chunk)
    return h.hexdigest()

def _sha256_str(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()

def _is_ignored(rel: str, patterns: list[str]) -> bool:
    for pat in patterns:
        if fnmatch.fnmatch(rel, pat):
            return True
        for part in Path(rel).parts:
            if fnmatch.fnmatch(part, pat):
                return True
    return False

def _perms(path: Path) -> str:
    try:
        return oct(os.stat(path).st_mode)[-3:]
    except OSError:
        return "???"

def _clean_dest(baseline_id: int, rel: str) -> Path:
    safe = rel.replace("/", "__").replace("\\", "__").lstrip("_")
    dest = CLEAN_COPY_DIR / str(baseline_id) / safe
    dest.parent.mkdir(parents=True, exist_ok=True)
    return dest


async def create_baseline(
    db: AsyncSession, root_path: str, ignore_patterns: list[str], notes: str | None = None,
) -> Baseline:
    root = Path(root_path).resolve()
    if not root.exists():
        raise FileNotFoundError(f"Path does not exist: {root}")
    if not root.is_dir():
        raise NotADirectoryError(f"Not a directory: {root}")

    await db.execute(
        update(Baseline)
        .where(Baseline.root_path == str(root), Baseline.is_active.is_(True))
        .values(is_active=False)
    )

    bl = Baseline(
        root_path=str(root),
        master_hash="",
        is_active=True,
        notes=notes,
        ignore_patterns=json.dumps(ignore_patterns),
    )
    db.add(bl)
    await db.flush()

    records: list[FileRecord] = []
    manifest: list[str] = []

    for dirpath, dirnames, filenames in os.walk(root):
        cur = Path(dirpath)
        dirnames[:] = [d for d in dirnames if not _is_ignored(str((cur/d).relative_to(root)), ignore_patterns)]
        for fname in sorted(filenames):
            fp  = cur / fname
            rel = str(fp.relative_to(root)).replace("\\", "/")
            if _is_ignored(rel, ignore_patterns):
                continue
            try:
                sha   = _sha256_file(fp)
                stat  = fp.stat()
                dest  = _clean_dest(bl.id, rel)
                shutil.copy2(fp, dest)
                records.append(FileRecord(
                    baseline_id=bl.id, rel_path=rel, sha256=sha,
                    size_bytes=stat.st_size, permissions=_perms(fp),
                    mtime=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc),
                    clean_copy_path=str(dest),
                ))
                manifest.append(f"{rel}:{sha}")
            except (PermissionError, OSError) as exc:
                logger.warning("Skipping %s: %s", fp, exc)

    db.add_all(records)
    manifest.sort()
    bl.master_hash = _sha256_str("\n".join(manifest))
    bl.file_count  = len(records)
    await db.commit()
    await db.refresh(bl)
    logger.info("Baseline %d created: %d files", bl.id, bl.file_count)
    return bl


async def verify_baseline_integrity(db: AsyncSession, baseline_id: int) -> dict:
    bl = await db.get(Baseline, baseline_id)
    if bl is None:
        raise ValueError(f"Baseline {baseline_id} not found")
    res = await db.execute(
        select(FileRecord).where(FileRecord.baseline_id == baseline_id).order_by(FileRecord.rel_path)
    )
    manifest = [f"{r.rel_path}:{r.sha256}" for r in res.scalars()]
    computed = _sha256_str("\n".join(manifest))
    intact   = computed == bl.master_hash
    return {
        "baseline_id": baseline_id,
        "is_intact": intact,
        "expected_master_hash": bl.master_hash,
        "computed_master_hash": computed,
        "message": "Baseline is intact." if intact else "TAMPERED! Master hash mismatch.",
    }
