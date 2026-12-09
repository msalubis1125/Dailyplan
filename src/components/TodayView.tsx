import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  FileSpreadsheet,
  FileText,
  ListTodo,
  Plus,
  Square,
} from "lucide-react";

import {
  formatDateTime,
  formatIdr,
  formatLongDate,
  formatTime,
  getLocalDayBoundsMs,
  toLocalDateStr,
} from "../lib/dates";
import { DailyPlanApi, TaskWithSubtasks, TodayDashboard } from "../lib/ipc";
import { DailyProgressRings, WeekDayRingSummary } from "./DailyProgressRings";

interface TodayViewProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
  onOpenNote: (noteDate: string) => void;
  onOpenRecap?: () => void;
}

const MOOD_LABELS: Record<string, string> = {
  great: "Great",
  good: "Good",
  okay: "Okay",
  low: "Low",
  bad: "Bad",
};

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getCurrentWeekDays(now: Date): Date[] {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = startOfDay.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(
    startOfDay.getFullYear(),
    startOfDay.getMonth(),
    startOfDay.getDate() + diffToMon
  );
  return Array.from(
    { length: 7 },
    (_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)
  );
}

export function TodayView({ api, onDataChanged, onOpenNote, onOpenRecap }: TodayViewProps) {
  const [dash, setDash] = useState<TodayDashboard | null>(null);
  const [weekDays, setWeekDays] = useState<WeekDayRingSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState<string>("");
  const [quickTime, setQuickTime] = useState<string>("");

  const todayStr = toLocalDateStr(new Date());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      const { dayStartMs, dayEndMs } = getLocalDayBoundsMs(now);
      const curTodayStr = toLocalDateStr(now);
      const days = getCurrentWeekDays(now);
      const weekStartMs = days[0].getTime();
      const weekEndMs = days[6].getTime() + 86_400_000;

      const [todayDash, weekRange] = await Promise.all([
        api.getTodayDashboard(curTodayStr, dayStartMs, dayEndMs),
        api.getCalendarRange(
          weekStartMs,
          weekEndMs,
          toLocalDateStr(days[0]),
          toLocalDateStr(days[6])
        ),
      ]);
      setDash(todayDash);

      const noteSet = new Set(weekRange.noteDates);
      const summaries: WeekDayRingSummary[] = days.map((d, idx) => {
        const key = toLocalDateStr(d);
        const start = d.getTime();
        const end = start + 86_400_000;
        const dayTasks = weekRange.tasks.filter(
          (t) => t.dueAt != null && t.dueAt >= start && t.dueAt < end
        );
        const doneCount = dayTasks.filter((t) => t.status === "done").length;
        const tasksPct =
          dayTasks.length > 0 ? Math.round((doneCount / dayTasks.length) * 100) : 0;
        const dayEvents = weekRange.events.filter((ev) => ev.endAt >= start && ev.startAt < end);
        const eventsPct = dayEvents.length > 0 ? Math.min(100, dayEvents.length * 40) : 0;
        return {
          dateStr: key,
          dayLabel: WEEKDAY_SHORT[idx],
          isToday: key === curTodayStr,
          tasksPct,
          eventsPct,
          hasNote: noteSet.has(key),
        };
      });
      setWeekDays(summaries);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    setError(null);
    setNotice(null);
    const { dayEndMs } = getLocalDayBoundsMs();
    const dueAt = quickTime ? new Date(`${todayStr}T${quickTime}`).getTime() : dayEndMs - 60_000;
    try {
      await api.createTask({ title, dueAt, priority: 2 });
      setQuickTitle("");
      setQuickTime("");
      setNotice("Task added to today.");
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleComplete = async (task: TaskWithSubtasks) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.setTaskStatus(task.id, "done");
      setNotice(
        res.spawnedNextTask?.dueAt
          ? `Task completed. Next occurrence: ${formatDateTime(res.spawnedNextTask.dueAt)}.`
          : "Task completed."
      );
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const renderTaskRow = (task: TaskWithSubtasks, overdue: boolean) => {
    const doneSubs = task.subtasks.filter((s) => s.isDone).length;
    return (
      <div key={task.id} className="compact-task-row">
        <button
          type="button"
          className="check-btn"
          aria-label={`Complete ${task.title}`}
          onClick={() => void handleComplete(task)}
        >
          <Square size={17} />
        </button>
        <span className="compact-task-title">{task.title}</span>
        {task.subtasks.length > 0 && (
          <span className="meta-text mono">
            {doneSubs}/{task.subtasks.length}
          </span>
        )}
        {task.dueAt != null && (
          <span className={`meta-text mono ${overdue ? "overdue" : ""}`}>
            {overdue ? formatDateTime(task.dueAt) : formatTime(task.dueAt)}
          </span>
        )}
      </div>
    );
  };

  const overdue = dash?.overdueTasks ?? [];
  const dueToday = dash?.dueTodayTasks ?? [];
  const todayEvents = dash?.todayEvents ?? [];
  const note = dash?.todayNote ?? null;
  const projectDone = (dash?.activeProjects ?? []).reduce((sum, p) => sum + p.completedTasks, 0);
  const projectTotal = (dash?.activeProjects ?? []).reduce((sum, p) => sum + p.totalTasks, 0);
  const hasTodayNote = Boolean(note && (note.title.trim() || note.content.trim()));

  return (
    <div className="container bento-wide">
      <div className="page-header">
        <div>
          <span className="editorial-kicker">{getTimeGreeting()}</span>
          <h1 className="page-title editorial-title">Today</h1>
          <p className="page-subtitle">{formatLongDate(todayStr)}</p>
        </div>
        {onOpenRecap && (
          <div className="header-actions">
            <button type="button" className="btn" onClick={onOpenRecap}>
              <FileSpreadsheet size={14} />
              <span>Monthly Recap</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && <div className="notice-banner">{notice}</div>}

      <div className="bento-today-grid">
        {/* LEFT COLUMN: Progress Rings + Quick Add + Focus Tasks */}
        <div className="bento-col">
          <DailyProgressRings
            completedToday={dash?.completedTodayCount ?? 0}
            remainingToday={dueToday.length + overdue.length}
            projectDone={projectDone}
            projectTotal={projectTotal}
            hasTodayNote={hasTodayNote}
            todayEventsCount={todayEvents.length}
            weekDays={weekDays}
            onSelectWeekDay={onOpenNote}
          />

          <section className="card">
            <h2 className="card-title">Quick Add</h2>
            <form className="form-row" onSubmit={(e) => void handleQuickAdd(e)}>
              <input
                aria-label="Quick add task title"
                className="text-input"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="What needs to get done today?"
              />
              <input
                aria-label="Quick add task time"
                type="time"
                className="text-input time-input mono"
                value={quickTime}
                onChange={(e) => setQuickTime(e.target.value)}
              />
              <button type="submit" className="btn btn-primary">
                <Plus size={14} />
                <span>Add to Today</span>
              </button>
            </form>
          </section>

          {overdue.length > 0 && (
            <section className="card">
              <h2 className="card-title overdue-title">Overdue ({overdue.length})</h2>
              {overdue.map((t) => renderTaskRow(t, true))}
            </section>
          )}

          <section className="card">
            <h2 className="card-title">Due Today ({dueToday.length})</h2>
            {loading && !dash ? (
              <p className="page-subtitle">Loading...</p>
            ) : dueToday.length === 0 ? (
              <p className="page-subtitle">Nothing else due today. Enjoy the clarity.</p>
            ) : (
              dueToday.map((t) => renderTaskRow(t, false))
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: 2x2 Metrics + Schedule + Today's Note + Active Projects */}
        <div className="bento-col">
          <div className="bento-stats-2x2">
            <Stat icon={<ListTodo size={15} />} label="Open tasks" value={dash?.openTaskCount ?? 0} />
            <Stat icon={<CheckSquare size={15} />} label="Due today" value={dueToday.length} />
            <Stat icon={<AlertTriangle size={15} />} label="Overdue" value={overdue.length} />
            <Stat
              icon={<CheckCircle2 size={15} />}
              label="Completed"
              value={dash?.completedTodayCount ?? 0}
            />
          </div>

          <section className="card">
            <h2 className="card-title">Today&apos;s Schedule ({todayEvents.length})</h2>
            {todayEvents.length === 0 ? (
              <p className="page-subtitle">No timed events scheduled today.</p>
            ) : (
              todayEvents.map((ev, idx) => (
                <div key={`${ev.eventId}-${idx}`} className="compact-task-row">
                  <span className="color-dot" style={{ backgroundColor: ev.colorHex }} />
                  <span className="compact-task-title">{ev.title}</span>
                  <span className="meta-text mono">
                    {ev.isAllDay ? "All day" : `${formatTime(ev.startAt)} – ${formatTime(ev.endAt)}`}
                  </span>
                </div>
              ))
            )}
          </section>

          <section className="card">
            <div className="section-head">
              <h2 className="card-title" style={{ margin: 0 }}>
                Today&apos;s Note
              </h2>
              {note?.mood && (
                <span className="badge">Mood: {MOOD_LABELS[note.mood] ?? note.mood}</span>
              )}
            </div>
            {note && (note.title || note.content) ? (
              <div className="form-stack">
                {note.title && <strong>{note.title}</strong>}
                {note.content && <p className="task-desc note-preview">{note.content}</p>}
                {note.links.length > 0 && (
                  <p className="meta-text">
                    Linked: {note.links.map((l) => l.targetTitle).join(", ")}
                  </p>
                )}
                <div>
                  <button type="button" className="btn" onClick={() => onOpenNote(todayStr)}>
                    <FileText size={14} />
                    <span>Open note</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="form-stack">
                <p className="page-subtitle">Capture thoughts, wins, or reflections for today.</p>
                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onOpenNote(todayStr)}
                  >
                    <FileText size={14} />
                    <span>Start today&apos;s note</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {(dash?.activeProjects.length ?? 0) > 0 && (
            <section className="card">
              <h2 className="card-title">Active Target Plans</h2>
              <div className="form-stack">
                {dash!.activeProjects.map((p) => {
                  const pct =
                    p.totalTasks > 0 ? Math.round((p.completedTasks / p.totalTasks) * 100) : 0;
                  const totalBudget = p.plannedBudgetTotal + p.paidBudgetTotal;
                  const budgetPct =
                    totalBudget > 0 ? Math.round((p.paidBudgetTotal / totalBudget) * 100) : 0;
                  return (
                    <div key={p.id} className="project-progress-row">
                      <div className="section-head" style={{ marginBottom: 0 }}>
                        <span className="project-pill-title">
                          <span
                            className="color-dot"
                            style={{ backgroundColor: p.colorHex, marginRight: 8 }}
                          />
                          {p.title}
                        </span>
                        <span className="meta-text mono">
                          {p.completedTasks}/{p.totalTasks} · {pct}%
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      {totalBudget > 0 && (
                        <div className="plan-budget-mini">
                          <span className="meta-text mono">
                            Paid {formatIdr(p.paidBudgetTotal)} / {formatIdr(totalBudget)} ({budgetPct}%)
                          </span>
                          {p.plannedBudgetTotal > 0 && (
                            <span className="meta-text mono">
                              Remaining {formatIdr(p.plannedBudgetTotal)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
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
