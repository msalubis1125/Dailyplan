pub mod backup;
pub mod calendar;
pub mod db;
pub mod finance;
pub mod id;
pub mod notes;
pub mod recap;
pub mod recurrence;
pub mod reminders;
pub mod schema;
pub mod sync;
pub mod tasks;

pub use backup::{BackupImportResult, DailyPlanBackup, BACKUP_FORMAT_VERSION};
pub use calendar::{
    CalendarEventOccurrence, CalendarEventRecord, CalendarRangeData, CreateEventInput,
    UpdateEventInput,
};
pub use db::{AppOverview, CoreError, CoreResult, Database, DatabaseSummary, ProjectRecord};
pub use finance::{
    CreateCostItemInput, CreateTransactionInput, FinanceSummary, FinanceTransactionRecord,
    MarkCostItemPaidResult, PlanCostItemRecord, ProjectBudgetSummary, TransactionFilter,
    UpdateCostItemInput, UpdateTransactionInput,
};
pub use id::{next_id, now_utc_ms};
pub use notes::{
    DailyNoteRecord, DailyNoteWithLinks, NoteLinkView, NoteSummary, TodayDashboard, UpdateNoteInput,
};
pub use recap::{CategoryTotal, MonthlyRecap, MoodCount, PlanRecapItem};
pub use recurrence::{next_occurrence_ms, RecurrenceRule};
pub use reminders::{stable_notification_id, CreateReminderInput, ReminderRecord, ReminderView};
pub use sync::{
    LanSyncServer, LocalSubnetInterface, PairingSessionInfo, SyncLogRecord, SyncPeerRecord,
    SyncRunResult, SyncStatusSnapshot, DEFAULT_SYNC_PORT,
};
pub use tasks::{
    CreateProjectInput, CreateTaskInput, ProjectWithStats, SubtaskRecord, TaskFilter, TaskRecord,
    TaskStatusUpdateResult, TaskWithSubtasks, UpdateProjectInput, UpdateTaskInput,
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uuid_v7_is_unique_and_version_7() {
        let a = next_id();
        let b = next_id();
        assert_ne!(a, b);
        assert_eq!(a.len(), 36);
        assert_eq!(a.as_bytes()[14] as char, '7');
        assert!(b >= a);
    }

    #[test]
    fn schema_creates_all_12_tables() {
        let db = Database::open_in_memory().expect("open in-memory db");
        let tables = db.table_names().expect("list tables");
        for expected in [
            "app_settings",
            "calendar_events",
            "daily_notes",
            "finance_transactions",
            "note_links",
            "plan_cost_items",
            "projects",
            "reminders",
            "subtasks",
            "sync_logs",
            "sync_peers",
            "tasks",
        ] {
            assert!(
                tables.contains(&expected.to_string()),
                "missing table {expected}"
            );
        }
        assert_eq!(tables.len(), 12);
    }

    #[test]
    fn device_identity_and_settings_persist() {
        let db = Database::open_in_memory().expect("open db");
        let id1 = db.get_or_create_device_id().expect("device id 1");
        let id2 = db.get_or_create_device_id().expect("device id 2");
        assert_eq!(id1, id2);
        assert_eq!(id1.as_bytes()[14] as char, '7');

        db.set_device_name("  ThinkPad X1  ").expect("set name");
        assert_eq!(db.get_device_name().expect("get name"), "ThinkPad X1");

        db.set_theme_mode("dark").expect("set dark");
        assert_eq!(db.get_theme_mode().expect("get theme"), "dark");
        assert!(db.set_theme_mode("neon").is_err());
        assert!(db.set_device_name("   ").is_err());
    }

    #[test]
    fn project_crud_tombstone_and_delta_query_work() {
        let db = Database::open_in_memory().expect("open db");
        let device_id = db.get_or_create_device_id().expect("device id");
        let project_id = next_id();

        let rec = ProjectRecord {
            id: project_id.clone(),
            created_at: 1000,
            updated_at: 1000,
            updated_by_device_id: device_id.clone(),
            deleted_at: None,
            title: "DailyPlan Launch".to_string(),
            description: "Local-first roadmap".to_string(),
            color_hex: "#0D9488".to_string(),
            icon_name: "folder".to_string(),
            status: "active".to_string(),
            target_date: None,
        };
        db.upsert_project(&rec).expect("insert project");

        assert_eq!(db.list_active_projects().expect("list").len(), 1);
        assert_eq!(db.get_summary().expect("summary").projects, 1);

        db.soft_delete_project(&project_id, &device_id, Some(2000))
            .expect("soft delete");

        assert!(db.list_active_projects().expect("list active").is_empty());
        assert_eq!(db.get_summary().expect("summary").projects, 0);

        let deltas = db.get_project_deltas_since(1500).expect("deltas");
        assert_eq!(deltas.len(), 1);
        assert_eq!(deltas[0].id, project_id);
        assert_eq!(deltas[0].deleted_at, Some(2000));
    }

    #[test]
    fn projects_tasks_subtasks_filters_and_stats_work() {
        let db = Database::open_in_memory().expect("open db");

        let proj = db
            .create_project(CreateProjectInput {
                title: "Home Ops".into(),
                description: Some("Weekly chores".into()),
                color_hex: Some("#0D9488".into()),
                icon_name: None,
                target_date: None,
            })
            .expect("create project");

        let day_start = 1_765_152_000_000_i64; // 2025-12-08 00:00 UTC
        let day_end = day_start + 86_400_000;

        let t1 = db
            .create_task(CreateTaskInput {
                project_id: Some(proj.id.clone()),
                title: "Pay electricity bill".into(),
                description: Some("Before 5 PM".into()),
                status: None,
                priority: Some(4),
                due_at: Some(day_start + 36_000_000),
                recurrence_rule: None,
                tags_json: Some(r#"["finance","home"]"#.into()),
            })
            .expect("create t1");

        let _t2 = db
            .create_task(CreateTaskInput {
                project_id: Some(proj.id.clone()),
                title: "Service motorbike".into(),
                description: None,
                status: None,
                priority: Some(2),
                due_at: Some(day_end + 86_400_000),
                recurrence_rule: None,
                tags_json: None,
            })
            .expect("create t2");

        let sub = db
            .create_subtask(&t1.id, "Check meter photo")
            .expect("create subtask");
        let toggled = db.toggle_subtask(&sub.id, true).expect("toggle subtask");
        assert!(toggled.is_done);

        let today = db
            .list_tasks(TaskFilter {
                view: Some("today".into()),
                day_start_ms: Some(day_start),
                day_end_ms: Some(day_end),
                ..Default::default()
            })
            .expect("list today");
        assert_eq!(today.len(), 1);
        assert_eq!(today[0].task.id, t1.id);
        assert_eq!(today[0].subtasks.len(), 1);
        assert!(today[0].subtasks[0].is_done);

        let upcoming = db
            .list_tasks(TaskFilter {
                view: Some("upcoming".into()),
                day_start_ms: Some(day_start),
                day_end_ms: Some(day_end),
                ..Default::default()
            })
            .expect("list upcoming");
        assert_eq!(upcoming.len(), 1);

        let search = db
            .list_tasks(TaskFilter {
                search: Some("finance".into()),
                ..Default::default()
            })
            .expect("search");
        assert_eq!(search.len(), 1);

        db.set_task_status(&t1.id, "done").expect("complete t1");
        let stats = db.list_projects_with_stats().expect("stats");
        assert_eq!(stats.len(), 1);
        assert_eq!(stats[0].total_tasks, 2);
        assert_eq!(stats[0].completed_tasks, 1);

        // Deleting project detaches tasks instead of breaking FK
        db.delete_project(&proj.id).expect("delete project");
        let all_after = db.list_tasks(TaskFilter::default()).expect("list all");
        assert_eq!(all_after.len(), 2);
        assert!(all_after.iter().all(|item| item.task.project_id.is_none()));
    }

    #[test]
    fn completing_recurring_task_spawns_next_with_reset_subtasks() {
        let db = Database::open_in_memory().expect("open db");
        let due_ms = 1_765_184_400_000_i64; // 2025-12-08 09:00 UTC

        let rule_json = RecurrenceRule {
            frequency: "weekly".into(),
            interval: 1,
            end_date_ms: None,
        }
        .to_json_string()
        .unwrap();

        let task = db
            .create_task(CreateTaskInput {
                project_id: None,
                title: "Weekly review".into(),
                description: Some("Review goals".into()),
                status: None,
                priority: Some(3),
                due_at: Some(due_ms),
                recurrence_rule: Some(rule_json),
                tags_json: Some(r#"["routine"]"#.into()),
            })
            .expect("create recurring task");

        let sub = db
            .create_subtask(&task.id, "Clear inbox")
            .expect("subtask");
        db.toggle_subtask(&sub.id, true).expect("check subtask");

        let res = db
            .set_task_status(&task.id, "done")
            .expect("complete recurring");
        assert_eq!(res.task.status, "done");
        assert!(res.task.recurrence_rule.is_none());

        let next_task = res
            .spawned_next_task
            .expect("should spawn next recurring task");
        assert_eq!(next_task.status, "todo");
        assert_eq!(next_task.due_at, Some(due_ms + 7 * 86_400_000));
        assert!(next_task.recurrence_rule.is_some());

        let cloned_subtasks = db
            .list_subtasks_for_task(&next_task.id)
            .expect("cloned subtasks");
        assert_eq!(cloned_subtasks.len(), 1);
        assert_eq!(cloned_subtasks[0].title, "Clear inbox");
        assert!(!cloned_subtasks[0].is_done);

        // Re-opening & completing the original task must NOT spawn a duplicate
        db.set_task_status(&task.id, "todo").expect("reopen");
        let second = db
            .set_task_status(&task.id, "done")
            .expect("complete again");
        assert!(second.spawned_next_task.is_none());

        // Soft-deleting parent task cascades soft-delete to its subtasks
        db.delete_task(&next_task.id).expect("delete next task");
        assert!(db
            .list_subtasks_for_task(&next_task.id)
            .expect("after delete")
            .is_empty());
    }
}
