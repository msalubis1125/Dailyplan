import {
  cancel,
  isPermissionGranted,
  requestPermission,
  Schedule,
  sendNotification,
} from "@tauri-apps/plugin-notification";

import { ReminderView } from "./ipc";

export type NotificationPermissionState = "granted" | "denied" | "prompt" | "unavailable";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function isAndroidUserAgent(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

export async function getNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isTauriRuntime()) return "unavailable";
  try {
    const granted = await isPermissionGranted();
    return granted ? "granted" : "prompt";
  } catch {
    return "unavailable";
  }
}

export async function askNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isTauriRuntime()) return "unavailable";
  try {
    const result = await requestPermission();
    return result === "granted" ? "granted" : "denied";
  } catch {
    return "unavailable";
  }
}

/**
 * Syncs future enabled reminders with Android's native OS scheduler using
 * `tauri-plugin-notification` (`Schedule.at`). On Windows desktop, scheduled
 * delivery is handled by the Rust background scheduler in `src-tauri/src/lib.rs`.
 */
export async function syncMobileScheduledReminder(reminder: ReminderView): Promise<void> {
  if (!isTauriRuntime() || !isAndroidUserAgent()) return;
  try {
    const granted = await isPermissionGranted();
    if (!granted) return;

    if (!reminder.isEnabled || reminder.lastFiredAt != null || reminder.remindAt <= Date.now()) {
      await cancel([reminder.notificationId]);
      return;
    }

    const label = reminder.targetType === "event" ? "Upcoming Event" : "Task Reminder";
    await sendNotification({
      id: reminder.notificationId,
      title: `DailyPlan · ${label}`,
      body: reminder.targetTitle,
      schedule: Schedule.at(new Date(reminder.remindAt)),
    });
  } catch {
    // Graceful degradation if exact alarm permission is not granted yet.
  }
}

export async function cancelMobileScheduledReminder(notificationId: number): Promise<void> {
  if (!isTauriRuntime() || !isAndroidUserAgent()) return;
  try {
    await cancel([notificationId]);
  } catch {
    // Ignore cancellation failures when already fired.
  }
}
