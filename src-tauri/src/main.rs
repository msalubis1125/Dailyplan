#![cfg_attr(
    any(not(debug_assertions), feature = "custom-protocol"),
    windows_subsystem = "windows"
)]

fn main() {
    dailyplan_tauri_lib::run();
}
