/**
 * useFimApi.ts  -  React Query hooks for all Visual FIM API endpoints.
 * Import these in any view component to replace mock data with live data.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as api from "@/lib/api";

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------
export const QK = {
  health: () => ["health"] as const,
  baselines: () => ["baselines"] as const,
  baseline: (id: number) => ["baseline", id] as const,
  tree: (id: number) => ["tree", id] as const,
  integrity: (id: number) => ["integrity", id] as const,
  files: (id: number) => ["files", id] as const,
  alerts: (f?: api.AlertFilters) => ["alerts", f] as const,
  alert: (id: number) => ["alert", id] as const,
  alertDiff: (id: number) => ["alertDiff", id] as const,
  reports: () => ["reports"] as const,
  monitor: () => ["monitor"] as const,
};

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
export function useHealth() {
  return useQuery({ queryKey: QK.health(), queryFn: api.getHealth, refetchInterval: 10_000 });
}

// ---------------------------------------------------------------------------
// Baselines
// ---------------------------------------------------------------------------
export function useBaselines() {
  return useQuery({ queryKey: QK.baselines(), queryFn: api.listBaselines });
}

export function useBaseline(id: number) {
  return useQuery({ queryKey: QK.baseline(id), queryFn: () => api.getBaseline(id), enabled: !!id });
}

export function useBaselineTree(id: number | null | undefined) {
  return useQuery({
    queryKey: QK.tree(id!),
    queryFn: () => api.getBaselineTree(id!),
    enabled: !!id,
    refetchInterval: 15_000,
  });
}

export function useBaselineIntegrity(id: number | null | undefined) {
  return useQuery({
    queryKey: QK.integrity(id!),
    queryFn: () => api.getBaselineIntegrity(id!),
    enabled: !!id,
  });
}

export function useBaselineFiles(id: number | null | undefined) {
  return useQuery({
    queryKey: QK.files(id!),
    queryFn: () => api.getBaselineFiles(id!),
    enabled: !!id,
  });
}

export function useScanBaseline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.scanBaseline,
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: QK.alerts() });
      qc.invalidateQueries({ queryKey: QK.tree(result.baseline_id) });
      qc.invalidateQueries({ queryKey: QK.files(result.baseline_id) });
      toast.success(result.message);
    },
    onError: (e: Error) => toast.error(`Scan failed: ${e.message}`),
  });
}

export function useCreateBaseline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createBaseline,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.baselines() });
      toast.success("Baseline created successfully.");
    },
    onError: (e: Error) => toast.error(`Baseline failed: ${e.message}`),
  });
}

export function useDeleteBaseline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteBaseline,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.baselines() });
      toast.success("Baseline deleted.");
    },
    onError: (e: Error) => toast.error(`Delete failed: ${e.message}`),
  });
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------
export function useAlerts(filters?: api.AlertFilters) {
  return useQuery({
    queryKey: QK.alerts(filters),
    queryFn: () => api.listAlerts(filters),
    refetchInterval: 30_000,
  });
}

export function useAlert(id: number) {
  return useQuery({ queryKey: QK.alert(id), queryFn: () => api.getAlert(id), enabled: !!id });
}

export function useAlertDiff(id: number | null | undefined) {
  return useQuery({
    queryKey: QK.alertDiff(id!),
    queryFn: () => api.getAlertDiff(id!),
    enabled: !!id,
  });
}

export function useApproveAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, by, notes }: { id: number; by?: string; notes?: string }) =>
      api.approveAlert(id, by, notes),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.alerts() });
      toast.success("Alert approved — baseline updated.");
    },
    onError: (e: Error) => toast.error(`Approve failed: ${e.message}`),
  });
}

export function useRestoreAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, by, notes }: { id: number; by?: string; notes?: string }) =>
      api.restoreAlert(id, by, notes),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.alerts() });
      toast.success("File restored from clean copy.");
    },
    onError: (e: Error) => toast.error(`Restore failed: ${e.message}`),
  });
}

export function useDismissAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, by, notes }: { id: number; by?: string; notes?: string }) =>
      api.dismissAlert(id, by, notes),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.alerts() });
      toast.success("Alert dismissed.");
    },
    onError: (e: Error) => toast.error(`Dismiss failed: ${e.message}`),
  });
}

// ---------------------------------------------------------------------------
// Monitor
// ---------------------------------------------------------------------------
export function useMonitorStatus() {
  return useQuery({
    queryKey: QK.monitor(),
    queryFn: api.getMonitorStatus,
    refetchInterval: 5_000,
  });
}

export function useStartMonitor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.startMonitor,
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: QK.monitor() });
      toast.success(`Monitor started for baseline ${id}.`);
    },
    onError: (e: Error) => toast.error(`Start failed: ${e.message}`),
  });
}

export function useStopMonitor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.stopMonitor,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.monitor() });
      toast.info("Monitor stopped.");
    },
    onError: (e: Error) => toast.error(`Stop failed: ${e.message}`),
  });
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
export function useReports() {
  return useQuery({ queryKey: QK.reports(), queryFn: api.listReports });
}

export function useCreateReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createReport,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK.reports() });
      toast.success("PDF report generated.");
    },
    onError: (e: Error) => toast.error(`Report failed: ${e.message}`),
  });
}

// ---------------------------------------------------------------------------
// WebSocket — live event stream
// ---------------------------------------------------------------------------
export type WsStatus = "connected" | "disconnected" | "reconnecting";

export function useFimWebSocket(onAlert?: (data: api.WsMessage & { type: "alert" }) => void) {
  const [wsStatus, setWsStatus] = useState<WsStatus>("reconnecting");
  const qc = useQueryClient();
  const ref = useRef<ReturnType<typeof api.createFimWebSocket> | null>(null);

  useEffect(() => {
    ref.current = api.createFimWebSocket((msg) => {
      if (msg.type === "alert") {
        // Invalidate alert queries so lists refresh.
        qc.invalidateQueries({ queryKey: QK.alerts() });
        qc.invalidateQueries({ queryKey: QK.monitor() });
        onAlert?.(msg as api.WsMessage & { type: "alert" });
      }
    }, setWsStatus);
    return () => ref.current?.close();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return wsStatus;
}
