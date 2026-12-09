import { invoke } from "@tauri-apps/api/core";
import { createBrowserFallbackApi } from "./browserFallback";

export type ThemeMode = "system" | "light" | "dark";
export type ProjectStatus = "active" | "completed" | "archived";
export type TaskStatus = "todo" | "in_progress" | "done" | "archived";
export type TaskViewFilter = "all" | "today" | "upcoming" | "completed";
export type TaskSortBy = "due_asc" | "priority_desc" | "updated_desc";
export type RecurrenceFrequency = "daily" | "weekly" | "monthly";

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number;
  endDateMs?: number | null;
}

export interface DatabaseSummary {
  projects: number;
  tasks: number;
  subtasks: number;
  events: number;
  dailyNotes: number;
  reminders: number;
  syncPeers: number;
}

export interface AppOverview {
  deviceId: string;
  deviceName: string;
  themeMode: ThemeMode;
  schemaVersion: number;
  tableCount: number;
  summary: DatabaseSummary;
}

export interface ProjectRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  title: string;
  description: string;
  colorHex: string;
  iconName: string;
  status: ProjectStatus;
  targetDate: number | null;
}

export interface ProjectWithStats extends ProjectRecord {
  totalTasks: number;
  completedTasks: number;
  plannedBudgetTotal: number;
  paidBudgetTotal: number;
}

export interface CreateProjectInput {
  title: string;
  description?: string;
  colorHex?: string;
  iconName?: string;
  targetDate?: number | null;
}

export interface UpdateProjectInput {
  id: string;
  title: string;
  description: string;
  colorHex: string;
  iconName: string;
  status: ProjectStatus;
  targetDate?: number | null;
}

export interface SubtaskRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  taskId: string;
  title: string;
  isDone: boolean;
  sortOrder: number;
}

export interface TaskRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  projectId: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: number;
  dueAt: number | null;
  completedAt: number | null;
  recurrenceRule: string | null;
  tagsJson: string;
}

export interface TaskWithSubtasks extends TaskRecord {
  subtasks: SubtaskRecord[];
}

export interface CreateTaskInput {
  projectId?: string | null;
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: number;
  dueAt?: number | null;
  recurrenceRule?: string | null;
  tagsJson?: string;
}

export interface UpdateTaskInput {
  id: string;
  projectId?: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: number;
  dueAt?: number | null;
  recurrenceRule?: string | null;
  tagsJson: string;
}

export interface TaskFilter {
  view?: TaskViewFilter;
  projectId?: string | null;
  priority?: number | null;
  search?: string;
  sortBy?: TaskSortBy;
  dayStartMs?: number;
  dayEndMs?: number;
}

export interface TaskStatusUpdateResult {
  task: TaskRecord;
  spawnedNextTask: TaskRecord | null;
}

export type NoteMood = "great" | "good" | "okay" | "low" | "bad";
export type LinkTargetType = "task" | "project" | "event";

export interface DailyNoteRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  noteDate: string;
  title: string;
  content: string;
  mood: NoteMood | null;
  tagsJson: string;
  isConflictCopy: boolean;
  conflictSourceDeviceId: string | null;
}

export interface NoteLinkView {
  id: string;
  dailyNoteId: string;
  targetType: LinkTargetType;
  targetId: string;
  targetTitle: string;
  targetStatus: string | null;
}

export interface DailyNoteWithLinks extends DailyNoteRecord {
  links: NoteLinkView[];
}

export interface NoteSummary {
  id: string;
  noteDate: string;
  title: string;
  snippet: string;
  mood: NoteMood | null;
  isConflictCopy: boolean;
  linkCount: number;
  updatedAt: number;
}

export interface UpdateNoteInput {
  id: string;
  title: string;
  content: string;
  mood: NoteMood | null;
  tagsJson: string;
}

export interface CalendarEventRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  projectId: string | null;
  title: string;
  description: string;
  startAt: number;
  endAt: number;
  isAllDay: boolean;
  colorHex: string;
  recurrenceRule: string | null;
}

export interface CalendarEventOccurrence {
  eventId: string;
  projectId: string | null;
  title: string;
  description: string;
  startAt: number;
  endAt: number;
  isAllDay: boolean;
  colorHex: string;
  recurrenceRule: string | null;
  isRecurringInstance: boolean;
}

export interface CreateEventInput {
  projectId?: string | null;
  title: string;
  description?: string;
  startAt: number;
  endAt: number;
  isAllDay?: boolean;
  colorHex?: string;
  recurrenceRule?: string | null;
}

export interface UpdateEventInput {
  id: string;
  projectId?: string | null;
  title: string;
  description: string;
  startAt: number;
  endAt: number;
  isAllDay: boolean;
  colorHex: string;
  recurrenceRule?: string | null;
}

export interface CalendarRangeData {
  events: CalendarEventOccurrence[];
  tasks: TaskRecord[];
  noteDates: string[];
}

export type ReminderTargetType = "task" | "event";

export interface ReminderRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  targetType: ReminderTargetType;
  targetId: string;
  remindAt: number;
  isEnabled: boolean;
  lastFiredAt: number | null;
}

export interface ReminderView extends ReminderRecord {
  targetTitle: string;
  targetStatus: string | null;
  notificationId: number;
}

export interface CreateReminderInput {
  targetType: ReminderTargetType;
  targetId: string;
  remindAt: number;
}

export interface LocalSubnetInterface {
  name: string;
  ip: string;
  netmask: string;
  prefixLen: number;
  cidr: string;
}

export interface SyncPeerRecord {
  peerDeviceId: string;
  peerName: string;
  lastKnownIp: string | null;
  lastKnownPort: number | null;
  lastSyncAt: number | null;
  isTrusted: boolean;
}

export interface SyncLogRecord {
  id: string;
  peerDeviceId: string;
  startedAt: number;
  finishedAt: number | null;
  status: string;
  itemsPushed: number;
  itemsPulled: number;
  conflictsCount: number;
  errorMessage: string | null;
}

export interface PairingSessionInfo {
  pin: string;
  expiresAtMs: number;
  localIps: LocalSubnetInterface[];
  listenPort: number;
  pairingPayload: string;
  setupUrl: string;
}

export interface SyncStatusSnapshot {
  listenPort: number;
  localIps: LocalSubnetInterface[];
  activePairingPin: string | null;
  activePairingExpiresAt: number | null;
  androidApkPath?: string | null;
  peers: SyncPeerRecord[];
  recentLogs: SyncLogRecord[];
}

export interface SyncRunResult {
  peerDeviceId: string;
  peerName: string;
  itemsPushed: number;
  itemsPulled: number;
  conflictsCount: number;
  syncedAtMs: number;
}

export interface BackupImportResult {
  appliedCount: number;
  conflictsCount: number;
  sourceDeviceName: string;
  exportedAtMs: number;
}

export type CostItemStatus = "planned" | "paid";
export type FinanceTxType = "income" | "expense";

export interface PlanCostItemRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  projectId: string;
  title: string;
  category: string;
  estimatedAmount: number;
  actualAmount: number | null;
  status: CostItemStatus;
  paidAt: number | null;
  notes: string;
}

export interface CreateCostItemInput {
  projectId: string;
  title: string;
  category?: string;
  estimatedAmount: number;
  notes?: string;
}

export interface UpdateCostItemInput {
  id: string;
  title: string;
  category: string;
  estimatedAmount: number;
  actualAmount?: number | null;
  status: CostItemStatus;
  notes: string;
}

export interface FinanceTransactionRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  updatedByDeviceId: string;
  deletedAt: number | null;
  txType: FinanceTxType;
  amount: number;
  category: string;
  title: string;
  notes: string;
  txDate: string;
  projectId: string | null;
  costItemId: string | null;
}

export interface CreateTransactionInput {
  txType: FinanceTxType;
  amount: number;
  category?: string;
  title: string;
  notes?: string;
  txDate: string;
  projectId?: string | null;
  costItemId?: string | null;
}

export interface UpdateTransactionInput {
  id: string;
  txType: FinanceTxType;
  amount: number;
  category: string;
  title: string;
  notes: string;
  txDate: string;
  projectId?: string | null;
}

export interface TransactionFilter {
  month?: string | null;
  txType?: FinanceTxType | null;
  category?: string | null;
  projectId?: string | null;
  search?: string | null;
}

export interface MarkCostItemPaidResult {
  costItem: PlanCostItemRecord;
  transaction: FinanceTransactionRecord;
  createdExpense: boolean;
}

export interface ProjectBudgetSummary {
  projectId: string;
  projectTitle: string;
  colorHex: string;
  plannedTotal: number;
  paidTotal: number;
  itemCount: number;
  paidCount: number;
}

export interface FinanceSummary {
  month: string;
  monthIncome: number;
  monthExpense: number;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  plannedTargetCosts: number;
  paidTargetCosts: number;
  availableAfterPlans: number;
  projectBudgets: ProjectBudgetSummary[];
}

export interface CategoryTotal {
  category: string;
  totalAmount: number;
  txCount: number;
}

export interface MoodCount {
  mood: string;
  count: number;
}

export interface PlanRecapItem {
  projectId: string;
  title: string;
  colorHex: string;
  status: string;
  totalTasks: number;
  completedTasks: number;
  plannedBudgetTotal: number;
  paidBudgetTotal: number;
}

export interface MonthlyRecap {
  month: string;
  generatedAtMs: number;
  monthIncome: number;
  monthExpense: number;
  monthNet: number;
  allTimeNetBalance: number;
  plannedTargetCosts: number;
  availableAfterPlans: number;
  expenseByCategory: CategoryTotal[];
  incomeByCategory: CategoryTotal[];
  transactions: FinanceTransactionRecord[];
  planRecaps: PlanRecapItem[];
  tasksCompletedInMonth: number;
  tasksDueInMonth: number;
  tasksOpenTotal: number;
  eventsInMonth: number;
  notesCount: number;
  moodCounts: MoodCount[];
}

export interface TodayDashboard {
  noteDate: string;
  todayEvents: CalendarEventOccurrence[];
  overdueTasks: TaskWithSubtasks[];
  dueTodayTasks: TaskWithSubtasks[];
  completedTodayCount: number;
  openTaskCount: number;
  todayNote: DailyNoteWithLinks | null;
  activeProjects: ProjectWithStats[];
}

export interface DailyPlanApi {
  getAppOverview(): Promise<AppOverview>;
  setDeviceName(name: string): Promise<string>;
  setThemeMode(mode: ThemeMode): Promise<ThemeMode>;
  listProjectsWithStats(): Promise<ProjectWithStats[]>;
  createProject(input: CreateProjectInput): Promise<ProjectRecord>;
  updateProject(input: UpdateProjectInput): Promise<ProjectRecord>;
  deleteProject(id: string): Promise<void>;
  listTasks(filter: TaskFilter): Promise<TaskWithSubtasks[]>;
  createTask(input: CreateTaskInput): Promise<TaskRecord>;
  updateTask(input: UpdateTaskInput): Promise<TaskRecord>;
  setTaskStatus(taskId: string, status: TaskStatus): Promise<TaskStatusUpdateResult>;
  deleteTask(id: string): Promise<void>;
  createSubtask(taskId: string, title: string): Promise<SubtaskRecord>;
  toggleSubtask(subtaskId: string, isDone: boolean): Promise<SubtaskRecord>;
  deleteSubtask(id: string): Promise<void>;
  getOrCreateDailyNote(noteDate: string): Promise<DailyNoteWithLinks>;
  getDailyNote(id: string): Promise<DailyNoteWithLinks>;
  updateDailyNote(input: UpdateNoteInput): Promise<DailyNoteWithLinks>;
  deleteDailyNote(id: string): Promise<void>;
  listDailyNotes(search?: string, limit?: number): Promise<NoteSummary[]>;
  addNoteLink(noteId: string, targetType: LinkTargetType, targetId: string): Promise<NoteLinkView>;
  removeNoteLink(id: string): Promise<void>;
  getTodayDashboard(noteDate: string, dayStartMs: number, dayEndMs: number): Promise<TodayDashboard>;
  getCalendarRange(
    rangeStartMs: number,
    rangeEndMs: number,
    startDate: string,
    endDate: string
  ): Promise<CalendarRangeData>;
  listEvents(): Promise<CalendarEventRecord[]>;
  createEvent(input: CreateEventInput): Promise<CalendarEventRecord>;
  updateEvent(input: UpdateEventInput): Promise<CalendarEventRecord>;
  deleteEvent(id: string): Promise<void>;
  listReminders(includeFired: boolean): Promise<ReminderView[]>;
  createReminder(input: CreateReminderInput): Promise<ReminderView>;
  toggleReminder(id: string, isEnabled: boolean): Promise<ReminderView>;
  deleteReminder(id: string): Promise<void>;
  sendTestNotification(): Promise<void>;
  getSyncStatus(): Promise<SyncStatusSnapshot>;
  startPairingSession(): Promise<PairingSessionInfo>;
  pairWithDevice(ip: string, port: number, pin: string): Promise<SyncPeerRecord>;
  syncWithPeer(
    peerDeviceId: string,
    ipOverride?: string | null,
    portOverride?: number | null
  ): Promise<SyncRunResult>;
  removeSyncPeer(peerDeviceId: string): Promise<void>;
  setAndroidApkPath(path: string): Promise<string | null>;
  exportBackupJson(): Promise<string>;
  importBackupJson(rawJson: string): Promise<BackupImportResult>;
  listCostItems(projectId?: string | null): Promise<PlanCostItemRecord[]>;
  createCostItem(input: CreateCostItemInput): Promise<PlanCostItemRecord>;
  updateCostItem(input: UpdateCostItemInput): Promise<PlanCostItemRecord>;
  deleteCostItem(id: string): Promise<void>;
  markCostItemPaid(
    costItemId: string,
    actualAmount: number | null,
    txDate: string
  ): Promise<MarkCostItemPaidResult>;
  listTransactions(filter: TransactionFilter): Promise<FinanceTransactionRecord[]>;
  createTransaction(input: CreateTransactionInput): Promise<FinanceTransactionRecord>;
  updateTransaction(input: UpdateTransactionInput): Promise<FinanceTransactionRecord>;
  deleteTransaction(id: string): Promise<void>;
  getFinanceSummary(month?: string | null): Promise<FinanceSummary>;
  getMonthlyRecap(month: string): Promise<MonthlyRecap>;
}

export const tauriApi: DailyPlanApi = {
  getAppOverview: () => invoke<AppOverview>("get_app_overview"),
  setDeviceName: (name) => invoke<string>("set_device_name", { name }),
  setThemeMode: (mode) => invoke<ThemeMode>("set_theme_mode", { mode }),
  listProjectsWithStats: () => invoke<ProjectWithStats[]>("list_projects_with_stats"),
  createProject: (input) => invoke<ProjectRecord>("create_project", { input }),
  updateProject: (input) => invoke<ProjectRecord>("update_project", { input }),
  deleteProject: (id) => invoke<void>("delete_project", { id }),
  listTasks: (filter) => invoke<TaskWithSubtasks[]>("list_tasks", { filter }),
  createTask: (input) => invoke<TaskRecord>("create_task", { input }),
  updateTask: (input) => invoke<TaskRecord>("update_task", { input }),
  setTaskStatus: (taskId, status) =>
    invoke<TaskStatusUpdateResult>("set_task_status", { taskId, status }),
  deleteTask: (id) => invoke<void>("delete_task", { id }),
  createSubtask: (taskId, title) => invoke<SubtaskRecord>("create_subtask", { taskId, title }),
  toggleSubtask: (subtaskId, isDone) =>
    invoke<SubtaskRecord>("toggle_subtask", { subtaskId, isDone }),
  deleteSubtask: (id) => invoke<void>("delete_subtask", { id }),
  getOrCreateDailyNote: (noteDate) =>
    invoke<DailyNoteWithLinks>("get_or_create_daily_note", { noteDate }),
  getDailyNote: (id) => invoke<DailyNoteWithLinks>("get_daily_note", { id }),
  updateDailyNote: (input) => invoke<DailyNoteWithLinks>("update_daily_note", { input }),
  deleteDailyNote: (id) => invoke<void>("delete_daily_note", { id }),
  listDailyNotes: (search, limit) =>
    invoke<NoteSummary[]>("list_daily_notes", { search: search ?? null, limit: limit ?? null }),
  addNoteLink: (noteId, targetType, targetId) =>
    invoke<NoteLinkView>("add_note_link", { noteId, targetType, targetId }),
  removeNoteLink: (id) => invoke<void>("remove_note_link", { id }),
  getTodayDashboard: (noteDate, dayStartMs, dayEndMs) =>
    invoke<TodayDashboard>("get_today_dashboard", { noteDate, dayStartMs, dayEndMs }),
  getCalendarRange: (rangeStartMs, rangeEndMs, startDate, endDate) =>
    invoke<CalendarRangeData>("get_calendar_range", {
      rangeStartMs,
      rangeEndMs,
      startDate,
      endDate,
    }),
  listEvents: () => invoke<CalendarEventRecord[]>("list_events"),
  createEvent: (input) => invoke<CalendarEventRecord>("create_event", { input }),
  updateEvent: (input) => invoke<CalendarEventRecord>("update_event", { input }),
  deleteEvent: (id) => invoke<void>("delete_event", { id }),
  listReminders: (includeFired) => invoke<ReminderView[]>("list_reminders", { includeFired }),
  createReminder: (input) => invoke<ReminderView>("create_reminder", { input }),
  toggleReminder: (id, isEnabled) => invoke<ReminderView>("toggle_reminder", { id, isEnabled }),
  deleteReminder: (id) => invoke<void>("delete_reminder", { id }),
  sendTestNotification: () => invoke<void>("send_test_notification"),
  getSyncStatus: () => invoke<SyncStatusSnapshot>("get_sync_status"),
  startPairingSession: () => invoke<PairingSessionInfo>("start_pairing_session"),
  pairWithDevice: (ip, port, pin) => invoke<SyncPeerRecord>("pair_with_device", { ip, port, pin }),
  syncWithPeer: (peerDeviceId, ipOverride, portOverride) =>
    invoke<SyncRunResult>("sync_with_peer", {
      peerDeviceId,
      ipOverride: ipOverride ?? null,
      portOverride: portOverride ?? null,
    }),
  removeSyncPeer: (peerDeviceId) => invoke<void>("remove_sync_peer", { peerDeviceId }),
  setAndroidApkPath: (path) => invoke<string | null>("set_android_apk_path", { path }),
  exportBackupJson: () => invoke<string>("export_backup_json"),
  importBackupJson: (rawJson) => invoke<BackupImportResult>("import_backup_json", { rawJson }),
  listCostItems: (projectId) =>
    invoke<PlanCostItemRecord[]>("list_cost_items", { projectId: projectId ?? null }),
  createCostItem: (input) => invoke<PlanCostItemRecord>("create_cost_item", { input }),
  updateCostItem: (input) => invoke<PlanCostItemRecord>("update_cost_item", { input }),
  deleteCostItem: (id) => invoke<void>("delete_cost_item", { id }),
  markCostItemPaid: (costItemId, actualAmount, txDate) =>
    invoke<MarkCostItemPaidResult>("mark_cost_item_paid", {
      costItemId,
      actualAmount: actualAmount ?? null,
      txDate,
    }),
  listTransactions: (filter) => invoke<FinanceTransactionRecord[]>("list_transactions", { filter }),
  createTransaction: (input) => invoke<FinanceTransactionRecord>("create_transaction", { input }),
  updateTransaction: (input) => invoke<FinanceTransactionRecord>("update_transaction", { input }),
  deleteTransaction: (id) => invoke<void>("delete_transaction", { id }),
  getFinanceSummary: (month) =>
    invoke<FinanceSummary>("get_finance_summary", { month: month ?? null }),
  getMonthlyRecap: (month) => invoke<MonthlyRecap>("get_monthly_recap", { month }),
};

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

let cachedFallback: DailyPlanApi | null = null;

export function getDefaultApi(): DailyPlanApi {
  if (isTauriRuntime()) return tauriApi;
  if (!cachedFallback) cachedFallback = createBrowserFallbackApi();
  return cachedFallback;
}
