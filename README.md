# dailyPlan (v0.3.0)

Local-first daily planner, Target Plans, personal finance (`i64` IDR), daily notes, calendar, 4-pillar Monthly Recap + Print PDF, and native notifications with **zero cloud server** and **encrypted same-subnet LAN sync** between **Windows** and **Android**.

> **Panduan Lengkap (Bahasa Indonesia):** Lihat [docs/USER_GUIDE.md](docs/USER_GUIDE.md) atau buka langsung secara offline di dalam aplikasi melalui **Settings → User Guide**.

## Architecture
- **Rust Core (`crates/dailyplan-core`):** SQLite (`rusqlite`, Schema v2 · 12 tables, WAL + FK), UUID v7, Gregorian Recurrence Engine, Target Plans & Personal Finance (`finance.rs`, atomic Paid→Expense & Funding Readiness), 4-Pillar Monthly Recap (`recap.rs`), Today Dashboard, Calendar Range Engine, Reminders Scheduler, Local Backup/Restore, and Same-Subnet LAN Sync Engine (bitwise RFC 1918 guard, 6-digit PIN pairing, AES-256-GCM + AAD, 60s clock-skew check, 9-table LWW + Daily Notes Conflict Copy).
- **Tauri v2 Shell (`src-tauri/`):** Lightweight native desktop/mobile wrapper + `tauri-plugin-notification` + local peer HTTP server (port `47831`).
- **Adaptive Frontend (`src/`):** React 19 + TypeScript + Vite (Collapsible 6-tab Sidebar on desktop `>= 720px`, 6-tab BottomNav on mobile `< 720px`, System/Light/Dark themes, A4 `@media print` Monthly Recap PDF, Offline User Guide).

## Local Development (8 GB RAM / Cool-CPU Tuned)
`.cargo/config.toml` pins `jobs = 2` and `Cargo.toml` sets `[profile.dev] debug = 0` to keep local builds cool and low-RAM.

```powershell
# 1. Install frontend packages
npm install

# 2. Run Rust core unit & 2-peer TCP sync tests
cargo test -j 2 -p dailyplan-core

# 3. Run frontend unit tests & production bundle
npm test
npm run build

# 4. Run Windows desktop app locally
npm run tauri dev

# 5. Build Windows installer (.exe / NSIS)
npm run tauri build
```

## Building Android `.apk` Without Installing Android SDK Locally
Push this repository to your **private GitHub repo**, open the **Actions** tab, and manually run **Build Android APK (DailyPlan)** (`.github/workflows/build-android.yml`). Download the generated `.apk` from the workflow artifacts and sideload it onto your Android phone.

## LAN Sync Tips
- Both devices must be connected to the **same Wi-Fi / local subnet** (`(localIp & netmask) == (remoteIp & netmask)`).
- On public/office Wi-Fi with **AP Isolation**, turn on your phone's **Mobile Hotspot** and connect your laptop to it (uses 0 internet quota and places both devices on the same private subnet).
- On Windows first launch, allow **Private Network** access in Windows Defender Firewall for port `47831`.
