use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult, Database};
use crate::id::{next_id, now_utc_ms};
use crate::recurrence::{next_occurrence_ms, RecurrenceRule};
use crate::tasks::{map_task_row, validate_optional_recurrence, TaskRecord};

const EVENT_COLS: &str = "id, created_at, updated_at, updated_by_device_id, deleted_at, \
    project_id, title, description, start_at, end_at, is_all_day, color_hex, recurrence_rule";

const MAX_RECURRENCE_EXPANSION: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEventRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub project_id: Option<String>,
    pub title: String,
    pub description: String,
    pub start_at: i64,
    pub end_at: i64,
    pub is_all_day: bool,
    pub color_hex: String,
    pub recurrence_rule: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEventOccurrence {
    pub event_id: String,
    pub project_id: Option<String>,
    pub title: String,
    pub description: String,
    pub start_at: i64,
    pub end_at: i64,
    pub is_all_day: bool,
    pub color_hex: String,
    pub recurrence_rule: Option<String>,
    pub is_recurring_instance: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateEventInput {
    pub project_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub start_at: i64,
    pub end_at: i64,
    pub is_all_day: Option<bool>,
    pub color_hex: Option<String>,
    pub recurrence_rule: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateEventInput {
    pub id: String,
    pub project_id: Option<String>,
    pub title: String,
    pub description: String,
    pub start_at: i64,
    pub end_at: i64,
    pub is_all_day: bool,
    pub color_hex: String,
    pub recurrence_rule: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CalendarRangeData {
    pub events: Vec<CalendarEventOccurrence>,
    pub tasks: Vec<TaskRecord>,
    pub note_dates: Vec<String>,
}

fn map_event_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<CalendarEventRecord> {
    let all_day: i32 = row.get(10)?;
    Ok(CalendarEventRecord {
        id: row.get(0)?,
        created_at: row.get(1)?,
        updated_at: row.get(2)?,
        updated_by_device_id: row.get(3)?,
        deleted_at: row.get(4)?,
        project_id: row.get(5)?,
        title: row.get(6)?,
        description: row.get(7)?,
        start_at: row.get(8)?,
        end_at: row.get(9)?,
        is_all_day: all_day != 0,
        color_hex: row.get(11)?,
        recurrence_rule: row.get(12)?,
    })
}

fn expand_event_into_range(
    event: &CalendarEventRecord,
    range_start_ms: i64,
    range_end_ms: i64,
    out: &mut Vec<CalendarEventOccurrence>,
) -> CoreResult<()> {
    let duration = (event.end_at - event.start_at).max(0);
    let mut cur_start = event.start_at;
    let mut cur_end = event.end_at;
    let mut is_instance = false;

    let rule = match event.recurrence_rule.as_deref() {
        Some(raw) if !raw.trim().is_empty() => Some(RecurrenceRule::from_json_str(raw)?),
        _ => None,
    };

    for _ in 0..MAX_RECURRENCE_EXPANSION {
        if cur_start >= range_end_ms {
            break;
        }
        // Overlap check: [cur_start, cur_end] intersects [range_start_ms, range_end_ms)
        let overlaps = cur_end >= range_start_ms && cur_start < range_end_ms;
        if overlaps {
            out.push(CalendarEventOccurrence {
                event_id: event.id.clone(),
                project_id: event.project_id.clone(),
                title: event.title.clone(),
                description: event.description.clone(),
                start_at: cur_start,
                end_at: cur_end,
                is_all_day: event.is_all_day,
                color_hex: event.color_hex.clone(),
                recurrence_rule: event.recurrence_rule.clone(),
                is_recurring_instance: is_instance,
            });
        }

        let Some(ref r) = rule else {
            break;
        };
        let Some(next_start) = next_occurrence_ms(cur_start, r)? else {
            break;
        };
        if next_start <= cur_start {
            break;
        }
        cur_start = next_start;
        cur_end = next_start + duration;
        is_instance = true;
    }

    Ok(())
}

impl Database {
    pub fn create_event(&self, input: CreateEventInput) -> CoreResult<CalendarEventRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "event title cannot be empty".to_string(),
            ));
        }
        if input.end_at < input.start_at {
            return Err(CoreError::InvalidInput(
                "event endAt must be greater than or equal to startAt".to_string(),
            ));
        }
        let recurrence_rule = validate_optional_recurrence(&input.recurrence_rule)?;
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;

        let event = CalendarEventRecord {
            id: next_id(),
            created_at: now,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: None,
            project_id: input.project_id.filter(|s| !s.trim().is_empty()),
            title,
            description: input.description.unwrap_or_default().trim().to_string(),
            start_at: input.start_at,
            end_at: input.end_at,
            is_all_day: input.is_all_day.unwrap_or(false),
            color_hex: input.color_hex.unwrap_or_else(|| "#0D9488".to_string()),
            recurrence_rule,
        };

        self.conn().execute(
            &format!(
                "INSERT INTO calendar_events ({EVENT_COLS}) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)"
            ),
            params![
                event.id,
                event.created_at,
                event.updated_at,
                event.updated_by_device_id,
                event.project_id,
                event.title,
                event.description,
                event.start_at,
                event.end_at,
                if event.is_all_day { 1 } else { 0 },
                event.color_hex,
                event.recurrence_rule,
            ],
        )?;
        Ok(event)
    }

    pub fn update_event(&self, input: UpdateEventInput) -> CoreResult<CalendarEventRecord> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(CoreError::InvalidInput(
                "event title cannot be empty".to_string(),
            ));
        }
        if input.end_at < input.start_at {
            return Err(CoreError::InvalidInput(
                "event endAt must be greater than or equal to startAt".to_string(),
            ));
        }
        let recurrence_rule = validate_optional_recurrence(&input.recurrence_rule)?;
        let existing = self
            .get_event_by_id(&input.id)?
            .ok_or_else(|| CoreError::InvalidInput(format!("event not found: {}", input.id)))?;

        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        let updated = CalendarEventRecord {
            id: existing.id,
            created_at: existing.created_at,
            updated_at: now,
            updated_by_device_id: device_id,
            deleted_at: existing.deleted_at,
            project_id: input.project_id.filter(|s| !s.trim().is_empty()),
            title,
            description: input.description.trim().to_string(),
            start_at: input.start_at,
            end_at: input.end_at,
            is_all_day: input.is_all_day,
            color_hex: input.color_hex,
            recurrence_rule,
        };

        self.conn().execute(
            r#"
            UPDATE calendar_events SET
                updated_at = ?1,
                updated_by_device_id = ?2,
                project_id = ?3,
                title = ?4,
                description = ?5,
                start_at = ?6,
                end_at = ?7,
                is_all_day = ?8,
                color_hex = ?9,
                recurrence_rule = ?10
            WHERE id = ?11
            "#,
            params![
                updated.updated_at,
                updated.updated_by_device_id,
                updated.project_id,
                updated.title,
                updated.description,
                updated.start_at,
                updated.end_at,
                if updated.is_all_day { 1 } else { 0 },
                updated.color_hex,
                updated.recurrence_rule,
                updated.id,
            ],
        )?;
        Ok(updated)
    }

    pub fn delete_event(&self, event_id: &str) -> CoreResult<()> {
        let now = now_utc_ms();
        let device_id = self.get_or_create_device_id()?;
        self.conn().execute(
            "UPDATE calendar_events SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![now, device_id, event_id],
        )?;
        Ok(())
    }

    pub fn list_events(&self) -> CoreResult<Vec<CalendarEventRecord>> {
        let mut stmt = self.conn().prepare(&format!(
            "SELECT {EVENT_COLS} FROM calendar_events WHERE deleted_at IS NULL ORDER BY start_at ASC"
        ))?;
        let rows = stmt
            .query_map([], map_event_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_events_in_range(
        &self,
        range_start_ms: i64,
        range_end_ms: i64,
    ) -> CoreResult<Vec<CalendarEventOccurrence>> {
        if range_end_ms <= range_start_ms {
            return Err(CoreError::InvalidInput(
                "rangeEndMs must be greater than rangeStartMs".to_string(),
            ));
        }

        // Fetch non-recurring overlapping events plus any recurring event starting before range_end_ms.
        let mut stmt = self.conn().prepare(&format!(
            r#"
            SELECT {EVENT_COLS}
            FROM calendar_events
            WHERE deleted_at IS NULL
              AND start_at < ?1
              AND (end_at >= ?2 OR recurrence_rule IS NOT NULL)
            ORDER BY start_at ASC
            "#
        ))?;
        let raw_events = stmt
            .query_map(params![range_end_ms, range_start_ms], map_event_row)?
            .collect::<Result<Vec<_>, _>>()?;

        let mut expanded = Vec::new();
        for ev in &raw_events {
            expand_event_into_range(ev, range_start_ms, range_end_ms, &mut expanded)?;
        }
        expanded.sort_by_key(|e| (e.start_at, !e.is_all_day, e.end_at));
        Ok(expanded)
    }

    pub fn get_calendar_range(
        &self,
        range_start_ms: i64,
        range_end_ms: i64,
        start_date: &str,
        end_date: &str,
    ) -> CoreResult<CalendarRangeData> {
        let events = self.get_events_in_range(range_start_ms, range_end_ms)?;

        let mut task_stmt = self.conn().prepare(
            r#"
            SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                   project_id, title, description, status, priority, due_at,
                   completed_at, recurrence_rule, tags_json
            FROM tasks
            WHERE deleted_at IS NULL
              AND status != 'archived'
              AND due_at IS NOT NULL
              AND due_at >= ?1
              AND due_at < ?2
            ORDER BY due_at ASC, priority DESC
            "#,
        )?;
        let tasks = task_stmt
            .query_map(params![range_start_ms, range_end_ms], map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;

        let mut note_stmt = self.conn().prepare(
            r#"
            SELECT DISTINCT note_date
            FROM daily_notes
            WHERE deleted_at IS NULL
              AND note_date >= ?1
              AND note_date <= ?2
            ORDER BY note_date ASC
            "#,
        )?;
        let note_dates = note_stmt
            .query_map(params![start_date, end_date], |row| row.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(CalendarRangeData {
            events,
            tasks,
            note_dates,
        })
    }

    fn get_event_by_id(&self, id: &str) -> CoreResult<Option<CalendarEventRecord>> {
        self.conn()
            .query_row(
                &format!(
                    "SELECT {EVENT_COLS} FROM calendar_events WHERE id = ?1 AND deleted_at IS NULL"
                ),
                params![id],
                map_event_row,
            )
            .optional()
            .map_err(CoreError::from)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tasks::CreateTaskInput;

    #[test]
    fn event_crud_validation_and_tombstone_work() {
        let db = Database::open_in_memory().unwrap();
        let start = 1_765_184_400_000_i64; // 2025-12-08 09:00 UTC
        let end = start + 3_600_000;

        assert!(db
            .create_event(CreateEventInput {
                project_id: None,
                title: "Bad range".into(),
                description: None,
                start_at: end,
                end_at: start,
                is_all_day: None,
                color_hex: None,
                recurrence_rule: None,
            })
            .is_err());

        let created = db
            .create_event(CreateEventInput {
                project_id: None,
                title: "  Standup  ".into(),
                description: Some("Daily sync".into()),
                start_at: start,
                end_at: end,
                is_all_day: Some(false),
                color_hex: Some("#2563EB".into()),
                recurrence_rule: None,
            })
            .unwrap();
        assert_eq!(created.title, "Standup");
        assert_eq!(db.list_events().unwrap().len(), 1);

        let updated = db
            .update_event(UpdateEventInput {
                id: created.id.clone(),
                project_id: None,
                title: "Team Standup".into(),
                description: "Updated".into(),
                start_at: start,
                end_at: end + 1_800_000,
                is_all_day: false,
                color_hex: "#0D9488".into(),
                recurrence_rule: None,
            })
            .unwrap();
        assert_eq!(updated.title, "Team Standup");

        db.delete_event(&created.id).unwrap();
        assert!(db.list_events().unwrap().is_empty());
    }

    #[test]
    fn calendar_range_expands_recurring_events_and_combines_tasks_and_notes() {
        let db = Database::open_in_memory().unwrap();
        let day1_start = 1_765_152_000_000_i64; // 2025-12-08 00:00 UTC
        let day_ms = 86_400_000_i64;

        let rule_json = RecurrenceRule {
            frequency: "daily".into(),
            interval: 2,
            end_date_ms: Some(day1_start + 5 * day_ms),
        }
        .to_json_string()
        .unwrap();

        db.create_event(CreateEventInput {
            project_id: None,
            title: "Workout".into(),
            description: None,
            start_at: day1_start + 7 * 3_600_000,
            end_at: day1_start + 8 * 3_600_000,
            is_all_day: Some(false),
            color_hex: None,
            recurrence_rule: Some(rule_json),
        })
        .unwrap();

        db.create_task(CreateTaskInput {
            project_id: None,
            title: "Submit report".into(),
            description: None,
            status: None,
            priority: Some(3),
            due_at: Some(day1_start + day_ms + 36_000_000),
            recurrence_rule: None,
            tags_json: None,
        })
        .unwrap();

        db.get_or_create_note_for_date("2025-12-09").unwrap();

        let range = db
            .get_calendar_range(day1_start, day1_start + 7 * day_ms, "2025-12-08", "2025-12-14")
            .unwrap();

        // Day 0 (+0d), Day 2 (+2d), Day 4 (+4d) -> 3 occurrences before end_date_ms (+5d)
        assert_eq!(range.events.len(), 3);
        assert!(!range.events[0].is_recurring_instance);
        assert!(range.events[1].is_recurring_instance);
        assert_eq!(range.tasks.len(), 1);
        assert_eq!(range.note_dates, vec!["2025-12-09".to_string()]);
    }
}
