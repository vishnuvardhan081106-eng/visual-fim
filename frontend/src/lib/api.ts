/**
 * api.ts  -  Visual FIM API client
 *
 * All communication with the FastAPI backend goes through this module.
 * Base URL is read from the VITE_API_URL env variable (default: http://localhost:8001).
 * WebSocket URL is read from VITE_WS_URL (default: ws://localhost:8001/ws/events).
 */

import { getAuthToken } from "@/lib/auth";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8001";
export const WS_URL =
  (import.meta.env.VITE_WS_URL as string | undefined) ?? "ws://localhost:8001/ws/events";

// ---------------------------------------------------------------------------
// Types (mirror backend schemas)
// ---------------------------------------------------------------------------
export type Severity = "low" | "medium" | "high" | "critical";
export type AlertStatus = "open" | "approved" | "restored" | "dismissed";
export type EventType = "modified" | "deleted" | "created" | "moved";

export interface BaselineRecord {
  id: number;
  root_path: string;
  created_at: string;
  master_hash: string;
  is_active: boolean;
  file_count: number;
  notes?: string | null;
}

export interface FileRecord {
  id: number;
  rel_path: string;
  sha256: string;
  size_bytes: number;
  permissions?: string | null;
  mtime?: string | null;
}

export interface FileTreeNode {
  name: string;
  rel_path: string;
  is_dir: boolean;
  status?: string | null;
  severity?: Severity | null;
  children: FileTreeNode[];
}

export interface EventRecord {
  id: number;
  file_path: string;
  event_type: EventType;
  old_hash?: string | null;
  new_hash?: string | null;
  detected_at: string;
  dest_path?: string | null;
}

export interface AlertRecord {
  id: number;
  event_id: number;
  file_record_id?: number | null;
  status: AlertStatus;
  severity: Severity;
  diff_text?: string | null;
  suspicious_flags?: string | null;
  created_at: string;
  resolved_at?: string | null;
  event?: EventRecord | null;
}

export interface AlertListResponse {
  total: number;
  items: AlertRecord[];
}

export interface DiffResponse {
  file_id: number;
  rel_path: string;
  old_sha256?: string | null;
  new_sha256?: string | null;
  diff_text: string;
  suspicious_flags: string[];
}

export interface ReportRecord {
  id: number;
  alert_ids: string;
  file_path?: string | null;
  generated_at: string;
  generated_by: string;
  title?: string | null;
}

export interface MonitorStatus {
  is_running: boolean;
  baseline_id?: number | null;
  watched_path?: string | null;
  uptime_seconds?: number | null;
}

export interface IntegrityResult {
  baseline_id: number;
  is_intact: boolean;
  expected_master_hash: string;
  computed_master_hash: string;
  message: string;
}

export interface ScanResult {
  baseline_id: number;
  scanned_files: number;
  changes_detected: number;
  new_files: number;
  deleted_files: number;
  message: string;
}

// ---------------------------------------------------------------------------
// HTTP helper
// ---------------------------------------------------------------------------
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path}`;
  const token = await getAuthToken();
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers ?? {}),
    },
    ...options,
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const json = await res.json();
      detail = json?.detail ?? detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }

  // 204 No Content
  if (res.status === 204) return undefined as unknown as T;
  return res.json();
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
export async function getHealth() {
  return request<{ status: string; monitor_running: boolean; ws_clients: number }>("/health");
}

// ---------------------------------------------------------------------------
// Baselines
// ---------------------------------------------------------------------------
export async function listBaselines(): Promise<BaselineRecord[]> {
  return request("/baseline");
}

export async function getBaseline(id: number): Promise<BaselineRecord> {
  return request(`/baseline/${id}`);
}

export async function createBaseline(payload: {
  root_path: string;
  notes?: string;
  ignore_patterns?: string[];
}): Promise<BaselineRecord> {
  return request("/baseline", { method: "POST", body: JSON.stringify(payload) });
}

export async function deleteBaseline(id: number): Promise<void> {
  return request(`/baseline/${id}`, { method: "DELETE" });
}

export async function getBaselineIntegrity(id: number): Promise<IntegrityResult> {
  return request(`/baseline/${id}/integrity`);
}

export async function scanBaseline(id: number): Promise<ScanResult> {
  return request(`/baseline/${id}/scan`, { method: "POST" });
}

export async function getBaselineFiles(id: number): Promise<FileRecord[]> {
  return request(`/baseline/${id}/files`);
}

export async function getBaselineTree(id: number): Promise<FileTreeNode> {
  return request(`/baseline/${id}/tree`);
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------
export interface AlertFilters {
  status?: AlertStatus;
  severity?: Severity;
  page?: number;
  page_size?: number;
}

export async function listAlerts(filters?: AlertFilters): Promise<AlertListResponse> {
  const params = new URLSearchParams();
  if (filters?.status) params.set("status", filters.status);
  if (filters?.severity) params.set("severity", filters.severity);
  if (filters?.page) params.set("page", String(filters.page));
  if (filters?.page_size) params.set("page_size", String(filters.page_size));
  const qs = params.toString();
  return request(`/alerts${qs ? `?${qs}` : ""}`);
}

export async function getAlert(id: number): Promise<AlertRecord> {
  return request(`/alerts/${id}`);
}

export async function getAlertDiff(id: number): Promise<DiffResponse> {
  return request(`/alerts/${id}/diff`);
}

export async function approveAlert(
  id: number,
  performed_by = "admin",
  notes?: string,
): Promise<AlertRecord> {
  return request(`/alerts/${id}/approve`, {
    method: "POST",
    body: JSON.stringify({ performed_by, notes }),
  });
}

export async function restoreAlert(
  id: number,
  performed_by = "admin",
  notes?: string,
): Promise<AlertRecord> {
  return request(`/alerts/${id}/restore`, {
    method: "POST",
    body: JSON.stringify({ performed_by, notes }),
  });
}

export async function dismissAlert(
  id: number,
  performed_by = "admin",
  notes?: string,
): Promise<AlertRecord> {
  return request(`/alerts/${id}/dismiss`, {
    method: "POST",
    body: JSON.stringify({ performed_by, notes }),
  });
}

// ---------------------------------------------------------------------------
// Monitor
// ---------------------------------------------------------------------------
export async function startMonitor(baseline_id: number): Promise<{ ok: boolean; message: string }> {
  return request("/monitor/start", { method: "POST", body: JSON.stringify({ baseline_id }) });
}

export async function stopMonitor(): Promise<{ ok: boolean; message: string }> {
  return request("/monitor/stop", { method: "POST", body: JSON.stringify({}) });
}

export async function getMonitorStatus(): Promise<MonitorStatus> {
  return request("/monitor/status");
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
export async function listReports(): Promise<ReportRecord[]> {
  return request("/reports");
}

export async function createReport(payload: {
  alert_ids: number[];
  title?: string;
  generated_by?: string;
}): Promise<ReportRecord> {
  return request("/reports", { method: "POST", body: JSON.stringify(payload) });
}

export async function downloadReport(id: number): Promise<void> {
  const token = await getAuthToken();
  const res = await fetch(`${API_BASE}/reports/${id}/pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Unable to download report (HTTP ${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `visual-fim-report-${id}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// WebSocket helpers
// ---------------------------------------------------------------------------
export type WsMessage =
  | {
      type: "alert";
      data: Omit<AlertRecord, "event"> & {
        rel_path: string;
        detected_at: string;
        diff_preview?: string;
      };
    }
  | { type: "status"; data: MonitorStatus }
  | { type: "pong" };

export function createFimWebSocket(
  onMessage: (msg: WsMessage) => void,
  onStatusChange?: (status: "connected" | "disconnected" | "reconnecting") => void,
): { close: () => void } {
  let ws: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let attempts = 0;
  let closed = false;

  async function connect() {
    if (closed) return;
    onStatusChange?.("reconnecting");
    let token: string;
    try {
      token = await getAuthToken();
    } catch {
      if (!closed) onStatusChange?.("disconnected");
      return;
    }
    if (closed) return;
    const separator = WS_URL.includes("?") ? "&" : "?";
    ws = new WebSocket(`${WS_URL}${separator}access_token=${encodeURIComponent(token)}`);

    ws.onopen = () => {
      attempts = 0;
      onStatusChange?.("connected");
      pingTimer = setInterval(() => {
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 25_000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as WsMessage;
        onMessage(msg);
      } catch {
        /* ignore malformed frames */
      }
    };

    ws.onclose = () => {
      clearInterval(pingTimer!);
      if (closed) return;
      onStatusChange?.("disconnected");
      attempts++;
      const delay = Math.min(3000 * Math.pow(1.5, attempts - 1), 30_000);
      reconnectTimer = setTimeout(connect, delay);
    };

    ws.onerror = () => ws?.close();
  }

  connect();

  return {
    close() {
      closed = true;
      clearInterval(pingTimer!);
      clearTimeout(reconnectTimer!);
      ws?.close();
    },
  };
}
