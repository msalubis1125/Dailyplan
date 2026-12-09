use rusqlite::Connection;

pub const SCHEMA_VERSION: i32 = 2;

const SCHEMA_SQL: &str = r#"
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color_hex TEXT NOT NULL DEFAULT '#0D9488',
    icon_name TEXT NOT NULL DEFAULT 'folder',
    status TEXT NOT NULL DEFAULT 'active',
    target_date INTEGER
);

CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    project_id TEXT REFERENCES projects(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo',
    priority INTEGER NOT NULL DEFAULT 2,
    due_at INTEGER,
    completed_at INTEGER,
    recurrence_rule TEXT,
    tags_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    task_id TEXT NOT NULL REFERENCES tasks(id),
    title TEXT NOT NULL,
    is_done INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    project_id TEXT REFERENCES projects(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    start_at INTEGER NOT NULL,
    end_at INTEGER NOT NULL,
    is_all_day INTEGER NOT NULL DEFAULT 0,
    color_hex TEXT NOT NULL DEFAULT '#0D9488',
    recurrence_rule TEXT
);

CREATE TABLE IF NOT EXISTS daily_notes (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    note_date TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    mood TEXT,
    tags_json TEXT NOT NULL DEFAULT '[]',
    is_conflict_copy INTEGER NOT NULL DEFAULT 0,
    conflict_source_device_id TEXT
);

CREATE TABLE IF NOT EXISTS note_links (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    daily_note_id TEXT NOT NULL REFERENCES daily_notes(id),
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    remind_at INTEGER NOT NULL,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    last_fired_at INTEGER
);

CREATE TABLE IF NOT EXISTS sync_peers (
    peer_device_id TEXT PRIMARY KEY NOT NULL,
    peer_name TEXT NOT NULL,
    last_known_ip TEXT,
    last_known_port INTEGER,
    last_sync_at INTEGER,
    is_trusted INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS sync_logs (
    id TEXT PRIMARY KEY NOT NULL,
    peer_device_id TEXT NOT NULL REFERENCES sync_peers(peer_device_id),
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    status TEXT NOT NULL,
    items_pushed INTEGER NOT NULL DEFAULT 0,
    items_pulled INTEGER NOT NULL DEFAULT 0,
    conflicts_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_cost_items (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    project_id TEXT NOT NULL REFERENCES projects(id),
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    estimated_amount INTEGER NOT NULL DEFAULT 0,
    actual_amount INTEGER,
    status TEXT NOT NULL DEFAULT 'planned',
    paid_at INTEGER,
    notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS finance_transactions (
    id TEXT PRIMARY KEY NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by_device_id TEXT NOT NULL,
    deleted_at INTEGER,
    tx_type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    tx_date TEXT NOT NULL,
    project_id TEXT REFERENCES projects(id),
    cost_item_id TEXT REFERENCES plan_cost_items(id)
);

CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at);
CREATE INDEX IF NOT EXISTS idx_tasks_due_status ON tasks(due_at, status, deleted_at);
CREATE INDEX IF NOT EXISTS idx_tasks_updated ON tasks(updated_at);
CREATE INDEX IF NOT EXISTS idx_subtasks_task ON subtasks(task_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_subtasks_updated ON subtasks(updated_at);
CREATE INDEX IF NOT EXISTS idx_events_range ON calendar_events(start_at, end_at, deleted_at);
CREATE INDEX IF NOT EXISTS idx_events_updated ON calendar_events(updated_at);
CREATE INDEX IF NOT EXISTS idx_notes_date ON daily_notes(note_date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_notes_updated ON daily_notes(updated_at);
CREATE INDEX IF NOT EXISTS idx_note_links_note ON note_links(daily_note_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_note_links_updated ON note_links(updated_at);
CREATE INDEX IF NOT EXISTS idx_reminders_time ON reminders(remind_at, deleted_at);
CREATE INDEX IF NOT EXISTS idx_reminders_updated ON reminders(updated_at);
CREATE INDEX IF NOT EXISTS idx_cost_items_project ON plan_cost_items(project_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_cost_items_updated ON plan_cost_items(updated_at);
CREATE INDEX IF NOT EXISTS idx_finance_date ON finance_transactions(tx_date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_finance_project ON finance_transactions(project_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_finance_updated ON finance_transactions(updated_at);
"#;

pub fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(SCHEMA_SQL)?;
    conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    Ok(())
}
