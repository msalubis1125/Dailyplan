use std::sync::{Arc, Mutex};
#[cfg(not(target_os = "android"))]
use std::time::Duration;

use dailyplan_core::{
    now_utc_ms, AppOverview, BackupImportResult, CalendarEventRecord, CalendarRangeData,
    CreateCostItemInput, CreateEventInput, CreateProjectInput, CreateReminderInput,
    CreateTaskInput, CreateTransactionInput, DailyNoteWithLinks, Database, FinanceSummary,
    FinanceTransactionRecord, LanSyncServer, MarkCostItemPaidResult, MonthlyRecap, NoteLinkView,
    NoteSummary, PairingSessionInfo, PlanCostItemRecord, ProjectRecord, ProjectWithStats, ReminderView,
    SubtaskRecord, SyncPeerRecord, SyncRunResult, SyncStatusSnapshot, TaskFilter, TaskRecord,
    TaskStatusUpdateResult, TaskWithSubtasks, TodayDashboard, TransactionFilter,
    UpdateCostItemInput, UpdateEventInput, UpdateNoteInput, UpdateProjectInput, UpdateTaskInput,
    UpdateTransactionInput, DEFAULT_SYNC_PORT,
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

struct AppState {
    db: Arc<Mutex<Database>>,
    sync: LanSyncServer,
}

fn lock_db<'a>(state: &'a State<'_, AppState>) -> Result<std::sync::MutexGuard<'a, Database>, String> {
    state
        .db
        .lock()
        .map_err(|_| "database lock poisoned".to_string())
}

#[tauri::command]
fn get_app_overview(state: State<'_, AppState>) -> Result<AppOverview, String> {
    lock_db(&state)?.get_overview().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_device_name(state: State<'_, AppState>, name: String) -> Result<String, String> {
    lock_db(&state)?
        .set_device_name(&name)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_theme_mode(state: State<'_, AppState>, mode: String) -> Result<String, String> {
    lock_db(&state)?
        .set_theme_mode(&mode)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_projects_with_stats(state: State<'_, AppState>) -> Result<Vec<ProjectWithStats>, String> {
    lock_db(&state)?
        .list_projects_with_stats()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_project(
    state: State<'_, AppState>,
    input: CreateProjectInput,
) -> Result<ProjectRecord, String> {
    lock_db(&state)?
        .create_project(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_project(
    state: State<'_, AppState>,
    input: UpdateProjectInput,
) -> Result<ProjectRecord, String> {
    lock_db(&state)?
        .update_project(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_project(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_project(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_tasks(
    state: State<'_, AppState>,
    filter: TaskFilter,
) -> Result<Vec<TaskWithSubtasks>, String> {
    lock_db(&state)?
        .list_tasks(filter)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_task(state: State<'_, AppState>, input: CreateTaskInput) -> Result<TaskRecord, String> {
    lock_db(&state)?
        .create_task(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_task(state: State<'_, AppState>, input: UpdateTaskInput) -> Result<TaskRecord, String> {
    lock_db(&state)?
        .update_task(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_task_status(
    state: State<'_, AppState>,
    task_id: String,
    status: String,
) -> Result<TaskStatusUpdateResult, String> {
    lock_db(&state)?
        .set_task_status(&task_id, &status)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_task(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_task(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_subtask(
    state: State<'_, AppState>,
    task_id: String,
    title: String,
) -> Result<SubtaskRecord, String> {
    lock_db(&state)?
        .create_subtask(&task_id, &title)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_subtask(
    state: State<'_, AppState>,
    subtask_id: String,
    is_done: bool,
) -> Result<SubtaskRecord, String> {
    lock_db(&state)?
        .toggle_subtask(&subtask_id, is_done)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_subtask(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_subtask(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_or_create_daily_note(
    state: State<'_, AppState>,
    note_date: String,
) -> Result<DailyNoteWithLinks, String> {
    lock_db(&state)?
        .get_or_create_note_for_date(&note_date)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_daily_note(state: State<'_, AppState>, id: String) -> Result<DailyNoteWithLinks, String> {
    lock_db(&state)?
        .get_note_with_links(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_daily_note(
    state: State<'_, AppState>,
    input: UpdateNoteInput,
) -> Result<DailyNoteWithLinks, String> {
    lock_db(&state)?
        .update_note(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_daily_note(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_note(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_daily_notes(
    state: State<'_, AppState>,
    search: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<NoteSummary>, String> {
    lock_db(&state)?
        .list_notes(search, limit)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn add_note_link(
    state: State<'_, AppState>,
    note_id: String,
    target_type: String,
    target_id: String,
) -> Result<NoteLinkView, String> {
    lock_db(&state)?
        .add_note_link(&note_id, &target_type, &target_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_note_link(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .remove_note_link(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_today_dashboard(
    state: State<'_, AppState>,
    note_date: String,
    day_start_ms: i64,
    day_end_ms: i64,
) -> Result<TodayDashboard, String> {
    lock_db(&state)?
        .get_today_dashboard(&note_date, day_start_ms, day_end_ms)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_calendar_range(
    state: State<'_, AppState>,
    range_start_ms: i64,
    range_end_ms: i64,
    start_date: String,
    end_date: String,
) -> Result<CalendarRangeData, String> {
    lock_db(&state)?
        .get_calendar_range(range_start_ms, range_end_ms, &start_date, &end_date)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_events(state: State<'_, AppState>) -> Result<Vec<CalendarEventRecord>, String> {
    lock_db(&state)?.list_events().map_err(|e| e.to_string())
}

#[tauri::command]
fn create_event(
    state: State<'_, AppState>,
    input: CreateEventInput,
) -> Result<CalendarEventRecord, String> {
    lock_db(&state)?
        .create_event(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_event(
    state: State<'_, AppState>,
    input: UpdateEventInput,
) -> Result<CalendarEventRecord, String> {
    lock_db(&state)?
        .update_event(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_event(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_event(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_reminders(
    state: State<'_, AppState>,
    include_fired: bool,
) -> Result<Vec<ReminderView>, String> {
    lock_db(&state)?
        .list_reminders(include_fired)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_reminder(
    state: State<'_, AppState>,
    input: CreateReminderInput,
) -> Result<ReminderView, String> {
    lock_db(&state)?
        .create_reminder(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_reminder(
    state: State<'_, AppState>,
    id: String,
    is_enabled: bool,
) -> Result<ReminderView, String> {
    lock_db(&state)?
        .toggle_reminder(&id, is_enabled)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_reminder(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_reminder(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn send_test_notification(app: AppHandle) -> Result<(), String> {
    app.notification()
        .builder()
        .title("DailyPlan Reminder")
        .body("Local notifications are active on this device.")
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_sync_status(state: State<'_, AppState>) -> Result<SyncStatusSnapshot, String> {
    state.sync.get_status_snapshot().map_err(|e| e.to_string())
}

#[tauri::command]
fn start_pairing_session(state: State<'_, AppState>) -> Result<PairingSessionInfo, String> {
    state
        .sync
        .start_pairing_session()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn pair_with_device(
    state: State<'_, AppState>,
    ip: String,
    port: u16,
    pin: String,
) -> Result<SyncPeerRecord, String> {
    state
        .sync
        .pair_with_peer(&ip, port, &pin)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn sync_with_peer(
    state: State<'_, AppState>,
    peer_device_id: String,
    ip_override: Option<String>,
    port_override: Option<u16>,
) -> Result<SyncRunResult, String> {
    state
        .sync
        .sync_with_peer(&peer_device_id, ip_override.as_deref(), port_override)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_sync_peer(state: State<'_, AppState>, peer_device_id: String) -> Result<(), String> {
    lock_db(&state)?
        .remove_sync_peer(&peer_device_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_android_apk_path(
    state: State<'_, AppState>,
    path: String,
) -> Result<Option<String>, String> {
    lock_db(&state)?
        .set_android_apk_path(&path)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn export_backup_json(state: State<'_, AppState>) -> Result<String, String> {
    lock_db(&state)?
        .export_backup_json()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn import_backup_json(
    state: State<'_, AppState>,
    raw_json: String,
) -> Result<BackupImportResult, String> {
    lock_db(&state)?
        .import_backup_json(&raw_json)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_cost_items(
    state: State<'_, AppState>,
    project_id: Option<String>,
) -> Result<Vec<PlanCostItemRecord>, String> {
    lock_db(&state)?
        .list_cost_items(project_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_cost_item(
    state: State<'_, AppState>,
    input: CreateCostItemInput,
) -> Result<PlanCostItemRecord, String> {
    lock_db(&state)?
        .create_cost_item(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_cost_item(
    state: State<'_, AppState>,
    input: UpdateCostItemInput,
) -> Result<PlanCostItemRecord, String> {
    lock_db(&state)?
        .update_cost_item(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_cost_item(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_cost_item(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn mark_cost_item_paid(
    state: State<'_, AppState>,
    cost_item_id: String,
    actual_amount: Option<i64>,
    tx_date: String,
) -> Result<MarkCostItemPaidResult, String> {
    lock_db(&state)?
        .mark_cost_item_paid(&cost_item_id, actual_amount, &tx_date)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_transactions(
    state: State<'_, AppState>,
    filter: TransactionFilter,
) -> Result<Vec<FinanceTransactionRecord>, String> {
    lock_db(&state)?
        .list_transactions(filter)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_transaction(
    state: State<'_, AppState>,
    input: CreateTransactionInput,
) -> Result<FinanceTransactionRecord, String> {
    lock_db(&state)?
        .create_transaction(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_transaction(
    state: State<'_, AppState>,
    input: UpdateTransactionInput,
) -> Result<FinanceTransactionRecord, String> {
    lock_db(&state)?
        .update_transaction(input)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_transaction(state: State<'_, AppState>, id: String) -> Result<(), String> {
    lock_db(&state)?
        .delete_transaction(&id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_finance_summary(
    state: State<'_, AppState>,
    month: Option<String>,
) -> Result<FinanceSummary, String> {
    lock_db(&state)?
        .get_finance_summary(month.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_monthly_recap(state: State<'_, AppState>, month: String) -> Result<MonthlyRecap, String> {
    lock_db(&state)?
        .get_monthly_recap(&month)
        .map_err(|e| e.to_string())
}

#[cfg(not(target_os = "android"))]
fn spawn_desktop_reminder_scheduler(app_handle: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(15));
        let due = {
            let state = app_handle.state::<AppState>();
            let Ok(db) = state.db.lock() else {
                continue;
            };
            db.poll_due_reminders(now_utc_ms()).unwrap_or_default()
        };
        for item in due {
            let label = if item.reminder.target_type == "event" {
                "Upcoming Event"
            } else {
                "Task Reminder"
            };
            let _ = app_handle
                .notification()
                .builder()
                .title(format!("DailyPlan · {label}"))
                .body(&item.target_title)
                .show();
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
            let db_path = data_dir.join("daily_plan.sqlite");
            let db = Arc::new(Mutex::new(
                Database::open_file(&db_path).map_err(|e| e.to_string())?,
            ));
            let sync = LanSyncServer::start(Arc::clone(&db), DEFAULT_SYNC_PORT, false)
                .map_err(|e| e.to_string())?;
            app.manage(AppState { db, sync });

            #[cfg(not(target_os = "android"))]
            spawn_desktop_reminder_scheduler(app.handle().clone());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_overview,
            set_device_name,
            set_theme_mode,
            list_projects_with_stats,
            create_project,
            update_project,
            delete_project,
            list_tasks,
            create_task,
            update_task,
            set_task_status,
            delete_task,
            create_subtask,
            toggle_subtask,
            delete_subtask,
            get_or_create_daily_note,
            get_daily_note,
            update_daily_note,
            delete_daily_note,
            list_daily_notes,
            add_note_link,
            remove_note_link,
            get_today_dashboard,
            get_calendar_range,
            list_events,
            create_event,
            update_event,
            delete_event,
            list_reminders,
            create_reminder,
            toggle_reminder,
            delete_reminder,
            send_test_notification,
            get_sync_status,
            start_pairing_session,
            pair_with_device,
            sync_with_peer,
            remove_sync_peer,
            set_android_apk_path,
            export_backup_json,
            import_backup_json,
            list_cost_items,
            create_cost_item,
            update_cost_item,
            delete_cost_item,
            mark_cost_item_paid,
            list_transactions,
            create_transaction,
            update_transaction,
            delete_transaction,
            get_finance_summary,
            get_monthly_recap,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DailyPlan");
}
