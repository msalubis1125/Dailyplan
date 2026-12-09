import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  Database,
  FileText,
  Folder,
  Laptop,
  ListChecks,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Wallet,
} from "lucide-react";

import { BackupPanel } from "./components/BackupPanel";
import { BrandLogo } from "./components/BrandLogo";
import { CalendarView } from "./components/CalendarView";
import { DailyNotesView } from "./components/DailyNotesView";
import { FinanceView } from "./components/FinanceView";
import { MonthlyRecapModal } from "./components/MonthlyRecapModal";
import { RemindersPanel } from "./components/RemindersPanel";
import { SyncPanel } from "./components/SyncPanel";
import { TasksProjectsView } from "./components/TasksProjectsView";
import { TodayView } from "./components/TodayView";
import { UserGuideModal } from "./components/UserGuideModal";
import { AppOverview, DailyPlanApi, getDefaultApi, ThemeMode } from "./lib/ipc";

type NavTab = "today" | "tasks" | "calendar" | "notes" | "finance" | "settings";

interface AppProps {
  api?: DailyPlanApi;
}

export function App({ api = getDefaultApi() }: AppProps) {
  const [tab, setTab] = useState<NavTab>("today");
  const [openNoteDate, setOpenNoteDate] = useState<string | null>(null);
  const [recapMonth, setRecapMonth] = useState<string | null>(null);
  const [showRecap, setShowRecap] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [overview, setOverview] = useState<AppOverview | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [deviceNameInput, setDeviceNameInput] = useState<string>("");
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    if (typeof window === "undefined") return "system";
    const stored = window.localStorage?.getItem("dailyplan_theme");
    if (stored === "light" || stored === "dark" || stored === "system") return stored;
    return "system";
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage?.getItem("dailyplan_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [osPrefersDark, setOsPrefersDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches)
      : false
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeMode);
  }, [themeMode]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setOsPrefersDark(e.matches);
    mq.addEventListener?.("change", listener);
    return () => mq.removeEventListener?.("change", listener);
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAppOverview();
      setOverview(data);
      setDeviceNameInput(data.deviceName);
      setThemeMode(data.themeMode);
      document.documentElement.setAttribute("data-theme", data.themeMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Auto-sync once on app open with trusted same-subnet peers (silent if peer offline).
  useEffect(() => {
    void (async () => {
      try {
        const status = await api.getSyncStatus();
        for (const peer of status.peers) {
          if (peer.isTrusted && peer.lastKnownIp) {
            await api.syncWithPeer(peer.peerDeviceId).catch(() => null);
          }
        }
        if (status.peers.length > 0) {
          await loadOverview();
        }
      } catch {
        // Ignore when offline or running outside same subnet.
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveDeviceName = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = deviceNameInput.trim();
    if (!cleaned) return;
    setSaveNotice(null);
    setError(null);
    try {
      const saved = await api.setDeviceName(cleaned);
      setOverview((prev) => (prev ? { ...prev, deviceName: saved } : prev));
      setDeviceNameInput(saved);
      setSaveNotice("Device name saved to SQLite.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleThemeChange = async (mode: ThemeMode) => {
    setError(null);
    setThemeMode(mode);
    document.documentElement.setAttribute("data-theme", mode);
    try {
      window.localStorage?.setItem("dailyplan_theme", mode);
    } catch {
      // Ignore storage restrictions.
    }
    setOverview((prev) => (prev ? { ...prev, themeMode: mode } : prev));
    try {
      const saved = await api.setThemeMode(mode);
      setThemeMode(saved);
      document.documentElement.setAttribute("data-theme", saved);
      setOverview((prev) => (prev ? { ...prev, themeMode: saved } : prev));
    } catch (err) {
      // In plain browser preview (localhost without Tauri runtime), keep the local theme switch active.
      const isTauriRuntime =
        typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
      if (isTauriRuntime) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleOpenNoteForDate = (noteDate: string) => {
    setOpenNoteDate(noteDate);
    setTab("notes");
  };

  const isDarkActive =
    themeMode === "dark" || (themeMode === "system" && osPrefersDark);

  const handleQuickThemeToggle = () => {
    void handleThemeChange(isDarkActive ? "light" : "dark");
  };

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage?.setItem("dailyplan_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage restrictions.
      }
      return next;
    });
  };

  const summary = overview?.summary ?? {
    projects: 0,
    tasks: 0,
    subtasks: 0,
    events: 0,
    dailyNotes: 0,
    reminders: 0,
    syncPeers: 0,
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="btn btn-icon-pill sidebar-toggle-btn"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Minimize sidebar"}
            aria-expanded={!sidebarCollapsed}
            title={sidebarCollapsed ? "Expand sidebar" : "Minimize sidebar"}
            onClick={handleToggleSidebar}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <div className="brand">
            <BrandLogo size={24} className="brand-mark" />
            <span>dailyPlan</span>
          </div>
        </div>
        <div className="topbar-actions">
          <div className="status-chip" title={overview?.deviceName ?? "Local-First"}>
            <Database size={13} className="brand-icon" />
            <span>Local · {overview?.deviceName ?? "Initializing..."}</span>
          </div>
          <button
            type="button"
            className="btn btn-compact mobile-guide-btn"
            aria-label="Open User Guide"
            title="User Guide"
            onClick={() => setShowGuide(true)}
          >
            <BookOpen size={14} />
            <span>Guide</span>
          </button>
          <button
            type="button"
            className="btn btn-icon-pill"
            aria-label="Toggle light and dark theme"
            title={isDarkActive ? "Switch to Light mode" : "Switch to Dark mode"}
            onClick={handleQuickThemeToggle}
          >
            {isDarkActive ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      <div className="workspace-body">
        <nav
          className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}
          aria-label="Primary navigation"
        >
          <button
            type="button"
            className={`nav-item ${tab === "today" ? "active" : ""}`}
            title="Today"
            onClick={() => setTab("today")}
          >
            <Sun size={16} />
            <span>Today</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === "tasks" ? "active" : ""}`}
            title="Plans & Tasks"
            onClick={() => setTab("tasks")}
          >
            <CheckSquare size={16} />
            <span>Plans &amp; Tasks</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === "calendar" ? "active" : ""}`}
            title="Calendar"
            onClick={() => setTab("calendar")}
          >
            <Calendar size={16} />
            <span>Calendar</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === "notes" ? "active" : ""}`}
            title="Daily Notes"
            onClick={() => setTab("notes")}
          >
            <FileText size={16} />
            <span>Daily Notes</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === "finance" ? "active" : ""}`}
            title="Finance"
            onClick={() => setTab("finance")}
          >
            <Wallet size={16} />
            <span>Finance</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === "settings" ? "active" : ""}`}
            title="Settings"
            onClick={() => setTab("settings")}
          >
            <SlidersHorizontal size={16} />
            <span>Settings</span>
          </button>
          <button
            type="button"
            className={`nav-item ${showGuide ? "active" : ""}`}
            title="User Guide"
            onClick={() => setShowGuide(true)}
          >
            <BookOpen size={16} />
            <span>User Guide</span>
          </button>

          <div className="sidebar-footer" title="Zero-Server · LAN Ready">
            <span className="sidebar-footer-dot" />
            <span>Zero-Server · LAN Ready</span>
          </div>
        </nav>

        <main className="main-pane">
          <div key={tab} className="view-enter">
            {tab === "today" && (
            <TodayView
              api={api}
              onDataChanged={() => void loadOverview()}
              onOpenNote={handleOpenNoteForDate}
              onOpenRecap={() => {
                setRecapMonth(null);
                setShowRecap(true);
              }}
            />
          )}

          {tab === "tasks" && (
            <TasksProjectsView api={api} onDataChanged={() => void loadOverview()} />
          )}

          {tab === "calendar" && (
            <CalendarView
              api={api}
              onDataChanged={() => void loadOverview()}
              onOpenNote={handleOpenNoteForDate}
            />
          )}

          {tab === "notes" && (
            <DailyNotesView
              api={api}
              onDataChanged={() => void loadOverview()}
              openDate={openNoteDate}
              onOpenDateConsumed={() => setOpenNoteDate(null)}
            />
          )}

          {tab === "finance" && (
            <FinanceView
              api={api}
              onDataChanged={() => void loadOverview()}
              onOpenRecap={(m) => {
                setRecapMonth(m ?? null);
                setShowRecap(true);
              }}
            />
          )}

          {tab === "settings" && (
            <div className="container">
              {error && (
                <div className="notice-error" role="alert">
                  {error}
                </div>
              )}

              <div className="page-header">
                <div>
                  <h1 className="page-title">Settings</h1>
                  <p className="page-subtitle">
                    Local device preferences and SQLite diagnostics.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void loadOverview()}
                  disabled={loading}
                >
                  <RefreshCw size={14} />
                  <span>{loading ? "Loading..." : "Refresh"}</span>
                </button>
              </div>

              <section className="card">
                <h2 className="card-title">Device Name</h2>
                <p className="page-subtitle" style={{ marginBottom: 12 }}>
                  Shown to your paired device during same-subnet LAN sync.
                </p>
                <form className="form-row" onSubmit={(e) => void handleSaveDeviceName(e)}>
                  <input
                    aria-label="Device Name"
                    className="text-input"
                    value={deviceNameInput}
                    onChange={(e) => setDeviceNameInput(e.target.value)}
                    placeholder="e.g. Windows Laptop"
                  />
                  <button type="submit" className="btn btn-primary">
                    Save
                  </button>
                </form>
                {saveNotice && <div className="notice-ok">{saveNotice}</div>}
              </section>

              <section className="card">
                <h2 className="card-title">Appearance</h2>
                <div className="segmented" role="group" aria-label="Theme Mode">
                  {(["system", "light", "dark"] as ThemeMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={themeMode === mode ? "active" : ""}
                      onClick={() => void handleThemeChange(mode)}
                    >
                      {mode[0].toUpperCase() + mode.slice(1)}
                    </button>
                  ))}
                </div>
              </section>

              <SyncPanel api={api} onDataChanged={() => void loadOverview()} />

              <BackupPanel api={api} onDataChanged={() => void loadOverview()} />

              <RemindersPanel api={api} onDataChanged={() => void loadOverview()} />

              <section className="card">
                <div className="section-head">
                  <div>
                    <h2 className="card-title" style={{ margin: 0 }}>
                      User Guide (Offline)
                    </h2>
                    <p className="page-subtitle">
                      Panduan lengkap penggunaan Target Plan, Keuangan, Rekap PDF, LAN Sync &amp;
                      Hotspot tanpa internet.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowGuide(true)}
                  >
                    <BookOpen size={14} />
                    <span>Open User Guide</span>
                  </button>
                </div>
              </section>

              <section className="card">
                <h2 className="card-title">Database Diagnostics</h2>
                <div className="info-grid">
                  <span className="info-label">Schema Version</span>
                  <span className="info-value">
                    v{overview?.schemaVersion ?? 2} ({overview?.tableCount ?? 12} tables · WAL)
                  </span>
                  <span className="info-label">Device UUID v7</span>
                  <span className="info-value mono">{overview?.deviceId ?? "-"}</span>
                </div>
              </section>

              <section>
                <h2 className="card-title">Local Records</h2>
                <div className="metrics-grid">
                  <MetricCard icon={<Folder size={15} />} label="Projects" value={summary.projects} />
                  <MetricCard icon={<CheckSquare size={15} />} label="Tasks" value={summary.tasks} />
                  <MetricCard icon={<ListChecks size={15} />} label="Subtasks" value={summary.subtasks} />
                  <MetricCard icon={<Calendar size={15} />} label="Events" value={summary.events} />
                  <MetricCard icon={<FileText size={15} />} label="Daily Notes" value={summary.dailyNotes} />
                  <MetricCard icon={<Bell size={15} />} label="Reminders" value={summary.reminders} />
                  <MetricCard icon={<Laptop size={15} />} label="Paired Peers" value={summary.syncPeers} />
                </div>
              </section>
            </div>
          )}
          </div>
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`nav-item ${tab === "today" ? "active" : ""}`}
          onClick={() => setTab("today")}
        >
          <Sun size={18} />
          <span>Today</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === "tasks" ? "active" : ""}`}
          onClick={() => setTab("tasks")}
        >
          <CheckSquare size={18} />
          <span>Plans</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === "calendar" ? "active" : ""}`}
          onClick={() => setTab("calendar")}
        >
          <Calendar size={18} />
          <span>Calendar</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === "notes" ? "active" : ""}`}
          onClick={() => setTab("notes")}
        >
          <FileText size={18} />
          <span>Notes</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === "finance" ? "active" : ""}`}
          onClick={() => setTab("finance")}
        >
          <Wallet size={18} />
          <span>Finance</span>
        </button>
        <button
          type="button"
          className={`nav-item ${tab === "settings" ? "active" : ""}`}
          onClick={() => setTab("settings")}
        >
          <SlidersHorizontal size={18} />
          <span>Settings</span>
        </button>
      </nav>

      {showRecap && (
        <MonthlyRecapModal
          api={api}
          initialMonth={recapMonth ?? undefined}
          deviceName={overview?.deviceName}
          onClose={() => setShowRecap(false)}
        />
      )}

      {showGuide && <UserGuideModal onClose={() => setShowGuide(false)} />}
    </div>
  );
}

interface MetricCardProps {
  icon: React.ReactNode;
  label: string;
  value: number;
}

function MetricCard({ icon, label, value }: MetricCardProps) {
  return (
    <div className="metric-card">
      <div className="metric-header">
        <span className="metric-icon">{icon}</span>
        <span>{label}</span>
      </div>
      <div className="metric-value">{value}</div>
    </div>
  );
}
