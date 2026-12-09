use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult, Database, ProjectRecord};
use crate::id::{next_id, now_utc_ms};
use crate::recurrence::{next_occurrence_ms, RecurrenceRule};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectWithStats {
    #[serde(flatten)]
    pub project: ProjectRecord,
    pub total_tasks: i64,
    pub completed_tasks: i64,
    pub planned_budget_total: i64,
    pub paid_budget_total: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectInput {
    pub title: String,
    pub description: Option<String>,
    pub color_hex: Option<String>,
    pub icon_name: Option<String>,
    pub target_date: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProjectInput {
    pub id: String,
    pub title: String,
    pub description: String,
    pub color_hex: String,
    pub icon_name: String,
    pub status: String,
    pub target_date: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub project_id: Option<String>,
    pub title: String,
    pub description: String,
    pub status: String,
    pub priority: i32,
    pub due_at: Option<i64>,
    pub completed_at: Option<i64>,
    pub recurrence_rule: Option<String>,
    pub tags_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SubtaskRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub task_id: String,
    pub title: String,
    pub is_done: bool,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskWithSubtasks {
    #[serde(flatten)]
    pub task: TaskRecord,
    pub subtasks: Vec<SubtaskRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTaskInput {
    pub project_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub status: Option<String>,
    pub priority: Option<i32>,
    pub due_at: Option<i64>,
    pub recurrence_rule: Option<String>,
    pub tags_json: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskInput {
    pub id: String,
    pub project_id: Option<String>,
    pub title: String,
    pub description: String,
    pub status: String,
    pub priority: i32,
    pub due_at: Option<i64>,
    pub recurrence_rule: Option<String>,
    pub tags_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TaskFilter {
    /// "all" | "today" | "upcoming" | "completed"
    pub view: Option<String>,
    pub project_id: Option<String>,
    pub priority: Option<i32>,
    pub search: Option<String>,
    /// "due_asc" | "priority_desc" | "updated_desc"
    pub sort_by: Option<String>,
    /// Local day start UTC ms for accurate "today" / "upcoming" bucketing
    pub day_start_ms: Option<i64>,
    /// Local day end UTC ms (exclusive)
    pub day_end_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskStatusUpdateResult {
    pub task: TaskRecord,
    pub spawned_next_task: Option<TaskRecord>,
}

fn validate_project_status(status: &str) -> CoreResult<()> {
    match status {
        "active" | "completed" | "archived" => Ok(()),
        other => Err(CoreError::InvalidInput(format!(
            "invalid project status: {other}"
        ))),
    }
}

fn validate_task_status(status: &str) -> CoreResult<()> {
    match status {
        "todo" | "in_progress" | "done" | "archived" => Ok(()),
        other => Err(CoreError::InvalidInput(format!(
            "invalid task status: {other}"
        ))),
    }
}

fn validate_priority(priority: i32) -> CoreResult<()> {
    if !(1..=4).contains(&priority) {
        return Err(CoreError::InvalidInput(
            "priority must be between 1 and 4".to_string(),
        ));
    }
    Ok(())
}

pub(crate) fn validate_optional_recurrence(raw: &Option<String>) -> CoreResult<Option<String>> {
    match raw {
        None => Ok(None),
        Some(s) if s.trim().is_empty() => Ok(None),
        Some(s) => {
            let rule = RecurrenceRule::from_json_str(s)?;
            Ok(Some(rule.to_json_string()?))
        }
    }
}

pub(crate) fn validate_tags_json(raw: Option<String>) -> CoreResult<String> {
    let text = raw.unwrap_or_else(|| "[]".to_string());
    let tags: Vec<String> = serde_json::from_str(&text)
        .map_err(|e| CoreError::InvalidInput(format!("tagsJson must be JSON string array: {e}")))?;
    let cleaned: Vec<String> = tags
        .into_iter()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();
    serde_json::to_string(&cleaned)
        .map_err(|e| CoreError::InvalidInput(format!("failed to serialize tagsJson: {e}")))
}

impl Database {
    pub fn create_project(&self, input: CreateProjectInput) -> CoreResult<ProjectRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "project title cannot be empty".to_string(),
            ));
        }
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let project = ProjectRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            title,
            description: input.description.unwrap_or_default().trim().to_string(),
            color_hex: input.color_hex.unwrap_or_else(|| "#0D9488".to_string()),
            icon_name: input.icon_name.unwrap_or_else(|| "folder".to_string()),
            status: "active".to_string(),
            target_date: input.target_date,
        };
        self.upsert_project(&project)?;
        Ok(project)
    }

    pub fn update_project(&self, input: UpdateProjectInput) -> CoreResult<ProjectRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "project title cannot be empty".to_string(),
            ));
        }
        validate_project_status(&input.status)?;

        let existing = self
            .get_project_by_id(&input.id)?
            .ok_or_else(|| CoreError::InvalidInput(format!("project not found: {}", input.id)))?;
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;

        let updated = ProjectRecord {
            id: existing.id,
            created_at: existing.created_at,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: existing.deleted_at,
            title,
            description: input.description.trim().to_string(),
            color_hex: input.color_hex,
            icon_name: input.icon_name,
            status: input.status,
            target_date: input.target_date,
        };
        self.upsert_project(&updated)?;
        Ok(updated)
    }

    pub fn delete_project(&self, project_id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let tx = self.conn().unchecked_transaction()?;
        tx.execute(
            "UPDATE tasks SET project_id = NULL, updated_at = ?1, updated_by_device_id = ?2 WHERE project_id = ?3 AND deleted_at IS NULL",
            params![now, device_id, project_id],
        )?;
        tx.execute(
            "UPDATE finance_transactions SET project_id = NULL, cost_item_id = NULL, updated_at = ?1, updated_by_device_id = ?2 WHERE project_id = ?3 AND deleted_at IS NULL",
            params![now, device_id, project_id],
        )?;
        tx.execute(
            "UPDATE plan_cost_items SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE project_id = ?3 AND deleted_at IS NULL",
            params![now, device_id, project_id],
        )?;
        tx.execute(
            "UPDATE projects SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, project_id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_projects_with_stats(&self) -> CoreResult<Vec<ProjectWithStats>> {
        let mut stmt = self.conn().prepare(
            r#"
            SELECT
                p.id, p.created_at, p.updated_at, p.updated_by_device_id, p.deleted_at,
                p.title, p.description, p.color_hex, p.icon_name, p.status, p.target_date,
                COALESCE((SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL AND t.status != 'archived'), 0) AS total_tasks,
                COALESCE((SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL AND t.status = 'done'), 0) AS completed_tasks,
                COALESCE((SELECT SUM(c.estimated_amount) FROM plan_cost_items c WHERE c.project_id = p.id AND c.deleted_at IS NULL AND c.status = 'planned'), 0) AS planned_budget_total,
                COALESCE((SELECT SUM(COALESCE(c.actual_amount, c.estimated_amount)) FROM plan_cost_items c WHERE c.project_id = p.id AND c.deleted_at IS NULL AND c.status = 'paid'), 0) AS paid_budget_total
            FROM projects p
            WHERE p.deleted_at IS NULL
            ORDER BY p.created_at DESC
            "#,
        )?;
        let rows = stmt
            .query_map([], |row| {
                Ok(ProjectWithStats {
                    project: ProjectRecord {
                        id: row.get(0)?,
                        created_at: row.get(1)?,
                        updated_at: row.get(2)?,
                        updated_by_device_id: row.get(3)?,
                        deleted_at: row.get(4)?,
                        title: row.get(5)?,
                        description: row.get(6)?,
                        color_hex: row.get(7)?,
                        icon_name: row.get(8)?,
                        status: row.get(9)?,
                        target_date: row.get(10)?,
                    },
                    total_tasks: row.get(11)?,
                    completed_tasks: row.get(12)?,
                    planned_budget_total: row.get(13)?,
                    paid_budget_total: row.get(14)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn create_task(&self, input: CreateTaskInput) -> CoreResult<TaskRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "task title cannot be empty".to_string(),
            ));
        }
        let status = input.status.unwrap_or_else(|| "todo".to_string());
        validate_task_status(&status)?;
        let priority = input.priority.unwrap_or(2);
        validate_priority(priority)?;
        let recurrence_rule = validate_optional_recurrence(&input.recurrence_rule)?;
        let tags_json = validate_tags_json(input.tags_json)?;

        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let completed_at = if status == "done" { Some(now) } else { None };
        let task = TaskRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            project_id: input.project_id.filter(|s| !s.trim().is_empty()),
            title,
            description: input.description.unwrap_or_default().trim().to_string(),
            status,
            priority,
            due_at: input.due_at,
            completed_at,
            recurrence_rule,
            tags_json,
        };
        self.insert_task_row(&task)?;
        Ok(task)
    }

    pub fn update_task(&self, input: UpdateTaskInput) -> CoreResult<TaskRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "task title cannot be empty".to_string(),
            ));
        }
        validate_task_status(&input.status)?;
        validate_priority(input.priority)?;
        let recurrence_rule = validate_optional_recurrence(&input.recurrence_rule)?;
        let tags_json = validate_tags_json(Some(input.tags_json))?;

        let existing = self
            .get_task_by_id(&input.id)?
            .ok_or_else(|| CoreError::InvalidInput(format!("task not found: {}", input.id)))?;
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let completed_at = if input.status == "done" {
            existing.completed_at.or(Some(now))
        } else {
            None
        };

        let updated = TaskRecord {
            id: existing.id,
            created_at: existing.created_at,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: existing.deleted_at,
            project_id: input.project_id.filter(|s| !s.trim().is_empty()),
            title,
            description: input.description.trim().to_string(),
            status: input.status,
            priority: input.priority,
            due_at: input.due_at,
            completed_at,
            recurrence_rule,
            tags_json,
        };

        self.conn().execute(
            r#"
            UPDATE tasks SET
                updated_at = ?1,
                updated_by_device_id = ?2,
                project_id = ?3,
                title = ?4,
                description = ?5,
                status = ?6,
                priority = ?7,
                due_at = ?8,
                completed_at = ?9,
                recurrence_rule = ?10,
                tags_json = ?11
            WHERE id = ?12
            "#,
            params![
                updated.updated_at,
                updated.updated_by_device_id,
                updated.project_id,
                updated.title,
                updated.description,
                updated.status,
                updated.priority,
                updated.due_at,
                updated.completed_at,
                updated.recurrence_rule,
                updated.tags_json,
                updated.id,
            ],
        )?;
        Ok(updated)
    }

    /// Updates a task's status. When transitioning into `"done"` on a recurring
    /// task, atomically spawns the next recurring instance (with reset subtasks)
    /// and clears `recurrence_rule` on the completed instance so toggling never
    /// spawns duplicates.
    pub fn set_task_status(
        &self,
        task_id: &str,
        new_status: &str,
    ) -> CoreResult<TaskStatusUpdateResult> {
        validate_task_status(new_status)?;
        let existing = self
            .get_task_by_id(task_id)?
            .ok_or_else(|| CoreError::InvalidInput(format!("task not found: {task_id}")))?;
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;

        let mut spawned: Option<TaskRecord> = None;
        let mut updated_rule = existing.recurrence_rule.clone();
        let mut subtasks_to_clone: Vec<SubtaskRecord> = Vec::new();

        if existing.status != "done" && new_status == "done" {
            if let Some(ref raw_rule) = existing.recurrence_rule {
                let rule = RecurrenceRule::from_json_str(raw_rule)?;
                let anchor = existing.due_at.unwrap_or(now);
                if let Some(next_due_ms) = next_occurrence_ms(anchor, &rule)? {
                    subtasks_to_clone = self.list_subtasks_for_task(&existing.id)?;
                    spawned = Some(TaskRecord {
                        id: next_id(),
                        created_at: now,
                        updated_at: now,
                        updated_by_device_id: device_id.clone(),
                        deleted_at: None,
                        project_id: existing.project_id.clone(),
                        title: existing.title.clone(),
                        description: existing.description.clone(),
                        status: "todo".to_string(),
                        priority: existing.priority,
                        due_at: Some(next_due_ms),
                        completed_at: None,
                        recurrence_rule: Some(raw_rule.clone()),
                        tags_json: existing.tags_json.clone(),
                    });
                    // Mark completed occurrence as finalized so re-toggling won't duplicate.
                    updated_rule = None;
                }
            }
        }

        let completed_at = if new_status == "done" {
            Some(now)
        } else {
            None
        };

        let tx = self.conn().unchecked_transaction()?;
        tx.execute(
            r#"
            UPDATE tasks
            SET status = ?1, completed_at = ?2, recurrence_rule = ?3, updated_at = ?4, updated_by_device_id = ?5
            WHERE id = ?6
            "#,
            params![
                new_status,
                completed_at,
                updated_rule,
                now,
                device_id,
                existing.id
            ],
        )?;

        if let Some(ref next_task) = spawned {
            tx.execute(
                r#"
                INSERT INTO tasks (
                    id, created_at, updated_at, updated_by_device_id, deleted_at,
                    project_id, title, description, status, priority, due_at,
                    completed_at, recurrence_rule, tags_json
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
                "#,
                params![
                    next_task.id,
                    next_task.created_at,
                    next_task.updated_at,
                    next_task.updated_by_device_id,
                    next_task.deleted_at,
                    next_task.project_id,
                    next_task.title,
                    next_task.description,
                    next_task.status,
                    next_task.priority,
                    next_task.due_at,
                    next_task.completed_at,
                    next_task.recurrence_rule,
                    next_task.tags_json,
                ],
            )?;

            for sub in &subtasks_to_clone {
                tx.execute(
                    r#"
                    INSERT INTO subtasks (
                        id, created_at, updated_at, updated_by_device_id, deleted_at,
                        task_id, title, is_done, sort_order
                    ) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, 0, ?7)
                    "#,
                    params![
                        next_id(),
                        now,
                        now,
                        device_id,
                        next_task.id,
                        sub.title,
                        sub.sort_order,
                    ],
                )?;
            }
        }
        tx.commit()?;

        let updated = TaskRecord {
            status: new_status.to_string(),
            completed_at,
            recurrence_rule: updated_rule,
            updated_at: now,
            updated_by_device_id: device_id,
            ..existing
        };

        Ok(TaskStatusUpdateResult {
            task: updated,
            spawned_next_task: spawned,
        })
    }

    pub fn delete_task(&self, task_id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let tx = self.conn().unchecked_transaction()?;
        tx.execute(
            "UPDATE subtasks SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE task_id = ?3 AND deleted_at IS NULL",
            params![now, device_id, task_id],
        )?;
        tx.execute(
            "UPDATE tasks SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, task_id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_tasks(&self, filter: TaskFilter) -> CoreResult<Vec<TaskWithSubtasks>> {
        let view = filter.view.as_deref().unwrap_or("all");
        let day_start = filter.day_start_ms.unwrap_or_else(|| {
            let now = now_utc_ms();
            now - now.rem_euclid(86_400_000)
        });
        let day_end = filter.day_end_ms.unwrap_or(day_start + 86_400_000);

        let mut sql = String::from(
            r#"
            SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                   project_id, title, description, status, priority, due_at,
                   completed_at, recurrence_rule, tags_json
            FROM tasks
            WHERE deleted_at IS NULL
            "#,
        );
        let mut bound: Vec<rusqlite::types::Value> = Vec::new();

        match view {
            "completed" => {
                sql.push_str(" AND status = 'done'");
            }
            "today" => {
                sql.push_str(" AND status IN ('todo', 'in_progress') AND due_at IS NOT NULL AND due_at < ?");
                bound.push(rusqlite::types::Value::Integer(day_end));
            }
            "upcoming" => {
                sql.push_str(" AND status IN ('todo', 'in_progress') AND due_at IS NOT NULL AND due_at >= ?");
                bound.push(rusqlite::types::Value::Integer(day_end));
            }
            _ => {
                sql.push_str(" AND status != 'archived'");
            }
        }

        if let Some(ref pid) = filter.project_id {
            if !pid.trim().is_empty() {
                sql.push_str(" AND project_id = ?");
                bound.push(rusqlite::types::Value::Text(pid.clone()));
            }
        }

        if let Some(priority) = filter.priority {
            validate_priority(priority)?;
            sql.push_str(" AND priority = ?");
            bound.push(rusqlite::types::Value::Integer(i64::from(priority)));
        }

        if let Some(ref q) = filter.search {
            let trimmed = q.trim();
            if !trimmed.is_empty() {
                let pattern = format!("%{}%", trimmed.to_lowercase());
                sql.push_str(" AND (LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(tags_json) LIKE ?)");
                bound.push(rusqlite::types::Value::Text(pattern.clone()));
                bound.push(rusqlite::types::Value::Text(pattern.clone()));
                bound.push(rusqlite::types::Value::Text(pattern));
            }
        }

        let order_clause = match filter.sort_by.as_deref().unwrap_or("due_asc") {
            "priority_desc" => " ORDER BY priority DESC, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, created_at DESC",
            "updated_desc" => " ORDER BY updated_at DESC",
            _ => " ORDER BY CASE WHEN status = 'done' THEN 1 ELSE 0 END, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, priority DESC",
        };
        sql.push_str(order_clause);

        let mut stmt = self.conn().prepare(&sql)?;
        let tasks = stmt
            .query_map(rusqlite::params_from_iter(bound.iter()), map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;

        let mut results = Vec::with_capacity(tasks.len());
        for task in tasks {
            let subtasks = self.list_subtasks_for_task(&task.id)?;
            results.push(TaskWithSubtasks { task, subtasks });
        }
        Ok(results)
    }

    pub fn create_subtask(&self, task_id: &str, title: &str) -> CoreResult<SubtaskRecord> {
        let cleaned = title.trim();
        if cleaned.is_empty() {
            return Err(CoreError::InvalidInput(
                "subtask title cannot be empty".to_string(),
            ));
        }
        if self.get_task_by_id(task_id)?.is_none() {
            return Err(CoreError::InvalidInput(format!("task not found: {task_id}")));
        }
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let next_order: i32 = self.conn().query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM subtasks WHERE task_id = ?1 AND deleted_at IS NULL",
            params![task_id],
            |row| row.get(0),
        )?;

        let subtask = SubtaskRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            task_id: task_id.to_string(),
            title: cleaned.to_string(),
            is_done: false,
            sort_order: next_order,
        };
        self.conn().execute(
            r#"
            INSERT INTO subtasks (
                id, created_at, updated_at, updated_by_device_id, deleted_at,
                task_id, title, is_done, sort_order
            ) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, 0, ?7)
            "#,
            params![
                subtask.id,
                subtask.created_at,
                subtask.updated_at,
                subtask.updated_by_device_id,
                subtask.task_id,
                subtask.title,
                subtask.sort_order,
            ],
        )?;
        Ok(subtask)
    }

    pub fn toggle_subtask(&self, subtask_id: &str, is_done: bool) -> CoreResult<SubtaskRecord> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let changed = self.conn().execute(
            "UPDATE subtasks SET is_done = ?1, updated_at = ?2, updated_by_device_id = ?3 WHERE id = ?4 AND deleted_at IS NULL",
            params![if is_done { 1 } else { 0 }, now, device_id, subtask_id],
        )?;
        if changed == 0 {
            return Err(CoreError::InvalidInput(format!(
                "subtask not found: {subtask_id}"
            )));
        }
        self.conn()
            .query_row(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       task_id, title, is_done, sort_order
                FROM subtasks WHERE id = ?1
                "#,
                params![subtask_id],
                map_subtask_row,
            )
            .map_err(CoreError::from)
    }

    pub fn delete_subtask(&self, subtask_id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        self.conn().execute(
            "UPDATE subtasks SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, subtask_id],
        )?;
        Ok(())
    }

    pub fn list_subtasks_for_task(&self, task_id: &str) -> CoreResult<Vec<SubtaskRecord>> {
        let mut stmt = self.conn().prepare(
            r#"
            SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                   task_id, title, is_done, sort_order
            FROM subtasks
            WHERE task_id = ?1 AND deleted_at IS NULL
            ORDER BY sort_order ASC, created_at ASC
            "#,
        )?;
        let rows = stmt
            .query_map(params![task_id], map_subtask_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    fn insert_task_row(&self, task: &TaskRecord) -> CoreResult<()> {
        self.conn().execute(
            r#"
            INSERT INTO tasks (
                id, created_at, updated_at, updated_by_device_id, deleted_at,
                project_id, title, description, status, priority, due_at,
                completed_at, recurrence_rule, tags_json
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
            "#,
            params![
                task.id,
                task.created_at,
                task.updated_at,
                task.updated_by_device_id,
                task.deleted_at,
                task.project_id,
                task.title,
                task.description,
                task.status,
                task.priority,
                task.due_at,
                task.completed_at,
                task.recurrence_rule,
                task.tags_json,
            ],
        )?;
        Ok(())
    }

    pub(crate) fn get_project_by_id(&self, id: &str) -> CoreResult<Option<ProjectRecord>> {
        self.conn()
            .query_row(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       title, description, color_hex, icon_name, status, target_date
                FROM projects
                WHERE id = ?1 AND deleted_at IS NULL
                "#,
                params![id],
                |row| {
                    Ok(ProjectRecord {
                        id: row.get(0)?,
                        created_at: row.get(1)?,
                        updated_at: row.get(2)?,
                        updated_by_device_id: row.get(3)?,
                        deleted_at: row.get(4)?,
                        title: row.get(5)?,
                        description: row.get(6)?,
                        color_hex: row.get(7)?,
                        icon_name: row.get(8)?,
                        status: row.get(9)?,
                        target_date: row.get(10)?,
                    })
                },
            )
            .optional()
            .map_err(CoreError::from)
    }

    fn get_task_by_id(&self, id: &str) -> CoreResult<Option<TaskRecord>> {
        self.conn()
            .query_row(
                r#"
                SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                       project_id, title, description, status, priority, due_at,
                       completed_at, recurrence_rule, tags_json
                FROM tasks
                WHERE id = ?1 AND deleted_at IS NULL
                "#,
                params![id],
                map_task_row,
            )
            .optional()
            .map_err(CoreError::from)
    }
}

pub(crate) fn map_task_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<TaskRecord> {
    Ok(TaskRecord {
        id: row.get(0)?,
        created_at: row.get(1)?,
        updated_at: row.get(2)?,
        updated_by_device_id: row.get(3)?,
        deleted_at: row.get(4)?,
        project_id: row.get(5)?,
        title: row.get(6)?,
        description: row.get(7)?,
        status: row.get(8)?,
        priority: row.get(9)?,
        due_at: row.get(10)?,
        completed_at: row.get(11)?,
        recurrence_rule: row.get(12)?,
        tags_json: row.get(13)?,
    })
}

fn map_subtask_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<SubtaskRecord> {
    let is_done_int: i32 = row.get(7)?;
    Ok(SubtaskRecord {
        id: row.get(0)?,
        created_at: row.get(1)?,
        updated_at: row.get(2)?,
        updated_by_device_id: row.get(3)?,
        deleted_at: row.get(4)?,
        task_id: row.get(5)?,
        title: row.get(6)?,
        is_done: is_done_int != 0,
        sort_order: row.get(8)?,
    })
}
