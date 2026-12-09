import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CheckSquare,
  Folder,
  Pencil,
  Plus,
  Repeat,
  Search,
  Square,
  Trash2,
  Wallet,
  X,
} from "lucide-react";

import { formatIdr, parseIdrInput, toLocalDateStr } from "../lib/dates";
import {
  DailyPlanApi,
  PlanCostItemRecord,
  ProjectStatus,
  ProjectWithStats,
  RecurrenceFrequency,
  RecurrenceRule,
  TaskSortBy,
  TaskStatus,
  TaskViewFilter,
  TaskWithSubtasks,
} from "../lib/ipc";
import { syncMobileScheduledReminder } from "../lib/notifications";

interface TasksProjectsViewProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
}

const PROJECT_COLORS = [
  "#4F46E5",
  "#0D9488",
  "#475569",
  "#D97706",
  "#059669",
  "#DC2626",
];

const PRIORITY_LABELS: Record<number, string> = {
  1: "Low",
  2: "Medium",
  3: "High",
  4: "Urgent",
};

function getLocalDayBoundsMs(): { dayStartMs: number; dayEndMs: number } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return { dayStartMs: start, dayEndMs: start + 86_400_000 };
}

function toDatetimeLocalValue(utcMs: number | null): string {
  if (utcMs == null) return "";
  const d = new Date(utcMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function toDateInputValue(utcMs: number | null): string {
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

function parseTags(raw: string): string[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function formatDueDate(utcMs: number): string {
  return new Date(utcMs).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TasksProjectsView({ api, onDataChanged }: TasksProjectsViewProps) {
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [tasks, setTasks] = useState<TaskWithSubtasks[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [view, setView] = useState<TaskViewFilter>("all");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortBy, setSortBy] = useState<TaskSortBy>("due_asc");

  // Project form state
  const [showProjectForm, setShowProjectForm] = useState<boolean>(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState<string>("");
  const [projectDesc, setProjectDesc] = useState<string>("");
  const [projectColor, setProjectColor] = useState<string>(PROJECT_COLORS[0]);
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>("active");
  const [projectTargetDate, setProjectTargetDate] = useState<string>("");

  // Task form state
  const [showTaskForm, setShowTaskForm] = useState<boolean>(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState<string>("");
  const [taskDesc, setTaskDesc] = useState<string>("");
  const [taskProjectId, setTaskProjectId] = useState<string>("");
  const [taskPriority, setTaskPriority] = useState<number>(2);
  const [taskStatus, setTaskStatus] = useState<TaskStatus>("todo");
  const [taskDueInput, setTaskDueInput] = useState<string>("");
  const [taskTagsInput, setTaskTagsInput] = useState<string>("");
  const [recurrenceFreq, setRecurrenceFreq] = useState<"" | RecurrenceFrequency>("");
  const [recurrenceInterval, setRecurrenceInterval] = useState<string>("1");
  const [recurrenceEndDate, setRecurrenceEndDate] = useState<string>("");
  const [taskRemindAtDue, setTaskRemindAtDue] = useState<boolean>(false);

  // Inline subtask inputs keyed by taskId
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});

  // Target Plan Cost Items state
  const [costItems, setCostItems] = useState<PlanCostItemRecord[]>([]);
  const [costTitle, setCostTitle] = useState<string>("");
  const [costCategory, setCostCategory] = useState<string>("general");
  const [costAmountInput, setCostAmountInput] = useState<string>("");
  const [costNotes, setCostNotes] = useState<string>("");

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectWithStats>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { dayStartMs, dayEndMs } = getLocalDayBoundsMs();
      const [projList, taskList, planCosts] = await Promise.all([
        api.listProjectsWithStats(),
        api.listTasks({
          view,
          projectId: selectedProjectId,
          priority: priorityFilter,
          search: searchQuery.trim() || undefined,
          sortBy,
          dayStartMs,
          dayEndMs,
        }),
        selectedProjectId ? api.listCostItems(selectedProjectId) : Promise.resolve([]),
      ]);
      setProjects(projList);
      setTasks(taskList);
      setCostItems(planCosts);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api, view, selectedProjectId, priorityFilter, searchQuery, sortBy]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetProjectForm = () => {
    setShowProjectForm(false);
    setEditingProjectId(null);
    setProjectTitle("");
    setProjectDesc("");
    setProjectColor(PROJECT_COLORS[0]);
    setProjectStatus("active");
    setProjectTargetDate("");
  };

  const openEditProject = (proj: ProjectWithStats) => {
    setShowTaskForm(false);
    setEditingProjectId(proj.id);
    setProjectTitle(proj.title);
    setProjectDesc(proj.description);
    setProjectColor(proj.colorHex);
    setProjectStatus(proj.status);
    setProjectTargetDate(toDateInputValue(proj.targetDate));
    setShowProjectForm(true);
  };

  const handleSaveProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!projectTitle.trim()) return;
    setError(null);
    setNotice(null);
    const targetMs = projectTargetDate ? new Date(`${projectTargetDate}T00:00:00`).getTime() : null;
    try {
      if (editingProjectId) {
        await api.updateProject({
          id: editingProjectId,
          title: projectTitle.trim(),
          description: projectDesc.trim(),
          colorHex: projectColor,
          iconName: "folder",
          status: projectStatus,
          targetDate: targetMs,
        });
        setNotice("Project updated.");
      } else {
        await api.createProject({
          title: projectTitle.trim(),
          description: projectDesc.trim(),
          colorHex: projectColor,
          targetDate: targetMs,
        });
        setNotice("Project created.");
      }
      resetProjectForm();
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteProject = async (projId: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.deleteProject(projId);
      if (selectedProjectId === projId) setSelectedProjectId(null);
      setNotice("Project removed (tasks preserved).");
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const resetTaskForm = () => {
    setShowTaskForm(false);
    setEditingTaskId(null);
    setTaskTitle("");
    setTaskDesc("");
    setTaskProjectId(selectedProjectId ?? "");
    setTaskPriority(2);
    setTaskStatus("todo");
    setTaskDueInput("");
    setTaskTagsInput("");
    setRecurrenceFreq("");
    setRecurrenceInterval("1");
    setRecurrenceEndDate("");
    setTaskRemindAtDue(false);
  };

  const openCreateTask = () => {
    if (showTaskForm && !editingTaskId) {
      resetTaskForm();
      return;
    }
    setShowProjectForm(false);
    setEditingTaskId(null);
    setTaskTitle("");
    setTaskDesc("");
    setTaskProjectId(selectedProjectId ?? "");
    setTaskPriority(2);
    setTaskStatus("todo");
    setTaskDueInput("");
    setTaskTagsInput("");
    setRecurrenceFreq("");
    setRecurrenceInterval("1");
    setRecurrenceEndDate("");
    setShowTaskForm(true);
  };

  const openEditTask = (item: TaskWithSubtasks) => {
    setShowProjectForm(false);
    setEditingTaskId(item.id);
    setTaskTitle(item.title);
    setTaskDesc(item.description);
    setTaskProjectId(item.projectId ?? "");
    setTaskPriority(item.priority);
    setTaskStatus(item.status);
    setTaskDueInput(toDatetimeLocalValue(item.dueAt));
    setTaskTagsInput(parseTags(item.tagsJson).join(", "));
    const rule = parseRecurrence(item.recurrenceRule);
    setRecurrenceFreq(rule?.frequency ?? "");
    setRecurrenceInterval(String(rule?.interval ?? 1));
    setRecurrenceEndDate(toDateInputValue(rule?.endDateMs ?? null));
    setShowTaskForm(true);
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setError(null);
    setNotice(null);

    const dueAt = taskDueInput ? new Date(taskDueInput).getTime() : null;
    const tags = taskTagsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const tagsJson = JSON.stringify(tags);

    let recurrenceRule: string | null = null;
    if (recurrenceFreq) {
      const intervalNum = Math.max(1, Number.parseInt(recurrenceInterval, 10) || 1);
      const endDateMs = recurrenceEndDate
        ? new Date(`${recurrenceEndDate}T23:59:59`).getTime()
        : null;
      recurrenceRule = JSON.stringify({
        frequency: recurrenceFreq,
        interval: intervalNum,
        endDateMs,
      });
    }

    try {
      if (editingTaskId) {
        await api.updateTask({
          id: editingTaskId,
          projectId: taskProjectId || null,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          status: taskStatus,
          priority: taskPriority,
          dueAt,
          recurrenceRule,
          tagsJson,
        });
        setNotice("Task updated.");
      } else {
        const created = await api.createTask({
          projectId: taskProjectId || null,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          status: taskStatus,
          priority: taskPriority,
          dueAt,
          recurrenceRule,
          tagsJson,
        });
        if (taskRemindAtDue && dueAt != null) {
          const rem = await api.createReminder({
            targetType: "task",
            targetId: created.id,
            remindAt: dueAt,
          });
          await syncMobileScheduledReminder(rem);
        }
        setNotice(taskRemindAtDue && dueAt != null ? "Task & reminder created." : "Task created.");
      }
      resetTaskForm();
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStatusChange = async (taskId: string, nextStatus: TaskStatus) => {
    setError(null);
    setNotice(null);
    try {
      const result = await api.setTaskStatus(taskId, nextStatus);
      if (result.spawnedNextTask?.dueAt) {
        setNotice(
          `Completed. Next recurring task scheduled for ${formatDueDate(
            result.spawnedNextTask.dueAt
          )}.`
        );
      }
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.deleteTask(taskId);
      setNotice("Task deleted.");
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddSubtask = async (taskId: string, e: FormEvent) => {
    e.preventDefault();
    const draft = (subtaskDrafts[taskId] ?? "").trim();
    if (!draft) return;
    setError(null);
    try {
      await api.createSubtask(taskId, draft);
      setSubtaskDrafts((prev) => ({ ...prev, [taskId]: "" }));
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleSubtask = async (subtaskId: string, isDone: boolean) => {
    setError(null);
    try {
      await api.toggleSubtask(subtaskId, isDone);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    setError(null);
    try {
      await api.deleteSubtask(subtaskId);
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const openQuickDailyTarget = (planId: string) => {
    setShowProjectForm(false);
    setEditingTaskId(null);
    setTaskTitle("");
    setTaskDesc("");
    setTaskProjectId(planId);
    setTaskPriority(3);
    setTaskStatus("todo");
    const today = toLocalDateStr(new Date());
    setTaskDueInput(`${today}T20:00`);
    setTaskTagsInput("daily-target");
    setRecurrenceFreq("daily");
    setRecurrenceInterval("1");
    setRecurrenceEndDate("");
    setShowTaskForm(true);
  };

  const handleAddCostItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    const title = costTitle.trim();
    const estimatedAmount = parseIdrInput(costAmountInput);
    if (!title) return;
    setError(null);
    setNotice(null);
    try {
      await api.createCostItem({
        projectId: selectedProjectId,
        title,
        category: costCategory,
        estimatedAmount,
        notes: costNotes.trim() || undefined,
      });
      setCostTitle("");
      setCostAmountInput("");
      setCostNotes("");
      setNotice(`Cost item "${title}" added to plan.`);
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleMarkCostPaid = async (item: PlanCostItemRecord) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.markCostItemPaid(item.id, null, toLocalDateStr(new Date()));
      setNotice(
        res.createdExpense
          ? `Marked "${item.title}" as paid and recorded ${formatIdr(res.transaction.amount)} expense in Finance.`
          : `"${item.title}" is already marked paid.`
      );
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteCostItem = async (id: string) => {
    setError(null);
    try {
      await api.deleteCostItem(id);
      setNotice("Cost item removed.");
      await loadData();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const selectedPlan = selectedProjectId ? projectMap.get(selectedProjectId) ?? null : null;

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Plans &amp; Tasks</h1>
          <p className="page-subtitle">
            Manage Target Plans with daily recurring targets, subtasks, and linked cost budgets.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (showProjectForm && !editingProjectId) {
                resetProjectForm();
                return;
              }
              setShowTaskForm(false);
              setEditingProjectId(null);
              setProjectTitle("");
              setProjectDesc("");
              setProjectTargetDate("");
              setShowProjectForm(true);
            }}
          >
            <Folder size={14} />
            <span>New Project</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreateTask}>
            <Plus size={14} />
            <span>New Task</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && <div className="notice-banner">{notice}</div>}

      {/* Projects Strip */}
      <section className="card">
        <div className="section-head">
          <h2 className="card-title" style={{ margin: 0 }}>
            Projects ({projects.length})
          </h2>
          {selectedProjectId && (
            <button
              type="button"
              className="btn-link"
              onClick={() => setSelectedProjectId(null)}
            >
              Show all projects
            </button>
          )}
        </div>

        <div className="projects-strip">
          <button
            type="button"
            className={`project-chip ${selectedProjectId === null ? "active" : ""}`}
            onClick={() => setSelectedProjectId(null)}
          >
            <span>All Projects</span>
          </button>

          {projects.map((proj) => {
            const pct =
              proj.totalTasks > 0
                ? Math.round((proj.completedTasks / proj.totalTasks) * 100)
                : 0;
            const isSelected = selectedProjectId === proj.id;
            return (
              <div key={proj.id} className={`project-pill ${isSelected ? "active" : ""}`}>
                <button
                  type="button"
                  className="project-pill-main"
                  onClick={() => setSelectedProjectId(isSelected ? null : proj.id)}
                >
                  <span
                    className="color-dot"
                    style={{ backgroundColor: proj.colorHex }}
                  />
                  <span className="project-pill-title">{proj.title}</span>
                  <span className="project-pill-meta mono">
                    {proj.completedTasks}/{proj.totalTasks} ({pct}%)
                    {proj.plannedBudgetTotal + proj.paidBudgetTotal > 0
                      ? ` · ${formatIdr(proj.plannedBudgetTotal + proj.paidBudgetTotal)}`
                      : ""}
                  </span>
                </button>
                <div className="project-pill-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Edit project ${proj.title}`}
                    onClick={() => openEditProject(proj)}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete project ${proj.title}`}
                    onClick={() => void handleDeleteProject(proj.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Selected Target Plan Cost Items & Budget Panel */}
      {selectedPlan && (
        <section className="card">
          <div className="section-head">
            <div className="plan-budget-head">
              <Wallet size={15} className="brand-icon" />
              <h2 className="card-title" style={{ margin: 0 }}>
                {selectedPlan.title} · Budget &amp; Cost Items
              </h2>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => openQuickDailyTarget(selectedPlan.id)}
            >
              <Repeat size={13} />
              <span>Add Daily Target</span>
            </button>
          </div>

          <div className="plan-budget-summary-bar">
            <span className="badge mono">
              Planned: {formatIdr(selectedPlan.plannedBudgetTotal)}
            </span>
            <span className="badge badge-success mono">
              Paid: {formatIdr(selectedPlan.paidBudgetTotal)}
            </span>
            <span className="badge mono">
              Total: {formatIdr(selectedPlan.plannedBudgetTotal + selectedPlan.paidBudgetTotal)}
            </span>
          </div>

          {costItems.length === 0 ? (
            <p className="page-subtitle" style={{ marginBottom: 12 }}>
              No cost items yet. Add registration fees, hosting, tools, or any budget needed for
              this plan.
            </p>
          ) : (
            <div className="cost-items-list">
              {costItems.map((ci) => {
                const isPaid = ci.status === "paid";
                const displayAmount = isPaid ? (ci.actualAmount ?? ci.estimatedAmount) : ci.estimatedAmount;
                return (
                  <div key={ci.id} className={`cost-item-row ${isPaid ? "paid" : ""}`}>
                    <div className="cost-item-main">
                      <div className="cost-item-title-line">
                        <strong>{ci.title}</strong>
                        <span className="badge">{ci.category}</span>
                        <span className={`badge ${isPaid ? "badge-success" : "badge-warn"}`}>
                          {isPaid ? "Paid" : "Planned"}
                        </span>
                      </div>
                      {ci.notes && <span className="meta-text">{ci.notes}</span>}
                    </div>
                    <div className="cost-item-actions">
                      <span className="cost-amount mono">{formatIdr(displayAmount)}</span>
                      {!isPaid && (
                        <button
                          type="button"
                          className="btn btn-primary btn-compact"
                          aria-label={`Mark ${ci.title} paid`}
                          onClick={() => void handleMarkCostPaid(ci)}
                        >
                          <CheckCircle2 size={13} />
                          <span>Mark Paid</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Delete cost item ${ci.title}`}
                        onClick={() => void handleDeleteCostItem(ci.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <form className="cost-add-form" onSubmit={(e) => void handleAddCostItem(e)}>
            <input
              aria-label="Cost Item Title"
              className="text-input"
              value={costTitle}
              onChange={(e) => setCostTitle(e.target.value)}
              placeholder="e.g. Biaya Test TOEFL / VPS Hosting"
              required
            />
            <input
              aria-label="Estimated Cost IDR"
              className="text-input mono"
              inputMode="numeric"
              value={costAmountInput}
              onChange={(e) => setCostAmountInput(e.target.value)}
              placeholder="Amount (Rp, e.g. 300000)"
              required
            />
            <select
              aria-label="Cost Item Category"
              className="text-input compact-select"
              value={costCategory}
              onChange={(e) => setCostCategory(e.target.value)}
            >
              <option value="general">General</option>
              <option value="education">Education</option>
              <option value="hosting">Hosting</option>
              <option value="development">Development</option>
              <option value="tools">Tools</option>
              <option value="other">Other</option>
            </select>
            <button type="submit" className="btn btn-primary">
              <Plus size={14} />
              <span>Add Cost</span>
            </button>
          </form>
        </section>
      )}

      {/* Project Create / Edit Form */}
      {showProjectForm && (
        <section className="card">
          <div className="section-head">
            <h2 className="card-title" style={{ margin: 0 }}>
              {editingProjectId ? "Edit Project" : "New Project"}
            </h2>
            <button type="button" className="icon-btn" aria-label="Close project form" onClick={resetProjectForm}>
              <X size={16} />
            </button>
          </div>
          <form className="form-stack" onSubmit={(e) => void handleSaveProject(e)}>
            <div className="form-grid-2">
              <label className="field">
                <span>Project Title</span>
                <input
                  aria-label="Project Title"
                  className="text-input"
                  autoFocus
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g. Test TOEFL / Project Sistem"
                  required
                />
              </label>
              <label className="field">
                <span>Target Date (Optional)</span>
                <input
                  aria-label="Project Target Date"
                  type="date"
                  className="text-input"
                  value={projectTargetDate}
                  onChange={(e) => setProjectTargetDate(e.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span>Description</span>
              <input
                aria-label="Project Description"
                className="text-input"
                value={projectDesc}
                onChange={(e) => setProjectDesc(e.target.value)}
                placeholder="Short scope or goal"
              />
            </label>
            <div className="form-grid-2">
              <div className="field">
                <span>Color Marker</span>
                <div className="swatch-row">
                  {PROJECT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Color ${hex}`}
                      className={`swatch ${projectColor === hex ? "active" : ""}`}
                      style={{ backgroundColor: hex }}
                      onClick={() => setProjectColor(hex)}
                    />
                  ))}
                </div>
              </div>
              {editingProjectId && (
                <label className="field">
                  <span>Status</span>
                  <select
                    aria-label="Project Status"
                    className="text-input"
                    value={projectStatus}
                    onChange={(e) => setProjectStatus(e.target.value as ProjectStatus)}
                  >
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              )}
            </div>
            {!editingTaskId && taskDueInput && (
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={taskRemindAtDue}
                  onChange={(e) => setTaskRemindAtDue(e.target.checked)}
                />
                <span>Schedule local reminder at due time</span>
              </label>
            )}

            <div className="form-actions">
              <button type="button" className="btn" onClick={resetProjectForm}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editingProjectId ? "Update Project" : "Create Project"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Task Create / Edit Form */}
      {showTaskForm && (
        <section className="card">
          <div className="section-head">
            <h2 className="card-title" style={{ margin: 0 }}>
              {editingTaskId ? "Edit Task" : "New Task"}
            </h2>
            <button type="button" className="icon-btn" aria-label="Close task form" onClick={resetTaskForm}>
              <X size={16} />
            </button>
          </div>
          <form className="form-stack" onSubmit={(e) => void handleSaveTask(e)}>
            <label className="field">
              <span>Task Title</span>
              <input
                aria-label="Task Title"
                className="text-input"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Review monthly budget"
                required
              />
            </label>
            <label className="field">
              <span>Description</span>
              <textarea
                aria-label="Task Description"
                className="text-area"
                rows={2}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Notes or acceptance details"
              />
            </label>

            <div className="form-grid-3">
              <label className="field">
                <span>Project</span>
                <select
                  aria-label="Task Project"
                  className="text-input"
                  value={taskProjectId}
                  onChange={(e) => setTaskProjectId(e.target.value)}
                >
                  <option value="">No project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Priority</span>
                <select
                  aria-label="Task Priority"
                  className="text-input"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(Number(e.target.value))}
                >
                  <option value={1}>1 - Low</option>
                  <option value={2}>2 - Medium</option>
                  <option value={3}>3 - High</option>
                  <option value={4}>4 - Urgent</option>
                </select>
              </label>

              <label className="field">
                <span>Status</span>
                <select
                  aria-label="Task Status"
                  className="text-input"
                  value={taskStatus}
                  onChange={(e) => setTaskStatus(e.target.value as TaskStatus)}
                >
                  <option value="todo">Todo</option>
                  <option value="in_progress">In Progress</option>
                  <option value="done">Done</option>
                </select>
              </label>
            </div>

            <div className="form-grid-2">
              <label className="field">
                <span>Due Date &amp; Time</span>
                <input
                  aria-label="Task Due Date"
                  type="datetime-local"
                  className="text-input"
                  value={taskDueInput}
                  onChange={(e) => setTaskDueInput(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Tags (comma-separated)</span>
                <input
                  aria-label="Task Tags"
                  className="text-input"
                  value={taskTagsInput}
                  onChange={(e) => setTaskTagsInput(e.target.value)}
                  placeholder="work, finance"
                />
              </label>
            </div>

            <div className="form-grid-3">
              <label className="field">
                <span>Recurrence</span>
                <select
                  aria-label="Recurrence Frequency"
                  className="text-input"
                  value={recurrenceFreq}
                  onChange={(e) =>
                    setRecurrenceFreq(e.target.value as "" | RecurrenceFrequency)
                  }
                >
                  <option value="">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>

              {recurrenceFreq && (
                <>
                  <label className="field">
                    <span>Every (Interval)</span>
                    <input
                      aria-label="Recurrence Interval"
                      type="number"
                      min={1}
                      max={365}
                      className="text-input"
                      value={recurrenceInterval}
                      onChange={(e) => setRecurrenceInterval(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>End Date (Optional)</span>
                    <input
                      aria-label="Recurrence End Date"
                      type="date"
                      className="text-input"
                      value={recurrenceEndDate}
                      onChange={(e) => setRecurrenceEndDate(e.target.value)}
                    />
                  </label>
                </>
              )}
            </div>

            {!editingTaskId && taskDueInput && (
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={taskRemindAtDue}
                  onChange={(e) => setTaskRemindAtDue(e.target.checked)}
                />
                <span>Schedule local reminder at due time</span>
              </label>
            )}

            <div className="form-actions">
              <button type="button" className="btn" onClick={resetTaskForm}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editingTaskId ? "Update Task" : "Create Task"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter & Sort Toolbar */}
      <section className="toolbar">
        <div className="segmented" role="group" aria-label="Task View Filter">
          {(
            [
              ["all", "All"],
              ["today", "Today"],
              ["upcoming", "Upcoming"],
              ["completed", "Completed"],
            ] as [TaskViewFilter, string][]
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={view === val ? "active" : ""}
              onClick={() => setView(val)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="toolbar-controls">
          <div className="search-box">
            <Search size={14} className="search-icon" />
            <input
              aria-label="Search tasks"
              className="text-input search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks or tags..."
            />
          </div>

          <select
            aria-label="Filter by priority"
            className="text-input compact-select"
            value={priorityFilter ?? ""}
            onChange={(e) =>
              setPriorityFilter(e.target.value ? Number(e.target.value) : null)
            }
          >
            <option value="">All priorities</option>
            <option value="4">Urgent</option>
            <option value="3">High</option>
            <option value="2">Medium</option>
            <option value="1">Low</option>
          </select>

          <select
            aria-label="Sort tasks"
            className="text-input compact-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSortBy)}
          >
            <option value="due_asc">Sort: Due date</option>
            <option value="priority_desc">Sort: Priority</option>
            <option value="updated_desc">Sort: Updated</option>
          </select>
        </div>
      </section>

      {/* Task List */}
      <section className="task-list">
        {loading && tasks.length === 0 ? (
          <div className="card empty-state">Loading tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="card empty-state">
            No tasks match the current filter. Create a task to get started.
          </div>
        ) : (
          tasks.map((item) => {
            const proj = item.projectId ? projectMap.get(item.projectId) : null;
            const rule = parseRecurrence(item.recurrenceRule);
            const tags = parseTags(item.tagsJson);
            const isDone = item.status === "done";
            const isOverdue = !isDone && item.dueAt != null && item.dueAt < Date.now();
            const doneSubtasks = item.subtasks.filter((s) => s.isDone).length;

            return (
              <article key={item.id} className={`card task-card ${isDone ? "done" : ""}`}>
                <div className="task-row-top">
                  <button
                    type="button"
                    className="check-btn"
                    aria-label={isDone ? `Mark ${item.title} todo` : `Complete ${item.title}`}
                    onClick={() =>
                      void handleStatusChange(item.id, isDone ? "todo" : "done")
                    }
                  >
                    {isDone ? (
                      <CheckSquare size={18} className="brand-icon" />
                    ) : (
                      <Square size={18} />
                    )}
                  </button>

                  <div className="task-body">
                    <div className="task-title-line">
                      <span className={`task-title ${isDone ? "strike" : ""}`}>
                        {item.title}
                      </span>
                      <span className={`badge priority-${item.priority}`}>
                        {PRIORITY_LABELS[item.priority] ?? "Medium"}
                      </span>
                      {proj && (
                        <span className="badge">
                          <span
                            className="color-dot"
                            style={{ backgroundColor: proj.colorHex }}
                          />
                          {proj.title}
                        </span>
                      )}
                      {rule && (
                        <span className="badge">
                          <Repeat size={11} />
                          Every {rule.interval} {rule.frequency}
                        </span>
                      )}
                    </div>

                    {item.description && (
                      <p className="task-desc">{item.description}</p>
                    )}

                    <div className="task-meta-line">
                      {item.dueAt != null && (
                        <span className={`meta-text ${isOverdue ? "overdue" : ""}`}>
                          Due: {formatDueDate(item.dueAt)}
                        </span>
                      )}
                      {item.subtasks.length > 0 && (
                        <span className="meta-text">
                          Subtasks: {doneSubtasks}/{item.subtasks.length}
                        </span>
                      )}
                      {tags.map((tag) => (
                        <span key={tag} className="tag-chip">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="task-actions">
                    <select
                      aria-label={`Status for ${item.title}`}
                      className="text-input status-select"
                      value={item.status}
                      onChange={(e) =>
                        void handleStatusChange(item.id, e.target.value as TaskStatus)
                      }
                    >
                      <option value="todo">Todo</option>
                      <option value="in_progress">In Progress</option>
                      <option value="done">Done</option>
                    </select>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Edit task ${item.title}`}
                      onClick={() => openEditTask(item)}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete task ${item.title}`}
                      onClick={() => void handleDeleteTask(item.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Inline Subtasks */}
                <div className="subtasks-box">
                  {item.subtasks.map((sub) => (
                    <div key={sub.id} className="subtask-row">
                      <button
                        type="button"
                        className="check-btn"
                        aria-label={`Toggle subtask ${sub.title}`}
                        onClick={() => void handleToggleSubtask(sub.id, !sub.isDone)}
                      >
                        {sub.isDone ? (
                          <CheckSquare size={15} className="brand-icon" />
                        ) : (
                          <Square size={15} />
                        )}
                      </button>
                      <span className={`subtask-title ${sub.isDone ? "strike" : ""}`}>
                        {sub.title}
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Delete subtask ${sub.title}`}
                        onClick={() => void handleDeleteSubtask(sub.id)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}

                  <form
                    className="subtask-add-row"
                    onSubmit={(e) => void handleAddSubtask(item.id, e)}
                  >
                    <input
                      aria-label={`Add subtask for ${item.title}`}
                      className="text-input subtask-input"
                      value={subtaskDrafts[item.id] ?? ""}
                      onChange={(e) =>
                        setSubtaskDrafts((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="Add subtask..."
                    />
                    <button type="submit" className="btn btn-sm">
                      Add
                    </button>
                  </form>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
