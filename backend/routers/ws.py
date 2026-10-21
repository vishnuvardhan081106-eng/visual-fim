"""
routers/ws.py
WebSocket endpoint for real-time event streaming to the React frontend.

Protocol:
  - Client connects to  ws://host:8000/ws/events
  - Server sends JSON messages with shape: { "type": str, "data": {} }
  - Types: "alert" | "ping" | "status"
  - Client can send "ping" and will receive "pong" back.
"""
import asyncio
import json
import logging
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from auth import authenticate_websocket

logger = logging.getLogger(__name__)
router = APIRouter(tags=["WebSocket"])


# ──────────────────────────────────────────────
# Connection Manager
# ──────────────────────────────────────────────
class ConnectionManager:
    """Tracks all active WebSocket connections and provides a broadcast method."""

    def __init__(self):
        self._connections: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self._connections.append(ws)
        logger.info("WS client connected (total: %d)", len(self._connections))

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self._connections:
            self._connections.remove(ws)
        logger.info("WS client disconnected (total: %d)", len(self._connections))

    async def broadcast(self, payload: dict[str, Any]) -> None:
        """Send a JSON payload to all connected clients, silently drop broken ones."""
        dead: list[WebSocket] = []
        message = json.dumps(payload)
        for ws in list(self._connections):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    @property
    def connection_count(self) -> int:
        return len(self._connections)


# Module-level singleton — imported by main.py to wire into FileMonitor.
manager = ConnectionManager()


# ──────────────────────────────────────────────
# Ping task (keeps connections alive)
# ──────────────────────────────────────────────
async def _ping_loop():
    """Send a ping frame every 30 seconds to prevent idle connection timeouts."""
    while True:
        await asyncio.sleep(30)
        if manager.connection_count > 0:
            await manager.broadcast({"type": "ping", "data": {}})


# ──────────────────────────────────────────────
# WebSocket Route
# ──────────────────────────────────────────────
@router.websocket("/ws/events")
async def websocket_events(ws: WebSocket):
    """
    Primary real-time channel.
    On connect: sends a welcome status message.
    On receive: handles "ping" → replies "pong".
    On disconnect: cleans up gracefully.
    """
    user = await authenticate_websocket(ws)
    if user is None:
        return

    await manager.connect(ws)

    # Send initial status.
    from modules.watcher import file_monitor
    await ws.send_text(json.dumps({
        "type": "status",
        "data": {
            "is_monitoring": file_monitor.is_running,
            "baseline_id": file_monitor.baseline_id,
            "watched_path": file_monitor.watched_path,
            "connected_clients": manager.connection_count,
        },
    }))

    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue

            if msg.get("type") == "ping":
                await ws.send_text(json.dumps({"type": "pong", "data": {}}))

    except WebSocketDisconnect:
        manager.disconnect(ws)
    except Exception as exc:
        logger.exception("WS error: %s", exc)
        manager.disconnect(ws)
