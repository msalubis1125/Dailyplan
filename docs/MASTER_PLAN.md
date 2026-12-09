# Master Plan — DailyPlan (Local-First Daily Planner, Notes, Calendar & LAN Sync)

> **Status Dokumen:** `FROZEN — DISETUJUI PENGGUNA (FASE 2 AKTIF · MIGRASI RUST/TAURI V2)`
> **Target Platform:** Windows (Desktop `.exe`/NSIS lokal) + Android (`.apk` via GitHub Actions private repo)
> **Arsitektur Inti:** Dual-App Local-First (Zero Cloud Server) + Encrypted Same-Subnet LAN Sync
> **Tech Stack:** Tauri v2 (Rust Core `crates/dailyplan-core` + `rusqlite` SQLite + `axum`/`tokio` Local HTTP/WS + `aes-gcm`) & React + TypeScript + Vite (Minimal UI)
> **Batasan Hardware Dev:** Laptop RAM maks. 8 GB & CPU cepat panas → `.cargo/config.toml` (`jobs = 2`), dev profile `debug = 0`, 0 GB Android SDK/NDK lokal.

---

## 1. Ringkasan Proyek & Keputusan Terkunci

| Dimensi | Keputusan Pengguna (Decision Gate 1 & 2) |
| :--- | :--- |
| **Tujuan Utama** | Aplikasi manajemen kegiatan harian, catatan harian, tugas, proyek, kalender, dan notifikasi lintas Laptop & HP **tanpa server cloud**. |
| **Platform** | **Windows** (Laptop) + **Android** (HP). |
| **Aturan Jaringan ("IP Sama")** | **Satu jaringan Wi-Fi / Subnet lokal yang sama** + **Device Pairing terenkripsi** (100% bisa jalan offline tanpa internet). |
| **Arsitektur** | **Dual-App Local-First:** Masing-masing perangkat memiliki database SQLite lokal penuh & notifikasi native OS. |
| **Gaya Produk** | **Terstruktur & Relasional:** Task, Subtask, Project, Calendar Event, dan Daily Note terpisah rapi namun saling terhubung. |
| **Tech Stack** | **Tauri v2 (Rust + React/TypeScript)** — Single Codebase + Shared Rust Core (`crates/dailyplan-core`) & SQLite (`rusqlite`). |
| **Batasan Perangkat & Build** | Laptop RAM maks. 8 GB & CPU cepat panas → `jobs = 2`, dev `debug = 0`, dev harian 100% lokal Windows, build `.apk` Android via GitHub Actions pada private repo. |
| **Perilaku Sync** | **Auto-sync** saat aplikasi terbuka di Wi-Fi/subnet yang sama + **tombol Sync manual**; **Conflict Copy** untuk catatan harian. |
| **Kalender & Notifikasi (MVP)** | Kalender (Bulan / Minggu / Hari) + Notifikasi lokal Task/Event + Pengulangan (*Recurring* harian/mingguan/bulanan). |
| **Distribusi Awal** | Penggunaan pribadi (`.exe` Windows & sideload `.apk` Android). |

---

## 2. Referensi Aturan, Kebijakan Platform & Standar Terverifikasi

1. **Android Runtime Notification Permission (`POST_NOTIFICATIONS`)**
   - *Sumber:* Android Developers — Notification runtime permission (Android 13 / API 33+).
   - *Implikasi:* Wajib meminta izin `POST_NOTIFICATIONS` saat onboarding/pertama kali mengaktifkan pengingat agar notifikasi dapat muncul di Android 13+.
2. **Android Exact Alarms (`SCHEDULE_EXACT_ALARM` vs `USE_EXACT_ALARM`)**
   - *Sumber:* Android Developers — Schedule alarms & Exact alarm permission policy (Android 14 / API 34+).
   - *Implikasi:* Pada Android 14+, `SCHEDULE_EXACT_ALARM` berstatus *denied by default*. Aplikasi harus mengecek `canScheduleExactAlarms()`, menyediakan tombol pintas ke Settings (`ACTION_REQUEST_SCHEDULE_EXACT_ALARM`), dan menyediakan *fallback* alarm inexact bila ditolak. Menggunakan `SCHEDULE_EXACT_ALARM` juga menjaga kompatibilitas jika kelak dirilis ke Google Play.
3. **Android Local Network Discovery (`NsdManager` & Local Network Protections)**
   - *Sumber:* Android Developers — Network Service Discovery (RFC 6763 DNS-SD / mDNS) & Android 17 (API 37) `ACCESS_LOCAL_NETWORK`.
   - *Implikasi:* Penemuan otomatis perangkat menggunakan mDNS/DNS-SD. Aplikasi harus siap menangani izin jaringan lokal pada Android versi terbaru serta menyediakan *fallback* input IP lokal / scan QR jika mDNS diblokir router.
4. **Windows Defender Firewall (Private Network Profile)**
   - *Implikasi:* Listener lokal di Windows memerlukan izin Firewall untuk profil jaringan *Private*. Aplikasi harus menampilkan panduan singkat bila koneksi dari HP ditolak oleh firewall Windows.
5. **Private Network Subnets (RFC 1918)**
   - *Implikasi:* Validasi *Same Subnet* dilakukan dengan operasi bitwise `(localIp & subnetMask) == (remoteIp & subnetMask)` pada interface jaringan aktif (Wi-Fi / LAN / Hotspot).

---

## 3. Perspektif Produk & Scope

### A. Cakupan MVP (Fase Implementasi Pertama)
1. **Today Dashboard:** Ringkasan jadwal hari ini, daftar tugas jatuh tempo/overdue, quick-add tugas/kegiatan, dan pintasan catatan harian hari ini.
2. **Tasks & Subtasks:** CRUD tugas, prioritas (`Low`, `Medium`, `High`, `Urgent`), status (`Todo`, `In Progress`, `Done`, `Archived`), due date & time, subtasks checklist, tag, dan aturan pengulangan (*Daily, Weekly, Monthly*).
3. **Projects:** Pengelompokan tugas, kegiatan, dan catatan berdasarkan proyek, lengkap dengan warna/ikon, target selesai, dan persentase progres otomatis.
4. **Daily Notes (Jurnal Harian):** Catatan terstruktur per tanggal (`YYYY-MM-DD`) dengan relasi langsung (*links*) ke Task, Project, atau Event pada hari tersebut + pencarian teks cepat.
5. **Calendar View:** Tampilan **Bulan, Minggu, dan Hari** yang menggabungkan `calendar_events`, deadline `tasks`, serta indikator keberadaan `daily_notes`.
6. **Local Notifications:** Pengingat lokal terjadwal di Windows & Android untuk `tasks` dan `calendar_events` (tetap berjalan offline).
7. **Encrypted Same-Subnet LAN Sync:** Pairing via QR Code / PIN 6 digit, penemuan otomatis via mDNS, auto-sync saat aplikasi dibuka di jaringan yang sama, tombol Sync manual, serta tampilan log sinkronisasi & resolusi konflik.
8. **Local Backup & Restore:** Ekspor & impor database lokal (format terenkripsi/JSON) untuk keamanan data jangka panjang karena tidak ada cloud server.

### B. Non-Goals MVP (Fase Lanjutan / Backlog)
- Sinkronisasi cloud / server eksternal.
- Kolaborasi multi-user.
- Dukungan iOS / macOS / Web.
- Import/Export `.ics` (Google/Outlook Calendar).
- Background sync berkala di Android saat aplikasi ditutup penuh.
- Lampiran file berat (foto/video/PDF besar) di dalam catatan.

### C. Alur Pengguna Inti (*User Journeys*)
1. **Pairing Pertama Kali:** Buka menu *Sync & Devices* di Windows → tampilkan QR Pairing → scan lewat HP Android di Wi-Fi yang sama → perangkat saling bertukar kunci terenkripsi & melakukan sinkronisasi awal penuh.
2. **Aktivitas Harian Offline:** Saat di luar rumah, pengguna mencatat tugas/jurnal di HP Android (notifikasi tetap berjalan lokal). Saat pulang dan tersambung ke Wi-Fi yang sama dengan Laptop, aplikasi mendeteksi peer via mDNS lalu menyinkronkan delta secara otomatis.
3. **Fallback Wi-Fi Publik (*AP Isolation*):** Jika Wi-Fi kantor/kafe memblokir komunikasi antar-perangkat, pengguna menyalakan Mobile Hotspot HP → Laptop konek ke Hotspot → kedua perangkat otomatis berada di subnet lokal yang sama (0 kuota internet) dan langsung bisa sync.

---

## 4. Perspektif Arsitektur & Protokol LAN Sync

```mermaid
flowchart LR
    subgraph WIN["Laptop (Windows App - Flutter)"]
        WUI["Adaptive Desktop UI"]
        WDB[("SQLite / Drift DB")]
        WNOTIF["Windows Local Notifications"]
        WSYNC["LAN Sync Engine<br/>(HTTP/WS + mDNS + Same-Subnet Guard)"]
        WUI <--> WDB
        WDB --> WNOTIF
        WDB <--> WSYNC
    end

    subgraph AND["HP (Android App - Flutter)"]
        AUI["Adaptive Mobile UI"]
        ADB[("SQLite / Drift DB")]
        ANOTIF["Android Exact Alarm & Notifications"]
        ASYNC["LAN Sync Engine<br/>(HTTP/WS + mDNS + Same-Subnet Guard)"]
        AUI <--> ADB
        ADB --> ANOTIF
        ADB <--> ASYNC
    end

    WSYNC <-->|"Same Local Subnet Only<br/>AES-256-GCM + HMAC Pairing"| ASYNC
```

### A. Keamanan & Pembatasan Same-Subnet
1. **Strict Subnet Guard:**
   - Listener hanya bind ke alamat IPv4 jaringan lokal aktif (bukan interface publik/VPN tak dikenal).
   - Setiap request masuk diverifikasi: `(localIp & subnetMask) == (remoteIp & subnetMask)`. Request dari subnet berbeda langsung ditolak (`403 Forbidden`).
2. **Enkripsi & Autentikasi Mutual:**
   - Saat pairing (QR Code / PIN 6 digit dengan masa berlaku 2 menit), kedua perangkat membuat/bertukar `shared_secret` (256-bit) yang disimpan di *Secure Storage* OS (`flutter_secure_storage`).
   - Seluruh payload sync dienkripsi menggunakan **AES-256-GCM** dengan *nonce* unik + verifikasi `device_id` dan timestamp untuk mencegah *replay attack*.
3. **Clock Skew Check:**
   - Saat handshake sync, kedua perangkat membandingkan waktu UTC. Jika selisih > 60 detik, aplikasi menampilkan peringatan agar pengguna menyinkronkan jam perangkat (mencegah LWW keliru).

### B. Kontrak API Lokal (v1)
- `GET /api/v1/ping` — Validasi status peer, `device_id`, protokol versi, dan waktu UTC (tanpa membocorkan data).
- `POST /api/v1/pair/initiate` & `POST /api/v1/pair/confirm` — Pertukaran token pairing & kunci bersama.
- `POST /api/v1/sync/handshake` — Tukar `last_sync_cursor` masing-masing perangkat.
- `POST /api/v1/sync/delta` — Kirim dan terima batch perubahan terenkripsi sejak cursor terakhir.
- `WS /api/v1/live` — Kanal opsional saat kedua aplikasi sedang terbuka bersamaan di jaringan yang sama agar perubahan tersinkron secara *near-realtime*.

### C. Resolusi Konflik Offline
- Semua record menggunakan **UUID v7** (sortable & bebas tabrakan), `updated_at` (UTC ms), `updated_by_device_id`, dan `deleted_at` (*soft-delete/tombstone*).
- **Tasks, Subtasks, Projects, Calendar Events, Reminders:** *Last-Write-Wins (LWW)* berdasarkan `updated_at` UTC (tie-breaker deterministik memakai `device_id`).
- **Daily Notes (Teks Panjang):** Jika catatan pada `note_date` yang sama diubah di kedua perangkat sejak sync terakhir, versi lokal tetap disimpan dan versi dari peer disimpan sebagai **Conflict Copy** (ditandai di UI agar pengguna bisa menggabungkan/menghapus secara aman tanpa kehilangan tulisan).

---

## 5. Perspektif Data (Skema SQLite / Drift)

Semua tabel bisnis memiliki kolom sinkronisasi standar: `id TEXT PRIMARY KEY`, `created_at INTEGER`, `updated_at INTEGER`, `updated_by_device_id TEXT`, `deleted_at INTEGER NULL`.

1. **`projects`**: `title`, `description`, `color_hex`, `icon_name`, `status` (`active|completed|archived`), `target_date`.
2. **`tasks`**: `project_id` (FK nullable), `title`, `description`, `status` (`todo|in_progress|done|archived`), `priority` (`1..4`), `due_at` (UTC ms nullable), `completed_at`, `recurrence_rule` (JSON/RRULE sederhana: `daily|weekly|monthly`, interval, end_date).
3. **`subtasks`**: `task_id` (FK), `title`, `is_done`, `sort_order`.
4. **`calendar_events`**: `project_id` (FK nullable), `title`, `description`, `start_at`, `end_at`, `is_all_day`, `color_hex`, `recurrence_rule`.
5. **`daily_notes`**: `note_date` (`YYYY-MM-DD`), `title`, `content`, `mood`, `tags_json`, `is_conflict_copy` (BOOL), `conflict_source_device_id`.
6. **`note_links`**: `daily_note_id` (FK), `target_type` (`task|project|event`), `target_id`.
7. **`reminders`**: `target_type` (`task|event`), `target_id`, `remind_at` (UTC ms), `is_enabled`, `last_fired_at`.
8. **`sync_peers`** *(lokal, tidak ikut di-sync)*: `peer_device_id`, `peer_name`, `last_known_ip`, `last_known_port`, `last_sync_at`, `is_trusted`.
9. **`sync_logs`** *(lokal)*: `id`, `peer_device_id`, `started_at`, `finished_at`, `status`, `items_pushed`, `items_pulled`, `conflicts_count`, `error_message`.

**Indeks Kunci:**
- `idx_tasks_due_status` pada `(due_at, status, deleted_at)`
- `idx_events_range` pada `(start_at, end_at, deleted_at)`
- `idx_notes_date` pada `(note_date, deleted_at)`
- Indeks `(updated_at)` di seluruh tabel bisnis untuk query *delta sync* yang instan.

---

## 6. Perspektif UI/UX (Adaptive Windows + Android)

- **Navigasi Adaptif:**
  - **Windows (Desktop):** `NavigationRail` / Sidebar kiri + area kerja lebar (mendukung *split view* daftar & detail).
  - **Android (Mobile):** `BottomNavigationBar` 5 tab + tombol *Quick Add (+)* yang mudah dijangkau ibu jari.
- **5 Layar Utama:**
  1. **Today:** Ringkasan hari ini (Agenda Kalender + Tugas Jatuh Tempo + Kartu Catatan Hari Ini).
  2. **Tasks & Projects:** Daftar proyek di atas/sidebar + filter tugas (All, Today, Upcoming, Completed) + detail subtask & pengingat.
  3. **Calendar:** Toggle tampilan *Month / Week / Day* yang menampilkan Event, deadline Task, dan dot indikator Daily Note.
  4. **Daily Notes:** Daftar catatan per tanggal + editor bersih + panel relasi (*Linked Tasks/Projects*).
  5. **Sync & Settings:** Status jaringan lokal saat ini (IP & Subnet), daftar *Paired Devices*, tombol **Sync Now**, QR Pairing, Backup/Restore lokal, dan status izin notifikasi OS.
- **Indikator Sync Global:** Badge kecil di header (*Offline*, *Same Network Ready*, *Syncing...*, *Synced*, atau *Conflict Found*).

---

## 7. Perspektif Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
| :--- | :--- | :--- |
| **AP Isolation di Wi-Fi publik/kantor** | Laptop & HP satu Wi-Fi tapi paket LAN diblokir router. | Sediakan fallback **Mobile Hotspot** & input IP lokal manual di layar Sync. |
| **Perangkat hilang/rusak (Zero Server)** | Data hanya ada di lokal sehingga berisiko hilang permanen. | Wajib sertakan fitur **Local Export/Import Backup** (terenkripsi/JSON) di MVP. |
| **Android Battery Optimization / Doze** | Notifikasi pengingat telat atau tidak berbunyi. | Gunakan `SCHEDULE_EXACT_ALARM`, tampilkan banner status izin di Settings, dan re-schedule otomatis saat boot (`RECEIVE_BOOT_COMPLETED`). |
| **Windows Firewall memblokir port lokal** | HP tidak bisa menjangkau Laptop saat sync. | Dokumentasikan & tampilkan panduan izin Firewall *Private Network* + tes koneksi 1 klik (`ping`). |
| **Konflik edit catatan saat offline** | Tulisan harian di HP tertimpa versi Laptop. | Terapkan **Conflict Copy** khusus `daily_notes` + badge notifikasi resolusi konflik. |

---

## 8. Roadmap Slice Implementasi (Fase 2)

Setiap slice dikerjakan secara inkremental, teruji, dan bebas *dead UI*:

- **Slice 1 — Rust Core Workspace, SQLite 10-Table Foundation & Adaptive Tauri v2 Shell:** Setup Cargo workspace (`crates/dailyplan-core` + `src-tauri`) dengan `.cargo/config.toml` (`jobs = 2`, dev `debug = 0`), skema SQLite 10 tabel (`rusqlite`) + UUID v7 + unit test `cargo test`, serta React/TS adaptive shell (`Sidebar` desktop / `BottomNav` mobile, zero dead UI).
- **Slice 2 — Projects, Tasks, Subtasks & Recurrence Engine:** CRUD Projects, Tasks, Subtasks, filter/sortir, dan generator tugas berulang (*daily/weekly/monthly*) di `dailyplan-core` + UI terhubung via Tauri IPC.
- **Slice 3 — Daily Notes, Relational Links & Today Dashboard:** Editor catatan harian per tanggal, penautan ke Task/Project/Event (`note_links`), pencarian cepat, dan beranda **Today**.
- **Slice 4 — Integrated Calendar View:** Tampilan Kalender (Bulan, Minggu, Hari), CRUD `calendar_events`, dan integrasi visual deadline Task + indikator Daily Note.
- **Slice 5 — Native Local Notifications:** Penjadwalan notifikasi lokal via `tauri-plugin-notification` (Android `Schedule.at` + `POST_NOTIFICATIONS`) & Rust background scheduler + Windows tray toast.
- **Slice 6 — Encrypted Same-Subnet LAN Sync Engine:** Same-Subnet Guard bitwise, mDNS discovery, QR/PIN Pairing, AES-256-GCM delta sync (`axum`/`tokio`), auto-sync saat app terbuka, tombol Sync manual, dan Conflict Copy UI untuk Daily Notes.
- **Slice 7 — Local Backup/Restore, Windows Packaging & GitHub Actions Android `.apk` Pipeline:** Fitur Export/Import backup lokal, pengujian integrasi, build installer Windows lokal, serta workflow `.github/workflows/build-android.yml` untuk build `.apk` Android tanpa membebani laptop.

---

### Prasyarat Lingkungan Pengembangan (Terverifikasi)
- Rust (`rustc 1.99.0` `x86_64-pc-windows-msvc` & `cargo 1.99.0`) — *sudah terpasang*
- Node.js (`v24.18.0` & `npm 11.16.0`) — *sudah terpasang*
- Microsoft Edge WebView2 Runtime — *bawaan Windows*
- Android `.apk` build — *di-offload ke GitHub Actions private repo (0 GB install Android SDK/NDK di laptop)*

---

## 9. Ekspansi v0.2.0 — Target Plans & Personal Finance *(Integrated, Zero-Server)*

### Keputusan Terkunci (v0.2.0 Decision Gate)
- **Target Plan = Evolusi `Projects` (`Plans & Tasks`):** Tidak ada duplikasi konsep antara Project dan Target Plan. Setiap Plan dapat memiliki target harian (task harian/berulang/milestone yang langsung tampil di *Today*, *Calendar*, & *Activity Rings*) sekaligus daftar **Cost Items** (mis. *Test TOEFL Rp 300.000*; *Project Sistem: Develop, Hosting, Domain*).
- **Keuangan Ringkas (*Cashflow*):** Mencatat **Pemasukan (`income`)** & **Pengeluaran (`expense`)**, kategori, catatan, tanggal (`YYYY-MM-DD`), serta tautan opsional ke `project_id` / `cost_item_id`. Semua nominal Rupiah disimpan sebagai **integer `i64`** (bebas *floating-point rounding error*).
- **Integrasi Otomatis Cost Item → Pengeluaran:** Menandai *Cost Item* sebagai **`paid`** secara atomik (1 transaksi SQLite) otomatis mencatat transaksi **Pengeluaran** tertaut di Keuangan (idempoten, anti-duplikat) dan menghitung **Kesiapan Dana** (`Saldo Bersih - Sisa Kebutuhan Target Plan`).
- **Navigasi:** Menambah 1 tab baru **Finance** (total 6 tab: *Today*, *Plans & Tasks*, *Calendar*, *Daily Notes*, *Finance*, *Settings*).

### Skema SQLite v2 (Migrasi Aman dari v1)
1. **`plan_cost_items`** *(synced, UUID v7 + tombstone)*: `project_id` (FK `projects`), `title`, `category`, `estimated_amount` (`INTEGER`), `actual_amount` (`INTEGER NULL`), `status` (`planned|paid`), `due_date` (`INTEGER NULL`), `paid_at` (`INTEGER NULL`).
2. **`finance_transactions`** *(synced, UUID v7 + tombstone)*: `tx_type` (`income|expense`), `amount` (`INTEGER`), `category`, `title`, `notes`, `tx_date` (`YYYY-MM-DD`), `project_id` (FK nullable), `cost_item_id` (FK nullable).
- Kedua tabel langsung masuk ke `SyncDeltaBatch` (AES-256-GCM LAN Sync) dan `DailyPlanBackup` dengan `#[serde(default)]` agar 100% kompatibel mundur dengan backup v0.1.0.

### Roadmap Slice v0.2.0
- **Slice 8 (`T-08`):** Migrasi SQLite v1 → v2, Rust Core `finance.rs` (Cost Items CRUD, atomic `mark_cost_item_paid`, Transactions CRUD & `FinanceSummary`), integrasi LAN Sync + Backup/Restore, Tauri IPC, & unit tests.
- **Slice 9 (`T-09`):** UI **Plans & Tasks** (panel Cost Items + 1-klik Mark Paid + budget progress), tab **Finance** (Bento Cashflow + kesiapan dana Target Plan + quick-add transaksi + filter buku kas), update kartu Active Plans di **Today**, Vitest, `clippy -- -D warnings`, & rebuild `DailyPlan.exe`.
