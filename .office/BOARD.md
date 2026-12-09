# Office Kanban Board

> Task IDs: `T-XX` (Web/App) · `C-XX` (Creative) · `R-XX` (Research/Paper) · `H-XX` (Hybrid/Ops)

## Waiting CEO
- _(none)_

## In Progress
- _(none)_

## In Review
- _(none)_

## Backlog
- _(none)_

## Done
- [x] **T-10** | Slice 10 (v0.3.0): 4-Pillar Monthly Recap (`recap.rs` + IPC) + Full-Preview Modal & A4 Native Print-to-PDF (`@media print`), Monogram D Brand Icon & Collapsible Sidebar | Owner: `office-builder` | AC: Rust 24/24, Clippy 0 warnings, Vitest 9/9, `DailyPlan.exe` (17.40 MB) rebuilt
- [x] **T-09** | Slice 9 (v0.2.0): Plans & Tasks Cost Items UI, Bento Finance Tab, Today Dual-Progress Integration & `DailyPlan.exe` Rebuild | Owner: `office-builder` | AC: Vitest 8/8, `tsc` + Vite 0 errors, `DailyPlan.exe` (17.37 MB) rebuilt with embedded v0.2.0 UI
- [x] **T-08** | Slice 8 (v0.2.0): SQLite Schema v2 (`plan_cost_items`, `finance_transactions`), Rust Core `finance.rs`, Atomic Paid→Expense, LAN Sync & Backup integration | Owner: `office-builder` | AC: `cargo test -j 2` 23/23, `clippy -- -D warnings` 0 warnings, v1→v2 migration & idempotency verified
- [x] **T-07** | Slice 7: Local Backup/Restore, Windows `.exe` Packaging & GitHub Actions Android `.apk` Pipeline | Owner: `office-devops` + `office-qa-reviewer` | AC: `cargo test` 20/20, Vitest 7/7, `dailyplan-tauri.exe` (15.64 MB) built, `.github/workflows/build-android.yml` & `README.md` ready
- [x] **T-06** | Slice 6: Encrypted Same-Subnet LAN Sync Engine (Same-Subnet Guard, PIN Pairing, AES-256-GCM Delta Sync, Daily Notes Conflict Copy) | Owner: `office-builder` + `office-security` | AC: `cargo test -j 2` 19/19, `cargo check -j 2` 0 errors, Vitest 6/6, `tsc` + Vite build pass
- [x] **T-05** | Slice 5: Native Local Notifications (Android `tauri-plugin-notification` + Windows tray scheduler) | Owner: `office-builder` | AC: `cargo test -j 2` 16/16, `cargo check -j 2` 0 errors, Vitest 5/5, `tsc` + Vite build pass
- [x] **T-04** | Slice 4: Integrated Calendar View (Month / Week / Day) | Owner: `office-builder` | AC: `cargo test -j 2` 14/14, `cargo check -j 2` 0 errors, Vitest 4/4, `tsc` + Vite build pass
- [x] **T-03** | Slice 3: Daily Notes, Relational Links (`note_links`) & Today Dashboard | Owner: `office-builder` | AC: `cargo test -j 2` 12/12, `cargo check -j 2` 0 errors, Vitest 3/3, `tsc` + Vite build pass
- [x] **T-02** | Slice 2: Projects, Tasks, Subtasks & Recurrence Engine (`dailyplan-core` + IPC + UI) | Owner: `office-builder` | AC: `cargo test -j 2` 9/9, `cargo check -j 2` 0 errors, Vitest 3/3, `tsc` + Vite build pass
- [x] **T-01** | Slice 1 (Rust/Tauri v2): `dailyplan-core` SQLite 10-table foundation + UUID v7 + Adaptive React/TS Tauri v2 shell | Owner: `office-builder` | AC: `cargo test -j 2` 4/4, `cargo check -j 2` 0 errors, Vitest 2/2, `tsc` + Vite build pass
- [x] **H-02** | Re-evaluate hardware constraints (8 GB RAM, thermal limits) & pivot to Tauri v2 (`ADR-06`), remove Flutter SDK | Owner: `office-pm` | AC: Flutter removed, `MASTER_PLAN.md` & `.office/` synced
- [x] **H-01** | Freeze end-to-end `docs/MASTER_PLAN.md` with CEO | Owner: `office-pm` | AC: App named DailyPlan, 7-slice roadmap approved
- [x] **H-00** | Onboard project into Agent Office (`.office/` initialized) | Owner: `office-librarian` | AC: All 5 `.office/` files created with complete 13-role roster
