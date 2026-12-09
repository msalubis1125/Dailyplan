use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::id::{next_id, now_utc_ms};
use crate::schema::{self, SCHEMA_VERSION};

const KEY_DEVICE_ID: &str = "device_id";
const KEY_DEVICE_NAME: &str = "device_name";
const KEY_THEME_MODE: &str = "theme_mode";
const KEY_ANDROID_APK_PATH: &str = "android_apk_path";

#[derive(Debug, Error)]
pub enum CoreError {
    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("invalid input: {0}")]
    InvalidInput(String),
}

pub type CoreResult<T> = Result<T, CoreError>;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseSummary {
    pub projects: i64,
    pub tasks: i64,
    pub subtasks: i64,
    pub events: i64,
    pub daily_notes: i64,
    pub reminders: i64,
    pub sync_peers: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppOverview {
    pub device_id: String,
    pub device_name: String,
    pub theme_mode: String,
    pub schema_version: i32,
    pub table_count: i32,
    pub summary: DatabaseSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRecord {
    pub id: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub updated_by_device_id: String,
    pub deleted_at: Option<i64>,
    pub title: String,
    pub description: String,
    pub color_hex: String,
    pub icon_name: String,
    pub status: String,
    pub target_date: Option<i64>,
}

pub struct Database {
    conn: Connection,
}

impl Database {
    pub fn open_file(path: &Path) -> CoreResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| CoreError::InvalidInput(format!("cannot create db dir: {e}")))?;
        }
        let conn = Connection::open(path)?;
        schema::migrate(&conn)?;
        Ok(Self { conn })
    }

    pub fn open_in_memory() -> CoreResult<Self> {
        let conn = Connection::open_in_memory()?;
        schema::migrate(&conn)?;
        Ok(Self { conn })
    }

    pub(crate) fn conn(&self) -> &Connection {
        &self.conn
    }

    pub fn schema_version(&self) -> i32 {
        SCHEMA_VERSION
    }

    pub fn table_names(&self) -> CoreResult<Vec<String>> {
        let mut stmt = self.conn.prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_or_create_device_id(&self) -> CoreResult<String> {
        if let Some(id) = self.get_setting(KEY_DEVICE_ID)? {
            if !id.is_empty() {
                return Ok(id);
            }
        }
        let id = next_id();
        self.set_setting(KEY_DEVICE_ID, &id)?;
        Ok(id)
    }

    pub fn get_device_name(&self) -> CoreResult<String> {
        if let Some(name) = self.get_setting(KEY_DEVICE_NAME)? {
            if !name.is_empty() {
                return Ok(name);
            }
        }
        let default_name = if cfg!(target_os = "android") {
            "Android Phone"
        } else {
            "Windows Laptop"
        };
        self.set_setting(KEY_DEVICE_NAME, default_name)?;
        Ok(default_name.to_string())
    }

    pub fn set_device_name(&self, name: &str) -> CoreResult<String> {
        let cleaned = name.trim();
        if cleaned.is_empty() {
            return Err(CoreError::InvalidInput(
                "device name cannot be empty".to_string(),
            ));
        }
        self.set_setting(KEY_DEVICE_NAME, cleaned)?;
        Ok(cleaned.to_string())
    }

    pub fn get_theme_mode(&self) -> CoreResult<String> {
        Ok(self
            .get_setting(KEY_THEME_MODE)?
            .unwrap_or_else(|| "system".to_string()))
    }

    pub fn set_android_apk_path(&self, raw_path: &str) -> CoreResult<Option<String>> {
        let trimmed = raw_path.trim();
        if trimmed.is_empty() {
            self.conn.execute(
                "DELETE FROM app_settings WHERE key = ?1",
                params![KEY_ANDROID_APK_PATH],
            )?;
            return self.resolve_android_apk_path();
        }
        let p = Path::new(trimmed);
        let is_apk = p
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("apk"))
            .unwrap_or(false);
        if !is_apk {
            return Err(CoreError::InvalidInput(
                "file path must point to an .apk file".to_string(),
            ));
        }
        if !p.is_file() {
            return Err(CoreError::InvalidInput(format!(
                "APK file not found at: {trimmed}"
            )));
        }
        self.set_setting(KEY_ANDROID_APK_PATH, trimmed)?;
        Ok(Some(trimmed.to_string()))
    }

    /// Returns the configured `.apk` path if valid, or auto-detects any `.apk`
    /// placed beside `DailyPlan.exe` or in the current working directory.
    pub fn resolve_android_apk_path(&self) -> CoreResult<Option<String>> {
        if let Some(saved) = self.get_setting(KEY_ANDROID_APK_PATH)? {
            let trimmed = saved.trim();
            if !trimmed.is_empty() && Path::new(trimmed).is_file() {
                return Ok(Some(trimmed.to_string()));
            }
        }
        let mut search_dirs = Vec::new();
        if let Ok(exe) = std::env::current_exe() {
            if let Some(parent) = exe.parent() {
                search_dirs.push(parent.to_path_buf());
            }
        }
        if let Ok(cwd) = std::env::current_dir() {
            if !search_dirs.contains(&cwd) {
                search_dirs.push(cwd);
            }
        }
        for dir in search_dirs {
            if let Ok(entries) = std::fs::read_dir(dir) {
                let mut apks: Vec<std::path::PathBuf> = entries
                    .filter_map(|e| e.ok().map(|x| x.path()))
                    .filter(|p| {
                        p.is_file()
                            && p.extension()
                                .and_then(|e| e.to_str())
                                .map(|e| e.eq_ignore_ascii_case("apk"))
                                .unwrap_or(false)
                    })
                    .collect();
                apks.sort();
                if let Some(found) = apks.pop() {
                    return Ok(Some(found.to_string_lossy().to_string()));
                }
            }
        }
        Ok(None)
    }

    pub fn set_theme_mode(&self, mode: &str) -> CoreResult<String> {
        let normalized = match mode {
            "light" | "dark" | "system" => mode,
            _ => {
                return Err(CoreError::InvalidInput(format!(
                    "unsupported theme mode: {mode}"
                )))
            }
        };
        self.set_setting(KEY_THEME_MODE, normalized)?;
        Ok(normalized.to_string())
    }

    pub fn get_summary(&self) -> CoreResult<DatabaseSummary> {
        self.conn
            .query_row(
                r#"
                SELECT
                    (SELECT COUNT(*) FROM projects WHERE deleted_at IS NULL),
                    (SELECT COUNT(*) FROM tasks WHERE deleted_at IS NULL),
                    (SELECT COUNT(*) FROM subtasks WHERE deleted_at IS NULL),
                    (SELECT COUNT(*) FROM calendar_events WHERE deleted_at IS NULL),
                    (SELECT COUNT(*) FROM daily_notes WHERE deleted_at IS NULL),
                    (SELECT COUNT(*) FROM reminders WHERE deleted_at IS NULL),
                    (SELECT COUNT(*) FROM sync_peers)
                "#,
                [],
                |row| {
                    Ok(DatabaseSummary {
                        projects: row.get(0)?,
                        tasks: row.get(1)?,
                        subtasks: row.get(2)?,
                        events: row.get(3)?,
                        daily_notes: row.get(4)?,
                        reminders: row.get(5)?,
                        sync_peers: row.get(6)?,
                    })
                },
            )
            .map_err(CoreError::from)
    }

    pub fn get_overview(&self) -> CoreResult<AppOverview> {
        let device_id = self.get_or_create_device_id()?;
        let device_name = self.get_device_name()?;
        let theme_mode = self.get_theme_mode()?;
        let summary = self.get_summary()?;
        let table_count = self.table_names()?.len() as i32;
        Ok(AppOverview {
            device_id,
            device_name,
            theme_mode,
            schema_version: self.schema_version(),
            table_count,
            summary,
        })
    }

    /// Foundation project CRUD + soft-delete tombstone + delta query for Slice 1 verification.
    pub fn upsert_project(&self, project: &ProjectRecord) -> CoreResult<()> {
        self.conn.execute(
            r#"
            INSERT INTO projects (
                id, created_at, updated_at, updated_by_device_id, deleted_at,
                title, description, color_hex, icon_name, status, target_date
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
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
                project.id,
                project.created_at,
                project.updated_at,
                project.updated_by_device_id,
                project.deleted_at,
                project.title,
                project.description,
                project.color_hex,
                project.icon_name,
                project.status,
                project.target_date,
            ],
        )?;
        Ok(())
    }

    pub fn soft_delete_project(
        &self,
        id: &str,
        device_id: &str,
        deleted_at_ms: Option<i64>,
    ) -> CoreResult<()> {
        let ts = deleted_at_ms.unwrap_or_else(now_utc_ms);
        self.conn.execute(
            "UPDATE projects SET deleted_at = ?1, updated_at = ?1, updated_by_device_id = ?2 WHERE id = ?3",
            params![ts, device_id, id],
        )?;
        Ok(())
    }

    pub fn list_active_projects(&self) -> CoreResult<Vec<ProjectRecord>> {
        let mut stmt = self.conn.prepare(
            r#"
            SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                   title, description, color_hex, icon_name, status, target_date
            FROM projects
            WHERE deleted_at IS NULL
            ORDER BY created_at DESC
            "#,
        )?;
        let rows = stmt
            .query_map([], map_project_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_project_deltas_since(&self, since_utc_ms: i64) -> CoreResult<Vec<ProjectRecord>> {
        let mut stmt = self.conn.prepare(
            r#"
            SELECT id, created_at, updated_at, updated_by_device_id, deleted_at,
                   title, description, color_hex, icon_name, status, target_date
            FROM projects
            WHERE updated_at > ?1
            ORDER BY updated_at ASC
            "#,
        )?;
        let rows = stmt
            .query_map(params![since_utc_ms], map_project_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    fn get_setting(&self, key: &str) -> CoreResult<Option<String>> {
        self.conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = ?1",
                params![key],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(CoreError::from)
    }

    fn set_setting(&self, key: &str, value: &str) -> CoreResult<()> {
        self.conn.execute(
            "INSERT INTO app_settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }
}

fn map_project_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProjectRecord> {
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
}
