"""
models.py  -  SQLAlchemy ORM models for Visual FIM.

Tables:
  baselines  - one per baselining run
  files      - one file per baseline entry
  events     - raw filesystem events detected by the watcher
  alerts     - analysis result per event (severity, diff, flags)
  actions    - immutable audit trail of approve/restore/dismiss decisions
  reports    - generated PDF incident reports
"""
import enum
from datetime import datetime, timezone
from sqlalchemy import (
    BigInteger, Boolean, DateTime, Enum, ForeignKey,
    Integer, String, Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from database import Base


class AlertStatus(str, enum.Enum):
    OPEN      = "open"
    APPROVED  = "approved"
    RESTORED  = "restored"
    DISMISSED = "dismissed"


class Severity(str, enum.Enum):
    LOW      = "low"
    MEDIUM   = "medium"
    HIGH     = "high"
    CRITICAL = "critical"


class EventType(str, enum.Enum):
    MODIFIED = "modified"
    DELETED  = "deleted"
    CREATED  = "created"
    MOVED    = "moved"


class ActionType(str, enum.Enum):
    APPROVE = "approve"
    RESTORE = "restore"
    DISMISS = "dismiss"


class Baseline(Base):
    __tablename__ = "baselines"
    id:          Mapped[int]        = mapped_column(Integer, primary_key=True, autoincrement=True)
    root_path:   Mapped[str]        = mapped_column(String(2048), nullable=False)
    created_at:  Mapped[datetime]   = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    master_hash: Mapped[str]        = mapped_column(String(64), nullable=False)
    is_active:   Mapped[bool]       = mapped_column(Boolean, default=True)
    file_count:  Mapped[int]        = mapped_column(Integer, default=0)
    notes:       Mapped[str | None] = mapped_column(Text, nullable=True)
    ignore_patterns: Mapped[str]    = mapped_column(Text, default="[]", nullable=False)
    files: Mapped[list["FileRecord"]] = relationship("FileRecord", back_populates="baseline", cascade="all, delete-orphan")


class FileRecord(Base):
    __tablename__ = "files"
    id:              Mapped[int]           = mapped_column(Integer, primary_key=True, autoincrement=True)
    baseline_id:     Mapped[int]           = mapped_column(Integer, ForeignKey("baselines.id", ondelete="CASCADE"), nullable=False)
    rel_path:        Mapped[str]           = mapped_column(String(4096), nullable=False)
    sha256:          Mapped[str]           = mapped_column(String(64), nullable=False)
    size_bytes:      Mapped[int]           = mapped_column(BigInteger, default=0)
    permissions:     Mapped[str | None]    = mapped_column(String(16), nullable=True)
    mtime:           Mapped[datetime|None] = mapped_column(DateTime(timezone=True), nullable=True)
    clean_copy_path: Mapped[str | None]    = mapped_column(String(4096), nullable=True)
    baseline: Mapped["Baseline"]    = relationship("Baseline", back_populates="files")
    alerts:   Mapped[list["Alert"]] = relationship("Alert", back_populates="file_record")


class Event(Base):
    __tablename__ = "events"
    id:          Mapped[int]        = mapped_column(Integer, primary_key=True, autoincrement=True)
    file_path:   Mapped[str]        = mapped_column(String(4096), nullable=False)
    event_type:  Mapped[EventType]  = mapped_column(Enum(EventType), nullable=False)
    old_hash:    Mapped[str | None] = mapped_column(String(64), nullable=True)
    new_hash:    Mapped[str | None] = mapped_column(String(64), nullable=True)
    detected_at: Mapped[datetime]   = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    dest_path:   Mapped[str | None] = mapped_column(String(4096), nullable=True)
    alert: Mapped["Alert | None"] = relationship("Alert", back_populates="event", uselist=False)


class Alert(Base):
    __tablename__ = "alerts"
    id:               Mapped[int]           = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_id:         Mapped[int]           = mapped_column(Integer, ForeignKey("events.id", ondelete="CASCADE"), nullable=False)
    file_record_id:   Mapped[int | None]    = mapped_column(Integer, ForeignKey("files.id", ondelete="SET NULL"), nullable=True)
    status:           Mapped[AlertStatus]   = mapped_column(Enum(AlertStatus), default=AlertStatus.OPEN)
    severity:         Mapped[Severity]      = mapped_column(Enum(Severity), nullable=False)
    diff_text:        Mapped[str | None]    = mapped_column(Text, nullable=True)
    suspicious_flags: Mapped[str | None]    = mapped_column(Text, nullable=True)
    created_at:       Mapped[datetime]      = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    resolved_at:      Mapped[datetime|None] = mapped_column(DateTime(timezone=True), nullable=True)
    event:       Mapped["Event"]              = relationship("Event", back_populates="alert")
    file_record: Mapped["FileRecord | None"]  = relationship("FileRecord", back_populates="alerts")
    actions:     Mapped[list["Action"]]       = relationship("Action", back_populates="alert", cascade="all, delete-orphan")


class Action(Base):
    __tablename__ = "actions"
    id:           Mapped[int]        = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id:     Mapped[int]        = mapped_column(Integer, ForeignKey("alerts.id", ondelete="CASCADE"), nullable=False)
    action_type:  Mapped[ActionType] = mapped_column(Enum(ActionType), nullable=False)
    performed_by: Mapped[str]        = mapped_column(String(256), default="admin")
    performed_at: Mapped[datetime]   = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    notes:        Mapped[str | None] = mapped_column(Text, nullable=True)
    alert: Mapped["Alert"] = relationship("Alert", back_populates="actions")


class Report(Base):
    __tablename__ = "reports"
    id:           Mapped[int]        = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_ids:    Mapped[str]        = mapped_column(Text, nullable=False)
    file_path:    Mapped[str | None] = mapped_column(String(4096), nullable=True)
    generated_at: Mapped[datetime]   = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    generated_by: Mapped[str]        = mapped_column(String(256), default="admin")
    title:        Mapped[str | None] = mapped_column(String(512), nullable=True)
