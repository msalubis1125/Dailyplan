use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult, Database};
use crate::id::now_utc_ms;
use crate::sync::SyncDeltaBatch;

pub const BACKUP_FORMAT_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPlanBackup {
    pub format_version: u32,
    pub exported_at_ms: i64,
    pub source_device_id: String,
    pub source_device_name: String,
    pub data: SyncDeltaBatch,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportResult {
    pub applied_count: usize,
    pub conflicts_count: usize,
    pub source_device_name: String,
    pub exported_at_ms: i64,
}

impl Database {
    /// Exports all 7 business tables into a portable JSON backup string.
    /// Intentionally excludes local-only `sync_peers`, `sync_logs`, and `peer_key:*` secrets.
    pub fn export_backup_json(&self) -> CoreResult<String> {
        let backup = DailyPlanBackup {
            format_version: BACKUP_FORMAT_VERSION,
            exported_at_ms: now_utc_ms(),
            source_device_id: self.get_or_create_device_id()?,
            source_device_name: self.get_device_name()?,
            data: self.export_delta_since(0)?,
        };
        serde_json::to_string_pretty(&backup)
            .map_err(|e| CoreError::InvalidInput(format!("failed to serialize backup: {e}")))
    }

    /// Validates and idempotently merges a JSON backup into the local SQLite database.
    pub fn import_backup_json(&self, raw_json: &str) -> CoreResult<BackupImportResult> {
        let backup: DailyPlanBackup = serde_json::from_str(raw_json)
            .map_err(|e| CoreError::InvalidInput(format!("invalid backup JSON: {e}")))?;
        if backup.format_version != BACKUP_FORMAT_VERSION {
            return Err(CoreError::InvalidInput(format!(
                "unsupported backup formatVersion: {} (expected {})",
                backup.format_version, BACKUP_FORMAT_VERSION
            )));
        }
        let stats = self.apply_incoming_delta(&backup.data, &backup.source_device_id, 0)?;
        Ok(BackupImportResult {
            applied_count: stats.applied_count,
            conflicts_count: stats.conflicts_count,
            source_device_name: backup.source_device_name,
            exported_at_ms: backup.exported_at_ms,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calendar::CreateEventInput;
    use crate::finance::{CreateCostItemInput, CreateTransactionInput, TransactionFilter};
    use crate::notes::UpdateNoteInput;
    use crate::tasks::{CreateProjectInput, CreateTaskInput, TaskFilter};

    #[test]
    fn backup_export_and_import_roundtrip_preserves_all_entities() {
        let src = Database::open_in_memory().unwrap();
        src.set_device_name("Source Laptop").unwrap();

        let proj = src
            .create_project(CreateProjectInput {
                title: "Backup Test Project".into(),
                description: None,
                color_hex: None,
                icon_name: None,
                target_date: None,
            })
            .unwrap();
        src.create_task(CreateTaskInput {
            project_id: Some(proj.id.clone()),
            title: "Verify backup".into(),
            description: None,
            status: None,
            priority: Some(3),
            due_at: None,
            recurrence_rule: None,
            tags_json: None,
        })
        .unwrap();
        src.create_event(CreateEventInput {
            project_id: Some(proj.id.clone()),
            title: "Release Demo".into(),
            description: None,
            start_at: 1_765_184_400_000,
            end_at: 1_765_188_000_000,
            is_all_day: Some(false),
            color_hex: None,
            recurrence_rule: None,
        })
        .unwrap();
        let note = src.get_or_create_note_for_date("2026-12-08").unwrap();
        src.update_note(UpdateNoteInput {
            id: note.note.id,
            title: "Release Log".into(),
            content: "All slices complete.".into(),
            mood: Some("great".into()),
            tags_json: "[]".into(),
        })
        .unwrap();

        let cost = src
            .create_cost_item(CreateCostItemInput {
                project_id: proj.id.clone(),
                title: "Hosting Server".into(),
                category: Some("hosting".into()),
                estimated_amount: 300_000,
                notes: None,
            })
            .unwrap();
        src.mark_cost_item_paid(&cost.id, Some(300_000), "2026-12-08")
            .unwrap();
        src.create_transaction(CreateTransactionInput {
            tx_type: "income".into(),
            amount: 1_500_000,
            category: Some("salary".into()),
            title: "Project Bonus".into(),
            notes: None,
            tx_date: "2026-12-08".into(),
            project_id: None,
            cost_item_id: None,
        })
        .unwrap();

        let json = src.export_backup_json().unwrap();
        assert!(!json.contains("peer_key:"));

        let dst = Database::open_in_memory().unwrap();
        let res = dst.import_backup_json(&json).unwrap();
        assert_eq!(res.source_device_name, "Source Laptop");
        assert_eq!(res.applied_count, 7);
        assert_eq!(res.conflicts_count, 0);
        assert_eq!(dst.list_tasks(TaskFilter::default()).unwrap().len(), 1);
        assert_eq!(dst.list_events().unwrap().len(), 1);
        assert_eq!(dst.list_notes(None, None).unwrap().len(), 1);
        assert_eq!(dst.list_cost_items(Some(&proj.id)).unwrap().len(), 1);
        assert_eq!(
            dst.list_transactions(TransactionFilter::default())
                .unwrap()
                .len(),
            2
        );
        assert_eq!(
            dst.get_finance_summary(Some("2026-12")).unwrap().net_balance,
            1_200_000
        );

        // Invalid JSON rejected cleanly
        assert!(dst.import_backup_json("{not json").is_err());
    }
}
