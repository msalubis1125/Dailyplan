import { FormEvent, useCallback, useEffect, useState } from "react";
import { Bell, BellOff, BellRing, Plus, Trash2 } from "lucide-react";

import { formatDateTime } from "../lib/dates";
import {
  CalendarEventRecord,
  DailyPlanApi,
  ReminderTargetType,
  ReminderView,
  TaskWithSubtasks,
} from "../lib/ipc";
import {
  askNotificationPermission,
  cancelMobileScheduledReminder,
  getNotificationPermission,
  NotificationPermissionState,
  syncMobileScheduledReminder,
} from "../lib/notifications";

interface RemindersPanelProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
}

export function RemindersPanel({ api, onDataChanged }: RemindersPanelProps) {
  const [permission, setPermission] = useState<NotificationPermissionState>("prompt");
  const [reminders, setReminders] = useState<ReminderView[]>([]);
  const [tasks, setTasks] = useState<TaskWithSubtasks[]>([]);
  const [events, setEvents] = useState<CalendarEventRecord[]>([]);

  const [targetType, setTargetType] = useState<ReminderTargetType>("task");
  const [targetId, setTargetId] = useState<string>("");
  const [remindInput, setRemindInput] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [perm, remList, taskList, eventList] = await Promise.all([
        getNotificationPermission(),
        api.listReminders(true),
        api.listTasks({ view: "all", sortBy: "due_asc" }),
        api.listEvents(),
      ]);
      setPermission(perm);
      setReminders(remList);
      setTasks(taskList.filter((t) => t.status !== "done"));
      setEvents(eventList);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRequestPermission = async () => {
    const state = await askNotificationPermission();
    setPermission(state);
    setNotice(
      state === "granted"
        ? "Notification permission granted."
        : "Notification permission was not granted."
    );
  };

  const handleTestNotification = async () => {
    setError(null);
    setNotice(null);
    try {
      await api.sendTestNotification();
      setNotice("Test notification sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetId || !remindInput) return;
    setError(null);
    setNotice(null);
    const remindAt = new Date(remindInput).getTime();
    if (Number.isNaN(remindAt)) return;
    try {
      const created = await api.createReminder({ targetType, targetId, remindAt });
      await syncMobileScheduledReminder(created);
      setTargetId("");
      setRemindInput("");
      setNotice("Reminder scheduled.");
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggle = async (item: ReminderView) => {
    setError(null);
    try {
      const updated = await api.toggleReminder(item.id, !item.isEnabled);
      await syncMobileScheduledReminder(updated);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (item: ReminderView) => {
    setError(null);
    try {
      await api.deleteReminder(item.id);
      await cancelMobileScheduledReminder(item.notificationId);
      setNotice("Reminder removed.");
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const targetOptions =
    targetType === "task"
      ? tasks.map((t) => ({ id: t.id, label: t.title }))
      : events.map((ev) => ({ id: ev.id, label: ev.title }));

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h2 className="card-title" style={{ margin: 0 }}>
            Local Notifications &amp; Reminders
          </h2>
          <p className="page-subtitle">
            Windows uses the local Rust scheduler; Android uses native OS scheduled alarms.
          </p>
        </div>
        <div className="header-actions">
          <span className="badge">Permission: {permission}</span>
          {permission !== "granted" && permission !== "unavailable" && (
            <button type="button" className="btn btn-sm" onClick={() => void handleRequestPermission()}>
              Enable Notifications
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => void handleTestNotification()}>
            <BellRing size={13} />
            <span>Send Test</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="notice-error" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="notice-banner" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      )}

      <form className="form-grid-3" onSubmit={(e) => void handleCreate(e)} style={{ marginBottom: 14 }}>
        <label className="field">
          <span>Target Type</span>
          <select
            aria-label="Reminder Target Type"
            className="text-input"
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value as ReminderTargetType);
              setTargetId("");
            }}
          >
            <option value="task">Task</option>
            <option value="event">Event</option>
          </select>
        </label>

        <label className="field">
          <span>Item</span>
          <select
            aria-label="Reminder Target Item"
            className="text-input"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
          >
            <option value="">Select {targetType}...</option>
            {targetOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Remind At</span>
          <div className="form-row">
            <input
              aria-label="Reminder Time"
              type="datetime-local"
              className="text-input"
              value={remindInput}
              onChange={(e) => setRemindInput(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!targetId || !remindInput}
            >
              <Plus size={14} />
              <span>Add</span>
            </button>
          </div>
        </label>
      </form>

      {reminders.length === 0 ? (
        <p className="meta-text">No reminders scheduled yet.</p>
      ) : (
        <div className="links-list" style={{ marginBottom: 0 }}>
          {reminders.map((r) => {
            const statusLabel = r.lastFiredAt
              ? "Fired"
              : r.isEnabled
                ? "Scheduled"
                : "Paused";
            return (
              <div key={r.id} className="link-row">
                <span className="link-type">{r.targetType}</span>
                <span className="link-title">
                  {r.targetTitle} · <span className="meta-text">{formatDateTime(r.remindAt)}</span>
                </span>
                <span className="badge">{statusLabel}</span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={r.isEnabled ? `Pause reminder ${r.targetTitle}` : `Resume reminder ${r.targetTitle}`}
                  onClick={() => void handleToggle(r)}
                >
                  {r.isEnabled ? <Bell size={13} /> : <BellOff size={13} />}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Delete reminder ${r.targetTitle}`}
                  onClick={() => void handleDelete(r)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
