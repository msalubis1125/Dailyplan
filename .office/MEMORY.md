# Project Living Memory

> Keep this file under **100 lines**. Move durable rationale to `DECISIONS.md`.

## 1. Current Snapshot
**DailyPlan v0.3.0 (SHIPPED):** All 10 Slices (`T-01`..`T-10`) are complete — including Target Plans + Personal Finance (`i64` IDR, Atomic Paid→Expense, Funding Readiness), **4-Pillar Monthly Recap + Native A4 Print-to-PDF**, **Monogram D** brand logo & app icon, collapsible sidebar, 9-table LWW LAN Sync & Backup JSON, and standalone `DailyPlan.exe` (17.40 MB). Rust tests: **24/24**, Clippy: **0 warnings**, Vitest: **9/9**, Vite build: **0 errors**.

## 2. Active Focus & Blockers
- **Focus:** v0.2.0 complete & ready for live use on Windows (`DailyPlan.exe`) and Android `.apk` build via GitHub Actions.
- **Blockers:** None.

## 3. Key Architecture / Methodology Map
- `docs/MASTER_PLAN.md` — Frozen Single Source of Truth (v0.1.0 + Section 9 v0.2.0)
- `crates/dailyplan-core/src/` — `schema.rs` (v2, 12 tables), `id.rs`, `db.rs`, `recurrence.rs`, `tasks.rs`, `finance.rs`, `recap.rs`, `notes.rs`, `calendar.rs`, `reminders.rs`, `backup.rs`, `sync/{network,crypto,engine,transport}.rs`
- `src-tauri/src/lib.rs` — Tauri v2 IPC + `tauri-plugin-notification` + Windows 15s reminder scheduler + `LanSyncServer` (port 47831)
- `src/` — `App.tsx` (6 tabs + collapsible sidebar), `components/{BrandLogo,TodayView,DailyProgressRings,TasksProjectsView,CalendarView,DailyNotesView,FinanceView,MonthlyRecapModal,RemindersPanel,SyncPanel,BackupPanel}.tsx`, `lib/{ipc,dates,notifications}.ts`
- `.github/workflows/build-android.yml` — Cloud Android `.apk` build workflow (0 GB Android SDK/NDK locally)
- `README.md` & `PROGRESS.md` — Usage, build, and release handoff docs

## 4. Known Issues / Gotchas
- `.cargo/config.toml` caps `jobs = 2` and `Cargo.toml` sets `[profile.dev] debug = 0` for 8 GB RAM / cool CPU.
- Windows Defender Firewall will prompt once for Private Network access on port `47831`.
- On public Wi-Fi with AP Isolation, use Mobile Hotspot (0 internet quota) to keep both devices on the same private subnet.

## 5. Next Immediate Step
User can run `DailyPlan.exe` directly on Windows to test v0.2.0 Target Plans + Finance, or push to their private GitHub repo to trigger `.github/workflows/build-android.yml` for the Android `.apk`.
