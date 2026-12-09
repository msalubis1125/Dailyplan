use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

/// Generates a time-ordered RFC 9562 UUID v7 string for conflict-free offline IDs.
pub fn next_id() -> String {
    Uuid::now_v7().to_string()
}

/// Returns current UTC timestamp in milliseconds since Unix epoch.
pub fn now_utc_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}
