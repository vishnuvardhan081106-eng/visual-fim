import { useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  FileCheck2,
  FileText,
  FolderOpen,
  GitCompareArrows,
  History,
  Menu,
  PanelLeftClose,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  X,
  Fingerprint,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LiveFimScreen, type LiveView } from "@/components/fim/live-workspace";
import { authClient } from "@/lib/auth";

type View = LiveView;

const navItems: { id: View; label: string; icon: typeof Activity }[] = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "files", label: "Monitored files", icon: FolderOpen },
  { id: "diff", label: "Visual diff", icon: GitCompareArrows },
  { id: "audit", label: "Audit history", icon: History },
  { id: "policy", label: "Policies", icon: SlidersHorizontal },
  { id: "review", label: "Review queue", icon: FileCheck2 },
  { id: "events", label: "Integrity events", icon: ShieldAlert },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings2 },
];

const paths: Record<View, string> = {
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

function StatusDot() {
  return <span className="inline-flex h-2 w-2 rounded-full bg-mint-6 shadow-status" />;
}

function Brand({ compact = false, iconOnly = false }: { compact?: boolean; iconOnly?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-61 to-mint-14 text-blue-4">
        <Fingerprint className="h-4 w-4" />
      </span>
      {!iconOnly && compact && <span className="serif text-xl text-ink-5">Visual FIM</span>}
      {!iconOnly && !compact && (
        <div>
          <p className="serif text-xl leading-none text-ink-5">Visual FIM</p>
          <p className="mt-1 mono text-[8px] uppercase text-blue-41">File integrity monitor</p>
        </div>
      )}
    </div>
  );
}

function NavButton({
  item,
  active,
  collapsed,
  onClick,
}: {
  item: (typeof navItems)[number];
  active: boolean;
  collapsed?: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  return (
    <Button
      variant="archive"
      size="archive"
      title={collapsed ? item.label : undefined}
      onClick={onClick}
      className={cn(
        "group flex w-full items-center rounded-xl px-3 py-3 text-left transition",
        collapsed ? "justify-center" : "gap-3",
        active
          ? "bg-surface-11 text-blue-5"
          : "text-blue-33 hover:bg-popover/70 hover:text-blue-11",
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-blue-13" : "text-blue-52")} />
      {!collapsed && (
        <>
          <span className="text-xs font-semibold">{item.label}</span>
          {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-mint-7" />}
        </>
      )}
    </Button>
  );
}

export function FimProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function FimLayout({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const session = authClient.useSession();
  const user = session.data?.user;
  const view =
    (Object.entries(paths).find(([, path]) => path === pathname)?.[0] as View) ||
    (pathname.startsWith("/alerts/") ? "diff" : "overview");
  const setView = (next: View) => void navigate({ to: paths[next] });
  const navigation = (
    <nav className="space-y-1">
      {navItems.map((item) => (
        <NavButton
          key={item.id}
          item={item}
          active={view === item.id}
          collapsed={sidebarCollapsed}
          onClick={() => {
            setView(item.id);
            setMobileOpen(false);
          }}
        />
      ))}
    </nav>
  );
  return (
    <div className="min-h-screen px-3 py-3 sm:px-5 sm:py-5">
      <div className="mx-auto flex min-h-[calc(100vh-1.5rem)] max-w-[1560px] overflow-hidden rounded-[1.7rem] border border-popover/70 bg-popover/38 shadow-shell backdrop-blur-sm sm:min-h-[calc(100vh-2.5rem)]">
        <aside
          className={cn(
            "relative hidden shrink-0 flex-col border-r border-blue-64 bg-popover/46 p-5 transition-[width,padding] duration-200 lg:flex",
            sidebarCollapsed ? "w-[82px] px-3" : "w-[258px]",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <Brand iconOnly={sidebarCollapsed} />
            <Button
              variant="archive"
              size="archive"
              type="button"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setSidebarCollapsed((value) => !value)}
              className="rounded-lg p-2 text-blue-26 hover:bg-popover/80 hover:text-blue-4"
            >
              <PanelLeftClose
                className={cn("h-4 w-4 transition-transform", sidebarCollapsed && "rotate-180")}
              />
            </Button>
          </div>
          <div className="mt-12">{navigation}</div>
          <div
            className={cn(
              "mt-auto rounded-2xl border border-mint-15 bg-surface-16/75",
              sidebarCollapsed ? "p-3 text-center" : "p-4",
            )}
          >
            <div
              className={cn(
                "flex items-center gap-2 text-xs font-semibold text-mint-4",
                sidebarCollapsed && "justify-center",
              )}
            >
              <StatusDot />
              {!sidebarCollapsed && <span>Backend-driven workspace</span>}
            </div>
            {!sidebarCollapsed && (
              <p className="mt-2 text-xs leading-5 text-mint-9">
                Select a baseline to start live protection.
              </p>
            )}
          </div>
          {!sidebarCollapsed && user && (
            <div className="mt-4 rounded-2xl border border-blue-62 bg-popover/60 p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-blue-42">
                Signed in as
              </p>
              <p className="mt-2 truncate text-xs font-semibold text-ink-6">
                {user.name || user.email}
              </p>
              <p className="mt-1 truncate text-[11px] text-blue-42">{user.email}</p>
              <Button
                variant="archive"
                size="archive"
                onClick={async () => {
                  await authClient.signOut();
                  await navigate({ to: "/auth", replace: true });
                }}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-blue-61 px-3 py-2 text-xs font-semibold text-blue-20 hover:bg-popover/80"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </Button>
            </div>
          )}
        </aside>
        <main className="min-w-0 flex-1">
          <header className="flex items-center justify-between border-b border-surface-1 px-5 py-4 lg:hidden">
            <Button
              variant="archive"
              size="archive"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-blue-14 hover:bg-popover/70"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <Brand compact />
            <span className="text-xs font-semibold text-blue-18">Workspace</span>
          </header>
          <div className="p-5 sm:p-8 lg:p-10 xl:p-12">{children}</div>
        </main>
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-ink-1/20 backdrop-blur-sm lg:hidden">
          <aside
            aria-label="Mobile navigation"
            className="h-full w-[280px] bg-surface-22 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <Brand />
              <Button
                variant="archive"
                size="archive"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-2 text-blue-30"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="mt-10">{navigation}</div>
          </aside>
        </div>
      )}
    </div>
  );
}

export function FimScreen({ view }: { view: View }) {
  return <LiveFimScreen view={view} />;
}
