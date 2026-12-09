use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::calendar::CalendarEventOccurrence;
use crate::db::{CoreError, CoreResult, Database};
use crate::id::{next_id, now_utc_ms};
use crate::tasks::{validate_tags_json, ProjectWithStats, TaskFilter, TaskWithSubtasks};

const NOTE_COLS: &str = "id, created_at, updated_at, updated_by_device_id, deleted_at, \
    note_date, title, content, mood, tags_json, is_conflict_copy, conflict_source_device_id";

const ALLOWED_MOODS: [&str; 5] = ["great", "good", "okay", "low", "bad"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DailyNoteRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub note_date: String,
    pub title: String,
    pub content: String,
    pub mood: Option<String>,
    pub tags_json: String,
    pub is_conflict_copy: bool,
    pub conflict_source_device_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteLinkView {
    pub id: String,
    pub daily_note_id: String,
    pub target_type: String,
    pub target_id: String,
    pub target_title: String,
    pub target_status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DailyNoteWithLinks {
    #[serde(flatten)]
    pub note: DailyNoteRecord,
    pub links: Vec<NoteLinkView>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteSummary {
    pub id: String,
    pub note_date: String,
    pub title: String,
    pub snippet: String,
    pub mood: Option<String>,
    pub is_conflict_copy: bool,
    pub link_count: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateNoteInput {
    pub id: String,
    pub title: String,
    pub content: String,
    pub mood: Option<String>,
    pub tags_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TodayDashboard {
    pub note_date: String,
    pub today_events: Vec<CalendarEventOccurrence>,
    pub overdue_tasks: Vec<TaskWithSubtasks>,
    pub due_today_tasks: Vec<TaskWithSubtasks>,
    pub completed_today_count: i64,
    pub open_task_count: i64,
    pub today_note: Option<DailyNoteWithLinks>,
    pub active_projects: Vec<ProjectWithStats>,
}

fn validate_note_date(date: &str) -> CoreResult<()> {
    let b = date.as_bytes();
    let shape_ok = b.len() == 10
        && b[4] == b'-'
        && b[7] == b'-'
        && b
            .iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit());
    if !shape_ok {
        return Err(CoreError::InvalidInput(format!(
            "note date must be YYYY-MM-DD: {date}"
        )));
    }
    let month: u32 = date[5..7].parse().unwrap_or(0);
    let day: u32 = date[8..10].parse().unwrap_or(0);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return Err(CoreError::InvalidInput(format!(
            "note date out of range: {date}"
        )));
    }
    Ok(())
}

fn normalize_mood(mood: Option<String>) -> CoreResult<Option<String>> {
    match mood {
        None => Ok(None),
        Some(m) if m.trim().is_empty() => Ok(None),
        Some(m) => {
            let v = m.trim().to_lowercase();
            if ALLOWED_MOODS.contains(&v.as_str()) {
                Ok(Some(v))
            } else {
                Err(CoreError::InvalidInput(format!("invalid mood: {m}")))
            }
        }
    }
}

fn link_table(target_type: &str) -> CoreResult<&'static str> {
    match target_type {
        "task" => Ok("tasks"),
        "project" => Ok("projects"),
        "event" => Ok("calendar_events"),
        other => Err(CoreError::InvalidInput(format!(
            "invalid link target type: {other}"
        ))),
    }
}

fn map_note_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<DailyNoteRecord> {
    let conflict: i32 = row.get(10)?;
    Ok(DailyNoteRecord {
        id: row.get(0)?,
        created_at: row.get(1)?,
        updated_at: row.get(2)?,
        updated_by_device_id: row.get(3)?,
        deleted_at: row.get(4)?,
        note_date: row.get(5)?,
        title: row.get(6)?,
        content: row.get(7)?,
        mood: row.get(8)?,
        tags_json: row.get(9)?,
        is_conflict_copy: conflict != 0,
        conflict_source_device_id: row.get(11)?,
    })
}

impl Database {
    /// Returns the primary (non-conflict) note for a local date, creating an empty one if absent.
    pub fn get_or_create_note_for_date(&self, note_date: &str) -> CoreResult<DailyNoteWithLinks> {
        validate_note_date(note_date)?;
        if let Some(existing) = self.find_primary_note_for_date(note_date)? {
            return self.attach_links(existing);
        }
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let note = DailyNoteRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            note_date: note_date.to_string(),
            title: String::new(),
            content: String::new(),
            mood: None,
            tags_json: "[]".to_string(),
            is_conflict_copy: false,
            conflict_source_device_id: None,
        };
        self.conn().execute(
            &format!(
                "INSERT INTO daily_notes ({NOTE_COLS}) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, NULL, ?8, 0, NULL)"
            ),
            params![
                note.id,
                note.created_at,
                note.updated_at,
                note.updated_by_device_id,
                note.note_date,
                note.title,
                note.content,
                note.tags_json,
            ],
        )?;
        Ok(DailyNoteWithLinks {
            note,
            links: Vec::new(),
        })
    }

    pub fn get_note_with_links(&self, note_id: &str) -> CoreResult<DailyNoteWithLinks> {
        let note = self
            .get_note_by_id(note_id)?
            .ok_or_else(|| CoreError::InvalidInput(format!("note not found: {note_id}")))?;
        self.attach_links(note)
    }

    pub fn update_note(&self, input: UpdateNoteInput) -> CoreResult<DailyNoteWithLinks> {
        let existing = self
            .get_note_by_id(&input.id)?
            .ok_or_else(|| CoreError::InvalidInput(format!("note not found: {}", input.id)))?;
        let mood = normalize_mood(input.mood)?;
        let tags_json = validate_tags_json(Some(input.tags_json))?;
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        self.conn().execute(
            r#"
            UPDATE daily_notes
            SET title = ?1, content = ?2, mood = ?3, tags_json = ?4,
                updated_at = ?5, updated_by_device_id = ?6
            WHERE id = ?7
            "#,
            params![
                input.title.trim(),
                input.content,
                mood,
                tags_json,
                now,
                device_id,
                existing.id
            ],
        )?;
        self.get_note_with_links(&existing.id)
    }

    pub fn delete_note(&self, note_id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let tx = self.conn().unchecked_transaction()?;
        tx.execute(
            "UPDATE note_links SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE daily_note_id = ?3 AND deleted_at IS NULL",
            params![now, device_id, note_id],
        )?;
        tx.execute(
            "UPDATE daily_notes SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, note_id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn list_notes(&self, search: Option<String>, limit: Option<i64>) -> CoreResult<Vec<NoteSummary>> {
        let limit = limit.unwrap_or(60).clamp(1, 365);
        let mut sql = String::from(
            r#"
            SELECT n.id, n.note_date, n.title, n.content, n.mood, n.is_conflict_copy, n.updated_at,
                   (SELECT COUNT(*) FROM note_links l WHERE l.daily_note_id = n.id AND l.deleted_at IS NULL)
            FROM daily_notes n
            WHERE n.deleted_at IS NULL
            "#,
        );
        let mut bound: Vec<rusqlite::types::Value> = Vec::new();
        if let Some(q) = search.as_deref().map(str::trim).filter(|q| !q.is_empty()) {
            let pattern = format!("%{}%", q.to_lowercase());
            sql.push_str(
                " AND (LOWER(n.title) LIKE ? OR LOWER(n.content) LIKE ? OR LOWER(n.tags_json) LIKE ? OR n.note_date LIKE ?)",
            );
            for _ in 0..4 {
                bound.push(rusqlite::types::Value::Text(pattern.clone()));
            }
        }
        sql.push_str(" ORDER BY n.note_date DESC, n.updated_at DESC LIMIT ?");
        bound.push(rusqlite::types::Value::Integer(limit));

        let mut stmt = self.conn().prepare(&sql)?;
        let rows = stmt
            .query_map(rusqlite::params_from_iter(bound.iter()), |row| {
                let content: String = row.get(3)?;
                let conflict: i32 = row.get(5)?;
                let snippet: String = content
                    .chars()
                    .take(140)
                    .collect::<String>()
                    .replace(['\n', '\r'], " ")
                    .trim()
                    .to_string();
                Ok(NoteSummary {
                    id: row.get(0)?,
                    note_date: row.get(1)?,
                    title: row.get(2)?,
                    snippet,
                    mood: row.get(4)?,
                    is_conflict_copy: conflict != 0,
                    updated_at: row.get(6)?,
                    link_count: row.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    /// Links a note to a task, project, or calendar event. Idempotent for active duplicates.
    pub fn add_note_link(
        &self,
        note_id: &str,
        target_type: &str,
        target_id: &str,
    ) -> CoreResult<NoteLinkView> {
        if self.get_note_by_id(note_id)?.is_none() {
            return Err(CoreError::InvalidInput(format!("note not found: {note_id}")));
        }
        let table = link_table(target_type)?;
        let target_exists = self
            .conn()
            .query_row(
                &format!("SELECT 1 FROM {table} WHERE id = ?1 AND deleted_at IS NULL"),
                params![target_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()?
            .is_some();
        if !target_exists {
            return Err(CoreError::InvalidInput(format!(
                "{target_type} not found: {target_id}"
            )));
        }

        let existing_id: Option<String> = self
            .conn()
            .query_row(
                "SELECT id FROM note_links WHERE daily_note_id = ?1 AND target_type = ?2 AND target_id = ?3 AND deleted_at IS NULL",
                params![note_id, target_type, target_id],
                |row| row.get(0),
            )
            .optional()?;

        let link_id = match existing_id {
            Some(id) => id,
            None => {
                let now = now_utc_ms();
                let device_id = self.get_or_create_device_id()?;
                let id = next_id();
                self.conn().execute(
                    r#"
                    INSERT INTO note_links (
                        id, created_at, updated_at, updated_by_device_id, deleted_at,
                        daily_note_id, target_type, target_id
                    ) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7)
                    "#,
                    params![id, now, now, device_id, note_id, target_type, target_id],
                )?;
                id
            }
        };

        let (target_title, target_status) = self.resolve_link_target(target_type, target_id)?;
        Ok(NoteLinkView {
            id: link_id,
            daily_note_id: note_id.to_string(),
            target_type: target_type.to_string(),
            target_id: target_id.to_string(),
            target_title,
            target_status,
        })
    }

    pub fn remove_note_link(&self, link_id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        self.conn().execute(
            "UPDATE note_links SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, link_id],
        )?;
        Ok(())
    }

    pub fn get_today_dashboard(
        &self,
        note_date: &str,
        day_start_ms: i64,
        day_end_ms: i64,
    ) -> CoreResult<TodayDashboard> {
        validate_note_date(note_date)?;
        if day_end_ms <= day_start_ms {
            return Err(CoreError::InvalidInput(
                "dayEndMs must be greater than dayStartMs".to_string(),
            ));
        }

        let today_tasks = self.list_tasks(TaskFilter {
            view: Some("today".to_string()),
            day_start_ms: Some(day_start_ms),
            day_end_ms: Some(day_end_ms),
            ..Default::default()
        })?;
        let (overdue_tasks, due_today_tasks): (Vec<_>, Vec<_>) = today_tasks
            .into_iter()
            .partition(|t| t.task.due_at.map(|d| d < day_start_ms).unwrap_or(false));

        let completed_today_count: i64 = self.conn().query_row(
            "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status = 'done' AND completed_at >= ?1 AND completed_at < ?2",
            params![day_start_ms, day_end_ms],
            |row| row.get(0),
        )?;
        let open_task_count: i64 = self.conn().query_row(
            "SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress')",
            [],
            |row| row.get(0),
        )?;

        let today_note = match self.find_primary_note_for_date(note_date)? {
            Some(n) => Some(self.attach_links(n)?),
            None => None,
        };

        let active_projects = self
            .list_projects_with_stats()?
            .into_iter()
            .filter(|p| p.project.status == "active")
            .collect();

        let today_events = self.get_events_in_range(day_start_ms, day_end_ms)?;

        Ok(TodayDashboard {
            note_date: note_date.to_string(),
            today_events,
            overdue_tasks,
            due_today_tasks,
            completed_today_count,
            open_task_count,
            today_note,
            active_projects,
        })
    }

    fn find_primary_note_for_date(&self, note_date: &str) -> CoreResult<Option<DailyNoteRecord>> {
        self.conn()
            .query_row(
                &format!(
                    "SELECT {NOTE_COLS} FROM daily_notes WHERE note_date = ?1 AND deleted_at IS NULL AND is_conflict_copy = 0 ORDER BY created_at ASC LIMIT 1"
                ),
                params![note_date],
                map_note_row,
            )
            .optional()
            .map_err(CoreError::from)
    }

    fn get_note_by_id(&self, note_id: &str) -> CoreResult<Option<DailyNoteRecord>> {
        self.conn()
            .query_row(
                &format!("SELECT {NOTE_COLS} FROM daily_notes WHERE id = ?1 AND deleted_at IS NULL"),
                params![note_id],
                map_note_row,
            )
            .optional()
            .map_err(CoreError::from)
    }

    fn attach_links(&self, note: DailyNoteRecord) -> CoreResult<DailyNoteWithLinks> {
        let mut stmt = self.conn().prepare(
            r#"
            SELECT id, daily_note_id, target_type, target_id
            FROM note_links
            WHERE daily_note_id = ?1 AND deleted_at IS NULL
            ORDER BY created_at ASC
            "#,
        )?;
        let raw = stmt
            .query_map(params![note.id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut links = Vec::with_capacity(raw.len());
        for (id, daily_note_id, target_type, target_id) in raw {
            let (target_title, target_status) = self.resolve_link_target(&target_type, &target_id)?;
            links.push(NoteLinkView {
                id,
                daily_note_id,
                target_type,
                target_id,
                target_title,
                target_status,
            });
        }
        Ok(DailyNoteWithLinks { note, links })
    }

    fn resolve_link_target(
        &self,
        target_type: &str,
        target_id: &str,
    ) -> CoreResult<(String, Option<String>)> {
        let sql = match target_type {
            "task" => "SELECT title, status FROM tasks WHERE id = ?1 AND deleted_at IS NULL",
            "project" => "SELECT title, status FROM projects WHERE id = ?1 AND deleted_at IS NULL",
            "event" => "SELECT title, NULL FROM calendar_events WHERE id = ?1 AND deleted_at IS NULL",
            _ => return Ok(("(unknown)".to_string(), None)),
        };
        let resolved = self
            .conn()
            .query_row(sql, params![target_id], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
            })
            .optional()?;
        Ok(resolved.unwrap_or_else(|| ("(deleted)".to_string(), None)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tasks::{CreateProjectInput, CreateTaskInput};

    #[test]
    fn notes_are_unique_per_date_editable_searchable_and_validated() {
        let db = Database::open_in_memory().unwrap();
        let a = db.get_or_create_note_for_date("2026-12-08").unwrap();
        let b = db.get_or_create_note_for_date("2026-12-08").unwrap();
        assert_eq!(a.note.id, b.note.id);

        assert!(db.get_or_create_note_for_date("2026-13-01").is_err());
        assert!(db.get_or_create_note_for_date("08-12-2026").is_err());

        let updated = db
            .update_note(UpdateNoteInput {
                id: a.note.id.clone(),
                title: "  Deep work day  ".into(),
                content: "Finished the LAN sync design.\nFelt focused.".into(),
                mood: Some("Great".into()),
                tags_json: r#"["focus"," work "]"#.into(),
            })
            .unwrap();
        assert_eq!(updated.note.title, "Deep work day");
        assert_eq!(updated.note.mood.as_deref(), Some("great"));
        assert_eq!(updated.note.tags_json, r#"["focus","work"]"#);

        assert!(db
            .update_note(UpdateNoteInput {
                id: a.note.id.clone(),
                title: String::new(),
                content: String::new(),
                mood: Some("ecstatic".into()),
                tags_json: "[]".into(),
            })
            .is_err());

        db.get_or_create_note_for_date("2026-12-07").unwrap();
        let all = db.list_notes(None, None).unwrap();
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].note_date, "2026-12-08");
        assert_eq!(all[0].snippet, "Finished the LAN sync design. Felt focused.");

        let hits = db.list_notes(Some("lan sync".into()), None).unwrap();
        assert_eq!(hits.len(), 1);

        // Conflict copies never become the primary note for a date
        db.conn()
            .execute(
                &format!(
                    "INSERT INTO daily_notes ({NOTE_COLS}) VALUES ('conflict-1', 1, 1, 'peer', NULL, '2026-12-06', 'Peer copy', 'x', NULL, '[]', 1, 'peer')"
                ),
                [],
            )
            .unwrap();
        let primary = db.get_or_create_note_for_date("2026-12-06").unwrap();
        assert_ne!(primary.note.id, "conflict-1");
        assert!(!primary.note.is_conflict_copy);
    }

    #[test]
    fn note_links_resolve_titles_dedupe_and_cascade() {
        let db = Database::open_in_memory().unwrap();
        let note = db.get_or_create_note_for_date("2026-12-08").unwrap();
        let proj = db
            .create_project(CreateProjectInput {
                title: "DailyPlan".into(),
                description: None,
                color_hex: None,
                icon_name: None,
                target_date: None,
            })
            .unwrap();
        let task = db
            .create_task(CreateTaskInput {
                project_id: Some(proj.id.clone()),
                title: "Write sync spec".into(),
                description: None,
                status: None,
                priority: None,
                due_at: None,
                recurrence_rule: None,
                tags_json: None,
            })
            .unwrap();

        let l1 = db.add_note_link(&note.note.id, "task", &task.id).unwrap();
        let l1_again = db.add_note_link(&note.note.id, "task", &task.id).unwrap();
        assert_eq!(l1.id, l1_again.id);
        assert_eq!(l1.target_title, "Write sync spec");
        assert_eq!(l1.target_status.as_deref(), Some("todo"));

        db.add_note_link(&note.note.id, "project", &proj.id).unwrap();
        assert!(db.add_note_link(&note.note.id, "event", "missing").is_err());
        assert!(db.add_note_link(&note.note.id, "invoice", &task.id).is_err());

        let with_links = db.get_note_with_links(&note.note.id).unwrap();
        assert_eq!(with_links.links.len(), 2);
        assert_eq!(db.list_notes(None, None).unwrap()[0].link_count, 2);

        db.delete_task(&task.id).unwrap();
        let after_task_delete = db.get_note_with_links(&note.note.id).unwrap();
        let task_link = after_task_delete
            .links
            .iter()
            .find(|l| l.target_type == "task")
            .unwrap();
        assert_eq!(task_link.target_title, "(deleted)");

        db.remove_note_link(&task_link.id).unwrap();
        assert_eq!(db.get_note_with_links(&note.note.id).unwrap().links.len(), 1);

        db.delete_note(&note.note.id).unwrap();
        assert!(db.get_note_with_links(&note.note.id).is_err());
        let active_links: i64 = db
            .conn()
            .query_row(
                "SELECT COUNT(*) FROM note_links WHERE deleted_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(active_links, 0);
    }

    #[test]
    fn today_dashboard_splits_overdue_due_today_and_counts_completion() {
        let db = Database::open_in_memory().unwrap();
        let day_start = 1_765_152_000_000_i64;
        let day_end = day_start + 86_400_000;

        let mk = |title: &str, due: Option<i64>| {
            db.create_task(CreateTaskInput {
                project_id: None,
                title: title.into(),
                description: None,
                status: None,
                priority: None,
                due_at: due,
                recurrence_rule: None,
                tags_json: None,
            })
            .unwrap()
        };
        mk("Overdue invoice", Some(day_start - 3_600_000));
        let due_today = mk("Gym session", Some(day_start + 64_800_000));
        mk("Next week plan", Some(day_end + 7 * 86_400_000));
        mk("Someday idea", None);

        let empty = db
            .get_today_dashboard("2025-12-08", day_start, day_end)
            .unwrap();
        assert_eq!(empty.overdue_tasks.len(), 1);
        assert_eq!(empty.due_today_tasks.len(), 1);
        assert_eq!(empty.open_task_count, 4);
        assert!(empty.today_note.is_none());

        db.set_task_status(&due_today.id, "done").unwrap();
        db.get_or_create_note_for_date("2025-12-08").unwrap();

        let dash = db
            .get_today_dashboard("2025-12-08", day_start, day_end)
            .unwrap();
        assert!(dash.due_today_tasks.is_empty());
        assert_eq!(dash.open_task_count, 3);
        assert!(dash.today_note.is_some());
        assert!(db
            .get_today_dashboard("2025-12-08", day_end, day_start)
            .is_err());
    }
}
