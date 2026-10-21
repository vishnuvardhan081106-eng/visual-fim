"""
config.py  -  Visual FIM backend configuration
All values are read from backend/.env (or real environment variables).
"""
import os
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from dotenv import load_dotenv

_REPO_ROOT = Path(__file__).resolve().parent.parent   # repo root

# Neon deploy writes the real branch credentials to the root `.env.local`.
# Load it first so the checked-in-safe backend/.env placeholders never mask
# the provisioned connection string. Existing process environment variables
# still take precedence because python-dotenv does not override by default.
load_dotenv(_REPO_ROOT / ".env.local")
load_dotenv(Path(__file__).parent / ".env")

# -- Database ------------------------------------------------------------------
_raw_database_url: str = os.getenv(
    "DATABASE_URL",
    "postgresql+asyncpg://fim_user:fim_pass@localhost:5432/visual_fim",
)

# Neon injects a normal PostgreSQL URL. SQLAlchemy's async engine needs the
# asyncpg dialect explicitly, so normalize only the scheme and preserve the
# complete host, credentials, database, and query parameters.
if _raw_database_url.startswith("postgres://"):
    DATABASE_URL = _raw_database_url.replace("postgres://", "postgresql+asyncpg://", 1)
elif _raw_database_url.startswith("postgresql://"):
    DATABASE_URL = _raw_database_url.replace("postgresql://", "postgresql+asyncpg://", 1)
else:
    DATABASE_URL = _raw_database_url

# `channel_binding` and `sslmode` are libpq/psycopg options, not asyncpg
# connect arguments. Preserve Neon TLS by translating `sslmode=require` to
# asyncpg's `ssl=require` option.
_db_parts = urlsplit(DATABASE_URL)
_db_query: list[tuple[str, str]] = []
for _key, _value in parse_qsl(_db_parts.query, keep_blank_values=True):
    if _key == "channel_binding":
        continue
    if _key == "sslmode":
        if _value.lower() != "disable":
            _db_query.append(("ssl", _value))
        continue
    _db_query.append((_key, _value))
DATABASE_URL = urlunsplit(_db_parts._replace(query=urlencode(_db_query)))

# -- Server --------------------------------------------------------------------
APP_HOST: str = os.getenv("APP_HOST", "0.0.0.0")
APP_PORT: int = int(os.getenv("APP_PORT", "8001"))
DEBUG: bool   = os.getenv("DEBUG", "true").lower() == "true"

# Comma-separated browser origins. Keep this explicit in production.
CORS_ORIGINS: list[str] = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:8080,http://127.0.0.1:8080"
    ).split(",")
    if origin.strip()
]

# -- Storage (kept outside the monitored directory) ----------------------------

def _storage_path(name: str, default: Path) -> Path:
    configured = Path(os.getenv(name, str(default)))
    return configured if configured.is_absolute() else (_REPO_ROOT / configured).resolve()

CLEAN_COPY_DIR:     Path = _storage_path("CLEAN_COPY_DIR",     _REPO_ROOT / "fim_store" / "clean_copies")
BASELINE_STORE_DIR: Path = _storage_path("BASELINE_STORE_DIR", _REPO_ROOT / "fim_store" / "baselines")
REPORTS_DIR:        Path = _storage_path("REPORTS_DIR",        _REPO_ROOT / "fim_store" / "reports")

# -- Hashing / monitoring ------------------------------------------------------
HASH_CHUNK_BYTES:    int = 65_536
DEBOUNCE_MS:         int = int(os.getenv("DEBOUNCE_MS",         "500"))
RESCAN_INTERVAL_SEC: int = int(os.getenv("RESCAN_INTERVAL_SEC", "300"))

# -- Security ------------------------------------------------------------------
SECRET_KEY: str = os.getenv("SECRET_KEY", "CHANGE_ME_BEFORE_PRODUCTION_32CHARS!!")

# -- Managed Neon Auth ---------------------------------------------------------
# These values are injected into the root .env.local by `neon deploy` after
# `auth: true` is enabled in neon.ts. They are intentionally required at
# request time rather than replaced with placeholders.
NEON_AUTH_BASE_URL: str = os.getenv("NEON_AUTH_BASE_URL", "")
NEON_AUTH_JWKS_URL: str = os.getenv("NEON_AUTH_JWKS_URL", "")

# -- Detection rules -----------------------------------------------------------
SUSPICIOUS_PATTERNS: list[str] = [
    r"eval\s*\(",
    r"exec\s*\(",
    r"base64_decode\s*\(",
    r"base64\.b64decode",
    r"send_mail\s*\(",
    r"smtp\.sendmail",
    r"requests\.post",
    r"curl\s+-",
    r"wget\s+http",
    r"__import__\s*\(",
    r"os\.system\s*\(",
    r"subprocess\.(?:call|run|Popen)\s*\(",
    r"chr\(\d+\)\s*\+",
    r"\\x[0-9a-fA-F]{2}",
    r"https?://\d{1,3}\.\d{1,3}\.\d{1,3}",
]

CRITICAL_FILE_PATTERNS: list[str] = [
    "login", "auth", "passwd", "shadow", "config",
    ".env", "settings", "database", "db", ".htaccess",
    "wp-config", "nginx.conf", "apache",
]

# Ensure storage directories exist at import time.
for _d in (CLEAN_COPY_DIR, BASELINE_STORE_DIR, REPORTS_DIR):
    _d.mkdir(parents=True, exist_ok=True)
