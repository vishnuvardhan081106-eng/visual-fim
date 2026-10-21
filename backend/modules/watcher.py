"""
modules/watcher.py
Module 2 – Real-Time File Monitoring

Responsibilities:
  1. Register OS-level filesystem listeners via watchdog.
  2. Filter noise (editor temp files, swap files, ignored patterns).
  3. Debounce burst events (multiple saves within DEBOUNCE_MS) into one.
  4. Place cleaned events on an asyncio queue.
  5. Consume the queue and call Module 3 (detector.analyse_event) for each event.
  6. Auto-restart the watcher if it stops.
  7. Run a periodic full re-scan as a safety net.
"""
import asyncio
import logging
import time
from pathlib import Path

from watchdog.events import (
    FileCreatedEvent,
    FileDeletedEvent,
    FileModifiedEvent,
    FileMovedEvent,
    FileSystemEvent,
    FileSystemEventHandler,
)
from watchdog.observers import Observer

from config import DEBOUNCE_MS, RESCAN_INTERVAL_SEC
from modules.detector import analyse_event

logger = logging.getLogger(__name__)

# Temp / swap file patterns to silently drop.
_NOISE_SUFFIXES = {".swp", ".tmp", ".part", ".bak", ".orig", "~"}
_NOISE_PREFIXES = {"~", ".#", "#"}


def _is_noise(path_str: str) -> bool:
    p = Path(path_str)
    name = p.name
    suffix = p.suffix.lower()
    if suffix in _NOISE_SUFFIXES:
        return True
    for prefix in _NOISE_PREFIXES:
        if name.startswith(prefix):
            return True
    return False


# ──────────────────────────────────────────────
# Debounce buffer
# ──────────────────────────────────────────────
class DebounceBuffer:
    """
    Collects (path, event_type) pairs.  When a path is seen again within
    DEBOUNCE_MS of its first hit, the later event overrides (last-wins).
    A background task flushes matured entries to the output queue.
    """

    def __init__(self, window_ms: int, output_queue: asyncio.Queue):
        self._window = window_ms / 1000.0   # convert to seconds
        self._pending: dict[str, tuple[str, str | None, float]] = {}
        # {path: (event_type, dest_path, first_seen_ts)}
        self._queue = output_queue
        self._lock = asyncio.Lock()

    async def push(self, path: str, event_type: str, dest_path: str | None = None):
        async with self._lock:
            self._pending[path] = (event_type, dest_path, time.monotonic())

    async def flush_loop(self):
        """Continuously move matured events to the output queue."""
        while True:
            await asyncio.sleep(self._window / 2)
            now = time.monotonic()
            async with self._lock:
                matured = [
                    (path, etype, dpath)
                    for path, (etype, dpath, ts) in list(self._pending.items())
                    if now - ts >= self._window
                ]
                for path, etype, dpath in matured:
                    del self._pending[path]
                    await self._queue.put((path, etype, dpath))


# ──────────────────────────────────────────────
# Watchdog event handler
# ──────────────────────────────────────────────
class FIMEventHandler(FileSystemEventHandler):
    """Bridges synchronous watchdog callbacks into the async debounce buffer."""

    def __init__(self, loop: asyncio.AbstractEventLoop, buffer: DebounceBuffer):
        super().__init__()
        self._loop = loop
        self._buffer = buffer
        self._recent_event_times: list[float] = []

    def _schedule(self, path: str, event_type: str, dest_path: str | None = None):
        if _is_noise(path):
            return
        self._recent_event_times.append(time.monotonic())
        # Keep only last 60s of event timestamps.
        cutoff = time.monotonic() - 60
        self._recent_event_times = [t for t in self._recent_event_times if t > cutoff]
        asyncio.run_coroutine_threadsafe(
            self._buffer.push(path, event_type, dest_path), self._loop
        )

    def on_modified(self, event: FileSystemEvent):
        if not event.is_directory:
            self._schedule(event.src_path, "modified")

    def on_created(self, event: FileSystemEvent):
        if not event.is_directory:
            self._schedule(event.src_path, "created")

    def on_deleted(self, event: FileSystemEvent):
        if not event.is_directory:
            self._schedule(event.src_path, "deleted")

    def on_moved(self, event: FileMovedEvent):
        if not event.is_directory:
            # Preserve the source and destination as one first-class move
            # event so the dashboard can explain the rename/move directly.
            self._schedule(event.src_path, "moved", event.dest_path)

    @property
    def recent_event_count(self) -> int:
        """Count events in the last debounce window (for CRITICAL severity detection)."""
        cutoff = time.monotonic() - (DEBOUNCE_MS / 1000.0)
        return sum(1 for t in self._recent_event_times if t > cutoff)


# ──────────────────────────────────────────────
# Monitor State (singleton held in app state)
# ──────────────────────────────────────────────
class FileMonitor:
    """
    Manages the watchdog observer, debounce buffer, and event consumer.
    One instance per application; controlled via /monitor/* endpoints.
    """

    def __init__(self):
        self.is_running = False
        self.baseline_id: int | None = None
        self.watched_path: str | None = None
        self._start_time: float | None = None

        self._observer: Observer | None = None
        self._event_queue: asyncio.Queue = asyncio.Queue()
        self._buffer: DebounceBuffer | None = None
        self._handler: FIMEventHandler | None = None

        # Tasks
        self._flush_task: asyncio.Task | None = None
        self._consumer_task: asyncio.Task | None = None
        self._rescan_task: asyncio.Task | None = None

        # Injected dependencies (set at startup)
        self._db_session_factory = None
        self._ws_broadcaster = None

    def configure(self, db_session_factory, ws_broadcaster):
        """Inject the async DB session factory and WebSocket broadcaster."""
        self._db_session_factory = db_session_factory
        self._ws_broadcaster = ws_broadcaster

    async def start(self, baseline_id: int, watched_path: str) -> None:
        if self.is_running:
            await self.stop()

        watched = Path(watched_path).resolve()
        if not watched.exists() or not watched.is_dir():
            raise ValueError(f"Watched path is not a directory: {watched}")

        self.baseline_id = baseline_id
        self.watched_path = str(watched)
        self._start_time = time.monotonic()

        loop = asyncio.get_running_loop()
        self._event_queue = asyncio.Queue()
        self._buffer = DebounceBuffer(DEBOUNCE_MS, self._event_queue)
        self._handler = FIMEventHandler(loop, self._buffer)

        self._observer = Observer()
        try:
            self._observer.schedule(self._handler, str(watched), recursive=True)
            self._observer.start()
        except Exception:
            self._observer = None
            self.baseline_id = None
            self.watched_path = None
            self._start_time = None
            raise

        self._flush_task = asyncio.create_task(self._buffer.flush_loop(), name="fim-flush")
        self._consumer_task = asyncio.create_task(self._consume_events(), name="fim-consumer")
        self._rescan_task = asyncio.create_task(self._periodic_rescan(), name="fim-rescan")

        self.is_running = True
        logger.info("FileMonitor started: baseline=%d path=%s", baseline_id, watched_path)

    async def stop(self) -> None:
        if self._observer:
            self._observer.stop()
            self._observer.join(timeout=5)
            self._observer = None

        for task in (self._flush_task, self._consumer_task, self._rescan_task):
            if task and not task.done():
                task.cancel()

        self.is_running = False
        self.baseline_id = None
        self.watched_path = None
        self._start_time = None
        logger.info("FileMonitor stopped.")

    @property
    def uptime_seconds(self) -> float | None:
        if self._start_time and self.is_running:
            return time.monotonic() - self._start_time
        return None

    # ── Internal tasks ──

    async def _consume_events(self):
        """Pull events from the debounced queue and hand them to the detector."""
        while True:
            try:
                path, event_type, dest_path = await self._event_queue.get()
                async with self._db_session_factory() as db:
                    await analyse_event(
                        db=db,
                        file_path=path,
                        event_type_str=event_type,
                        baseline_id=self.baseline_id,
                        ws_broadcaster=self._ws_broadcaster,
                        dest_path=dest_path,
                        recent_event_count=self._handler.recent_event_count if self._handler else 1,
                    )
                self._event_queue.task_done()
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.exception("Error consuming event: %s", exc)

    async def _periodic_rescan(self):
        """
        Full directory rescan every RESCAN_INTERVAL_SEC seconds.
        This catches any events missed by the watcher (e.g., race conditions).
        """
        while True:
            try:
                await asyncio.sleep(RESCAN_INTERVAL_SEC)
                if not self.watched_path or not self.baseline_id:
                    continue

                logger.info("Periodic re-scan: %s", self.watched_path)
                import os
                from pathlib import Path as _Path
                from sqlalchemy import select as _sel
                from models import FileRecord as _FR, Baseline as _BL

                async with self._db_session_factory() as db:
                    # Fetch all baseline file records.
                    result = await db.execute(
                        _sel(_FR).where(_FR.baseline_id == self.baseline_id)
                    )
                    records = {r.rel_path: r for r in result.scalars().all()}

                    root = _Path(self.watched_path)
                    for dirpath, _, filenames in os.walk(root):
                        for fname in filenames:
                            fp = _Path(dirpath) / fname
                            rel = str(fp.relative_to(root)).replace("\\", "/")
                            if rel not in records:
                                # New file discovered; queue a created event.
                                await self._event_queue.put((str(fp), "created", None))

                    # Check for deleted files (in baseline but missing on disk).
                    for rel_path, rec in records.items():
                        fp = root / rel_path
                        if not fp.exists():
                            await self._event_queue.put((str(fp), "deleted", None))

            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.exception("Periodic rescan error: %s", exc)


# Module-level singleton.
file_monitor = FileMonitor()
