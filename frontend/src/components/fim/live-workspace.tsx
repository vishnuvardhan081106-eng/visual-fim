import { useEffect, useMemo, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileDiff,
  FileText,
  FolderOpen,
  History,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Square,
  Wifi,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import * as api from "@/lib/api";
import {
  useAlertDiff,
  useAlerts,
  useApproveAlert,
  useBaselineFiles,
  useBaselineIntegrity,
  useBaselines,
  useCreateBaseline,
  useCreateReport,
  useDismissAlert,
  useFimWebSocket,
  useHealth,
  useMonitorStatus,
  useReports,
  useRestoreAlert,
  useScanBaseline,
  useStartMonitor,
  useStopMonitor,
} from "@/lib/useFimApi";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type LiveView =
  "overview" | "files" | "diff" | "audit" | "policy" | "review" | "events" | "reports" | "settings";

type LiveFile = api.FileRecord & {
  state: "Verified" | "Modified" | "Added" | "Deleted";
  alert?: api.AlertRecord;
};

const paths: Record<LiveView, string> = {
  overview: "/dashboard",
  files: "/baseline",
  diff: "/visual-diff",
  audit: "/audit",
  policy: "/policies",
  review: "/review",
  events: "/alerts",
  reports: "/reports",
  settings: "/settings",
};

function formatEventType(eventType?: string) {
  return (
    {
      created: "New file",
      modified: "Modified",
      deleted: "Deleted",
      moved: "Moved / renamed",
    }[eventType ?? ""] ??
    eventType ??
    "Event"
  );
}

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <article
      className={cn(
        "rounded-[1.35rem] border border-blue-62 bg-popover/64 p-5 shadow-sm sm:p-6",
        className,
      )}
    >
      {children}
    </article>
  );
}

function Header({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="eyebrow mb-2">{eyebrow}</p>
        <h1 className="serif text-[2.55rem] leading-[.92] text-ink-3 sm:text-5xl">{title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-blue-31">{description}</p>
      </div>
      {action}
    </div>
  );
}

function Pill({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "good" | "warn" | "bad";
}) {
  const styles = {
    neutral: "border-blue-63 bg-popover/80 text-blue-27",
    good: "border-mint-13 bg-surface-15 text-mint-3",
    warn: "border-rose-16 bg-surface-25 text-rose-3",
    bad: "border-rose-13 bg-surface-20 text-rose-1",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase",
        styles[tone],
      )}
    >
      {children}
    </span>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: React.ReactNode;
  icon: typeof Activity;
}) {
  return (
    <div className="rounded-2xl border border-blue-62 bg-popover/64 p-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-10 text-blue-12">
        <Icon className="h-4 w-4" />
      </div>
      <p className="mt-4 text-2xl font-semibold text-ink-4">{value}</p>
      <p className="mt-1 text-xs text-blue-37">{label}</p>
    </div>
  );
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "The backend could not be reached.";
}

function SetupBar({
  baselines,
  selectedId,
  setSelectedId,
  monitor,
  onCreate,
}: {
  baselines: api.BaselineRecord[];
  selectedId: number | null;
  setSelectedId: (id: number) => void;
  monitor: api.MonitorStatus | undefined;
  onCreate: (root: string, notes: string) => Promise<void>;
}) {
  const [root, setRoot] = useState("");
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-7 rounded-2xl border border-blue-62 bg-surface-18/80 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-blue-22">Active baseline</span>
          <select
            aria-label="Active baseline"
            value={selectedId ?? ""}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="max-w-full rounded-full border border-blue-63 bg-popover px-3 py-2 text-xs text-blue-22 outline-none"
          >
            {baselines.length === 0 && <option value="">No baseline yet</option>}
            {baselines.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id} · {b.root_path} · {b.file_count} files
              </option>
            ))}
          </select>
          {monitor?.is_running ? (
            <Pill tone="good">Monitoring live</Pill>
          ) : (
            <Pill>Monitor stopped</Pill>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="archive"
            size="archive"
            onClick={() => setOpen((value) => !value)}
            className="rounded-full border border-blue-60 bg-popover/70 px-4 py-2 text-xs font-semibold text-blue-21"
          >
            {open ? "Close" : "Create baseline"}
          </Button>
          <a
            href="http://localhost:8001/docs"
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-blue-60 bg-popover/70 px-4 py-2 text-xs font-semibold text-blue-21"
          >
            API docs
          </a>
        </div>
      </div>
      {open && (
        <form
          className="mt-4 grid gap-3 border-t border-blue-63 pt-4 md:grid-cols-[1fr_1fr_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!root.trim()) return toast.error("Enter an absolute directory path.");
            await onCreate(root.trim(), notes.trim());
            setRoot("");
            setNotes("");
            setOpen(false);
          }}
        >
          <input
            value={root}
            onChange={(e) => setRoot(e.target.value)}
            placeholder="Absolute directory path to protect"
            className="rounded-xl border border-blue-63 bg-popover px-3 py-2.5 text-xs text-blue-17 outline-none"
          />
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional baseline note"
            className="rounded-xl border border-blue-63 bg-popover px-3 py-2.5 text-xs text-blue-17 outline-none"
          />
          <Button
            type="submit"
            variant="archive"
            size="archive"
            className="rounded-xl bg-blue-10 px-4 py-2 text-xs font-semibold text-primary-foreground"
          >
            Create
          </Button>
        </form>
      )}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <Panel className="py-14 text-center">
      <XCircle className="mx-auto h-8 w-8 text-blue-43" />
      <p className="mt-3 text-sm font-semibold text-ink-6">{message}</p>
    </Panel>
  );
}

export function LiveFimScreen({ view }: { view: LiveView }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const baselines = useBaselines();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const monitor = useMonitorStatus();
  const health = useHealth();
  const alerts = useAlerts({ page_size: 100 });
  const reports = useReports();
  const baselineFiles = useBaselineFiles(selectedId);
  const integrity = useBaselineIntegrity(selectedId);
  const scan = useScanBaseline();
  const createBaseline = useCreateBaseline();
  const startMonitor = useStartMonitor();
  const stopMonitor = useStopMonitor();
  const createReport = useCreateReport();
  const approve = useApproveAlert();
  const restore = useRestoreAlert();
  const dismiss = useDismissAlert();
  const wsStatus = useFimWebSocket();

  useEffect(() => {
    if (selectedId === null && baselines.data?.length) {
      const active = baselines.data.find((b) => b.is_active) ?? baselines.data[0];
      setSelectedId(active.id);
    }
  }, [baselines.data, selectedId]);

  const baseline = baselines.data?.find((b) => b.id === selectedId);
  const alertItems = useMemo(() => alerts.data?.items ?? [], [alerts.data?.items]);
  const files = useMemo<LiveFile[]>(
    () =>
      (baselineFiles.data ?? []).map((file) => {
        const related = alertItems.find(
          (alert) => alert.file_record_id === file.id && alert.status === "open",
        );
        const eventType = related?.event?.event_type;
        const state =
          eventType === "deleted"
            ? "Deleted"
            : eventType === "created"
              ? "Added"
              : related
                ? "Modified"
                : "Verified";
        return { ...file, state, alert: related };
      }),
    [baselineFiles.data, alertItems],
  );
  const routeAlertId = Number(pathname.match(/^\/alerts\/(\d+)/)?.[1] ?? 0);
  const selectedAlert =
    alertItems.find((alert) => alert.id === routeAlertId) ??
    alertItems.find((alert) => alert.status === "open");
  const diff = useAlertDiff(selectedAlert?.id);

  async function create(root: string, notes: string) {
    const created = await createBaseline.mutateAsync({
      root_path: root,
      notes: notes || undefined,
    });
    setSelectedId(created.id);
  }
  const go = (next: LiveView) => void navigate({ to: paths[next] });
  const isLoading =
    baselines.isLoading || alerts.isLoading || (selectedId !== null && baselineFiles.isLoading);
  if (isLoading)
    return <div className="py-20 text-center text-sm text-blue-38">Loading live FIM data…</div>;
  if (baselines.isError || alerts.isError)
    return (
      <Panel className="py-14 text-center">
        <XCircle className="mx-auto h-8 w-8 text-rose-7" />
        <p className="mt-3 text-sm font-semibold text-ink-6">Backend connection required</p>
        <p className="mx-auto mt-2 max-w-lg text-xs leading-5 text-blue-42">
          {errorText(baselines.error ?? alerts.error)} Check the backend URL and database settings,
          then refresh.
        </p>
      </Panel>
    );

  return (
    <>
      <SetupBar
        baselines={baselines.data ?? []}
        selectedId={selectedId}
        setSelectedId={setSelectedId}
        monitor={monitor.data}
        onCreate={create}
      />
      {!baseline && view !== "settings" && (
        <EmptyState message="Create a baseline to start protecting a directory." />
      )}
      {baseline && view === "overview" && (
        <OverviewLive
          baseline={baseline}
          files={files}
          alerts={alertItems}
          monitor={monitor.data}
          integrity={integrity.data}
          onScan={() => scan.mutate(baseline.id)}
          onMonitor={() =>
            monitor.data?.is_running ? stopMonitor.mutate() : startMonitor.mutate(baseline.id)
          }
          go={go}
          scanning={scan.isPending}
        />
      )}
      {baseline && view === "files" && (
        <FilesLive
          files={files}
          onScan={() => scan.mutate(baseline.id)}
          onInspect={(file) =>
            file.alert ? void navigate({ to: `/alerts/${file.alert.id}` }) : go("diff")
          }
          scanning={scan.isPending}
        />
      )}
      {baseline && view === "diff" && (
        <DiffLive
          alerts={alertItems}
          selected={selectedAlert}
          diff={diff.data}
          onSelect={(id) => void navigate({ to: `/alerts/${id}` })}
          onApprove={(id) => approve.mutate({ id })}
          onRestore={(id) => restore.mutate({ id })}
          onDismiss={(id) => dismiss.mutate({ id })}
        />
      )}
      {baseline && view === "audit" && <AuditLive alerts={alertItems} />}
      {baseline && view === "policy" && <PolicyLive baseline={baseline} monitor={monitor.data} />}
      {baseline && view === "review" && (
        <ReviewLive
          alerts={alertItems}
          onInspect={(id) => void navigate({ to: `/alerts/${id}` })}
          onApprove={(id) => approve.mutate({ id })}
          onRestore={(id) => restore.mutate({ id })}
          onDismiss={(id) => dismiss.mutate({ id })}
        />
      )}
      {baseline && view === "events" && (
        <EventsLive
          alerts={alertItems}
          wsStatus={wsStatus}
          onInspect={(id) => void navigate({ to: `/alerts/${id}` })}
        />
      )}
      {baseline && view === "reports" && (
        <ReportsLive
          alerts={alertItems}
          reports={reports.data ?? []}
          onCreate={(ids) => createReport.mutate({ alert_ids: ids })}
          onDownload={(id) =>
            void api
              .downloadReport(id)
              .catch((cause) =>
                toast.error(cause instanceof Error ? cause.message : "Download failed."),
              )
          }
        />
      )}
      {view === "settings" && (
        <SettingsLive health={health.data} monitor={monitor.data} wsStatus={wsStatus} />
      )}
    </>
  );
}

function OverviewLive({
  baseline,
  files,
  alerts,
  monitor,
  integrity,
  onScan,
  onMonitor,
  go,
  scanning,
}: {
  baseline: api.BaselineRecord;
  files: LiveFile[];
  alerts: api.AlertRecord[];
  monitor?: api.MonitorStatus;
  integrity?: api.IntegrityResult;
  onScan: () => void;
  onMonitor: () => void;
  go: (v: LiveView) => void;
  scanning: boolean;
}) {
  const changed = files.filter((file) => file.state !== "Verified").length;
  const open = alerts.filter((alert) => alert.status === "open");
  const score = files.length ? Math.round(((files.length - changed) / files.length) * 100) : 100;
  return (
    <div className="enter">
      <Header
        eyebrow="Integrity observatory"
        title="Trust, verified continuously."
        description="Live data from the FastAPI baseline, filesystem watcher, alert, and response services."
        action={
          <div className="flex gap-2">
            <Button
              variant="archive"
              size="archive"
              onClick={onScan}
              disabled={scanning}
              className="inline-flex items-center gap-2 rounded-full bg-blue-10 px-4 py-3 text-xs font-semibold text-primary-foreground"
            >
              <RefreshCw className={cn("h-4 w-4", scanning && "animate-spin")} />{" "}
              {scanning ? "Scanning…" : "Run scan"}
            </Button>
            <Button
              variant="archive"
              size="archive"
              onClick={onMonitor}
              className="inline-flex items-center gap-2 rounded-full border border-blue-60 bg-popover/70 px-4 py-3 text-xs font-semibold text-blue-21"
            >
              {monitor?.is_running ? (
                <Square className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}{" "}
              {monitor?.is_running ? "Stop monitor" : "Start monitor"}
            </Button>
          </div>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Monitored files" value={files.length} icon={FolderOpen} />
        <Metric label="Baseline agreement" value={`${score}%`} icon={ShieldCheck} />
        <Metric label="Open alerts" value={open.length} icon={FileDiff} />
        <Metric
          label="Critical alerts"
          value={open.filter((alert) => alert.severity === "critical").length}
          icon={ShieldAlert}
        />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
        <Panel>
          <p className="eyebrow">Active protection</p>
          <h2 className="serif mt-1 text-2xl text-ink-3">{baseline.root_path}</h2>
          <div className="mt-5 flex flex-wrap gap-2">
            <Pill tone="good">SHA-256</Pill>
            <Pill tone={monitor?.is_running ? "good" : "neutral"}>
              {monitor?.is_running ? "Watcher running" : "Watcher stopped"}
            </Pill>
            <Pill tone={integrity?.is_intact ? "good" : "warn"}>
              {integrity?.is_intact ? "Manifest intact" : "Manifest mismatch"}
            </Pill>
          </div>
          <p className="mt-5 text-xs leading-5 text-blue-40">
            {baseline.file_count} files were captured in baseline {baseline.id} on{" "}
            {new Date(baseline.created_at).toLocaleString()}.
          </p>
        </Panel>
        <Panel>
          <p className="eyebrow">Recent alerts</p>
          <div className="mt-4 space-y-3">
            {alerts.slice(0, 4).map((alert) => (
              <button
                key={alert.id}
                onClick={() => go("events")}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-surface-3 bg-popover/66 p-3 text-left"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-ink-7">
                    {alert.event?.file_path ?? `Alert #${alert.id}`}
                  </span>
                  <span className="mt-1 block text-[10px] text-blue-44">
                    {formatEventType(alert.event?.event_type)} ·{" "}
                    {new Date(alert.created_at).toLocaleString()}
                  </span>
                </span>
                <Pill
                  tone={
                    alert.severity === "critical"
                      ? "bad"
                      : alert.status === "open"
                        ? "warn"
                        : "good"
                  }
                >
                  {alert.severity}
                </Pill>
              </button>
            ))}
            {alerts.length === 0 && (
              <p className="text-xs text-blue-42">No alerts have been recorded.</p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function FilesLive({
  files,
  onScan,
  onInspect,
  scanning,
}: {
  files: LiveFile[];
  onScan: () => void;
  onInspect: (file: LiveFile) => void;
  scanning: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const filtered = files.filter(
    (file) =>
      (filter === "All" || file.state === filter) &&
      `${file.rel_path} ${file.sha256}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="enter">
      <Header
        eyebrow="File inventory"
        title="Every file has a fingerprint."
        description="These rows are read from the selected backend baseline. A scan creates alerts for changes, additions, and deletions."
        action={
          <Button
            variant="archive"
            size="archive"
            onClick={onScan}
            disabled={scanning}
            className="inline-flex items-center gap-2 rounded-full bg-blue-10 px-4 py-3 text-xs font-semibold text-primary-foreground"
          >
            <RefreshCw className={cn("h-4 w-4", scanning && "animate-spin")} /> Scan now
          </Button>
        }
      />
      <Panel className="!p-0 overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-surface-4 p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-50" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search file paths…"
              className="w-full rounded-full border border-blue-63 bg-popover/80 py-2.5 pl-9 pr-4 text-xs text-blue-17 outline-none"
            />
          </div>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-full border border-blue-63 bg-popover px-4 py-2.5 text-xs text-blue-22 outline-none"
          >
            <option>All</option>
            <option>Verified</option>
            <option>Modified</option>
            <option>Added</option>
            <option>Deleted</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead className="bg-surface-18/80">
              <tr>
                {["File / path", "SHA-256", "Size", "Status", ""].map((head) => (
                  <th key={head} className="px-4 py-3 mono text-[9px] uppercase text-blue-47">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((file) => (
                <tr key={file.id} className="border-t border-surface-7 hover:bg-popover/60">
                  <td className="px-4 py-4">
                    <p className="text-xs font-semibold text-ink-6">
                      {file.rel_path.split("/").pop()}
                    </p>
                    <p className="mt-1 text-[10px] text-blue-48">{file.rel_path}</p>
                  </td>
                  <td className="px-4 py-4 mono text-[10px] text-blue-25">{file.sha256}</td>
                  <td className="px-4 py-4 text-[10px] text-blue-44">
                    {file.size_bytes.toLocaleString()} B
                  </td>
                  <td className="px-4 py-4">
                    <Pill
                      tone={
                        file.state === "Verified"
                          ? "good"
                          : file.state === "Deleted"
                            ? "bad"
                            : "warn"
                      }
                    >
                      {file.state}
                    </Pill>
                  </td>
                  <td className="px-4 py-4">
                    <Button
                      variant="archive"
                      size="archive"
                      onClick={() => onInspect(file)}
                      className="rounded-lg p-2 text-blue-28 hover:bg-surface-11"
                      title="Inspect file"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="p-12 text-center text-sm text-blue-38">No files match this filter.</div>
          )}
        </div>
        <div className="border-t border-surface-4 px-4 py-3 text-[10px] text-blue-47">
          Showing {filtered.length} of {files.length} baseline files · SHA-256
        </div>
      </Panel>
    </div>
  );
}

function DiffLive({
  alerts,
  selected,
  diff,
  onSelect,
  onApprove,
  onRestore,
  onDismiss,
}: {
  alerts: api.AlertRecord[];
  selected?: api.AlertRecord;
  diff?: api.DiffResponse;
  onSelect: (id: number) => void;
  onApprove: (id: number) => void;
  onRestore: (id: number) => void;
  onDismiss: (id: number) => void;
}) {
  return (
    <div className="enter">
      <Header
        eyebrow="Visual change analysis"
        title="See exactly what changed."
        description="The diff is generated from the stored clean copy and the current file on disk."
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="text-xs text-blue-40">Alert</span>
        <select
          aria-label="Selected alert"
          value={selected?.id ?? ""}
          onChange={(e) => onSelect(Number(e.target.value))}
          className="max-w-full rounded-full border border-blue-63 bg-popover px-4 py-2.5 text-xs text-blue-22 outline-none"
        >
          <option value="">Select an alert</option>
          {alerts.map((alert) => (
            <option key={alert.id} value={alert.id}>
              #{alert.id} · {alert.event?.file_path ?? "unknown file"}
            </option>
          ))}
        </select>
      </div>
      {!selected ? (
        <EmptyState message="Select an alert to inspect its diff." />
      ) : (
        <>
          <Panel>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink-6">
                  {diff?.rel_path ?? selected.event?.file_path}
                </p>
                <p className="mt-2 mono text-[10px] text-blue-42">
                  old: {diff?.old_sha256 ?? selected.event?.old_hash ?? "—"}
                </p>
                <p className="mono text-[10px] text-blue-42">
                  new: {diff?.new_sha256 ?? selected.event?.new_hash ?? "—"}
                </p>
              </div>
              <Pill
                tone={
                  selected.severity === "critical"
                    ? "bad"
                    : selected.status === "open"
                      ? "warn"
                      : "good"
                }
              >
                {selected.status} · {selected.severity}
              </Pill>
            </div>
            {selected.suspicious_flags && (
              <div className="mt-4 rounded-xl border border-rose-16 bg-surface-25 p-3 text-xs text-rose-3">
                Suspicious indicators: {selected.suspicious_flags}
              </div>
            )}
            <pre className="mt-5 max-h-[520px] overflow-auto rounded-xl border border-surface-4 bg-surface-18 p-4 text-[11px] leading-6 text-blue-25">
              <code>{diff?.diff_text ?? selected.diff_text ?? "Loading diff…"}</code>
            </pre>
            <div className="mt-5 flex flex-wrap gap-2">
              {selected.status === "open" && (
                <>
                  <Button
                    variant="archive"
                    size="archive"
                    onClick={() => onApprove(selected.id)}
                    className="rounded-full bg-blue-10 px-4 py-2 text-xs font-semibold text-primary-foreground"
                  >
                    <Check className="mr-1.5 inline h-3.5 w-3.5" /> Approve change
                  </Button>
                  <Button
                    variant="archive"
                    size="archive"
                    onClick={() => onRestore(selected.id)}
                    className="rounded-full border border-blue-60 bg-popover/70 px-4 py-2 text-xs font-semibold text-blue-21"
                  >
                    Restore clean copy
                  </Button>
                  <Button
                    variant="archive"
                    size="archive"
                    onClick={() => onDismiss(selected.id)}
                    className="rounded-full border border-blue-60 bg-popover/70 px-4 py-2 text-xs font-semibold text-blue-21"
                  >
                    Dismiss
                  </Button>
                </>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

function AuditLive({ alerts }: { alerts: api.AlertRecord[] }) {
  return (
    <div className="enter">
      <Header
        eyebrow="Evidence ledger"
        title="A traceable history of change."
        description="The audit view is backed by persisted alert records and their resolution status."
        action={
          <Button
            variant="archive"
            size="archive"
            onClick={() => {
              const csv = [
                "id,status,severity,file,event,created_at",
                ...alerts.map((a) =>
                  [
                    a.id,
                    a.status,
                    a.severity,
                    a.event?.file_path ?? "",
                    a.event?.event_type ?? "",
                    a.created_at,
                  ]
                    .map((x) => JSON.stringify(x))
                    .join(","),
                ),
              ].join("\n");
              const link = document.createElement("a");
              link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
              link.download = "visual-fim-audit.csv";
              link.click();
              toast.success("Audit history exported.");
            }}
            className="inline-flex items-center gap-2 rounded-full border border-blue-60 bg-popover/70 px-4 py-3 text-xs font-semibold text-blue-21"
          >
            <Download className="h-4 w-4" /> Export history
          </Button>
        }
      />
      <Panel className="!p-0 overflow-hidden">
        {alerts.map((alert) => (
          <div
            key={alert.id}
            className="flex flex-col gap-3 border-b border-surface-6 p-5 last:border-0 sm:flex-row sm:items-start sm:justify-between"
          >
            <div className="flex gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-10 text-blue-12">
                <History className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink-6">
                  Alert #{alert.id} · {formatEventType(alert.event?.event_type)}
                </p>
                <p className="mt-1 text-xs text-blue-38">
                  {alert.event?.file_path ?? "Unknown path"}
                </p>
                <p className="mt-2 text-xs text-blue-46">
                  {alert.status} · {alert.severity}
                  {alert.suspicious_flags ? ` · ${alert.suspicious_flags}` : ""}
                </p>
              </div>
            </div>
            <span className="mono text-[10px] text-blue-40">
              {new Date(alert.created_at).toLocaleString()}
            </span>
          </div>
        ))}
        {alerts.length === 0 && (
          <div className="p-12 text-center text-sm text-blue-38">No persisted events yet.</div>
        )}
      </Panel>
    </div>
  );
}

function PolicyLive({
  baseline,
  monitor,
}: {
  baseline: api.BaselineRecord;
  monitor?: api.MonitorStatus;
}) {
  return (
    <div className="enter">
      <Header
        eyebrow="Integrity policy"
        title="Define what trusted means."
        description="Runtime policy is configured by the backend environment so monitoring behavior is explicit and reviewable."
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel>
          <p className="eyebrow">Current policy</p>
          <div className="mt-5 space-y-3">
            {[
              ["Hash algorithm", "SHA-256"],
              ["Debounce window", "500 ms (backend default)"],
              ["Periodic rescan", "300 s (backend default)"],
              ["Baseline", `#${baseline.id}`],
              ["Watched path", monitor?.watched_path ?? "Not running"],
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-4 rounded-xl border border-surface-3 bg-popover/66 px-3.5 py-3"
              >
                <span className="text-xs text-blue-24">{label}</span>
                <span className="text-right text-xs font-semibold text-blue-8">{value}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel>
          <p className="eyebrow">Detection coverage</p>
          <div className="mt-5 space-y-3 text-xs leading-5 text-blue-40">
            <p>Modified files are re-hashed and text files receive a unified diff.</p>
            <p>Created, deleted, and moved filesystem events are persisted as alerts.</p>
            <p>Suspicious additions are scanned against the backend pattern set.</p>
            <p>Critical severity is raised for bursts of ten or more recent events.</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ReviewLive({
  alerts,
  onInspect,
  onApprove,
  onRestore,
  onDismiss,
}: {
  alerts: api.AlertRecord[];
  onInspect: (id: number) => void;
  onApprove: (id: number) => void;
  onRestore: (id: number) => void;
  onDismiss: (id: number) => void;
}) {
  const pending = alerts.filter((alert) => alert.status === "open");
  return (
    <div className="enter">
      <Header
        eyebrow="Analyst workspace"
        title="Review the signal, not the noise."
        description="Every decision calls the backend response endpoint and becomes part of the audit trail."
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Metric label="Awaiting review" value={pending.length} icon={ShieldAlert} />
        <Metric
          label="Critical severity"
          value={pending.filter((a) => a.severity === "critical").length}
          icon={ShieldAlert}
        />
        <Metric
          label="Resolved records"
          value={alerts.filter((a) => a.status !== "open").length}
          icon={CheckCircle2}
        />
      </div>
      <div className="space-y-3">
        {pending.map((alert) => (
          <Panel key={alert.id}>
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-ink-6">Alert #{alert.id}</h3>
                  <Pill tone={alert.severity === "critical" ? "bad" : "warn"}>
                    {alert.severity}
                  </Pill>
                </div>
                <p className="mt-2 text-xs text-blue-39">
                  {alert.event?.file_path ?? "Unknown path"}
                </p>
                <p className="mt-2 text-xs text-blue-37">
                  {formatEventType(alert.event?.event_type)} · detected{" "}
                  {new Date(alert.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="archive"
                  size="archive"
                  onClick={() => onInspect(alert.id)}
                  className="rounded-full border border-blue-60 px-4 py-2 text-xs font-semibold text-blue-21"
                >
                  Inspect diff
                </Button>
                <Button
                  variant="archive"
                  size="archive"
                  onClick={() => onApprove(alert.id)}
                  className="rounded-full bg-blue-10 px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  Approve
                </Button>
                <Button
                  variant="archive"
                  size="archive"
                  onClick={() => onRestore(alert.id)}
                  className="rounded-full border border-blue-60 px-4 py-2 text-xs font-semibold text-blue-21"
                >
                  Restore
                </Button>
                <Button
                  variant="archive"
                  size="archive"
                  onClick={() => onDismiss(alert.id)}
                  className="rounded-full border border-blue-60 px-4 py-2 text-xs font-semibold text-blue-21"
                >
                  Dismiss
                </Button>
              </div>
            </div>
          </Panel>
        ))}
        {pending.length === 0 && <EmptyState message="No open alerts require review." />}
      </div>
    </div>
  );
}

function EventsLive({
  alerts,
  wsStatus,
  onInspect,
}: {
  alerts: api.AlertRecord[];
  wsStatus: "connected" | "disconnected" | "reconnecting";
  onInspect: (id: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState("all");
  const filtered = alerts.filter(
    (a) =>
      (severity === "all" || a.severity === severity) &&
      `${a.id} ${a.event?.file_path ?? ""} ${a.event?.event_type ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className="enter">
      <Header
        eyebrow="Live integrity stream"
        title="Every change leaves a signal."
        description="Alerts are refreshed by polling and invalidated immediately when the WebSocket receives a new event."
        action={
          <Pill tone={wsStatus === "connected" ? "good" : "warn"}>
            <Wifi className="mr-1.5 h-3 w-3" /> WebSocket {wsStatus}
          </Pill>
        }
      />
      <Panel className="!p-0 overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-surface-4 p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-50" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search alerts or paths…"
              className="w-full rounded-full border border-blue-63 bg-popover/80 py-2.5 pl-9 pr-4 text-xs text-blue-17 outline-none"
            />
          </div>
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="rounded-full border border-blue-63 bg-popover px-4 py-2.5 text-xs text-blue-22 outline-none"
          >
            <option value="all">All severities</option>
            {["low", "medium", "high", "critical"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        {filtered.map((alert) => (
          <button
            key={alert.id}
            onClick={() => onInspect(alert.id)}
            className="flex w-full flex-col gap-3 border-b border-surface-6 p-5 text-left last:border-0 sm:flex-row sm:items-start sm:justify-between"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-ink-6">
                  Alert #{alert.id} · {formatEventType(alert.event?.event_type)}
                </p>
                <Pill
                  tone={
                    alert.severity === "critical"
                      ? "bad"
                      : alert.status === "open"
                        ? "warn"
                        : "good"
                  }
                >
                  {alert.severity} · {alert.status}
                </Pill>
              </div>
              <p className="mt-1 text-xs text-blue-38">
                {alert.event?.file_path ?? "Unknown path"}
              </p>
            </div>
            <span className="mono text-[10px] text-blue-40">
              {new Date(alert.created_at).toLocaleString()}
            </span>
          </button>
        ))}
        {filtered.length === 0 && (
          <div className="p-12 text-center text-sm text-blue-38">No events match this filter.</div>
        )}
      </Panel>
    </div>
  );
}

function ReportsLive({
  alerts,
  reports,
  onCreate,
  onDownload,
}: {
  alerts: api.AlertRecord[];
  reports: api.ReportRecord[];
  onCreate: (ids: number[]) => void;
  onDownload: (id: number) => void;
}) {
  const open = alerts.filter((a) => a.status === "open");
  return (
    <div className="enter">
      <Header
        eyebrow="Evidence & reporting"
        title="Make integrity measurable."
        description="Generate a PDF report from persisted alert IDs and download it from the backend."
        action={
          <Button
            variant="archive"
            size="archive"
            onClick={() =>
              open.length
                ? onCreate(open.map((a) => a.id))
                : toast.info("There are no open alerts to report.")
            }
            className="inline-flex items-center gap-2 rounded-full bg-blue-10 px-5 py-3 text-xs font-semibold text-primary-foreground"
          >
            <FileText className="h-4 w-4" /> Generate PDF
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Inventory alerts" value={alerts.length} icon={FileDiff} />
        <Metric label="Open findings" value={open.length} icon={ShieldAlert} />
        <Metric label="Resolved findings" value={alerts.length - open.length} icon={ShieldCheck} />
        <Metric label="Reports generated" value={reports.length} icon={FileText} />
      </div>
      <Panel className="mt-6">
        <p className="eyebrow">Generated reports</p>
        <div className="mt-4 space-y-3">
          {reports.map((report) => (
            <div
              key={report.id}
              className="flex flex-col gap-3 rounded-xl border border-surface-3 bg-popover/66 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-sm font-semibold text-ink-6">
                  {report.title ?? `Report #${report.id}`}
                </p>
                <p className="mt-1 text-xs text-blue-42">
                  {new Date(report.generated_at).toLocaleString()} · alerts {report.alert_ids}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDownload(report.id)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-blue-7"
              >
                <Download className="h-3.5 w-3.5" /> Download PDF
              </button>
            </div>
          ))}
          {reports.length === 0 && (
            <p className="text-xs text-blue-42">No reports have been generated yet.</p>
          )}
        </div>
      </Panel>
    </div>
  );
}

function SettingsLive({
  health,
  monitor,
  wsStatus,
}: {
  health?: { status: string; monitor_running: boolean; ws_clients: number };
  monitor?: api.MonitorStatus;
  wsStatus: "connected" | "disconnected" | "reconnecting";
}) {
  const rows = [
    [
      "FastAPI backend",
      health?.status === "ok" ? "Connected" : "Unavailable",
      health?.status === "ok",
    ],
    ["Filesystem watcher", monitor?.is_running ? "Running" : "Stopped", !!monitor?.is_running],
    ["WebSocket events", wsStatus, wsStatus === "connected"],
    ["API base URL", api.API_BASE, true],
  ];
  return (
    <div className="enter">
      <Header
        eyebrow="Workspace configuration"
        title="A monitoring workspace that fits."
        description="Connection state is read from the live service. Deployment values are supplied through environment files, not edited in the browser."
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel>
          <p className="eyebrow">Service status</p>
          <div className="mt-5 space-y-3">
            {rows.map(([label, value, ok]) => (
              <div
                key={String(label)}
                className="flex items-center justify-between gap-4 border-b border-surface-6 pb-3 last:border-0"
              >
                <span className="text-xs text-blue-27">{label}</span>
                <span
                  className={cn(
                    "text-right text-xs font-semibold",
                    ok ? "text-mint-5" : "text-rose-7",
                  )}
                >
                  {String(value)}
                </span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel>
          <p className="eyebrow">Operational notes</p>
          <div className="mt-5 space-y-3 text-xs leading-5 text-blue-40">
            <p>
              Backend API docs:{" "}
              <a
                className="text-blue-7"
                href={`${api.API_BASE}/docs`}
                target="_blank"
                rel="noreferrer"
              >
                {api.API_BASE}/docs
              </a>
            </p>
            <p>Open WebSocket clients: {health?.ws_clients ?? 0}</p>
            <p>
              Monitor uptime:{" "}
              {monitor?.uptime_seconds ? `${Math.round(monitor.uptime_seconds)} seconds` : "—"}
            </p>
            <p>
              Keep secrets, database credentials, and storage paths in backend/.env. Keep only
              public URLs in frontend/.env.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
