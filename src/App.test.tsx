import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { App } from "./App";
import {
  AppOverview,
  BackupImportResult,
  CalendarEventRecord,
  CalendarRangeData,
  CreateCostItemInput,
  CreateEventInput,
  CreateProjectInput,
  CreateReminderInput,
  CreateTaskInput,
  CreateTransactionInput,
  DailyNoteRecord,
  DailyNoteWithLinks,
  DailyPlanApi,
  FinanceSummary,
  FinanceTransactionRecord,
  LinkTargetType,
  MarkCostItemPaidResult,
  MonthlyRecap,
  NoteLinkView,
  NoteSummary,
  PairingSessionInfo,
  PlanCostItemRecord,
  ProjectRecord,
  ProjectWithStats,
  RecurrenceRule,
  ReminderRecord,
  ReminderView,
  SubtaskRecord,
  SyncLogRecord,
  SyncPeerRecord,
  SyncRunResult,
  SyncStatusSnapshot,
  TaskFilter,
  TaskRecord,
  TaskStatus,
  TaskWithSubtasks,
  ThemeMode,
  TodayDashboard,
  TransactionFilter,
  UpdateCostItemInput,
  UpdateEventInput,
  UpdateNoteInput,
  UpdateProjectInput,
  UpdateTaskInput,
  UpdateTransactionInput,
} from "./lib/ipc";

function createTestApi(): DailyPlanApi {
  let seq = 1;
  const nextId = () => `01941234-5678-7abc-8def-${String(seq++).padStart(12, "0")}`;

  let deviceName = "Windows Laptop";
  let themeMode: ThemeMode = "system";
  let projects: ProjectRecord[] = [];
  let tasks: TaskRecord[] = [];
  let subtasks: SubtaskRecord[] = [];
  let events: CalendarEventRecord[] = [];
  let notes: DailyNoteRecord[] = [];
  let reminders: ReminderRecord[] = [];
  let syncPeers: SyncPeerRecord[] = [];
  let syncLogs: SyncLogRecord[] = [];
  let costItems: PlanCostItemRecord[] = [];
  let transactions: FinanceTransactionRecord[] = [];
  let activePin: string | null = null;
  let links: { id: string; dailyNoteId: string; targetType: LinkTargetType; targetId: string }[] =
    [];

  const resolveLink = (l: (typeof links)[number]): NoteLinkView => {
    if (l.targetType === "task") {
      const t = tasks.find((x) => x.id === l.targetId && !x.deletedAt);
      return {
        ...l,
        targetTitle: t?.title ?? "(deleted)",
        targetStatus: t?.status ?? null,
      };
    }
    if (l.targetType === "event") {
      const ev = events.find((x) => x.id === l.targetId && !x.deletedAt);
      return { ...l, targetTitle: ev?.title ?? "(deleted)", targetStatus: null };
    }
    const p = projects.find((x) => x.id === l.targetId && !x.deletedAt);
    return {
      ...l,
      targetTitle: p?.title ?? "(deleted)",
      targetStatus: p?.status ?? null,
    };
  };

  const attachLinks = (n: DailyNoteRecord): DailyNoteWithLinks => ({
    ...n,
    links: links.filter((l) => l.dailyNoteId === n.id).map(resolveLink),
  });

  const buildOverview = (): AppOverview => ({
    deviceId: "01941234-5678-7abc-8def-1234567890ab",
    deviceName,
    themeMode,
    schemaVersion: 1,
    tableCount: 10,
    summary: {
      projects: projects.filter((p) => !p.deletedAt).length,
      tasks: tasks.filter((t) => !t.deletedAt).length,
      subtasks: subtasks.filter((s) => !s.deletedAt).length,
      events: events.filter((e) => !e.deletedAt).length,
      dailyNotes: notes.filter((n) => !n.deletedAt).length,
      reminders: reminders.filter((r) => !r.deletedAt).length,
      syncPeers: syncPeers.length,
    },
  });

  const api: DailyPlanApi = {
    async getAppOverview() {
      return buildOverview();
    },
    async setDeviceName(name: string) {
      deviceName = name.trim();
      return deviceName;
    },
    async setThemeMode(mode: ThemeMode) {
      themeMode = mode;
      return themeMode;
    },
    async listProjectsWithStats(): Promise<ProjectWithStats[]> {
      return projects
        .filter((p) => !p.deletedAt)
        .map((p) => {
          const pTasks = tasks.filter(
            (t) => !t.deletedAt && t.projectId === p.id && t.status !== "archived"
          );
          const pCosts = costItems.filter((c) => !c.deletedAt && c.projectId === p.id);
          return {
            ...p,
            totalTasks: pTasks.length,
            completedTasks: pTasks.filter((t) => t.status === "done").length,
            plannedBudgetTotal: pCosts
              .filter((c) => c.status === "planned")
              .reduce((sum, c) => sum + c.estimatedAmount, 0),
            paidBudgetTotal: pCosts
              .filter((c) => c.status === "paid")
              .reduce((sum, c) => sum + (c.actualAmount ?? c.estimatedAmount), 0),
          };
        });
    },
    async createProject(input: CreateProjectInput): Promise<ProjectRecord> {
      const now = Date.now();
      const proj: ProjectRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        title: input.title,
        description: input.description ?? "",
        colorHex: input.colorHex ?? "#0D9488",
        iconName: input.iconName ?? "folder",
        status: "active",
        targetDate: input.targetDate ?? null,
      };
      projects = [proj, ...projects];
      return proj;
    },
    async updateProject(input: UpdateProjectInput): Promise<ProjectRecord> {
      const idx = projects.findIndex((p) => p.id === input.id);
      const updated: ProjectRecord = {
        ...projects[idx],
        ...input,
        targetDate: input.targetDate ?? null,
        updatedAt: Date.now(),
      };
      projects[idx] = updated;
      return updated;
    },
    async deleteProject(id: string): Promise<void> {
      projects = projects.map((p) => (p.id === id ? { ...p, deletedAt: Date.now() } : p));
      tasks = tasks.map((t) => (t.projectId === id ? { ...t, projectId: null } : t));
    },
    async listTasks(filter: TaskFilter): Promise<TaskWithSubtasks[]> {
      return tasks
        .filter((t) => !t.deletedAt)
        .filter((t) => {
          if (filter.view === "completed") return t.status === "done";
          if (filter.view === "today") {
            return (
              (t.status === "todo" || t.status === "in_progress") &&
              t.dueAt != null &&
              (filter.dayEndMs == null || t.dueAt < filter.dayEndMs)
            );
          }
          if (filter.projectId && t.projectId !== filter.projectId) return false;
          if (filter.priority && t.priority !== filter.priority) return false;
          if (filter.search) {
            const q = filter.search.toLowerCase();
            return (
              t.title.toLowerCase().includes(q) ||
              t.description.toLowerCase().includes(q) ||
              t.tagsJson.toLowerCase().includes(q)
            );
          }
          return true;
        })
        .map((t) => ({
          ...t,
          subtasks: subtasks.filter((s) => !s.deletedAt && s.taskId === t.id),
        }));
    },
    async createTask(input: CreateTaskInput): Promise<TaskRecord> {
      const now = Date.now();
      const rec: TaskRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        projectId: input.projectId ?? null,
        title: input.title,
        description: input.description ?? "",
        status: input.status ?? "todo",
        priority: input.priority ?? 2,
        dueAt: input.dueAt ?? null,
        completedAt: input.status === "done" ? now : null,
        recurrenceRule: input.recurrenceRule ?? null,
        tagsJson: input.tagsJson ?? "[]",
      };
      tasks = [rec, ...tasks];
      return rec;
    },
    async updateTask(input: UpdateTaskInput): Promise<TaskRecord> {
      const idx = tasks.findIndex((t) => t.id === input.id);
      const updated: TaskRecord = {
        ...tasks[idx],
        ...input,
        projectId: input.projectId ?? null,
        dueAt: input.dueAt ?? null,
        recurrenceRule: input.recurrenceRule ?? null,
        updatedAt: Date.now(),
      };
      tasks[idx] = updated;
      return updated;
    },
    async setTaskStatus(taskId: string, status: TaskStatus) {
      const cur = tasks.find((t) => t.id === taskId)!;
      let spawnedNextTask: TaskRecord | null = null;
      let nextRule = cur.recurrenceRule;

      if (cur.status !== "done" && status === "done" && cur.recurrenceRule) {
        const rule = JSON.parse(cur.recurrenceRule) as RecurrenceRule;
        const base = cur.dueAt ?? Date.now();
        const deltaDays = rule.frequency === "weekly" ? 7 * rule.interval : rule.interval;
        spawnedNextTask = {
          ...cur,
          id: nextId(),
          status: "todo",
          dueAt: base + deltaDays * 86_400_000,
          completedAt: null,
          updatedAt: Date.now(),
        };
        nextRule = null;
      }

      const updated: TaskRecord = {
        ...cur,
        status,
        recurrenceRule: nextRule,
        completedAt: status === "done" ? Date.now() : null,
        updatedAt: Date.now(),
      };
      tasks = tasks.map((t) => (t.id === taskId ? updated : t));
      if (spawnedNextTask) {
        tasks = [spawnedNextTask, ...tasks];
      }
      return { task: updated, spawnedNextTask };
    },
    async deleteTask(id: string) {
      tasks = tasks.map((t) => (t.id === id ? { ...t, deletedAt: Date.now() } : t));
    },
    async createSubtask(taskId: string, title: string): Promise<SubtaskRecord> {
      const now = Date.now();
      const sub: SubtaskRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        taskId,
        title,
        isDone: false,
        sortOrder: subtasks.length,
      };
      subtasks = [...subtasks, sub];
      return sub;
    },
    async toggleSubtask(subtaskId: string, isDone: boolean): Promise<SubtaskRecord> {
      subtasks = subtasks.map((s) => (s.id === subtaskId ? { ...s, isDone } : s));
      return subtasks.find((s) => s.id === subtaskId)!;
    },
    async deleteSubtask(id: string) {
      subtasks = subtasks.map((s) => (s.id === id ? { ...s, deletedAt: Date.now() } : s));
    },
    async getOrCreateDailyNote(noteDate: string): Promise<DailyNoteWithLinks> {
      const existing = notes.find((n) => !n.deletedAt && !n.isConflictCopy && n.noteDate === noteDate);
      if (existing) return attachLinks(existing);
      const now = Date.now();
      const created: DailyNoteRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        noteDate,
        title: "",
        content: "",
        mood: null,
        tagsJson: "[]",
        isConflictCopy: false,
        conflictSourceDeviceId: null,
      };
      notes = [created, ...notes];
      return attachLinks(created);
    },
    async getDailyNote(id: string): Promise<DailyNoteWithLinks> {
      return attachLinks(notes.find((n) => n.id === id && !n.deletedAt)!);
    },
    async updateDailyNote(input: UpdateNoteInput): Promise<DailyNoteWithLinks> {
      notes = notes.map((n) =>
        n.id === input.id
          ? {
              ...n,
              title: input.title.trim(),
              content: input.content,
              mood: input.mood,
              tagsJson: input.tagsJson,
              updatedAt: Date.now(),
            }
          : n
      );
      return attachLinks(notes.find((n) => n.id === input.id)!);
    },
    async deleteDailyNote(id: string): Promise<void> {
      notes = notes.map((n) => (n.id === id ? { ...n, deletedAt: Date.now() } : n));
      links = links.filter((l) => l.dailyNoteId !== id);
    },
    async listDailyNotes(search?: string): Promise<NoteSummary[]> {
      return notes
        .filter((n) => !n.deletedAt)
        .filter((n) => {
          if (!search) return true;
          const q = search.toLowerCase();
          return (
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q) ||
            n.noteDate.includes(q)
          );
        })
        .sort((a, b) => b.noteDate.localeCompare(a.noteDate))
        .map((n) => ({
          id: n.id,
          noteDate: n.noteDate,
          title: n.title,
          snippet: n.content.slice(0, 140),
          mood: n.mood,
          isConflictCopy: n.isConflictCopy,
          linkCount: links.filter((l) => l.dailyNoteId === n.id).length,
          updatedAt: n.updatedAt,
        }));
    },
    async addNoteLink(
      noteId: string,
      targetType: LinkTargetType,
      targetId: string
    ): Promise<NoteLinkView> {
      const existing = links.find(
        (l) => l.dailyNoteId === noteId && l.targetType === targetType && l.targetId === targetId
      );
      if (existing) return resolveLink(existing);
      const entry = { id: nextId(), dailyNoteId: noteId, targetType, targetId };
      links = [...links, entry];
      return resolveLink(entry);
    },
    async removeNoteLink(id: string): Promise<void> {
      links = links.filter((l) => l.id !== id);
    },
    async getTodayDashboard(
      noteDate: string,
      dayStartMs: number,
      dayEndMs: number
    ): Promise<TodayDashboard> {
      const todayList = await api.listTasks({ view: "today", dayStartMs, dayEndMs });
      const overdueTasks = todayList.filter((t) => t.dueAt != null && t.dueAt < dayStartMs);
      const dueTodayTasks = todayList.filter((t) => t.dueAt != null && t.dueAt >= dayStartMs);
      const note = notes.find((n) => !n.deletedAt && !n.isConflictCopy && n.noteDate === noteDate);
      return {
        noteDate,
        todayEvents: events
          .filter((e) => !e.deletedAt && e.endAt >= dayStartMs && e.startAt < dayEndMs)
          .map((e) => ({
            eventId: e.id,
            projectId: e.projectId,
            title: e.title,
            description: e.description,
            startAt: e.startAt,
            endAt: e.endAt,
            isAllDay: e.isAllDay,
            colorHex: e.colorHex,
            recurrenceRule: e.recurrenceRule,
            isRecurringInstance: false,
          })),
        overdueTasks,
        dueTodayTasks,
        completedTodayCount: tasks.filter(
          (t) =>
            !t.deletedAt &&
            t.status === "done" &&
            t.completedAt != null &&
            t.completedAt >= dayStartMs &&
            t.completedAt < dayEndMs
        ).length,
        openTaskCount: tasks.filter(
          (t) => !t.deletedAt && (t.status === "todo" || t.status === "in_progress")
        ).length,
        todayNote: note ? attachLinks(note) : null,
        activeProjects: (await api.listProjectsWithStats()).filter((p) => p.status === "active"),
      };
    },
    async getCalendarRange(
      rangeStartMs: number,
      rangeEndMs: number,
      startDate: string,
      endDate: string
    ): Promise<CalendarRangeData> {
      return {
        events: events
          .filter((e) => !e.deletedAt && e.endAt >= rangeStartMs && e.startAt < rangeEndMs)
          .map((e) => ({
            eventId: e.id,
            projectId: e.projectId,
            title: e.title,
            description: e.description,
            startAt: e.startAt,
            endAt: e.endAt,
            isAllDay: e.isAllDay,
            colorHex: e.colorHex,
            recurrenceRule: e.recurrenceRule,
            isRecurringInstance: false,
          })),
        tasks: tasks.filter(
          (t) =>
            !t.deletedAt &&
            t.dueAt != null &&
            t.dueAt >= rangeStartMs &&
            t.dueAt < rangeEndMs
        ),
        noteDates: notes
          .filter((n) => !n.deletedAt && n.noteDate >= startDate && n.noteDate <= endDate)
          .map((n) => n.noteDate),
      };
    },
    async listEvents(): Promise<CalendarEventRecord[]> {
      return events.filter((e) => !e.deletedAt);
    },
    async createEvent(input: CreateEventInput): Promise<CalendarEventRecord> {
      const now = Date.now();
      const rec: CalendarEventRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        projectId: input.projectId ?? null,
        title: input.title,
        description: input.description ?? "",
        startAt: input.startAt,
        endAt: input.endAt,
        isAllDay: input.isAllDay ?? false,
        colorHex: input.colorHex ?? "#0D9488",
        recurrenceRule: input.recurrenceRule ?? null,
      };
      events = [...events, rec];
      return rec;
    },
    async updateEvent(input: UpdateEventInput): Promise<CalendarEventRecord> {
      const idx = events.findIndex((e) => e.id === input.id);
      const updated: CalendarEventRecord = {
        ...events[idx],
        ...input,
        projectId: input.projectId ?? null,
        recurrenceRule: input.recurrenceRule ?? null,
        updatedAt: Date.now(),
      };
      events[idx] = updated;
      return updated;
    },
    async deleteEvent(id: string): Promise<void> {
      events = events.map((e) => (e.id === id ? { ...e, deletedAt: Date.now() } : e));
    },
    async listReminders(includeFired: boolean): Promise<ReminderView[]> {
      return reminders
        .filter((r) => !r.deletedAt && (includeFired || r.lastFiredAt == null))
        .map((r, i) => {
          const t =
            r.targetType === "task"
              ? tasks.find((x) => x.id === r.targetId)
              : events.find((x) => x.id === r.targetId);
          return {
            ...r,
            targetTitle: t?.title ?? "(deleted)",
            targetStatus: "status" in (t ?? {}) ? (t as TaskRecord).status : null,
            notificationId: i + 1,
          };
        });
    },
    async createReminder(input: CreateReminderInput): Promise<ReminderView> {
      const now = Date.now();
      const rec: ReminderRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        targetType: input.targetType,
        targetId: input.targetId,
        remindAt: input.remindAt,
        isEnabled: true,
        lastFiredAt: null,
      };
      reminders = [...reminders, rec];
      return (await api.listReminders(true)).find((r) => r.id === rec.id)!;
    },
    async toggleReminder(id: string, isEnabled: boolean): Promise<ReminderView> {
      reminders = reminders.map((r) => (r.id === id ? { ...r, isEnabled } : r));
      return (await api.listReminders(true)).find((r) => r.id === id)!;
    },
    async deleteReminder(id: string): Promise<void> {
      reminders = reminders.map((r) => (r.id === id ? { ...r, deletedAt: Date.now() } : r));
    },
    async sendTestNotification(): Promise<void> {
      return;
    },
    async getSyncStatus(): Promise<SyncStatusSnapshot> {
      return {
        listenPort: 47831,
        localIps: [
          {
            name: "Wi-Fi",
            ip: "192.168.1.10",
            netmask: "255.255.255.0",
            prefixLen: 24,
            cidr: "192.168.1.0/24",
          },
        ],
        activePairingPin: activePin,
        activePairingExpiresAt: activePin ? Date.now() + 120_000 : null,
        peers: [...syncPeers],
        recentLogs: [...syncLogs],
      };
    },
    async startPairingSession(): Promise<PairingSessionInfo> {
      activePin = "654321";
      return {
        pin: activePin,
        expiresAtMs: Date.now() + 120_000,
        localIps: [
          {
            name: "Wi-Fi",
            ip: "192.168.1.10",
            netmask: "255.255.255.0",
            prefixLen: 24,
            cidr: "192.168.1.0/24",
          },
        ],
        listenPort: 47831,
        pairingPayload: "dailyplan://pair?ip=192.168.1.10&port=47831&pin=654321",
        setupUrl: "http://192.168.1.10:47831/setup?pin=654321",
      };
    },
    async pairWithDevice(ip: string, port: number, _pin: string): Promise<SyncPeerRecord> {
      const peer: SyncPeerRecord = {
        peerDeviceId: nextId(),
        peerName: "Android Phone",
        lastKnownIp: ip,
        lastKnownPort: port,
        lastSyncAt: null,
        isTrusted: true,
      };
      syncPeers = [...syncPeers, peer];
      return peer;
    },
    async syncWithPeer(peerDeviceId: string): Promise<SyncRunResult> {
      const peer = syncPeers.find((p) => p.peerDeviceId === peerDeviceId)!;
      const now = Date.now();
      peer.lastSyncAt = now;
      syncLogs = [
        {
          id: nextId(),
          peerDeviceId,
          startedAt: now,
          finishedAt: now,
          status: "success",
          itemsPushed: 2,
          itemsPulled: 1,
          conflictsCount: 0,
          errorMessage: null,
        },
        ...syncLogs,
      ];
      return {
        peerDeviceId,
        peerName: peer.peerName,
        itemsPushed: 2,
        itemsPulled: 1,
        conflictsCount: 0,
        syncedAtMs: now,
      };
    },
    async removeSyncPeer(peerDeviceId: string): Promise<void> {
      syncPeers = syncPeers.filter((p) => p.peerDeviceId !== peerDeviceId);
    },
    async setAndroidApkPath(): Promise<string | null> {
      return null;
    },
    async exportBackupJson(): Promise<string> {
      return JSON.stringify({
        formatVersion: 1,
        exportedAtMs: Date.now(),
        sourceDeviceId: "test-dev",
        sourceDeviceName: deviceName,
        data: { projects, tasks, subtasks, calendarEvents: events, dailyNotes: notes, noteLinks: [], reminders },
      });
    },
    async importBackupJson(rawJson: string): Promise<BackupImportResult> {
      const parsed = JSON.parse(rawJson);
      return {
        appliedCount: (parsed.data?.tasks?.length ?? 0) + (parsed.data?.projects?.length ?? 0),
        conflictsCount: 0,
        sourceDeviceName: parsed.sourceDeviceName ?? "Backup",
        exportedAtMs: parsed.exportedAtMs ?? Date.now(),
      };
    },
    async listCostItems(projectId?: string | null): Promise<PlanCostItemRecord[]> {
      return costItems.filter(
        (c) => !c.deletedAt && (!projectId || c.projectId === projectId)
      );
    },
    async createCostItem(input: CreateCostItemInput): Promise<PlanCostItemRecord> {
      const now = Date.now();
      const rec: PlanCostItemRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        projectId: input.projectId,
        title: input.title,
        category: input.category ?? "general",
        estimatedAmount: input.estimatedAmount,
        actualAmount: null,
        status: "planned",
        paidAt: null,
        notes: input.notes ?? "",
      };
      costItems = [...costItems, rec];
      return rec;
    },
    async updateCostItem(input: UpdateCostItemInput): Promise<PlanCostItemRecord> {
      const idx = costItems.findIndex((c) => c.id === input.id);
      const updated: PlanCostItemRecord = {
        ...costItems[idx],
        ...input,
        actualAmount: input.actualAmount ?? null,
        updatedAt: Date.now(),
      };
      costItems[idx] = updated;
      return updated;
    },
    async deleteCostItem(id: string): Promise<void> {
      costItems = costItems.map((c) => (c.id === id ? { ...c, deletedAt: Date.now() } : c));
    },
    async markCostItemPaid(
      costItemId: string,
      actualAmount: number | null,
      txDate: string
    ): Promise<MarkCostItemPaidResult> {
      const idx = costItems.findIndex((c) => c.id === costItemId);
      const item = costItems[idx];
      const existing = transactions.find((t) => !t.deletedAt && t.costItemId === costItemId);
      if (item.status === "paid" && existing) {
        return { costItem: item, transaction: existing, createdExpense: false };
      }
      const paidAmt = actualAmount ?? item.estimatedAmount;
      const now = Date.now();
      const updatedItem: PlanCostItemRecord = {
        ...item,
        status: "paid",
        actualAmount: paidAmt,
        paidAt: now,
        updatedAt: now,
      };
      costItems[idx] = updatedItem;
      const newTx: FinanceTransactionRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        txType: "expense",
        amount: paidAmt,
        category: item.category,
        title: item.title,
        notes: item.notes,
        txDate,
        projectId: item.projectId,
        costItemId: item.id,
      };
      transactions = [newTx, ...transactions];
      return { costItem: updatedItem, transaction: newTx, createdExpense: true };
    },
    async listTransactions(filter: TransactionFilter): Promise<FinanceTransactionRecord[]> {
      return transactions.filter((t) => {
        if (t.deletedAt) return false;
        if (filter.month && !t.txDate.startsWith(filter.month)) return false;
        if (filter.txType && t.txType !== filter.txType) return false;
        if (filter.projectId && t.projectId !== filter.projectId) return false;
        if (filter.search) {
          const q = filter.search.toLowerCase();
          if (
            !t.title.toLowerCase().includes(q) &&
            !t.category.toLowerCase().includes(q) &&
            !t.notes.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      });
    },
    async createTransaction(input: CreateTransactionInput): Promise<FinanceTransactionRecord> {
      const now = Date.now();
      const rec: FinanceTransactionRecord = {
        id: nextId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: "test-dev",
        deletedAt: null,
        txType: input.txType,
        amount: input.amount,
        category: input.category ?? "other",
        title: input.title,
        notes: input.notes ?? "",
        txDate: input.txDate,
        projectId: input.projectId ?? null,
        costItemId: input.costItemId ?? null,
      };
      transactions = [rec, ...transactions];
      return rec;
    },
    async updateTransaction(input: UpdateTransactionInput): Promise<FinanceTransactionRecord> {
      const idx = transactions.findIndex((t) => t.id === input.id);
      const updated: FinanceTransactionRecord = {
        ...transactions[idx],
        ...input,
        projectId: input.projectId ?? null,
        updatedAt: Date.now(),
      };
      transactions[idx] = updated;
      return updated;
    },
    async deleteTransaction(id: string): Promise<void> {
      transactions = transactions.map((t) => (t.id === id ? { ...t, deletedAt: Date.now() } : t));
    },
    async getFinanceSummary(month?: string | null): Promise<FinanceSummary> {
      const activeTx = transactions.filter((t) => !t.deletedAt);
      const totalIncome = activeTx
        .filter((t) => t.txType === "income")
        .reduce((s, t) => s + t.amount, 0);
      const totalExpense = activeTx
        .filter((t) => t.txType === "expense")
        .reduce((s, t) => s + t.amount, 0);
      const mTx = month ? activeTx.filter((t) => t.txDate.startsWith(month)) : activeTx;
      const monthIncome = mTx
        .filter((t) => t.txType === "income")
        .reduce((s, t) => s + t.amount, 0);
      const monthExpense = mTx
        .filter((t) => t.txType === "expense")
        .reduce((s, t) => s + t.amount, 0);
      const activeProjects = projects.filter((p) => !p.deletedAt && p.status === "active");
      const activeProjectIds = new Set(activeProjects.map((p) => p.id));
      const plannedTargetCosts = costItems
        .filter((c) => !c.deletedAt && c.status === "planned" && activeProjectIds.has(c.projectId))
        .reduce((s, c) => s + c.estimatedAmount, 0);
      const paidTargetCosts = costItems
        .filter((c) => !c.deletedAt && c.status === "paid" && activeProjectIds.has(c.projectId))
        .reduce((s, c) => s + (c.actualAmount ?? c.estimatedAmount), 0);
      const netBalance = totalIncome - totalExpense;
      return {
        month: month ?? "",
        monthIncome,
        monthExpense,
        totalIncome,
        totalExpense,
        netBalance,
        plannedTargetCosts,
        paidTargetCosts,
        availableAfterPlans: netBalance - plannedTargetCosts,
        projectBudgets: activeProjects
          .map((p) => {
            const pCosts = costItems.filter((c) => !c.deletedAt && c.projectId === p.id);
            return {
              projectId: p.id,
              projectTitle: p.title,
              colorHex: p.colorHex,
              plannedTotal: pCosts
                .filter((c) => c.status === "planned")
                .reduce((s, c) => s + c.estimatedAmount, 0),
              paidTotal: pCosts
                .filter((c) => c.status === "paid")
                .reduce((s, c) => s + (c.actualAmount ?? c.estimatedAmount), 0),
              itemCount: pCosts.length,
              paidCount: pCosts.filter((c) => c.status === "paid").length,
            };
          })
          .filter((pb) => pb.itemCount > 0),
      };
    },
    async getMonthlyRecap(month: string): Promise<MonthlyRecap> {
      const fin = await api.getFinanceSummary(month);
      const monthTx = transactions.filter((t) => !t.deletedAt && t.txDate.startsWith(month));
      const catMap = new Map<string, { totalAmount: number; txCount: number }>();
      for (const tx of monthTx.filter((t) => t.txType === "expense")) {
        const cur = catMap.get(tx.category) ?? { totalAmount: 0, txCount: 0 };
        catMap.set(tx.category, {
          totalAmount: cur.totalAmount + tx.amount,
          txCount: cur.txCount + 1,
        });
      }
      const planStats = await api.listProjectsWithStats();
      const monthNotes = notes.filter(
        (n) => !n.deletedAt && !n.isConflictCopy && n.noteDate.startsWith(month)
      );
      return {
        month,
        generatedAtMs: Date.now(),
        monthIncome: fin.monthIncome,
        monthExpense: fin.monthExpense,
        monthNet: fin.monthIncome - fin.monthExpense,
        allTimeNetBalance: fin.netBalance,
        plannedTargetCosts: fin.plannedTargetCosts,
        availableAfterPlans: fin.availableAfterPlans,
        expenseByCategory: Array.from(catMap.entries()).map(([category, v]) => ({
          category,
          totalAmount: v.totalAmount,
          txCount: v.txCount,
        })),
        incomeByCategory: [],
        transactions: monthTx,
        planRecaps: planStats.map((p) => ({
          projectId: p.id,
          title: p.title,
          colorHex: p.colorHex,
          status: p.status,
          totalTasks: p.totalTasks,
          completedTasks: p.completedTasks,
          plannedBudgetTotal: p.plannedBudgetTotal,
          paidBudgetTotal: p.paidBudgetTotal,
        })),
        tasksCompletedInMonth: tasks.filter((t) => !t.deletedAt && t.status === "done").length,
        tasksDueInMonth: tasks.filter((t) => !t.deletedAt).length,
        tasksOpenTotal: tasks.filter(
          (t) => !t.deletedAt && (t.status === "todo" || t.status === "in_progress")
        ).length,
        eventsInMonth: events.filter((e) => !e.deletedAt).length,
        notesCount: monthNotes.length,
        moodCounts: [],
      };
    },
  };

  return api;
}

describe("DailyPlan Adaptive Shell (Slices 1-3)", () => {
  it("renders Today dashboard, quick-adds a task, and persists Settings", async () => {
    const api = createTestApi();
    render(<App api={api} />);

    expect(await screen.findByRole("heading", { name: "Today" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Quick add task title"), {
      target: { value: "Buy groceries" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to Today" }));
    expect(await screen.findByText("Buy groceries")).toBeInTheDocument();

    // Settings diagnostics & persistence
    fireEvent.click(screen.getAllByText("Settings")[0]);
    expect(await screen.findByText("01941234-5678-7abc-8def-1234567890ab")).toBeInTheDocument();

    const input = screen.getByLabelText("Device Name");
    fireEvent.change(input, { target: { value: "ThinkPad Personal" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Device name saved to SQLite.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    });
  });

  it("creates project, recurring task with subtask, and spawns next instance on completion", async () => {
    const api = createTestApi();
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getByText("Plans & Tasks"));
    await screen.findByRole("heading", { name: "Plans & Tasks" });

    fireEvent.click(screen.getByRole("button", { name: "New Project" }));
    fireEvent.change(screen.getByLabelText("Project Title"), {
      target: { value: "Work Sprint" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));
    expect(await screen.findByText("Work Sprint")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New Task" }));
    fireEvent.change(screen.getByLabelText("Task Title"), {
      target: { value: "Weekly Sync Prep" },
    });
    fireEvent.change(screen.getByLabelText("Recurrence Frequency"), {
      target: { value: "weekly" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Task" }));

    expect(await screen.findByText("Weekly Sync Prep")).toBeInTheDocument();
    expect(screen.getByText("Every 1 weekly")).toBeInTheDocument();

    const subInput = screen.getByLabelText("Add subtask for Weekly Sync Prep");
    fireEvent.change(subInput, { target: { value: "Update slides" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Update slides")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Toggle subtask Update slides"));
    expect(await screen.findByText("Subtasks: 1/1")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Complete Weekly Sync Prep"));
    expect(
      await screen.findByText(/Completed\. Next recurring task scheduled for/i)
    ).toBeInTheDocument();
  });

  it("opens today's Daily Note from Today view, edits it, and links a task", async () => {
    const api = createTestApi();
    const task = await api.createTask({ title: "Ship Slice 3" });
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getByRole("button", { name: "Start today's note" }));

    expect(await screen.findByRole("heading", { name: "Daily Notes" })).toBeInTheDocument();

    fireEvent.change(await screen.findByLabelText("Note Title"), {
      target: { value: "Daily Reflection" },
    });
    fireEvent.change(screen.getByLabelText("Note Content"), {
      target: { value: "Wrapped up relational note links cleanly." },
    });
    fireEvent.change(screen.getByLabelText("Note Mood"), {
      target: { value: "great" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));
    expect(await screen.findByText("Note saved.")).toBeInTheDocument();

    // Link existing task to note
    fireEvent.change(screen.getByLabelText("Link Target"), {
      target: { value: task.id },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Link" }));
    expect(await screen.findByText("Linked Items (1)")).toBeInTheDocument();
    expect(screen.getByLabelText("Remove link Ship Slice 3")).toBeInTheDocument();
  });

  it("creates and deletes a Calendar event and switches Month/Week/Day views", async () => {
    const api = createTestApi();
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getAllByText("Calendar")[0]);
    expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New Event" }));
    fireEvent.change(screen.getByLabelText("Event Title"), {
      target: { value: "Architecture Sync" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Event" }));

    expect(await screen.findByText("Event created.")).toBeInTheDocument();
    expect(screen.getAllByText("Architecture Sync").length).toBeGreaterThan(0);

    // Switch Week & Day views
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getAllByText("Architecture Sync").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(screen.getByLabelText("Delete event Architecture Sync")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Delete event Architecture Sync"));
    expect(await screen.findByText("Event deleted.")).toBeInTheDocument();
  });

  it("schedules, pauses, tests, and deletes a local Reminder in Settings", async () => {
    const api = createTestApi();
    const task = await api.createTask({ title: "Pay rent" });
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getAllByText("Settings")[0]);
    expect(await screen.findByText("Local Notifications & Reminders")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send Test" }));
    expect(await screen.findByText("Test notification sent.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Reminder Target Item"), {
      target: { value: task.id },
    });
    fireEvent.change(screen.getByLabelText("Reminder Time"), {
      target: { value: "2026-12-09T09:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(await screen.findByText("Reminder scheduled.")).toBeInTheDocument();
    expect(screen.getByText("Scheduled")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Pause reminder Pay rent"));
    expect(await screen.findByText("Paused")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Delete reminder Pay rent"));
    expect(await screen.findByText("Reminder removed.")).toBeInTheDocument();
  });

  it("generates pairing PIN, pairs a same-subnet device, syncs, and unpairs", async () => {
    const api = createTestApi();
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getAllByText("Settings")[0]);
    expect(await screen.findByText("Same-Subnet LAN Sync (Zero Server)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show Pairing PIN" }));
    expect(await screen.findByText("Pairing PIN: 654321")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Peer Local IP"), {
      target: { value: "192.168.1.25" },
    });
    fireEvent.change(screen.getByLabelText("Pairing PIN"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Pair" }));
    expect(await screen.findByText(/Paired with Android Phone/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sync Now" }));
    expect(await screen.findByText(/Synced with Android Phone: pushed 2, pulled 1/i)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Unpair Android Phone"));
    expect(await screen.findByText(/Device unpaired/i)).toBeInTheDocument();
  });

  it("exports a local JSON backup in Settings", async () => {
    const api = createTestApi();
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getAllByText("Settings")[0]);
    expect(await screen.findByText("Local Backup & Restore")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Export Backup (.json)" }));
    expect(await screen.findByText(/Backup exported/i)).toBeInTheDocument();
  });

  it("manages Target Plan cost items, marks paid to auto-log expense, and tracks Finance cashflow", async () => {
    const api = createTestApi();
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getByText("Plans & Tasks"));
    await screen.findByRole("heading", { name: "Plans & Tasks" });

    // Create Target Plan: Test TOEFL
    fireEvent.click(screen.getByRole("button", { name: "New Project" }));
    fireEvent.change(screen.getByLabelText("Project Title"), {
      target: { value: "Test TOEFL" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));

    // Select the Plan to reveal Budget & Cost Items panel
    const planBtn = await screen.findByText("Test TOEFL");
    fireEvent.click(planBtn);
    expect(await screen.findByText(/Test TOEFL · Budget & Cost Items/i)).toBeInTheDocument();

    // Add Cost Item Rp 300.000
    fireEvent.change(screen.getByLabelText("Cost Item Title"), {
      target: { value: "Biaya Pendaftaran TOEFL" },
    });
    fireEvent.change(screen.getByLabelText("Estimated Cost IDR"), {
      target: { value: "300000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add Cost" }));
    expect(await screen.findByText("Biaya Pendaftaran TOEFL")).toBeInTheDocument();

    // Mark Paid -> auto-records Expense in Finance
    fireEvent.click(screen.getByLabelText("Mark Biaya Pendaftaran TOEFL paid"));
    expect(
      await screen.findByText(/Marked "Biaya Pendaftaran TOEFL" as paid and recorded/i)
    ).toBeInTheDocument();

    // Switch to Finance tab and record Income Rp 1.000.000
    fireEvent.click(screen.getAllByText("Finance")[0]);
    expect(await screen.findByRole("heading", { name: "Finance" })).toBeInTheDocument();
    expect(await screen.findByText("Biaya Pendaftaran TOEFL")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Income" })[0]);
    fireEvent.change(screen.getByLabelText("Transaction Title"), {
      target: { value: "Gaji Bulanan" },
    });
    fireEvent.change(screen.getByLabelText("Transaction Amount IDR"), {
      target: { value: "1000000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record Income" }));

    expect(await screen.findByText(/Income recorded: Gaji Bulanan/i)).toBeInTheDocument();
    expect(await screen.findByText("Gaji Bulanan")).toBeInTheDocument();
  });

  it("opens 4-pillar Monthly Recap preview and triggers native Print / Save PDF", async () => {
    const api = createTestApi();
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getByRole("button", { name: "Monthly Recap" }));

    expect(await screen.findByText("1. Financial Summary (IDR)")).toBeInTheDocument();
    expect(screen.getByText(/2\. Target Plans Progress/i)).toBeInTheDocument();
    expect(screen.getByText("3. Productivity & Calendar")).toBeInTheDocument();
    expect(screen.getByText("4. Daily Notes & Mood")).toBeInTheDocument();

    // Toggle off Notes & Mood section filter and verify live update + caption
    fireEvent.click(screen.getByRole("button", { name: "Notes & Mood" }));
    expect(screen.queryByText("4. Daily Notes & Mood")).not.toBeInTheDocument();
    expect(screen.getByText(/Filtered · Sections:/i)).toBeInTheDocument();

    // Reset restores all 4 sections
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByText("4. Daily Notes & Mood")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Print / Save PDF" }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();

    fireEvent.click(screen.getByLabelText("Close Monthly Recap"));
    await waitFor(() => {
      expect(screen.queryByText("1. Financial Summary (IDR)")).not.toBeInTheDocument();
    });
  });

  it("opens the offline User Guide modal from Settings and switches topic tabs", async () => {
    const api = createTestApi();
    render(<App api={api} />);

    await screen.findByRole("heading", { name: "Today" });
    fireEvent.click(screen.getAllByText("Settings")[0]);
    fireEvent.click((await screen.findAllByRole("button", { name: "Open User Guide" }))[0]);

    expect(await screen.findByText("Navigasi & 6 Tab Utama")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "LAN Sync & Hotspot" }));
    expect(
      screen.getByText(/Sinkronisasi Terenkripsi Laptop/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Close User Guide"));
    await waitFor(() => {
      expect(screen.queryByText("Navigasi & 6 Tab Utama")).not.toBeInTheDocument();
    });
  });
});
