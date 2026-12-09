# Decision Log (ADR & Research Decisions)

> Append-only record. Use `ADR-XX` for software/architecture decisions and `RDL-XX` for research/methodology decisions.

| ID | Date | Decision | Context & Rationale | Alternatives Rejected |
| :--- | :--- | :--- | :--- | :--- |
| `ADR-00` | 2026-12-08 | Adopt Agent Office `.office/` workspace convention | Keep persistent memory, board, and decision rationale versioned inside the project | Ad-hoc chat notes (lost across sessions) |
| `ADR-01` | 2026-12-08 | Dual-App Local-First architecture (Windows + Android) | Full offline usability and reliable native local notifications on both devices with zero cloud server | Laptop Local Hub + Mobile PWA (weak background notifications & offline dependency) |
| `ADR-02` | 2026-12-08 | Single-codebase Flutter (Dart) + Drift SQLite | Native performance on Windows & Android, mature SQLite & local notification ecosystem, single schema | Tauri v2 (harder Android exact-alarm integration), Dual-Codebase (2x maintenance) |
| `ADR-03` | 2026-12-08 | Same-Subnet LAN Guard + QR/PIN Pairing + AES-256-GCM | Fulfills zero-server & same-network restriction while protecting data on shared Wi-Fi and working 100% offline | Public IP check only (requires internet), unencrypted LAN HTTP (unsafe on shared Wi-Fi) |
| `ADR-04` | 2026-12-08 | Relational SQLite schema with UUID v7, tombstones & hybrid conflict resolution | Structured Tasks/Projects/Events/Notes with clean links; LWW for structured records + Conflict Copy for Daily Notes | Pure Markdown files (slower relational calendar/filter queries), pure LWW on notes (risk of losing journal edits) |
| `ADR-05` | 2026-12-08 | Personal distribution first (`.exe` & sideload `.apk`) | Faster iteration and direct use; still follow `SCHEDULE_EXACT_ALARM` best practices for future store compatibility | Immediate Google Play / Microsoft Store release |
| `ADR-06` | 2026-12-08 | Migrate stack from Flutter to Tauri v2 (Rust + React/TS) with GitHub Actions Android APK build | Laptop max 8 GB RAM & CPU overheats on Flutter/Dart `build_runner`/analyzer; Rust (`1.99.0`) & Node (`v24`) already installed; `.cargo/config.toml` `jobs=2` + `debug=0` keeps builds cool and low-RAM; GitHub Actions private repo avoids 4 GB local Android SDK/NDK | Continuing Flutter (heavy RAM/disk/thermal load), local Android NDK compilation on 8 GB laptop |
| `ADR-07` | 2026-12-09 | Unify Target Plans into Projects + add integer-IDR Personal Finance (Schema v2, synced over LAN) | Eliminates concept duplication between Projects and Target Plans; `i64` IDR amounts avoid floating-point rounding bugs; marking a Cost Item `paid` atomically records a linked Expense and computes Funding Readiness against Net Balance; backward-compatible LAN Sync & Backup via `#[serde(default)]` | Separate Target Plans entity (duplicative), multi-wallet double-entry accounting (too heavy for <5s mobile entry) |

## ADR-08 — v0.3.0 Monthly Recap & Native Print-to-PDF (CEO Locked)
- **Status:** Accepted
- **Decisions:**
  1. **Placement:** Accessible via "Monthly Recap" full-preview modal from **Today** and **Finance** headers (navigation stays lean at 6 tabs).
  2. **PDF Engine:** Native `@media print` A4 stylesheet + `window.print()` (0 KB added dependencies, crisp vector text, works offline on Windows & Android).
  3. **Report Scope:** All 4 pillars — Finance & Transaction Ledger (`i64` IDR), Target Plans dual progress (tasks + budget), Tasks & Calendar productivity, and Daily Notes & Mood consistency.
- **Schema Impact:** None (reuses Schema v2, zero migration needed).
