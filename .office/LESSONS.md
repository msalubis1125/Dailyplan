# Episodic Lessons & Post-Mortems

> Keep under **50 lines**. Capture recurring bugs, gotchas, and review feedback by module so `Context Capsule` injects them before touching the same area again.

| ID | Module / Area | Root Cause / Pitfall | Guardrail / Proven Fix |
| :--- | :--- | :--- | :--- |
| `L-01` | Toolchain / Windows | `flutter` not in PATH on fresh machine | Check `C:\src\flutter\bin` or prepend to `$env:Path` before running `flutter`/`dart` commands |
| `L-02` | Android Alarms | Android 14+ (API 34) denies `SCHEDULE_EXACT_ALARM` by default | Always check `canScheduleExactAlarms()`, prompt via `ACTION_REQUEST_SCHEDULE_EXACT_ALARM`, and provide inexact fallback |
| `L-03` | LAN Sync | Same-Wi-Fi devices do not share identical private IPs; AP Isolation can block peers | Enforce bitwise same-subnet check `(localIp & mask) == (remoteIp & mask)` + encrypted pairing; support Mobile Hotspot fallback |
| `L-04` | Flutter 3.50 + Drift Tests | `flutter/material.dart` deprecated for `material_ui`; `runAsync(() => db.close())` deadlocks on Drift `StreamQueryStore` `Timer.zero` in `FakeAsync` | Superseded by `ADR-06` migration to Rust/Tauri v2 |
| `L-05` | Low-RAM (8 GB) & Thermal Safety | Uncapped `cargo` parallel jobs & full DWARF debug symbols spike CPU temps and OOM 8 GB RAM laptops | Pin `build.jobs = 2` in `.cargo/config.toml`, set `[profile.dev] debug = 0`, keep business logic in fast-testing `crates/dailyplan-core`, offload Android `.apk` builds to GitHub Actions |
