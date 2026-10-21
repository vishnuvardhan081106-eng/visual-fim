"""
main.py  -  Visual FIM FastAPI application entry point.

Startup sequence:
  1. Create all database tables (idempotent).
  2. Wire FileMonitor with DB session factory and WebSocket broadcaster.
  3. Launch WS ping-loop background task.
  4. Register all routers.
  5. Configure CORS from the explicit browser origins in the environment.
"""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import APP_HOST, APP_PORT, CORS_ORIGINS, DEBUG
from database import init_db, AsyncSessionLocal
from routers import baseline, alerts, reports, monitor
from routers.ws import router as ws_router, manager as ws_manager, _ping_loop
from modules.watcher import file_monitor
from auth import get_current_user

logging.basicConfig(
    level=logging.DEBUG if DEBUG else logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger("visual_fim")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # ---- Startup ----
    logger.info("Visual FIM starting up...")
    await init_db()
    logger.info("Database tables ready.")

    file_monitor.configure(
        db_session_factory=AsyncSessionLocal,
        ws_broadcaster=ws_manager.broadcast,
    )
    logger.info("FileMonitor configured.")

    ping_task = asyncio.create_task(_ping_loop(), name="ws-ping")
    logger.info("WS ping loop started.")
    logger.info("Visual FIM ready.  Docs at http://%s:%d/docs", APP_HOST, APP_PORT)

    yield  # -- application runs --

    # ---- Shutdown ----
    logger.info("Visual FIM shutting down...")
    ping_task.cancel()
    try:
        await ping_task
    except asyncio.CancelledError:
        pass
    await file_monitor.stop()


def create_app() -> FastAPI:
    app = FastAPI(
        title="Visual FIM API",
        description=(
            "Real-Time, Hash-Based File Integrity Monitor with Visual Diff Analysis. "
            "Ethical Hacking Capstone -- ITA1422, SIMATS Engineering."
        ),
        version="1.0.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Every FIM operation requires an authenticated Neon Auth user. Health
    # remains public for process/liveness checks.
    protected = [Depends(get_current_user)]
    app.include_router(baseline.router, dependencies=protected)
    app.include_router(alerts.router, dependencies=protected)
    app.include_router(reports.router, dependencies=protected)
    app.include_router(monitor.router, dependencies=protected)
    app.include_router(ws_router)

    @app.get("/health", tags=["Health"])
    async def health():
        return {
            "status": "ok",
            "monitor_running": file_monitor.is_running,
            "ws_clients": ws_manager.connection_count,
        }

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=APP_HOST,
        port=APP_PORT,
        reload=DEBUG,
        log_level="debug" if DEBUG else "info",
    )
