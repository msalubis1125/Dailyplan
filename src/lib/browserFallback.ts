import type {
  AppOverview,
  BackupImportResult,
  CalendarEventOccurrence,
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
  SyncPeerRecord,
  SyncRunResult,
  SyncStatusSnapshot,
  TaskFilter,
  TaskRecord,
  TaskStatus,
  TaskStatusUpdateResult,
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
} from "./ipc";

const STORAGE_KEY = "dailyplan_browser_preview_v1";

interface PreviewState {
  deviceId: string;
  deviceName: string;
  themeMode: ThemeMode;
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  subtasks: SubtaskRecord[];
  events: CalendarEventRecord[];
  notes: DailyNoteRecord[];
  links: { id: string; dailyNoteId: string; targetType: LinkTargetType; targetId: string }[];
  reminders: ReminderRecord[];
  costItems: PlanCostItemRecord[];
  transactions: FinanceTransactionRecord[];
}

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `prev-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function loadState(): PreviewState {
  const fallback: PreviewState = {
    deviceId: "browser-preview-local",
    deviceName: "Browser Preview",
    themeMode: "system",
    projects: [],
    tasks: [],
    subtasks: [],
    events: [],
    notes: [],
    links: [],
    reminders: [],
    costItems: [],
    transactions: [],
  };
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PreviewState>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

function saveState(state: PreviewState): void {
  try {
    window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/storage errors in restricted browser modes.
  }
}

function nextRecurringMs(dueAt: number, rule: RecurrenceRule): number {
  const d = new Date(dueAt);
  const step = Math.max(1, rule.interval || 1);
  if (rule.frequency === "daily") d.setDate(d.getDate() + step);
  else if (rule.frequency === "weekly") d.setDate(d.getDate() + 7 * step);
  else d.setMonth(d.getMonth() + step);
  return d.getTime();
}

/**
 * LocalStorage-backed DailyPlanApi used ONLY when running in a plain browser
 * (e.g. `http://localhost:5173/` without Tauri runtime). Native Windows/Android
 * builds always use the real Rust SQLite `tauriApi`.
 */
export function createBrowserFallbackApi(): DailyPlanApi {
  const state = loadState();
  const persist = () => saveState(state);

  const resolveLink = (l: PreviewState["links"][number]): NoteLinkView => {
    if (l.targetType === "task") {
      const t = state.tasks.find((x) => x.id === l.targetId && !x.deletedAt);
      return { ...l, targetTitle: t?.title ?? "(deleted)", targetStatus: t?.status ?? null };
    }
    if (l.targetType === "event") {
      const ev = state.events.find((x) => x.id === l.targetId && !x.deletedAt);
      return { ...l, targetTitle: ev?.title ?? "(deleted)", targetStatus: null };
    }
    const p = state.projects.find((x) => x.id === l.targetId && !x.deletedAt);
    return { ...l, targetTitle: p?.title ?? "(deleted)", targetStatus: p?.status ?? null };
  };

  const attachLinks = (n: DailyNoteRecord): DailyNoteWithLinks => ({
    ...n,
    links: state.links.filter((l) => l.dailyNoteId === n.id).map(resolveLink),
  });

  const api: DailyPlanApi = {
    async getAppOverview(): Promise<AppOverview> {
      return {
        deviceId: state.deviceId,
        deviceName: state.deviceName,
        themeMode: state.themeMode,
        schemaVersion: 2,
        tableCount: 12,
        summary: {
          projects: state.projects.filter((p) => !p.deletedAt).length,
          tasks: state.tasks.filter((t) => !t.deletedAt).length,
          subtasks: state.subtasks.filter((s) => !s.deletedAt).length,
          events: state.events.filter((e) => !e.deletedAt).length,
          dailyNotes: state.notes.filter((n) => !n.deletedAt).length,
          reminders: state.reminders.filter((r) => !r.deletedAt).length,
          syncPeers: 0,
        },
      };
    },
    async setDeviceName(name: string): Promise<string> {
      state.deviceName = name.trim() || "Browser Preview";
      persist();
      return state.deviceName;
    },
    async setThemeMode(mode: ThemeMode): Promise<ThemeMode> {
      state.themeMode = mode;
      persist();
      return mode;
    },
    async listProjectsWithStats(): Promise<ProjectWithStats[]> {
      return state.projects
        .filter((p) => !p.deletedAt)
        .map((p) => {
          const pTasks = state.tasks.filter(
            (t) => !t.deletedAt && t.projectId === p.id && t.status !== "archived"
          );
          const pCosts = state.costItems.filter((c) => !c.deletedAt && c.projectId === p.id);
          return {
            ...p,
            totalTasks: pTasks.length,
            completedTasks: pTasks.filter((t) => t.status === "done").length,
            plannedBudgetTotal: pCosts
              .filter((c) => c.status === "planned")
              .reduce((s, c) => s + c.estimatedAmount, 0),
            paidBudgetTotal: pCosts
              .filter((c) => c.status === "paid")
              .reduce((s, c) => s + (c.actualAmount ?? c.estimatedAmount), 0),
          };
        });
    },
    async createProject(input: CreateProjectInput): Promise<ProjectRecord> {
      const now = Date.now();
      const rec: ProjectRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        title: input.title.trim(),
        description: input.description?.trim() ?? "",
        colorHex: input.colorHex ?? "#4F46E5",
        iconName: input.iconName ?? "folder",
        status: "active",
        targetDate: input.targetDate ?? null,
      };
      state.projects = [rec, ...state.projects];
      persist();
      return rec;
    },
    async updateProject(input: UpdateProjectInput): Promise<ProjectRecord> {
      const idx = state.projects.findIndex((p) => p.id === input.id);
      const updated: ProjectRecord = {
        ...state.projects[idx],
        ...input,
        targetDate: input.targetDate ?? null,
        updatedAt: Date.now(),
      };
      state.projects[idx] = updated;
      persist();
      return updated;
    },
    async deleteProject(id: string): Promise<void> {
      const now = Date.now();
      state.projects = state.projects.map((p) => (p.id === id ? { ...p, deletedAt: now } : p));
      state.tasks = state.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null } : t));
      state.costItems = state.costItems.map((c) =>
        c.projectId === id ? { ...c, deletedAt: now } : c
      );
      state.transactions = state.transactions.map((t) =>
        t.projectId === id ? { ...t, projectId: null, costItemId: null } : t
      );
      persist();
    },
    async listTasks(filter: TaskFilter): Promise<TaskWithSubtasks[]> {
      let list = state.tasks.filter((t) => !t.deletedAt);
      if (filter.view === "completed") list = list.filter((t) => t.status === "done");
      else if (filter.view === "today" && filter.dayStartMs != null && filter.dayEndMs != null) {
        list = list.filter(
          (t) => t.status !== "done" && t.dueAt != null && t.dueAt < filter.dayEndMs!
        );
      } else if (filter.view === "upcoming" && filter.dayEndMs != null) {
        list = list.filter(
          (t) => t.status !== "done" && t.dueAt != null && t.dueAt >= filter.dayEndMs!
        );
      } else if (filter.view === "all") {
        list = list.filter((t) => t.status !== "archived");
      }
      if (filter.projectId) list = list.filter((t) => t.projectId === filter.projectId);
      if (filter.priority != null) list = list.filter((t) => t.priority === filter.priority);
      if (filter.search) {
        const q = filter.search.toLowerCase();
        list = list.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            t.tagsJson.toLowerCase().includes(q)
        );
      }
      return list.map((t) => ({
        ...t,
        subtasks: state.subtasks.filter((s) => !s.deletedAt && s.taskId === t.id),
      }));
    },
    async createTask(input: CreateTaskInput): Promise<TaskRecord> {
      const now = Date.now();
      const rec: TaskRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        projectId: input.projectId ?? null,
        title: input.title.trim(),
        description: input.description?.trim() ?? "",
        status: input.status ?? "todo",
        priority: input.priority ?? 2,
        dueAt: input.dueAt ?? null,
        completedAt: input.status === "done" ? now : null,
        recurrenceRule: input.recurrenceRule ?? null,
        tagsJson: input.tagsJson ?? "[]",
      };
      state.tasks = [rec, ...state.tasks];
      persist();
      return rec;
    },
    async updateTask(input: UpdateTaskInput): Promise<TaskRecord> {
      const idx = state.tasks.findIndex((t) => t.id === input.id);
      const updated: TaskRecord = {
        ...state.tasks[idx],
        ...input,
        projectId: input.projectId ?? null,
        dueAt: input.dueAt ?? null,
        recurrenceRule: input.recurrenceRule ?? null,
        updatedAt: Date.now(),
      };
      state.tasks[idx] = updated;
      persist();
      return updated;
    },
    async setTaskStatus(taskId: string, status: TaskStatus): Promise<TaskStatusUpdateResult> {
      const idx = state.tasks.findIndex((t) => t.id === taskId);
      const cur = state.tasks[idx];
      const now = Date.now();
      let spawnedNextTask: TaskRecord | null = null;
      let nextRule = cur.recurrenceRule;

      if (status === "done" && cur.status !== "done" && cur.recurrenceRule) {
        try {
          const rule = JSON.parse(cur.recurrenceRule) as RecurrenceRule;
          const nextDue = nextRecurringMs(cur.dueAt ?? now, rule);
          if (!rule.endDateMs || nextDue <= rule.endDateMs) {
            spawnedNextTask = {
              ...cur,
              id: makeId(),
              createdAt: now,
              updatedAt: now,
              status: "todo",
              dueAt: nextDue,
              completedAt: null,
              recurrenceRule: cur.recurrenceRule,
            };
            state.tasks = [spawnedNextTask, ...state.tasks];
            const subs = state.subtasks.filter((s) => !s.deletedAt && s.taskId === cur.id);
            for (const s of subs) {
              state.subtasks.push({
                ...s,
                id: makeId(),
                taskId: spawnedNextTask.id,
                isDone: false,
                createdAt: now,
                updatedAt: now,
              });
            }
          }
          nextRule = null;
        } catch {
          // Ignore invalid recurrence JSON.
        }
      }

      const updated: TaskRecord = {
        ...cur,
        status,
        completedAt: status === "done" ? now : null,
        recurrenceRule: nextRule,
        updatedAt: now,
      };
      state.tasks[idx] = updated;
      persist();
      return { task: updated, spawnedNextTask };
    },
    async deleteTask(id: string): Promise<void> {
      const now = Date.now();
      state.tasks = state.tasks.map((t) => (t.id === id ? { ...t, deletedAt: now } : t));
      state.subtasks = state.subtasks.map((s) => (s.taskId === id ? { ...s, deletedAt: now } : s));
      persist();
    },
    async createSubtask(taskId: string, title: string): Promise<SubtaskRecord> {
      const now = Date.now();
      const rec: SubtaskRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        taskId,
        title: title.trim(),
        isDone: false,
        sortOrder: state.subtasks.filter((s) => s.taskId === taskId).length,
      };
      state.subtasks.push(rec);
      persist();
      return rec;
    },
    async toggleSubtask(subtaskId: string, isDone: boolean): Promise<SubtaskRecord> {
      const idx = state.subtasks.findIndex((s) => s.id === subtaskId);
      const updated = { ...state.subtasks[idx], isDone, updatedAt: Date.now() };
      state.subtasks[idx] = updated;
      persist();
      return updated;
    },
    async deleteSubtask(id: string): Promise<void> {
      state.subtasks = state.subtasks.map((s) =>
        s.id === id ? { ...s, deletedAt: Date.now() } : s
      );
      persist();
    },
    async getOrCreateDailyNote(noteDate: string): Promise<DailyNoteWithLinks> {
      const found = state.notes.find(
        (n) => !n.deletedAt && !n.isConflictCopy && n.noteDate === noteDate
      );
      if (found) return attachLinks(found);
      const now = Date.now();
      const created: DailyNoteRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        noteDate,
        title: "",
        content: "",
        mood: null,
        tagsJson: "[]",
        isConflictCopy: false,
        conflictSourceDeviceId: null,
      };
      state.notes = [created, ...state.notes];
      persist();
      return attachLinks(created);
    },
    async getDailyNote(id: string): Promise<DailyNoteWithLinks> {
      const found = state.notes.find((n) => n.id === id)!;
      return attachLinks(found);
    },
    async updateDailyNote(input: UpdateNoteInput): Promise<DailyNoteWithLinks> {
      const idx = state.notes.findIndex((n) => n.id === input.id);
      const updated: DailyNoteRecord = {
        ...state.notes[idx],
        ...input,
        updatedAt: Date.now(),
      };
      state.notes[idx] = updated;
      persist();
      return attachLinks(updated);
    },
    async deleteDailyNote(id: string): Promise<void> {
      state.notes = state.notes.map((n) => (n.id === id ? { ...n, deletedAt: Date.now() } : n));
      persist();
    },
    async listDailyNotes(search?: string, limit?: number): Promise<NoteSummary[]> {
      let list = state.notes.filter((n) => !n.deletedAt);
      if (search?.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q) ||
            n.noteDate.includes(q)
        );
      }
      return list.slice(0, limit ?? 50).map((n) => ({
        id: n.id,
        noteDate: n.noteDate,
        title: n.title,
        snippet: n.content.slice(0, 120),
        mood: n.mood,
        isConflictCopy: n.isConflictCopy,
        linkCount: state.links.filter((l) => l.dailyNoteId === n.id).length,
        updatedAt: n.updatedAt,
      }));
    },
    async addNoteLink(
      noteId: string,
      targetType: LinkTargetType,
      targetId: string
    ): Promise<NoteLinkView> {
      const rec = { id: makeId(), dailyNoteId: noteId, targetType, targetId };
      state.links.push(rec);
      persist();
      return resolveLink(rec);
    },
    async removeNoteLink(id: string): Promise<void> {
      state.links = state.links.filter((l) => l.id !== id);
      persist();
    },
    async getTodayDashboard(
      noteDate: string,
      dayStartMs: number,
      dayEndMs: number
    ): Promise<TodayDashboard> {
      const activeTasks = await api.listTasks({ view: "all" });
      const overdueTasks = activeTasks.filter(
        (t) => t.status !== "done" && t.dueAt != null && t.dueAt < dayStartMs
      );
      const dueTodayTasks = activeTasks.filter(
        (t) => t.status !== "done" && t.dueAt != null && t.dueAt >= dayStartMs && t.dueAt < dayEndMs
      );
      const completedTodayCount = activeTasks.filter(
        (t) =>
          t.status === "done" &&
          t.completedAt != null &&
          t.completedAt >= dayStartMs &&
          t.completedAt < dayEndMs
      ).length;
      const todayEvents: CalendarEventOccurrence[] = state.events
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
        }));
      const foundNote = state.notes.find(
        (n) => !n.deletedAt && !n.isConflictCopy && n.noteDate === noteDate
      );
      return {
        noteDate,
        todayEvents,
        overdueTasks,
        dueTodayTasks,
        completedTodayCount,
        openTaskCount: activeTasks.filter((t) => t.status !== "done").length,
        todayNote: foundNote ? attachLinks(foundNote) : null,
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
        events: state.events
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
        tasks: state.tasks.filter(
          (t) =>
            !t.deletedAt &&
            t.dueAt != null &&
            t.dueAt >= rangeStartMs &&
            t.dueAt < rangeEndMs
        ),
        noteDates: state.notes
          .filter(
            (n) =>
              !n.deletedAt &&
              !n.isConflictCopy &&
              n.noteDate >= startDate &&
              n.noteDate <= endDate
          )
          .map((n) => n.noteDate),
      };
    },
    async listEvents(): Promise<CalendarEventRecord[]> {
      return state.events.filter((e) => !e.deletedAt);
    },
    async createEvent(input: CreateEventInput): Promise<CalendarEventRecord> {
      const now = Date.now();
      const rec: CalendarEventRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        projectId: input.projectId ?? null,
        title: input.title.trim(),
        description: input.description?.trim() ?? "",
        startAt: input.startAt,
        endAt: input.endAt,
        isAllDay: input.isAllDay ?? false,
        colorHex: input.colorHex ?? "#4F46E5",
        recurrenceRule: input.recurrenceRule ?? null,
      };
      state.events = [...state.events, rec];
      persist();
      return rec;
    },
    async updateEvent(input: UpdateEventInput): Promise<CalendarEventRecord> {
      const idx = state.events.findIndex((e) => e.id === input.id);
      const updated: CalendarEventRecord = {
        ...state.events[idx],
        ...input,
        projectId: input.projectId ?? null,
        recurrenceRule: input.recurrenceRule ?? null,
        updatedAt: Date.now(),
      };
      state.events[idx] = updated;
      persist();
      return updated;
    },
    async deleteEvent(id: string): Promise<void> {
      state.events = state.events.map((e) => (e.id === id ? { ...e, deletedAt: Date.now() } : e));
      persist();
    },
    async listReminders(includeFired: boolean): Promise<ReminderView[]> {
      return state.reminders
        .filter((r) => !r.deletedAt && (includeFired || r.lastFiredAt == null))
        .map((r, i) => {
          const t =
            r.targetType === "task"
              ? state.tasks.find((x) => x.id === r.targetId)
              : state.events.find((x) => x.id === r.targetId);
          return {
            ...r,
            targetTitle: t?.title ?? "(deleted)",
            targetStatus: t && "status" in t ? t.status : null,
            notificationId: i + 1,
          };
        });
    },
    async createReminder(input: CreateReminderInput): Promise<ReminderView> {
      const now = Date.now();
      const rec: ReminderRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        targetType: input.targetType,
        targetId: input.targetId,
        remindAt: input.remindAt,
        isEnabled: true,
        lastFiredAt: null,
      };
      state.reminders.push(rec);
      persist();
      return (await api.listReminders(true)).find((r) => r.id === rec.id)!;
    },
    async toggleReminder(id: string, isEnabled: boolean): Promise<ReminderView> {
      state.reminders = state.reminders.map((r) => (r.id === id ? { ...r, isEnabled } : r));
      persist();
      return (await api.listReminders(true)).find((r) => r.id === id)!;
    },
    async deleteReminder(id: string): Promise<void> {
      state.reminders = state.reminders.map((r) =>
        r.id === id ? { ...r, deletedAt: Date.now() } : r
      );
      persist();
    },
    async sendTestNotification(): Promise<void> {
      return;
    },
    async getSyncStatus(): Promise<SyncStatusSnapshot> {
      return {
        listenPort: 47831,
        localIps: [],
        activePairingPin: null,
        activePairingExpiresAt: null,
        peers: [],
        recentLogs: [],
      };
    },
    async startPairingSession(): Promise<PairingSessionInfo> {
      throw new Error("LAN Sync requires the native DailyPlan desktop/Android app.");
    },
    async pairWithDevice(): Promise<SyncPeerRecord> {
      throw new Error("LAN Sync requires the native DailyPlan desktop/Android app.");
    },
    async syncWithPeer(): Promise<SyncRunResult> {
      throw new Error("LAN Sync requires the native DailyPlan desktop/Android app.");
    },
    async removeSyncPeer(): Promise<void> {
      return;
    },
    async setAndroidApkPath(): Promise<string | null> {
      return null;
    },
    async exportBackupJson(): Promise<string> {
      return JSON.stringify(
        {
          formatVersion: 1,
          exportedAtMs: Date.now(),
          sourceDeviceId: state.deviceId,
          sourceDeviceName: state.deviceName,
          data: {
            projects: state.projects,
            tasks: state.tasks,
            subtasks: state.subtasks,
            calendarEvents: state.events,
            dailyNotes: state.notes,
            noteLinks: state.links,
            reminders: state.reminders,
            planCostItems: state.costItems,
            financeTransactions: state.transactions,
          },
        },
        null,
        2
      );
    },
    async importBackupJson(rawJson: string): Promise<BackupImportResult> {
      const parsed = JSON.parse(rawJson);
      return {
        appliedCount: (parsed.data?.projects?.length ?? 0) + (parsed.data?.tasks?.length ?? 0),
        conflictsCount: 0,
        sourceDeviceName: parsed.sourceDeviceName ?? "Backup",
        exportedAtMs: parsed.exportedAtMs ?? Date.now(),
      };
    },
    async listCostItems(projectId?: string | null): Promise<PlanCostItemRecord[]> {
      return state.costItems.filter(
        (c) => !c.deletedAt && (!projectId || c.projectId === projectId)
      );
    },
    async createCostItem(input: CreateCostItemInput): Promise<PlanCostItemRecord> {
      const now = Date.now();
      const rec: PlanCostItemRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        projectId: input.projectId,
        title: input.title.trim(),
        category: input.category ?? "general",
        estimatedAmount: input.estimatedAmount,
        actualAmount: null,
        status: "planned",
        paidAt: null,
        notes: input.notes?.trim() ?? "",
      };
      state.costItems = [...state.costItems, rec];
      persist();
      return rec;
    },
    async updateCostItem(input: UpdateCostItemInput): Promise<PlanCostItemRecord> {
      const idx = state.costItems.findIndex((c) => c.id === input.id);
      const updated: PlanCostItemRecord = {
        ...state.costItems[idx],
        ...input,
        actualAmount: input.actualAmount ?? null,
        updatedAt: Date.now(),
      };
      state.costItems[idx] = updated;
      persist();
      return updated;
    },
    async deleteCostItem(id: string): Promise<void> {
      state.costItems = state.costItems.map((c) =>
        c.id === id ? { ...c, deletedAt: Date.now() } : c
      );
      persist();
    },
    async markCostItemPaid(
      costItemId: string,
      actualAmount: number | null,
      txDate: string
    ): Promise<MarkCostItemPaidResult> {
      const idx = state.costItems.findIndex((c) => c.id === costItemId);
      const item = state.costItems[idx];
      const existing = state.transactions.find(
        (t) => !t.deletedAt && t.costItemId === costItemId
      );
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
      state.costItems[idx] = updatedItem;
      const newTx: FinanceTransactionRecord = {
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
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
      state.transactions = [newTx, ...state.transactions];
      persist();
      return { costItem: updatedItem, transaction: newTx, createdExpense: true };
    },
    async listTransactions(filter: TransactionFilter): Promise<FinanceTransactionRecord[]> {
      return state.transactions.filter((t) => {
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
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        updatedByDeviceId: state.deviceId,
        deletedAt: null,
        txType: input.txType,
        amount: input.amount,
        category: input.category ?? "other",
        title: input.title.trim(),
        notes: input.notes?.trim() ?? "",
        txDate: input.txDate,
        projectId: input.projectId ?? null,
        costItemId: input.costItemId ?? null,
      };
      state.transactions = [rec, ...state.transactions];
      persist();
      return rec;
    },
    async updateTransaction(input: UpdateTransactionInput): Promise<FinanceTransactionRecord> {
      const idx = state.transactions.findIndex((t) => t.id === input.id);
      const updated: FinanceTransactionRecord = {
        ...state.transactions[idx],
        ...input,
        projectId: input.projectId ?? null,
        updatedAt: Date.now(),
      };
      state.transactions[idx] = updated;
      persist();
      return updated;
    },
    async deleteTransaction(id: string): Promise<void> {
      state.transactions = state.transactions.map((t) =>
        t.id === id ? { ...t, deletedAt: Date.now() } : t
      );
      persist();
    },
    async getFinanceSummary(month?: string | null): Promise<FinanceSummary> {
      const activeTx = state.transactions.filter((t) => !t.deletedAt);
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
      const activeProjects = state.projects.filter((p) => !p.deletedAt && p.status === "active");
      const activeIds = new Set(activeProjects.map((p) => p.id));
      const plannedTargetCosts = state.costItems
        .filter((c) => !c.deletedAt && c.status === "planned" && activeIds.has(c.projectId))
        .reduce((s, c) => s + c.estimatedAmount, 0);
      const paidTargetCosts = state.costItems
        .filter((c) => !c.deletedAt && c.status === "paid" && activeIds.has(c.projectId))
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
            const pCosts = state.costItems.filter((c) => !c.deletedAt && c.projectId === p.id);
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
      const monthTx = state.transactions.filter((t) => !t.deletedAt && t.txDate.startsWith(month));
      const expMap = new Map<string, { totalAmount: number; txCount: number }>();
      for (const tx of monthTx.filter((t) => t.txType === "expense")) {
        const cur = expMap.get(tx.category) ?? { totalAmount: 0, txCount: 0 };
        expMap.set(tx.category, {
          totalAmount: cur.totalAmount + tx.amount,
          txCount: cur.txCount + 1,
        });
      }
      const planStats = await api.listProjectsWithStats();
      const monthNotes = state.notes.filter(
        (n) => !n.deletedAt && !n.isConflictCopy && n.noteDate.startsWith(month)
      );
      const moodMap = new Map<string, number>();
      for (const n of monthNotes) {
        if (n.mood) moodMap.set(n.mood, (moodMap.get(n.mood) ?? 0) + 1);
      }
      return {
        month,
        generatedAtMs: Date.now(),
        monthIncome: fin.monthIncome,
        monthExpense: fin.monthExpense,
        monthNet: fin.monthIncome - fin.monthExpense,
        allTimeNetBalance: fin.netBalance,
        plannedTargetCosts: fin.plannedTargetCosts,
        availableAfterPlans: fin.availableAfterPlans,
        expenseByCategory: Array.from(expMap.entries())
          .map(([category, v]) => ({ category, ...v }))
          .sort((a, b) => b.totalAmount - a.totalAmount),
        incomeByCategory: [],
        transactions: monthTx,
        planRecaps: planStats
          .filter((p) => p.status !== "archived")
          .map((p) => ({
            projectId: p.id,
            title: p.title,
            colorHex: p.colorHex,
            status: p.status,
            totalTasks: p.totalTasks,
            completedTasks: p.completedTasks,
            plannedBudgetTotal: p.plannedBudgetTotal,
            paidBudgetTotal: p.paidBudgetTotal,
          })),
        tasksCompletedInMonth: state.tasks.filter((t) => !t.deletedAt && t.status === "done")
          .length,
        tasksDueInMonth: state.tasks.filter((t) => !t.deletedAt).length,
        tasksOpenTotal: state.tasks.filter(
          (t) => !t.deletedAt && (t.status === "todo" || t.status === "in_progress")
        ).length,
        eventsInMonth: state.events.filter((e) => !e.deletedAt).length,
        notesCount: monthNotes.length,
        moodCounts: Array.from(moodMap.entries())
          .map(([mood, count]) => ({ mood, count }))
          .sort((a, b) => b.count - a.count),
      };
    },
  };

  return api;
}
