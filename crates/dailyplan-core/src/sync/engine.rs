use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::calendar::CalendarEventRecord;
use crate::db::{CoreError, CoreResult, Database, ProjectRecord};
use crate::finance::{
    map_cost_item_row, map_transaction_row, FinanceTransactionRecord, PlanCostItemRecord,
};
use crate::id::{next_id, now_utc_ms};
use crate::notes::DailyNoteRecord;
use crate::reminders::ReminderRecord;
use crate::tasks::{SubtaskRecord, TaskRecord};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NoteLinkRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub daily_note_id: String,
    pub target_type: String,
    pub target_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SyncDeltaBatch {
    pub projects: Vec<ProjectRecord>,
    pub tasks: Vec<TaskRecord>,
    pub subtasks: Vec<SubtaskRecord>,
    pub calendar_events: Vec<CalendarEventRecord>,
    pub daily_notes: Vec<DailyNoteRecord>,
    pub note_links: Vec<NoteLinkRecord>,
    pub reminders: Vec<ReminderRecord>,
    #[serde(default)]
    pub plan_cost_items: Vec<PlanCostItemRecord>,
    #[serde(default)]
    pub finance_transactions: Vec<FinanceTransactionRecord>,
}

impl SyncDeltaBatch {
    pub fn total_items(&self) -> usize {
        self.projects.len()
            + self.tasks.len()
            + self.subtasks.len()
            + self.calendar_events.len()
            + self.daily_notes.len()
            + self.note_links.len()
            + self.reminders.len()
            + self.plan_cost_items.len()
            + self.finance_transactions.len()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPeerRecord {
    pub peer_device_id: String,
    pub peer_name: String,
    pub last_known_ip: Option<String>,
    pub last_known_port: Option<i64>,
    pub last_sync_at: Option<i64>,
    pub is_trusted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncLogRecord {
    pub id: String,
    pub peer_device_id: String,
    pub started_at: i64,
    pub finished_at: Option<i64>,
    pub status: String,
    pub items_pushed: i64,
    pub items_pulled: i64,
    pub conflicts_count: i64,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone)]
pub struct SyncLogEntry<'a> {
    pub peer_device_id: &'a str,
    pub started_at: i64,
    pub status: &'a str,
    pub items_pushed: usize,
    pub items_pulled: usize,
    pub conflicts_count: usize,
    pub error_message: Option<&'a str>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeStats {
    pub applied_count: usize,
    pub conflicts_count: usize,
}

fn lww_incoming_wins(
    local_updated_at: i64,
    local_device: &str,
    in_updated_at: i64,
    in_device: &str,
) -> bool {
    if in_updated_at != local_updated_at {
        in_updated_at > local_updated_at
    } else {
        in_device > local_device
    }
}

impl Database {
    pub fn upsert_sync_peer(
        &self,
        peer_device_id: &str,
        peer_name: &str,
        ip: Option<&str>,
        port: Option<u16>,
        shared_key_b64: Option<&str>,
    ) -> CoreResult<()> {
        self.conn().execute(
            r#"
            INSERT INTO sync_peers (peer_device_id, peer_name, last_known_ip, last_known_port, is_trusted)
            VALUES (?1, ?2, ?3, ?4, 1)
            ON CONFLICT(peer_device_id) DO UPDATE SET
                peer_name = excluded.peer_name,
                last_known_ip = COALESCE(excluded.last_known_ip, sync_peers.last_known_ip),
                last_known_port = COALESCE(excluded.last_known_port, sync_peers.last_known_port),
                is_trusted = 1
            "#,
            params![peer_device_id, peer_name, ip, port.map(i64::from)],
        )?;
        if let Some(key_b64) = shared_key_b64 {
            let key_name = format!("peer_key:{peer_device_id}");
            self.conn().execute(
                "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key_name, key_b64],
            )?;
        }
        Ok(())
    }

    pub fn get_peer_shared_key_b64(&self, peer_device_id: &str) -> CoreResult<Option<String>> {
        let key_name = format!("peer_key:{peer_device_id}");
        self.conn()
            .query_row(
                "SELECT value FROM app_settings WHERE key = ?1",
                params![key_name],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(CoreError::from)
    }

    pub fn get_sync_peer(&self, peer_device_id: &str) -> CoreResult<Option<SyncPeerRecord>> {
        self.conn()
            .query_row(
                "SELECT peer_device_id, peer_name, last_known_ip, last_known_port, last_sync_at, is_trusted FROM sync_peers WHERE peer_device_id = ?1",
                params![peer_device_id],
                |r| {
                    let trusted: i32 = r.get(5)?;
                    Ok(SyncPeerRecord {
                        peer_device_id: r.get(0)?,
                        peer_name: r.get(1)?,
                        last_known_ip: r.get(2)?,
                        last_known_port: r.get(3)?,
                        last_sync_at: r.get(4)?,
                        is_trusted: trusted != 0,
                    })
                },
            )
            .optional()
            .map_err(CoreError::from)
    }

    pub fn list_sync_peers(&self) -> CoreResult<Vec<SyncPeerRecord>> {
        let mut stmt = self.conn().prepare(
            "SELECT peer_device_id, peer_name, last_known_ip, last_known_port, last_sync_at, is_trusted FROM sync_peers ORDER BY peer_name ASC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                let trusted: i32 = r.get(5)?;
                Ok(SyncPeerRecord {
                    peer_device_id: r.get(0)?,
                    peer_name: r.get(1)?,
                    last_known_ip: r.get(2)?,
                    last_known_port: r.get(3)?,
                    last_sync_at: r.get(4)?,
                    is_trusted: trusted != 0,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn update_peer_sync_watermark(
        &self,
        peer_device_id: &str,
        sync_ts: i64,
        ip: Option<&str>,
        port: Option<u16>,
    ) -> CoreResult<()> {
        self.conn().execute(
            r#"
            UPDATE sync_peers
            SET last_sync_at = ?1,
                last_known_ip = COALESCE(?2, last_known_ip),
                last_known_port = COALESCE(?3, last_known_port)
            WHERE peer_device_id = ?4
            "#,
            params![sync_ts, ip, port.map(i64::from), peer_device_id],
        )?;
        Ok(())
    }

    pub fn remove_sync_peer(&self, peer_device_id: &str) -> CoreResult<()> {
        let tx = self.conn().unchecked_transaction()?;
        tx.execute(
            "DELETE FROM sync_logs WHERE peer_device_id = ?1",
            params![peer_device_id],
        )?;
        tx.execute(
            "DELETE FROM sync_peers WHERE peer_device_id = ?1",
            params![peer_device_id],
        )?;
        tx.execute(
            "DELETE FROM app_settings WHERE key = ?1",
            params![format!("peer_key:{peer_device_id}")],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn record_sync_log(&self, entry: SyncLogEntry<'_>) -> CoreResult<()> {
        let now = now_utc_ms();
        self.conn().execute(
            r#"
            INSERT INTO sync_logs (
                id, peer_device_id, started_at, finished_at, status,
                items_pushed, items_pulled, conflicts_count, error_message
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
            "#,
            params![
                next_id(),
                entry.peer_device_id,
                entry.started_at,
                now,
                entry.status,
                entry.items_pushed as i64,
                entry.items_pulled as i64,
                entry.conflicts_count as i64,
                entry.error_message,
            ],
        )?;
        Ok(())
    }

    pub fn list_recent_sync_logs(&self, limit: i64) -> CoreResult<Vec<SyncLogRecord>> {
        let mut stmt = self.conn().prepare(
            r#"
            SELECT id, peer_device_id, started_at, finished_at, status,
                   items_pushed, items_pulled, conflicts_count, error_message
            FROM sync_logs
            ORDER BY started_at DESC
            LIMIT ?1
            "#,
        )?;
        let rows = stmt
            .query_map(params![limit.clamp(1, 50)], |r| {
                Ok(SyncLogRecord {
                    id: r.get(0)?,
                    peer_device_id: r.get(1)?,
                    started_at: r.get(2)?,
                    finished_at: r.get(3)?,
                    status: r.get(4)?,
                    items_pushed: r.get(5)?,
                    items_pulled: r.get(6)?,
                    conflicts_count: r.get(7)?,
                    error_message: r.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    /// Exports all modified rows (including soft-deleted tombstones) across the
    /// 7 synced tables since `since_utc_ms`.
    pub fn export_delta_since(&self, since_utc_ms: i64) -> CoreResult<SyncDeltaBatch> {
        let projects = self.get_project_deltas_since(since_utc_ms)?;

        let tasks = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, project_id, title, description, status, priority, due_at, completed_at, recurrence_rule, tags_json FROM tasks WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], crate::tasks::map_task_row)?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let subtasks = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, task_id, title, is_done, sort_order FROM subtasks WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], |r| {
                    let done: i32 = r.get(7)?;
                    Ok(SubtaskRecord {
                        id: r.get(0)?,
                        created_at: r.get(1)?,
                        updated_at: r.get(2)?,
                        updated_by_device_id: r.get(3)?,
                        deleted_at: r.get(4)?,
                        task_id: r.get(5)?,
                        title: r.get(6)?,
                        is_done: done != 0,
                        sort_order: r.get(8)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let calendar_events = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, project_id, title, description, start_at, end_at, is_all_day, color_hex, recurrence_rule FROM calendar_events WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], |r| {
                    let all_day: i32 = r.get(10)?;
                    Ok(CalendarEventRecord {
                        id: r.get(0)?,
                        created_at: r.get(1)?,
                        updated_at: r.get(2)?,
                        updated_by_device_id: r.get(3)?,
                        deleted_at: r.get(4)?,
                        project_id: r.get(5)?,
                        title: r.get(6)?,
                        description: r.get(7)?,
                        start_at: r.get(8)?,
                        end_at: r.get(9)?,
                        is_all_day: all_day != 0,
                        color_hex: r.get(11)?,
                        recurrence_rule: r.get(12)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let daily_notes = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, note_date, title, content, mood, tags_json, is_conflict_copy, conflict_source_device_id FROM daily_notes WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], |r| {
                    let conflict: i32 = r.get(10)?;
                    Ok(DailyNoteRecord {
                        id: r.get(0)?,
                        created_at: r.get(1)?,
                        updated_at: r.get(2)?,
                        updated_by_device_id: r.get(3)?,
                        deleted_at: r.get(4)?,
                        note_date: r.get(5)?,
                        title: r.get(6)?,
                        content: r.get(7)?,
                        mood: r.get(8)?,
                        tags_json: r.get(9)?,
                        is_conflict_copy: conflict != 0,
                        conflict_source_device_id: r.get(11)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let note_links = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, daily_note_id, target_type, target_id FROM note_links WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], |r| {
                    Ok(NoteLinkRecord {
                        id: r.get(0)?,
                        created_at: r.get(1)?,
                        updated_at: r.get(2)?,
                        updated_by_device_id: r.get(3)?,
                        deleted_at: r.get(4)?,
                        daily_note_id: r.get(5)?,
                        target_type: r.get(6)?,
                        target_id: r.get(7)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let reminders = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, target_type, target_id, remind_at, is_enabled, last_fired_at FROM reminders WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], |r| {
                    let enabled: i32 = r.get(8)?;
                    Ok(ReminderRecord {
                        id: r.get(0)?,
                        created_at: r.get(1)?,
                        updated_at: r.get(2)?,
                        updated_by_device_id: r.get(3)?,
                        deleted_at: r.get(4)?,
                        target_type: r.get(5)?,
                        target_id: r.get(6)?,
                        remind_at: r.get(7)?,
                        is_enabled: enabled != 0,
                        last_fired_at: r.get(9)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let plan_cost_items = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, project_id, title, category, estimated_amount, actual_amount, status, paid_at, notes FROM plan_cost_items WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], map_cost_item_row)?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        let finance_transactions = {
            let mut stmt = self.conn().prepare(
                "SELECT id, created_at, updated_at, updated_by_device_id, deleted_at, tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id FROM finance_transactions WHERE updated_at > ?1 ORDER BY updated_at ASC",
            )?;
            let rows = stmt
                .query_map(params![since_utc_ms], map_transaction_row)?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };

        Ok(SyncDeltaBatch {
            projects,
            tasks,
            subtasks,
            calendar_events,
            daily_notes,
            note_links,
            reminders,
            plan_cost_items,
            finance_transactions,
        })
    }

    /// Atomically merges an incoming peer delta batch:
    /// - LWW (UTC `updated_at` + deterministic device tie-breaker) for structured tables.
    /// - **Conflict Copy** preservation for `daily_notes` when both devices modified
    ///   the same `note_date` offline since `last_sync_at` with different text.
    pub fn apply_incoming_delta(
        &self,
        batch: &SyncDeltaBatch,
        peer_device_id: &str,
        last_sync_at: i64,
    ) -> CoreResult<MergeStats> {
        let mut applied = 0usize;
        let mut conflicts = 0usize;
        let local_device_id = self.get_or_create_device_id()?;

        let tx = self.conn().unchecked_transaction()?;

        // 1. Projects (LWW)
        for p in &batch.projects {
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM projects WHERE id = ?1",
                    params![p.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => lww_incoming_wins(lu, &ld, p.updated_at, &p.updated_by_device_id),
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO projects (id, created_at, updated_at, updated_by_device_id, deleted_at, title, description, color_hex, icon_name, status, target_date)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        title = excluded.title,
                        description = excluded.description,
                        color_hex = excluded.color_hex,
                        icon_name = excluded.icon_name,
                        status = excluded.status,
                        target_date = excluded.target_date
                    "#,
                    params![
                        p.id, p.created_at, p.updated_at, p.updated_by_device_id, p.deleted_at,
                        p.title, p.description, p.color_hex, p.icon_name, p.status, p.target_date,
                    ],
                )?;
                applied += 1;
            }
        }

        // 2. Tasks (LWW)
        for t in &batch.tasks {
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM tasks WHERE id = ?1",
                    params![t.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => lww_incoming_wins(lu, &ld, t.updated_at, &t.updated_by_device_id),
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO tasks (id, created_at, updated_at, updated_by_device_id, deleted_at, project_id, title, description, status, priority, due_at, completed_at, recurrence_rule, tags_json)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        project_id = excluded.project_id,
                        title = excluded.title,
                        description = excluded.description,
                        status = excluded.status,
                        priority = excluded.priority,
                        due_at = excluded.due_at,
                        completed_at = excluded.completed_at,
                        recurrence_rule = excluded.recurrence_rule,
                        tags_json = excluded.tags_json
                    "#,
                    params![
                        t.id, t.created_at, t.updated_at, t.updated_by_device_id, t.deleted_at,
                        t.project_id, t.title, t.description, t.status, t.priority, t.due_at,
                        t.completed_at, t.recurrence_rule, t.tags_json,
                    ],
                )?;
                applied += 1;
            }
        }

        // 3. Subtasks (LWW)
        for s in &batch.subtasks {
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM subtasks WHERE id = ?1",
                    params![s.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => lww_incoming_wins(lu, &ld, s.updated_at, &s.updated_by_device_id),
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO subtasks (id, created_at, updated_at, updated_by_device_id, deleted_at, task_id, title, is_done, sort_order)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        title = excluded.title,
                        is_done = excluded.is_done,
                        sort_order = excluded.sort_order
                    "#,
                    params![
                        s.id, s.created_at, s.updated_at, s.updated_by_device_id, s.deleted_at,
                        s.task_id, s.title, if s.is_done { 1 } else { 0 }, s.sort_order,
                    ],
                )?;
                applied += 1;
            }
        }

        // 4. Calendar Events (LWW)
        for ev in &batch.calendar_events {
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM calendar_events WHERE id = ?1",
                    params![ev.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => {
                    lww_incoming_wins(lu, &ld, ev.updated_at, &ev.updated_by_device_id)
                }
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO calendar_events (id, created_at, updated_at, updated_by_device_id, deleted_at, project_id, title, description, start_at, end_at, is_all_day, color_hex, recurrence_rule)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        project_id = excluded.project_id,
                        title = excluded.title,
                        description = excluded.description,
                        start_at = excluded.start_at,
                        end_at = excluded.end_at,
                        is_all_day = excluded.is_all_day,
                        color_hex = excluded.color_hex,
                        recurrence_rule = excluded.recurrence_rule
                    "#,
                    params![
                        ev.id, ev.created_at, ev.updated_at, ev.updated_by_device_id, ev.deleted_at,
                        ev.project_id, ev.title, ev.description, ev.start_at, ev.end_at,
                        if ev.is_all_day { 1 } else { 0 }, ev.color_hex, ev.recurrence_rule,
                    ],
                )?;
                applied += 1;
            }
        }

        // 5. Daily Notes (Conflict Copy preservation on concurrent offline edits!)
        for note in &batch.daily_notes {
            let local_same_date: Option<(String, i64, String, String, String, Option<i64>)> = tx
                .query_row(
                    r#"
                    SELECT id, updated_at, updated_by_device_id, title, content, deleted_at
                    FROM daily_notes
                    WHERE note_date = ?1 AND is_conflict_copy = 0 AND deleted_at IS NULL
                    ORDER BY created_at ASC LIMIT 1
                    "#,
                    params![note.note_date],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
                )
                .optional()?;

            let is_concurrent_conflict = if !note.is_conflict_copy && note.deleted_at.is_none() {
                if let Some((_lid, l_updated, l_dev, l_title, l_content, _)) = &local_same_date {
                    let locally_edited_since_sync =
                        *l_updated > last_sync_at && l_dev == &local_device_id;
                    let text_differs = l_title != &note.title || l_content != &note.content;
                    locally_edited_since_sync && text_differs
                } else {
                    false
                }
            } else {
                false
            };

            if is_concurrent_conflict {
                let copy_id = next_id();
                let now = now_utc_ms();
                tx.execute(
                    r#"
                    INSERT INTO daily_notes (
                        id, created_at, updated_at, updated_by_device_id, deleted_at,
                        note_date, title, content, mood, tags_json, is_conflict_copy, conflict_source_device_id
                    ) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, ?8, ?9, 1, ?10)
                    "#,
                    params![
                        copy_id,
                        note.created_at,
                        now,
                        note.updated_by_device_id,
                        note.note_date,
                        note.title,
                        note.content,
                        note.mood,
                        note.tags_json,
                        peer_device_id,
                    ],
                )?;
                conflicts += 1;
                applied += 1;
                continue;
            }

            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM daily_notes WHERE id = ?1",
                    params![note.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => {
                    lww_incoming_wins(lu, &ld, note.updated_at, &note.updated_by_device_id)
                }
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO daily_notes (id, created_at, updated_at, updated_by_device_id, deleted_at, note_date, title, content, mood, tags_json, is_conflict_copy, conflict_source_device_id)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        note_date = excluded.note_date,
                        title = excluded.title,
                        content = excluded.content,
                        mood = excluded.mood,
                        tags_json = excluded.tags_json,
                        is_conflict_copy = excluded.is_conflict_copy,
                        conflict_source_device_id = excluded.conflict_source_device_id
                    "#,
                    params![
                        note.id, note.created_at, note.updated_at, note.updated_by_device_id,
                        note.deleted_at, note.note_date, note.title, note.content, note.mood,
                        note.tags_json, if note.is_conflict_copy { 1 } else { 0 },
                        note.conflict_source_device_id,
                    ],
                )?;
                applied += 1;
            }
        }

        // 6. Note Links (LWW; skip if parent note missing)
        for nl in &batch.note_links {
            let note_exists: bool = tx
                .query_row(
                    "SELECT 1 FROM daily_notes WHERE id = ?1",
                    params![nl.daily_note_id],
                    |r| r.get::<_, i64>(0),
                )
                .optional()?
                .is_some();
            if !note_exists {
                continue;
            }
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM note_links WHERE id = ?1",
                    params![nl.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => {
                    lww_incoming_wins(lu, &ld, nl.updated_at, &nl.updated_by_device_id)
                }
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO note_links (id, created_at, updated_at, updated_by_device_id, deleted_at, daily_note_id, target_type, target_id)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at
                    "#,
                    params![
                        nl.id, nl.created_at, nl.updated_at, nl.updated_by_device_id,
                        nl.deleted_at, nl.daily_note_id, nl.target_type, nl.target_id,
                    ],
                )?;
                applied += 1;
            }
        }

        // 7. Reminders (LWW)
        for rem in &batch.reminders {
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM reminders WHERE id = ?1",
                    params![rem.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => {
                    lww_incoming_wins(lu, &ld, rem.updated_at, &rem.updated_by_device_id)
                }
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO reminders (id, created_at, updated_at, updated_by_device_id, deleted_at, target_type, target_id, remind_at, is_enabled, last_fired_at)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        remind_at = excluded.remind_at,
                        is_enabled = excluded.is_enabled,
                        last_fired_at = excluded.last_fired_at
                    "#,
                    params![
                        rem.id, rem.created_at, rem.updated_at, rem.updated_by_device_id,
                        rem.deleted_at, rem.target_type, rem.target_id, rem.remind_at,
                        if rem.is_enabled { 1 } else { 0 }, rem.last_fired_at,
                    ],
                )?;
                applied += 1;
            }
        }

        // 8. Plan Cost Items (LWW; skip if parent project missing)
        for ci in &batch.plan_cost_items {
            let project_exists: bool = tx
                .query_row(
                    "SELECT 1 FROM projects WHERE id = ?1",
                    params![ci.project_id],
                    |r| r.get::<_, i64>(0),
                )
                .optional()?
                .is_some();
            if !project_exists {
                continue;
            }
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM plan_cost_items WHERE id = ?1",
                    params![ci.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => {
                    lww_incoming_wins(lu, &ld, ci.updated_at, &ci.updated_by_device_id)
                }
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO plan_cost_items (id, created_at, updated_at, updated_by_device_id, deleted_at, project_id, title, category, estimated_amount, actual_amount, status, paid_at, notes)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        title = excluded.title,
                        category = excluded.category,
                        estimated_amount = excluded.estimated_amount,
                        actual_amount = excluded.actual_amount,
                        status = excluded.status,
                        paid_at = excluded.paid_at,
                        notes = excluded.notes
                    "#,
                    params![
                        ci.id, ci.created_at, ci.updated_at, ci.updated_by_device_id,
                        ci.deleted_at, ci.project_id, ci.title, ci.category,
                        ci.estimated_amount, ci.actual_amount, ci.status, ci.paid_at, ci.notes,
                    ],
                )?;
                applied += 1;
            }
        }

        // 9. Finance Transactions (LWW)
        for ft in &batch.finance_transactions {
            let existing: Option<(i64, String)> = tx
                .query_row(
                    "SELECT updated_at, updated_by_device_id FROM finance_transactions WHERE id = ?1",
                    params![ft.id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            let should_apply = match existing {
                None => true,
                Some((lu, ld)) => {
                    lww_incoming_wins(lu, &ld, ft.updated_at, &ft.updated_by_device_id)
                }
            };
            if should_apply {
                tx.execute(
                    r#"
                    INSERT INTO finance_transactions (id, created_at, updated_at, updated_by_device_id, deleted_at, tx_type, amount, category, title, notes, tx_date, project_id, cost_item_id)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                    ON CONFLICT(id) DO UPDATE SET
                        updated_at = excluded.updated_at,
                        updated_by_device_id = excluded.updated_by_device_id,
                        deleted_at = excluded.deleted_at,
                        tx_type = excluded.tx_type,
                        amount = excluded.amount,
                        category = excluded.category,
                        title = excluded.title,
                        notes = excluded.notes,
                        tx_date = excluded.tx_date,
                        project_id = excluded.project_id,
                        cost_item_id = excluded.cost_item_id
                    "#,
                    params![
                        ft.id, ft.created_at, ft.updated_at, ft.updated_by_device_id,
                        ft.deleted_at, ft.tx_type, ft.amount, ft.category, ft.title,
                        ft.notes, ft.tx_date, ft.project_id, ft.cost_item_id,
                    ],
                )?;
                applied += 1;
            }
        }

        tx.commit()?;
        Ok(MergeStats {
            applied_count: applied,
            conflicts_count: conflicts,
        })
    }
}
