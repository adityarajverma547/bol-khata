import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Circle,
  LogOut,
  Mic,
  Package,
  RefreshCw,
  ShieldAlert,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { StatusPill } from "../components/StatusPill";
import { useApp } from "../state/AppContext";

const DEMO_CHECKLIST = [
  { id: "disambiguate", label: "Disambiguation + correction ('Sharma ji... nahi, 7 kilo')" },
  { id: "tamil", label: "Tamil / Tanglish language switch" },
  { id: "limit", label: "Over-credit-limit routed to Approvals" },
  { id: "duplicate", label: "Duplicate detection warning" },
  { id: "undo", label: "Undo reversing entry" },
  { id: "unclear", label: "Unclear utterance clarification" },
];

export const AppShell: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    user,
    shop,
    authLoading,
    dashboard,
    wsConnected,
    wsError,
    isOffline,
    connectWs,
    signOut,
    clearError,
  } = useApp();

  const [showChecklist, setShowChecklist] = useState(searchParams.get("demo") === "1" || !!user?.is_demo);
  const [checklistExpanded, setChecklistExpanded] = useState(false);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/signin", { replace: true });
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (user && !wsConnected) {
      connectWs(false);
    }
  }, [user, wsConnected, connectWs]);

  // Auto-tick checklist items based on observed actions
  useEffect(() => {
    if (!dashboard?.actions) return;
    const next = new Set(checkedIds);
    for (const a of dashboard.actions) {
      if (a.tool_name === "find_customer" && a.summary.includes("2 customer")) next.add("disambiguate");
      if (a.summary.toLowerCase().includes("murugan")) next.add("tamil");
      if (a.summary.toLowerCase().includes("credit limit exceeded")) next.add("limit");
      if (a.summary.toLowerCase().includes("duplicate")) next.add("duplicate");
      if (a.tool_name === "undo_transaction") next.add("undo");
    }
    if (next.size !== checkedIds.length) {
      setCheckedIds(Array.from(next));
    }
  }, [dashboard?.actions]);

  if (authLoading || !user || !shop) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center text-sm text-ink-secondary">
        Loading your shop...
      </div>
    );
  }

  const pendingCount = dashboard?.counters?.needing_human ?? 0;

  const navItems = [
    { to: "/app", label: "Home", icon: Mic, end: true },
    { to: "/app/khata", label: "Khata", icon: Users, end: false },
    { to: "/app/inventory", label: "Inventory", icon: Package, end: false },
    { to: "/app/approvals", label: "Approvals", icon: ShieldAlert, badge: pendingCount, end: false },
    { to: "/app/activity", label: "Activity", icon: Activity, end: false },
  ];

  const handleReset = async () => {
    await api.resetDemo();
    setCheckedIds([]);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-hairline bg-surface-elevated backdrop-blur-xl px-4 py-6">
        <div className="flex items-center gap-2.5 px-2 mb-8">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white">
            <BookOpen size={18} />
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">{shop.name}</p>
            <p className="text-xs text-ink-secondary truncate">{user.full_name}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-accent text-white shadow-sm"
                      : "text-ink-secondary hover:text-ink hover:bg-black/5 dark:hover:bg-white/10"
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon size={18} />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="rounded-full bg-amber-500 text-white px-2 py-0.5 text-[11px] font-semibold">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-2 pt-4 border-t border-hairline">
          {showChecklist && (
            <div className="pb-2">
              <button
                type="button"
                onClick={() => setChecklistExpanded(!checklistExpanded)}
                className="w-full flex items-center justify-between rounded-2xl border border-hairline bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-accent/50 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-accent" />
                  Demo ({checkedIds.length}/{DEMO_CHECKLIST.length})
                </span>
                <span className="text-[11px] text-ink-secondary">
                  {checklistExpanded ? "Hide" : "Show"}
                </span>
              </button>
              {checklistExpanded && (
                <ul className="mt-2 space-y-1.5 px-1">
                  {DEMO_CHECKLIST.map((item) => {
                    const done = checkedIds.includes(item.id);
                    return (
                      <li
                        key={item.id}
                        onClick={() =>
                          setCheckedIds((prev) =>
                            prev.includes(item.id)
                              ? prev.filter((x) => x !== item.id)
                              : [...prev, item.id]
                          )
                        }
                        className="flex items-start gap-2 text-[11px] cursor-pointer text-ink-secondary hover:text-ink"
                      >
                        {done ? (
                          <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Circle size={13} className="shrink-0 mt-0.5 opacity-50" />
                        )}
                        <span className={done ? "line-through opacity-70" : ""}>{item.label}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-xs text-ink-secondary">Voice link</span>
            <StatusPill tone={wsConnected ? "success" : "warning"}>
              {wsConnected ? "Live" : "Offline"}
            </StatusPill>
          </div>
          {user.is_demo && (
            <button
              type="button"
              onClick={handleReset}
              className="w-full flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-ink-secondary hover:text-ink hover:bg-black/5 dark:hover:bg-white/10"
            >
              <RefreshCw size={15} />
              Reset Demo Data
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate("/");
            }}
            className="w-full flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-medium text-ink-secondary hover:text-red-600 hover:bg-red-500/10"
          >
            <LogOut size={15} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 pb-20 md:pb-8 flex flex-col min-w-0">
        {/* Top Mobile Header */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 border-b border-hairline bg-surface-elevated backdrop-blur-xl">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-white">
              <BookOpen size={15} />
            </span>
            <span className="font-semibold text-sm truncate max-w-[180px]">{shop.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill tone={wsConnected ? "success" : "warning"}>
              {wsConnected ? "Live" : "Offline"}
            </StatusPill>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate("/");
              }}
              aria-label="Sign out"
              className="p-2 text-ink-secondary hover:text-ink"
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>

        {/* Offline / Error Banners */}
        {isOffline && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <WifiOff size={15} />
            You are offline. Voice and sync will resume once your internet reconnects.
          </div>
        )}
        {wsError && (
          <div className="bg-red-500/10 border-b border-red-500/20 px-4 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertCircle size={15} />
              {wsError}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => connectWs(false)}
                className="font-semibold underline"
              >
                Reconnect
              </button>
              <button type="button" onClick={clearError} aria-label="Dismiss error">
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-6">
          <Outlet />
        </main>
      </div>

      {/* Mobile-only non-overlapping Demo Checklist bar */}
      {showChecklist && (
        <div className="md:hidden fixed bottom-16 right-3 z-40">
          {!checklistExpanded ? (
            <button
              type="button"
              onClick={() => setChecklistExpanded(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface-elevated backdrop-blur-xl shadow-apple px-3 py-1.5 text-xs font-semibold text-ink"
            >
              <CheckCircle2 size={13} className="text-accent" />
              Demo ({checkedIds.length}/{DEMO_CHECKLIST.length})
            </button>
          ) : (
            <div className="w-72 rounded-3xl border border-hairline bg-surface-elevated backdrop-blur-xl shadow-apple-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-ink">
                  Demo Checklist ({checkedIds.length}/{DEMO_CHECKLIST.length})
                </span>
                <button
                  type="button"
                  onClick={() => setChecklistExpanded(false)}
                  aria-label="Collapse demo checklist"
                  className="text-ink-secondary hover:text-ink"
                >
                  <X size={14} />
                </button>
              </div>
              <ul className="space-y-1.5">
                {DEMO_CHECKLIST.map((item) => {
                  const done = checkedIds.includes(item.id);
                  return (
                    <li
                      key={item.id}
                      onClick={() =>
                        setCheckedIds((prev) =>
                          prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]
                        )
                      }
                      className="flex items-start gap-2 text-[11px] cursor-pointer text-ink-secondary hover:text-ink"
                    >
                      {done ? (
                        <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle size={14} className="shrink-0 mt-0.5 opacity-50" />
                      )}
                      <span className={done ? "line-through opacity-70" : ""}>{item.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-hairline bg-surface-elevated backdrop-blur-xl flex justify-around items-center h-16 px-2"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-medium ${
                  isActive ? "text-accent" : "text-ink-secondary"
                }`
              }
            >
              <Icon size={20} />
              <span>{item.label}</span>
              {item.badge ? (
                <span className="absolute top-1 right-2 h-2 w-2 rounded-full bg-amber-500" />
              ) : null}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
