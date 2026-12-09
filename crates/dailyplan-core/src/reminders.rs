use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult, Database};
use crate::id::{next_id, now_utc_ms};

const REMINDER_COLS: &str = "id, created_at, updated_at, updated_by_device_id, deleted_at, \
    target_type, target_id, remind_at, is_enabled, last_fired_at";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReminderRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub target_type: String,
    pub target_id: String,
    pub remind_at: i64,
    pub is_enabled: bool,
    pub last_fired_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReminderView {
    #[serde(flatten)]
    pub reminder: ReminderRecord,
    pub target_title: String,
    pub target_status: Option<String>,
    pub notification_id: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateReminderInput {
    /// "task" | "event"
    pub target_type: String,
    pub target_id: String,
    pub remind_at: i64,
}

/// Stable positive 32-bit notification ID derived from UUID string via FNV-1a.
pub fn stable_notification_id(id: &str) -> i32 {
    let mut hash: u32 = 0x811c_9dc5;
    for byte in id.as_bytes() {
        hash ^= u32::from(*byte);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    let positive = (hash & 0x7fff_ffff) as i32;
    if positive == 0 {
        1
    } else {
        positive
    }
}

fn target_table(target_type: &str) -> CoreResult<&'static str> {
    match target_type {
        "task" => Ok("tasks"),
        "event" => Ok("calendar_events"),
        other => Err(CoreError::InvalidInput(format!(
            "invalid reminder targetType: {other}"
        ))),
    }
}

fn map_reminder_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ReminderRecord> {
    let enabled: i32 = row.get(8)?;
    Ok(ReminderRecord {
        id: row.get(0)?,
        created_at: row.get(1)?,
        updated_at: row.get(2)?,
        updated_by_device_id: row.get(3)?,
        deleted_at: row.get(4)?,
        target_type: row.get(5)?,
        target_id: row.get(6)?,
        remind_at: row.get(7)?,
        is_enabled: enabled != 0,
        last_fired_at: row.get(9)?,
    })
}

impl Database {
    pub fn create_reminder(&self, input: CreateReminderInput) -> CoreResult<ReminderView> {
        let table = target_table(&input.target_type)?;
        let exists = self
            .conn()
            .query_row(
                &format!("SELECT 1 FROM {table} WHERE id = ?1 AND deleted_at IS NULL"),
                params![input.target_id],
                |row| row.get::<_, i64>(0),
            )
            .optional()?
            .is_some();
        if !exists {
            return Err(CoreError::InvalidInput(format!(
                "{} not found: {}",
                input.target_type, input.target_id
            )));
        }

        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let rec = ReminderRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            target_type: input.target_type,
            target_id: input.target_id,
            remind_at: input.remind_at,
            is_enabled: true,
            last_fired_at: None,
        };

        self.conn().execute(
            &format!(
                "INSERT INTO reminders ({REMINDER_COLS}) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, 1, NULL)"
            ),
            params![
                rec.id,
                rec.created_at,
                rec.updated_at,
                rec.updated_by_device_id,
                rec.target_type,
                rec.target_id,
                rec.remind_at,
            ],
        )?;
        self.to_reminder_view(rec)
    }

    pub fn toggle_reminder(&self, id: &str, is_enabled: bool) -> CoreResult<ReminderView> {
        let existing = self
            .get_reminder_by_id(id)?
            .ok_or_else(|| CoreError::InvalidInput(format!("reminder not found: {id}")))?;
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let next_last_fired = if is_enabled && existing.remind_at > now {
            None
        } else {
            existing.last_fired_at
        };

        self.conn().execute(
            "UPDATE reminders SET is_enabled = ?1, last_fired_at = ?2, updated_at = ?3, updated_by_device_id = ?4 WHERE id = ?5",
            params![
                if is_enabled { 1 } else { 0 },
                next_last_fired,
                now,
                device_id,
                id
            ],
        )?;

        let updated = ReminderRecord {
            is_enabled,
            last_fired_at: next_last_fired,
            updated_at: now,
            updated_by_device_id: device_id,
            ..existing
        };
        self.to_reminder_view(updated)
    }

    pub fn delete_reminder(&self, id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        self.conn().execute(
            "UPDATE reminders SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, id],
        )?;
        Ok(())
    }

    pub fn list_reminders(&self, include_fired: bool) -> CoreResult<Vec<ReminderView>> {
        let sql = if include_fired {
            format!(
                "SELECT {REMINDER_COLS} FROM reminders WHERE deleted_at IS NULL ORDER BY remind_at ASC"
            )
        } else {
            format!(
                "SELECT {REMINDER_COLS} FROM reminders WHERE deleted_at IS NULL AND last_fired_at IS NULL ORDER BY remind_at ASC"
            )
        };
        let mut stmt = self.conn().prepare(&sql)?;
        let rows = stmt
            .query_map([], map_reminder_row)?
            .collect::<Result<Vec<_>, _>>()?;

        let mut views = Vec::with_capacity(rows.len());
        for rec in rows {
            views.push(self.to_reminder_view(rec)?);
        }
        Ok(views)
    }

    /// Returns enabled, unfired future reminders with active targets (for Android OS scheduling).
    pub fn list_upcoming_reminders(&self, now_ms: i64) -> CoreResult<Vec<ReminderView>> {
        let mut stmt = self.conn().prepare(&format!(
            "SELECT {REMINDER_COLS} FROM reminders WHERE deleted_at IS NULL AND is_enabled = 1 AND last_fired_at IS NULL AND remind_at > ?1 ORDER BY remind_at ASC"
        ))?;
        let rows = stmt
            .query_map(params![now_ms], map_reminder_row)?
            .collect::<Result<Vec<_>, _>>()?;

        let mut upcoming = Vec::new();
        for rec in rows {
            if let Some(view) = self.resolve_active_reminder_target(rec)? {
                upcoming.push(view);
            }
        }
        Ok(upcoming)
    }

    /// Atomically collects enabled reminders due at or before `now_ms`, marks them
    /// as fired, and returns only those whose target is still active (not done/deleted).
    pub fn poll_due_reminders(&self, now_ms: i64) -> CoreResult<Vec<ReminderView>> {
        let device_id = self.get_or_create_device_id()?;
        let mut stmt = self.conn().prepare(&format!(
            "SELECT {REMINDER_COLS} FROM reminders WHERE deleted_at IS NULL AND is_enabled = 1 AND last_fired_at IS NULL AND remind_at <= ?1 ORDER BY remind_at ASC"
        ))?;
        let due_rows = stmt
            .query_map(params![now_ms], map_reminder_row)?
            .collect::<Result<Vec<_>, _>>()?;

        if due_rows.is_empty() {
            return Ok(Vec::new());
        }

        let mut to_fire = Vec::new();
        let tx = self.conn().unchecked_transaction()?;
        for rec in due_rows {
            tx.execute(
                "UPDATE reminders SET last_fired_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
                params![now_ms, device_id, rec.id],
            )?;
            let marked = ReminderRecord {
                last_fired_at: Some(now_ms),
                updated_at: now_ms,
                updated_by_device_id: device_id.clone(),
                ..rec
            };
            if let Some(view) = self.resolve_active_reminder_target(marked)? {
                to_fire.push(view);
            }
        }
        tx.commit()?;
        Ok(to_fire)
    }

    fn get_reminder_by_id(&self, id: &str) -> CoreResult<Option<ReminderRecord>> {
        self.conn()
            .query_row(
                &format!("SELECT {REMINDER_COLS} FROM reminders WHERE id = ?1 AND deleted_at IS NULL"),
                params![id],
                map_reminder_row,
            )
            .optional()
            .map_err(CoreError::from)
    }

    fn to_reminder_view(&self, rec: ReminderRecord) -> CoreResult<ReminderView> {
        let (target_title, target_status) = self
            .lookup_reminder_target(&rec.target_type, &rec.target_id)?
            .unwrap_or_else(|| ("(deleted)".to_string(), None));
        let notification_id = stable_notification_id(&rec.id);
        Ok(ReminderView {
            reminder: rec,
            target_title,
            target_status,
            notification_id,
        })
    }

    fn resolve_active_reminder_target(
        &self,
        rec: ReminderRecord,
    ) -> CoreResult<Option<ReminderView>> {
        let Some((target_title, target_status)) =
            self.lookup_reminder_target(&rec.target_type, &rec.target_id)?
        else {
            return Ok(None);
        };
        if rec.target_type == "task"
            && matches!(target_status.as_deref(), Some("done" | "archived"))
        {
            return Ok(None);
        }
        let notification_id = stable_notification_id(&rec.id);
        Ok(Some(ReminderView {
            reminder: rec,
            target_title,
            target_status,
            notification_id,
        }))
    }

    fn lookup_reminder_target(
        &self,
        target_type: &str,
        target_id: &str,
    ) -> CoreResult<Option<(String, Option<String>)>> {
        let sql = match target_type {
            "task" => "SELECT title, status FROM tasks WHERE id = ?1 AND deleted_at IS NULL",
            "event" => "SELECT title, NULL FROM calendar_events WHERE id = ?1 AND deleted_at IS NULL",
            _ => return Ok(None),
        };
        self.conn()
            .query_row(sql, params![target_id], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
            })
            .optional()
            .map_err(CoreError::from)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calendar::CreateEventInput;
    use crate::tasks::CreateTaskInput;

    #[test]
    fn reminder_crud_validation_and_poll_fire_once() {
        let db = Database::open_in_memory().unwrap();
        let now = 1_765_184_400_000_i64;

        let task = db
            .create_task(CreateTaskInput {
                project_id: None,
                title: "Submit tax form".into(),
                description: None,
                status: None,
                priority: Some(4),
                due_at: Some(now + 60_000),
                recurrence_rule: None,
                tags_json: None,
            })
            .unwrap();

        let event = db
            .create_event(CreateEventInput {
                project_id: None,
                title: "Doctor appointment".into(),
                description: None,
                start_at: now + 3_600_000,
                end_at: now + 7_200_000,
                is_all_day: Some(false),
                color_hex: None,
                recurrence_rule: None,
            })
            .unwrap();

        // Invalid type / missing target rejected
        assert!(db
            .create_reminder(CreateReminderInput {
                target_type: "project".into(),
                target_id: task.id.clone(),
                remind_at: now,
            })
            .is_err());
        assert!(db
            .create_reminder(CreateReminderInput {
                target_type: "task".into(),
                target_id: "missing".into(),
                remind_at: now,
            })
            .is_err());

        let r_due = db
            .create_reminder(CreateReminderInput {
                target_type: "task".into(),
                target_id: task.id.clone(),
                remind_at: now - 1_000,
            })
            .unwrap();
        assert_eq!(r_due.target_title, "Submit tax form");
        assert!(r_due.notification_id > 0);

        let r_future = db
            .create_reminder(CreateReminderInput {
                target_type: "event".into(),
                target_id: event.id.clone(),
                remind_at: now + 3_000_000,
            })
            .unwrap();

        let upcoming = db.list_upcoming_reminders(now).unwrap();
        assert_eq!(upcoming.len(), 1);
        assert_eq!(upcoming[0].reminder.id, r_future.reminder.id);

        // First poll fires due reminder once
        let fired = db.poll_due_reminders(now).unwrap();
        assert_eq!(fired.len(), 1);
        assert_eq!(fired[0].reminder.id, r_due.reminder.id);

        // Second poll is idempotent (no duplicate notifications)
        assert!(db.poll_due_reminders(now + 10_000).unwrap().is_empty());

        // Pausing future reminder hides it from upcoming
        db.toggle_reminder(&r_future.reminder.id, false).unwrap();
        assert!(db.list_upcoming_reminders(now).unwrap().is_empty());

        db.delete_reminder(&r_future.reminder.id).unwrap();
        assert_eq!(db.list_reminders(true).unwrap().len(), 1);
    }

    #[test]
    fn poll_due_reminders_skips_completed_tasks() {
        let db = Database::open_in_memory().unwrap();
        let now = 1_765_184_400_000_i64;
        let task = db
            .create_task(CreateTaskInput {
                project_id: None,
                title: "Already finished".into(),
                description: None,
                status: None,
                priority: None,
                due_at: Some(now),
                recurrence_rule: None,
                tags_json: None,
            })
            .unwrap();

        db.create_reminder(CreateReminderInput {
            target_type: "task".into(),
            target_id: task.id.clone(),
            remind_at: now - 5_000,
        })
        .unwrap();

        db.set_task_status(&task.id, "done").unwrap();
        let fired = db.poll_due_reminders(now).unwrap();
        assert!(fired.is_empty());
    }
}
