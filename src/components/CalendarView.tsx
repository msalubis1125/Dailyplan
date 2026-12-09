import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  X,
} from "lucide-react";

import { formatShortDate, formatTime, toLocalDateStr } from "../lib/dates";
import {
  CalendarEventOccurrence,
  CalendarRangeData,
  DailyPlanApi,
  ProjectWithStats,
  RecurrenceFrequency,
  RecurrenceRule,
  TaskRecord,
} from "../lib/ipc";
import { syncMobileScheduledReminder } from "../lib/notifications";

type CalendarMode = "month" | "week" | "day";

interface CalendarViewProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
  onOpenNote: (noteDate: string) => void;
}

const EVENT_COLORS = ["#4F46E5", "#0D9488", "#D97706", "#059669", "#DC2626", "#475569"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

function startOfWeekMon(d: Date): Date {
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(startOfLocalDay(d), diff);
}

function toDatetimeLocal(utcMs: number): string {
  const d = new Date(utcMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function toDateInput(utcMs: number | null): string {
  if (utcMs == null) return "";
  const d = new Date(utcMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseRecurrence(raw: string | null): RecurrenceRule | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RecurrenceRule;
  } catch {
    return null;
  }
}

export function CalendarView({ api, onDataChanged, onOpenNote }: CalendarViewProps) {
  const [mode, setMode] = useState<CalendarMode>("month");
  const [anchorDate, setAnchorDate] = useState<Date>(() => startOfLocalDay(new Date()));
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => toLocalDateStr(new Date()));

  const [rangeData, setRangeData] = useState<CalendarRangeData>({
    events: [],
    tasks: [],
    noteDates: [],
  });
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Event form state
  const [showForm, setShowForm] = useState<boolean>(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [evTitle, setEvTitle] = useState<string>("");
  const [evDesc, setEvDesc] = useState<string>("");
  const [evProjectId, setEvProjectId] = useState<string>("");
  const [evAllDay, setEvAllDay] = useState<boolean>(false);
  const [evStartInput, setEvStartInput] = useState<string>("");
  const [evEndInput, setEvEndInput] = useState<string>("");
  const [evColor, setEvColor] = useState<string>(EVENT_COLORS[0]);
  const [evRecFreq, setEvRecFreq] = useState<"" | RecurrenceFrequency>("");
  const [evRecInterval, setEvRecInterval] = useState<string>("1");
  const [evRecEnd, setEvRecEnd] = useState<string>("");
  const [evRemindAtStart, setEvRemindAtStart] = useState<boolean>(false);

  const todayStr = toLocalDateStr(new Date());

  // Compute visible date cells & range boundaries for Month / Week / Day
  const { visibleDays, rangeStartMs, rangeEndMs, periodLabel } = useMemo(() => {
    if (mode === "month") {
      const firstOfMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
      const gridStart = startOfWeekMon(firstOfMonth);
      const days: Date[] = [];
      for (let i = 0; i < 42; i++) days.push(addDays(gridStart, i));
      const label = firstOfMonth.toLocaleDateString(undefined, {
        month: "long",
        year: "numeric",
      });
      return {
        visibleDays: days,
        rangeStartMs: days[0].getTime(),
        rangeEndMs: addDays(days[days.length - 1], 1).getTime(),
        periodLabel: label,
      };
    }

    if (mode === "week") {
      const weekStart = startOfWeekMon(anchorDate);
      const days: Date[] = [];
      for (let i = 0; i < 7; i++) days.push(addDays(weekStart, i));
      const weekEnd = days[6];
      const label = `${weekStart.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })} – ${weekEnd.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`;
      return {
        visibleDays: days,
        rangeStartMs: days[0].getTime(),
        rangeEndMs: addDays(weekEnd, 1).getTime(),
        periodLabel: label,
      };
    }

    const dayStart = startOfLocalDay(anchorDate);
    return {
      visibleDays: [dayStart],
      rangeStartMs: dayStart.getTime(),
      rangeEndMs: addDays(dayStart, 1).getTime(),
      periodLabel: dayStart.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }),
    };
  }, [anchorDate, mode]);

  const loadRange = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const startStr = toLocalDateStr(visibleDays[0]);
      const endStr = toLocalDateStr(visibleDays[visibleDays.length - 1]);
      const [data, projs] = await Promise.all([
        api.getCalendarRange(rangeStartMs, rangeEndMs, startStr, endStr),
        api.listProjectsWithStats(),
      ]);
      setRangeData(data);
      setProjects(projs);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api, rangeStartMs, rangeEndMs, visibleDays]);

  useEffect(() => {
    void loadRange();
  }, [loadRange]);

  const noteDateSet = useMemo(() => new Set(rangeData.noteDates), [rangeData.noteDates]);

  // Bucket events & tasks per local date string
  const { eventsByDate, tasksByDate } = useMemo(() => {
    const evMap = new Map<string, CalendarEventOccurrence[]>();
    const tMap = new Map<string, TaskRecord[]>();

    for (const day of visibleDays) {
      const key = toLocalDateStr(day);
      const dayStart = day.getTime();
      const dayEnd = addDays(day, 1).getTime();

      const dayEvents = rangeData.events.filter(
        (ev) => ev.endAt >= dayStart && ev.startAt < dayEnd
      );
      if (dayEvents.length > 0) evMap.set(key, dayEvents);

      const dayTasks = rangeData.tasks.filter(
        (t) => t.dueAt != null && t.dueAt >= dayStart && t.dueAt < dayEnd
      );
      if (dayTasks.length > 0) tMap.set(key, dayTasks);
    }
    return { eventsByDate: evMap, tasksByDate: tMap };
  }, [visibleDays, rangeData]);

  const navigate = (dir: -1 | 1) => {
    if (mode === "month") {
      setAnchorDate(new Date(anchorDate.getFullYear(), anchorDate.getMonth() + dir, 1));
    } else if (mode === "week") {
      setAnchorDate(addDays(anchorDate, dir * 7));
    } else {
      const next = addDays(anchorDate, dir);
      setAnchorDate(next);
      setSelectedDateStr(toLocalDateStr(next));
    }
  };

  const jumpToday = () => {
    const now = startOfLocalDay(new Date());
    setAnchorDate(now);
    setSelectedDateStr(toLocalDateStr(now));
  };

  const openNewEvent = (dateStr?: string) => {
    const targetDate = dateStr ?? selectedDateStr;
    setEditingEventId(null);
    setEvTitle("");
    setEvDesc("");
    setEvProjectId("");
    setEvAllDay(false);
    setEvStartInput(`${targetDate}T09:00`);
    setEvEndInput(`${targetDate}T10:00`);
    setEvColor(EVENT_COLORS[0]);
    setEvRecFreq("");
    setEvRecInterval("1");
    setEvRecEnd("");
    setEvRemindAtStart(false);
    setShowForm(true);
  };

  const openEditEvent = (ev: CalendarEventOccurrence) => {
    setEditingEventId(ev.eventId);
    setEvTitle(ev.title);
    setEvDesc(ev.description);
    setEvProjectId(ev.projectId ?? "");
    setEvAllDay(ev.isAllDay);
    setEvStartInput(toDatetimeLocal(ev.startAt));
    setEvEndInput(toDatetimeLocal(ev.endAt));
    setEvColor(ev.colorHex);
    const rule = parseRecurrence(ev.recurrenceRule);
    setEvRecFreq(rule?.frequency ?? "");
    setEvRecInterval(String(rule?.interval ?? 1));
    setEvRecEnd(toDateInput(rule?.endDateMs ?? null));
    setShowForm(true);
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evStartInput || !evEndInput) return;
    setError(null);
    setNotice(null);

    const startAt = evAllDay
      ? new Date(`${evStartInput.slice(0, 10)}T00:00:00`).getTime()
      : new Date(evStartInput).getTime();
    const endAt = evAllDay
      ? new Date(`${evEndInput.slice(0, 10)}T23:59:59`).getTime()
      : new Date(evEndInput).getTime();

    if (endAt < startAt) {
      setError("End time must be after start time.");
      return;
    }

    let recurrenceRule: string | null = null;
    if (evRecFreq) {
      const interval = Math.max(1, Number.parseInt(evRecInterval, 10) || 1);
      const endDateMs = evRecEnd ? new Date(`${evRecEnd}T23:59:59`).getTime() : null;
      recurrenceRule = JSON.stringify({ frequency: evRecFreq, interval, endDateMs });
    }

    try {
      if (editingEventId) {
        await api.updateEvent({
          id: editingEventId,
          projectId: evProjectId || null,
          title: evTitle.trim(),
          description: evDesc.trim(),
          startAt,
          endAt,
          isAllDay: evAllDay,
          colorHex: evColor,
          recurrenceRule,
        });
        setNotice("Event updated.");
      } else {
        const created = await api.createEvent({
          projectId: evProjectId || null,
          title: evTitle.trim(),
          description: evDesc.trim(),
          startAt,
          endAt,
          isAllDay: evAllDay,
          colorHex: evColor,
          recurrenceRule,
        });
        if (evRemindAtStart) {
          const rem = await api.createReminder({
            targetType: "event",
            targetId: created.id,
            remindAt: startAt,
          });
          await syncMobileScheduledReminder(rem);
        }
        setNotice(evRemindAtStart ? "Event & reminder created." : "Event created.");
      }
      setShowForm(false);
      setEditingEventId(null);
      await loadRange();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.deleteEvent(eventId);
      setNotice("Event deleted.");
      await loadRange();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const activeDayKey = mode === "day" ? toLocalDateStr(anchorDate) : selectedDateStr;
  const activeDayEvents = eventsByDate.get(activeDayKey) ?? [];
  const activeDayTasks = tasksByDate.get(activeDayKey) ?? [];
  const activeDayHasNote = noteDateSet.has(activeDayKey);

  return (
    <div className="container wide">
      <div className="page-header">
        <div>
          <h1 className="page-title">Calendar</h1>
          <p className="page-subtitle">
            Unified schedule for events, task deadlines, and daily note markers.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openNewEvent()}>
          <Plus size={14} />
          <span>New Event</span>
        </button>
      </div>

      {error && (
        <div className="notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && <div className="notice-banner">{notice}</div>}

      {/* Event Create / Edit Form */}
      {showForm && (
        <section className="card">
          <div className="section-head">
            <h2 className="card-title" style={{ margin: 0 }}>
              {editingEventId ? "Edit Event" : "New Event"}
            </h2>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close event form"
              onClick={() => setShowForm(false)}
            >
              <X size={16} />
            </button>
          </div>
          <form className="form-stack" onSubmit={(e) => void handleSaveEvent(e)}>
            <div className="form-grid-2">
              <label className="field">
                <span>Event Title</span>
                <input
                  aria-label="Event Title"
                  className="text-input"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="e.g. Architecture Review"
                  required
                />
              </label>
              <label className="field">
                <span>Project (Optional)</span>
                <select
                  aria-label="Event Project"
                  className="text-input"
                  value={evProjectId}
                  onChange={(e) => setEvProjectId(e.target.value)}
                >
                  <option value="">No project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="field">
              <span>Description</span>
              <input
                aria-label="Event Description"
                className="text-input"
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                placeholder="Location, agenda, or notes"
              />
            </label>

            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={evAllDay}
                onChange={(e) => setEvAllDay(e.target.checked)}
              />
              <span>All-day event</span>
            </label>

            <div className="form-grid-2">
              <label className="field">
                <span>Start</span>
                <input
                  aria-label="Event Start"
                  type={evAllDay ? "date" : "datetime-local"}
                  className="text-input"
                  value={evAllDay ? evStartInput.slice(0, 10) : evStartInput}
                  onChange={(e) =>
                    setEvStartInput(evAllDay ? `${e.target.value}T00:00` : e.target.value)
                  }
                  required
                />
              </label>
              <label className="field">
                <span>End</span>
                <input
                  aria-label="Event End"
                  type={evAllDay ? "date" : "datetime-local"}
                  className="text-input"
                  value={evAllDay ? evEndInput.slice(0, 10) : evEndInput}
                  onChange={(e) =>
                    setEvEndInput(evAllDay ? `${e.target.value}T23:59` : e.target.value)
                  }
                  required
                />
              </label>
            </div>

            <div className="form-grid-3">
              <div className="field">
                <span>Color Marker</span>
                <div className="swatch-row">
                  {EVENT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Event color ${hex}`}
                      className={`swatch ${evColor === hex ? "active" : ""}`}
                      style={{ backgroundColor: hex }}
                      onClick={() => setEvColor(hex)}
                    />
                  ))}
                </div>
              </div>
              <label className="field">
                <span>Recurrence</span>
                <select
                  aria-label="Event Recurrence"
                  className="text-input"
                  value={evRecFreq}
                  onChange={(e) => setEvRecFreq(e.target.value as "" | RecurrenceFrequency)}
                >
                  <option value="">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              {evRecFreq && (
                <label className="field">
                  <span>Every (Interval)</span>
                  <input
                    aria-label="Event Recurrence Interval"
                    type="number"
                    min={1}
                    max={365}
                    className="text-input"
                    value={evRecInterval}
                    onChange={(e) => setEvRecInterval(e.target.value)}
                  />
                </label>
              )}
            </div>

            {evRecFreq && (
              <label className="field" style={{ maxWidth: 240 }}>
                <span>Repeat Until (Optional)</span>
                <input
                  aria-label="Event Recurrence End"
                  type="date"
                  className="text-input"
                  value={evRecEnd}
                  onChange={(e) => setEvRecEnd(e.target.value)}
                />
              </label>
            )}

            {!editingEventId && (
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={evRemindAtStart}
                  onChange={(e) => setEvRemindAtStart(e.target.checked)}
                />
                <span>Schedule local reminder at start time</span>
              </label>
            )}

            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editingEventId ? "Update Event" : "Create Event"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Calendar Navigation & Mode Switcher */}
      <section className="toolbar">
        <div className="header-actions" style={{ alignItems: "center" }}>
          <button
            type="button"
            className="btn"
            aria-label="Previous period"
            onClick={() => navigate(-1)}
          >
            <ChevronLeft size={15} />
          </button>
          <button type="button" className="btn" onClick={jumpToday}>
            Today
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Next period"
            onClick={() => navigate(1)}
          >
            <ChevronRight size={15} />
          </button>
          <strong className="calendar-period-label">{periodLabel}</strong>
        </div>

        <div className="segmented" role="group" aria-label="Calendar Mode">
          {(["month", "week", "day"] as CalendarMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={mode === m ? "active" : ""}
              onClick={() => setMode(m)}
            >
              {m[0].toUpperCase() + m.slice(1)}
            </button>
          ))}
        </div>
      </section>

      {/* MONTH VIEW + SIDE-BY-SIDE AGENDA PANEL ON DESKTOP */}
      <div className={mode === "month" ? "cal-split-layout" : "form-stack"}>
        {mode === "month" && (
          <section className="card" style={{ padding: 14 }}>
            <div className="cal-weekdays">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="cal-weekday">
                  {wd}
                </div>
              ))}
            </div>
            <div className="cal-month-grid">
              {visibleDays.map((day) => {
                const key = toLocalDateStr(day);
                const inMonth = day.getMonth() === anchorDate.getMonth();
                const isToday = key === todayStr;
                const isSelected = key === selectedDateStr;
                const dayEvents = eventsByDate.get(key) ?? [];
                const dayTasks = tasksByDate.get(key) ?? [];
                const hasNote = noteDateSet.has(key);

                return (
                  <button
                    key={key}
                    type="button"
                    className={`cal-cell ${inMonth ? "" : "muted"} ${isToday ? "today" : ""} ${
                      isSelected ? "selected" : ""
                    }`}
                    onClick={() => setSelectedDateStr(key)}
                  >
                    <div className="cal-cell-head">
                      <span className="cal-day-num">{day.getDate()}</span>
                      {hasNote && <span className="cal-note-dot" title="Daily note exists" />}
                    </div>
                    <div className="cal-cell-items">
                      {dayEvents.slice(0, 2).map((ev, idx) => (
                        <span
                          key={`${ev.eventId}-${idx}`}
                          className="cal-pill"
                          style={{ borderLeftColor: ev.colorHex }}
                        >
                          {ev.title}
                        </span>
                      ))}
                      {dayTasks.slice(0, 2).map((t) => (
                        <span
                          key={t.id}
                          className={`cal-pill cal-pill-task ${t.status === "done" ? "strike" : ""}`}
                        >
                          {t.title}
                        </span>
                      ))}
                      {dayEvents.length + dayTasks.length > 4 && (
                        <span className="meta-text">
                          +{dayEvents.length + dayTasks.length - 4} more
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* WEEK VIEW */}
        {mode === "week" && (
          <section className="cal-week-grid">
            {visibleDays.map((day) => {
              const key = toLocalDateStr(day);
              const dayEvents = eventsByDate.get(key) ?? [];
              const dayTasks = tasksByDate.get(key) ?? [];
              const hasNote = noteDateSet.has(key);
              const isToday = key === todayStr;

              return (
                <div key={key} className={`card cal-week-col ${isToday ? "today-col" : ""}`}>
                  <div className="section-head" style={{ marginBottom: 8 }}>
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => {
                        setAnchorDate(day);
                        setSelectedDateStr(key);
                        setMode("day");
                      }}
                    >
                      {formatShortDate(key)}
                    </button>
                    {hasNote && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Open note ${key}`}
                        onClick={() => onOpenNote(key)}
                      >
                        <FileText size={13} className="brand-icon" />
                      </button>
                    )}
                  </div>

                  <div className="cal-cell-items">
                    {dayEvents.map((ev, idx) => (
                      <div
                        key={`${ev.eventId}-${idx}`}
                        className="cal-week-item"
                        style={{ borderLeftColor: ev.colorHex }}
                      >
                        <div className="cal-week-item-title">{ev.title}</div>
                        <div className="meta-text mono">
                          {ev.isAllDay ? "All day" : formatTime(ev.startAt)}
                        </div>
                      </div>
                    ))}
                    {dayTasks.map((t) => (
                      <div key={t.id} className="cal-week-item cal-week-task">
                        <span className={t.status === "done" ? "strike" : ""}>{t.title}</span>
                      </div>
                    ))}
                    {dayEvents.length === 0 && dayTasks.length === 0 && (
                      <span className="meta-text">No items</span>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* SELECTED DAY / DAY VIEW DETAIL PANEL */}
        <section className="card cal-agenda-card">
        <div className="section-head">
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              Agenda · {formatShortDate(activeDayKey)}
            </h2>
            {loading && <span className="meta-text">Refreshing...</span>}
          </div>
          <div className="header-actions">
            <button type="button" className="btn btn-sm" onClick={() => openNewEvent(activeDayKey)}>
              <Plus size={13} />
              <span>Add Event</span>
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onOpenNote(activeDayKey)}>
              <FileText size={13} />
              <span>{activeDayHasNote ? "Open Note" : "Create Note"}</span>
            </button>
          </div>
        </div>

        <div className="form-stack">
          <div>
            <h3 className="agenda-subheading">Events ({activeDayEvents.length})</h3>
            {activeDayEvents.length === 0 ? (
              <p className="meta-text">No events scheduled for this day.</p>
            ) : (
              activeDayEvents.map((ev, idx) => (
                <div key={`${ev.eventId}-${idx}`} className="agenda-row">
                  <span className="color-dot" style={{ backgroundColor: ev.colorHex }} />
                  <div className="agenda-row-body">
                    <div className="task-title-line">
                      <strong>{ev.title}</strong>
                      <span className="meta-text">
                        {ev.isAllDay
                          ? "All day"
                          : `${formatTime(ev.startAt)} – ${formatTime(ev.endAt)}`}
                      </span>
                      {ev.recurrenceRule && (
                        <span className="badge">
                          <Repeat size={11} />
                          Repeating
                        </span>
                      )}
                    </div>
                    {ev.description && <p className="task-desc">{ev.description}</p>}
                  </div>
                  <div className="task-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Edit event ${ev.title}`}
                      onClick={() => openEditEvent(ev)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete event ${ev.title}`}
                      onClick={() => void handleDeleteEvent(ev.eventId)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div>
            <h3 className="agenda-subheading">Tasks Due ({activeDayTasks.length})</h3>
            {activeDayTasks.length === 0 ? (
              <p className="meta-text">No tasks due on this day.</p>
            ) : (
              activeDayTasks.map((t) => (
                <div key={t.id} className="agenda-row">
                  <span className={`agenda-row-body ${t.status === "done" ? "strike" : ""}`}>
                    {t.title}
                  </span>
                  <span className="badge">{t.status}</span>
                  {t.dueAt != null && <span className="meta-text">{formatTime(t.dueAt)}</span>}
                </div>
              ))
            )}
          </div>
        </div>
        </section>
      </div>
    </div>
  );
}
