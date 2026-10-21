"""Neon Managed Auth verification for the FastAPI API.

The browser signs users in through Managed Better Auth and sends a short-lived
Ed25519 JWT to this API. The API verifies the signature against Neon's JWKS
endpoint before allowing access to the FIM workspace.
"""
from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import jwt
from fastapi import Depends, HTTPException, status, WebSocket
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

from config import NEON_AUTH_BASE_URL, NEON_AUTH_JWKS_URL


bearer_scheme = HTTPBearer(auto_error=False)
_jwks_client: PyJWKClient | None = (
    PyJWKClient(NEON_AUTH_JWKS_URL) if NEON_AUTH_JWKS_URL else None
)
_auth_url_parts = urlsplit(NEON_AUTH_BASE_URL)
_auth_issuer = (
    f"{_auth_url_parts.scheme}://{_auth_url_parts.netloc}"
    if _auth_url_parts.scheme and _auth_url_parts.netloc
    else NEON_AUTH_BASE_URL.rstrip("/")
)


def _auth_configuration_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Neon Auth is not configured on the API.",
    )


def _decode_token(token: str) -> dict[str, Any]:
    if not NEON_AUTH_BASE_URL or not NEON_AUTH_JWKS_URL or _jwks_client is None:
        raise _auth_configuration_error()

    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["EdDSA"],
            issuer=_auth_issuer,
            options={"verify_aud": False},
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    if not claims.get("sub"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has no user identity.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return claims


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    """FastAPI dependency used by every protected REST endpoint."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _decode_token(credentials.credentials)


def user_label(user: dict[str, Any]) -> str:
    """Return a stable, human-readable identity for the audit trail."""
    return str(user.get("email") or user.get("name") or user.get("sub"))


async def authenticate_websocket(ws: WebSocket) -> dict[str, Any] | None:
    """Authenticate the browser WebSocket using a short-lived query token."""
    token = ws.query_params.get("access_token")
    if not token:
        await ws.close(code=1008, reason="Authentication required")
        return None
    try:
        return _decode_token(token)
    except HTTPException:
        await ws.close(code=1008, reason="Invalid authentication token")
        return None
