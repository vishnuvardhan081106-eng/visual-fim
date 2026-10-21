"""
schemas.py  -  Pydantic v2 request / response schemas for Visual FIM API.
"""
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field
from models import ActionType, AlertStatus, EventType, Severity


class OKResponse(BaseModel):
    ok: bool = True
    message: str = "success"

# -- Baseline ------------------------------------------------------------------
class BaselineCreateRequest(BaseModel):
    root_path: str
    notes: Optional[str] = None
    ignore_patterns: list[str] = Field(default_factory=lambda: [
        ".git", "node_modules", "__pycache__", "*.pyc", "*.swp", "*.tmp", "~*",
    ])

class BaselineResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    root_path: str
    created_at: datetime
    master_hash: str
    is_active: bool
    file_count: int
    notes: Optional[str] = None

class BaselineIntegrityResponse(BaseModel):
    baseline_id: int
    is_intact: bool
    expected_master_hash: str
    computed_master_hash: str
    message: str

class BaselineScanResponse(BaseModel):
    baseline_id: int
    scanned_files: int
    changes_detected: int
    new_files: int
    deleted_files: int
    message: str

class FileRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    rel_path: str
    sha256: str
    size_bytes: int
    permissions: Optional[str] = None
    mtime: Optional[datetime] = None

# -- File tree -----------------------------------------------------------------
class FileTreeNode(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    name: str
    rel_path: str
    is_dir: bool
    status: Optional[str] = None
    severity: Optional[str] = None
    children: list["FileTreeNode"] = Field(default_factory=list)

FileTreeNode.model_rebuild()

# -- Events --------------------------------------------------------------------
class EventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    file_path: str
    event_type: EventType
    old_hash: Optional[str] = None
    new_hash: Optional[str] = None
    detected_at: datetime
    dest_path: Optional[str] = None

# -- Alerts --------------------------------------------------------------------
class AlertResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    event_id: int
    file_record_id: Optional[int] = None
    status: AlertStatus
    severity: Severity
    diff_text: Optional[str] = None
    suspicious_flags: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None
    event: Optional[EventResponse] = None

class AlertListResponse(BaseModel):
    total: int
    items: list[AlertResponse]

# -- Diff ----------------------------------------------------------------------
class DiffResponse(BaseModel):
    file_id: int
    rel_path: str
    old_sha256: Optional[str] = None
    new_sha256: Optional[str] = None
    diff_text: str
    suspicious_flags: list[str]

# -- Actions -------------------------------------------------------------------
class ActionRequest(BaseModel):
    notes: Optional[str] = None
    performed_by: str = "admin"

class ActionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    alert_id: int
    action_type: ActionType
    performed_by: str
    performed_at: datetime
    notes: Optional[str] = None

# -- Reports -------------------------------------------------------------------
class ReportCreateRequest(BaseModel):
    alert_ids: list[int] = Field(..., min_length=1)
    title: Optional[str] = "Visual FIM Incident Report"
    generated_by: str = "admin"

class ReportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    alert_ids: str
    file_path: Optional[str] = None
    generated_at: datetime
    generated_by: str
    title: Optional[str] = None

# -- Monitor -------------------------------------------------------------------
class MonitorStartRequest(BaseModel):
    baseline_id: int

class MonitorStatusResponse(BaseModel):
    is_running: bool
    baseline_id: Optional[int] = None
    watched_path: Optional[str] = None
    uptime_seconds: Optional[float] = None
