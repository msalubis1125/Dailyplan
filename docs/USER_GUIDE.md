# Panduan Lengkap `dailyPlan` (v0.3.0)

> **Local-First · Zero-Server · Cross-Device LAN Sync (Windows & Android)**
> Seluruh data aktivitas, target rencana, catatan harian, kalender, dan keuangan pribadi Anda tersimpan **100% lokal di perangkat** (SQLite WAL) dan dapat disinkronkan secara terenkripsi antara Laptop dan HP saat berada pada jaringan Wi-Fi / LAN yang sama — tanpa server cloud dan tanpa langganan.

---

## Daftar Isi
1. [Mulai Cepat & Navigasi](#1-mulai-cepat--navigasi)
2. [Panduan 6 Tab Utama](#2-panduan-6-tab-utama)
3. [Studi Kasus Praktis (Target Plan + Keuangan)](#3-studi-kasus-praktis-target-plan--keuangan)
4. [Rekap Bulanan 4 Pilar, Filter & Cetak PDF](#4-rekap-bulanan-4-pilar-filter--cetak-pdf)
5. [Sinkronisasi Lokal Laptop ↔ HP (Same-Subnet LAN)](#5-sinkronisasi-lokal-laptop--hp-same-subnet-lan)
6. [Notifikasi Lokal & Backup/Restore JSON](#6-notifikasi-lokal--backuprestore-json)
7. [Panduan Teknis Ringkas (Build `.exe` & `.apk`)](#7-panduan-teknis-ringkas-build-exe--apk)
8. [Troubleshooting](#8-troubleshooting)

---

## 1. Mulai Cepat & Navigasi

- **Menjalankan di Windows:** Buka langsung file `DailyPlan.exe` (tidak memerlukan instalasi server atau koneksi internet).
- **Navigasi 6 Tab:**
  - **Desktop:** Sidebar kiri (`Today`, `Plans & Tasks`, `Calendar`, `Daily Notes`, `Finance`, `Settings`). Klik tombol **Minimize Sidebar** di sebelah kiri logo Monogram D untuk meringkas sidebar menjadi *icon rail*.
  - **Android / Layar Sempit:** Navigasi otomatis berpindah ke *bottom navigation bar* 6 tab di bagian bawah.
- **Mode Terang / Gelap:** Klik tombol ikon **Bulan / Matahari** di pojok kanan atas untuk mengganti tema secara instan, atau pilih `System / Light / Dark` di tab **Settings**.

---

## 2. Panduan 6 Tab Utama

| Tab | Fungsi Utama |
| --- | --- |
| **Today** | Ringkasan harian (*Daily Progress Rings* 7 hari), *Quick Add* tugas hari ini, daftar tugas jatuh tempo & terlambat, jadwal kalender hari ini, pratinjau catatan harian, serta progress gabungan (tugas + budget) **Active Target Plans**. |
| **Plans & Tasks** | Mengelola **Target Plans** (evolusi *Projects*), daftar kebutuhan biaya (*Cost Items*), tugas (*Tasks*), subtugas (*Subtasks*), serta jadwal berulang (*Daily / Weekly / Monthly Recurrence*). |
| **Calendar** | Tampilan kalender terpadu (**Month / Week / Day**) yang menampilkan *Calendar Events* berulang, *Task Due Dates*, penanda *Daily Notes*, dan panel **Agenda** harian. |
| **Daily Notes** | Jurnal harian (1 catatan utama per tanggal `YYYY-MM-DD`), pemilihan *Mood*, tag, pencarian teks, dan **Linked Items** untuk menautkan catatan ke Tugas, Plan, atau Event tertentu. |
| **Finance** | Buku kas pribadi (Pemasukan & Pengeluaran dalam Rupiah integer `i64`), 4 kartu KPI (*Net Balance*, *Monthly Income*, *Monthly Expense*, dan **After Target Plans**), serta rekap anggaran per Target Plan. |
| **Settings** | Nama perangkat, tampilan, **Same-Subnet LAN Sync**, **Backup & Restore JSON**, **Local Reminders**, **User Guide Offline**, dan diagnostik SQLite (`v2 · 12 tables · WAL`). |

---

## 3. Studi Kasus Praktis (Target Plan + Keuangan)

```mermaid
flowchart LR
  A["1. Buat Target Plan<br/>(mis. Test TOEFL)"] --> B["2. Tambah Cost Item<br/>(Rp 300.000) &amp; Daily Target"]
  B --> C["3. Klik Mark Paid<br/>saat biaya lunas"]
  C --> D["4. Auto Expense di Finance<br/>&amp; Update After Target Plans"]
```

### Kasus A: Target Plan *"Test TOEFL"* (Biaya Rp 300.000 + Target Belajar Harian)
1. Buka tab **Plans & Tasks** → klik **New Project**, isi judul `Test TOEFL`, tentukan *Target Date* ujian, lalu klik **Create Project**.
2. Klik pill **Test TOEFL** pada daftar Plan untuk membuka panel **Budget & Cost Items**.
3. Di bagian bawah panel *Budget & Cost Items*, tambahkan biaya:
   - Judul: `Biaya Pendaftaran TOEFL` · Nominal: `300000` · Kategori: `Education` → klik **Add Cost**.
4. Klik tombol **Add Daily Target** di kanan atas panel untuk membuat target belajar harian otomatis (misal `Latihan Listening & Structure 1 Jam`, *Recurrence: Daily*).
5. Saat biaya pendaftaran sudah dibayar, cukup klik **Mark Paid** pada item `Biaya Pendaftaran TOEFL`:
   - Status biaya otomatis berubah menjadi **Paid**.
   - Transaksi **Expense Rp 300.000** otomatis tercatat di tab **Finance** (atomik & anti-duplikat).

### Kasus B: Target Plan *"Project Sistem"* (Multi-Biaya Develop/Hosting + Kesiapan Dana)
1. Buat Target Plan `Project Sistem`, lalu tambahkan beberapa *Cost Items*: misal `Domain & VPS Hosting (Rp 450.000)` dan `API / Tools (Rp 150.000)`.
2. Catat pemasukan Anda di tab **Finance** (misal *Gaji / Termin Freelance*).
3. Pantau kartu KPI **After Target Plans** di tab **Finance**:
   - Rumus: `After Target Plans = Net Balance − Total Biaya Plan Berstatus Planned`.
   - Jika bernilai positif (hijau), saldo Anda aman untuk membiayai seluruh Target Plan aktif. Jika minus (merah), Anda langsung tahu berapa kekurangan dana yang perlu disiapkan.

---

## 4. Rekap Bulanan 4 Pilar, Filter & Cetak PDF

1. Klik tombol **Monthly Recap** di header tab **Today** atau tab **Finance**.
2. Pilih bulan yang diinginkan (`YYYY-MM`). Laporan merangkum **4 Pilar**:
   - **1. Financial Summary (IDR):** Pemasukan, Pengeluaran, Arus Kas Bersih, *After Target Plans*, grafik batang pengeluaran per kategori, dan tabel transaksi.
   - **2. Target Plans Progress:** Progres tugas (`selesai/total`) serta budget terbayar vs sisa rencana.
   - **3. Productivity & Calendar:** Tugas selesai, jatuh tempo, masih terbuka, dan jumlah agenda kalender.
   - **4. Daily Notes & Mood:** Konsistensi hari menulis jurnal dan distribusi mood.
3. **Gunakan Bar Filter (tidak ikut tercetak di PDF):**
   - Centang/lepas chip **Sections** (`Finance`, `Target Plans`, `Tasks & Calendar`, `Notes & Mood`) untuk memilih bagian yang ingin dicetak.
   - Saring transaksi berdasarkan tipe (**All Tx / Income / Expense**) atau fokuskan pada satu **Target Plan** tertentu.
4. Klik **Print / Save PDF**:
   - **Windows:** Pilih printer **Microsoft Print to PDF** → klik *Print* → simpan file `.pdf`.
   - **Android:** Pilih **Save as PDF** pada dialog cetak sistem.
   - Halaman otomatis diformat **A4 Portrait** dengan kertas putih bersih dan logo **Monogram D `dailyPlan`** meskipun aplikasi sedang berada di Dark Mode.

---

## 5. Sinkronisasi Lokal Laptop ↔ HP (Same-Subnet LAN)

```mermaid
flowchart LR
  L["Windows Laptop<br/>(Show Pairing PIN 6-Digit)"] <-->|"Wi-Fi Sama / Hotspot HP (0 Kuota)<br/>AES-256-GCM · Port 47831"| P["Android Phone<br/>(Input IP + PIN → Sync Now)"]
```

DailyPlan tidak memakai server pusat. Sinkronisasi hanya diizinkan jika **kedua perangkat berada di subnet privat (RFC 1918) yang sama** (misal `192.168.1.x/24`), diamankan dengan **PIN 6-digit sekali pakai (berlaku 2 menit)** dan enkripsi **AES-256-GCM**.

### Langkah Pairing Pertama Kali
1. Pastikan Laptop dan HP terhubung ke **Wi-Fi rumah/kantor yang sama**.
2. Di **Laptop** (Settings → *Same-Subnet LAN Sync*): klik **Show Pairing PIN**. Catat **Local IP** (misal `192.168.1.10`), port `47831`, dan **PIN 6 digit**.
3. Di **HP** (Settings → *Same-Subnet LAN Sync*): masukkan IP Laptop, port `47831`, dan PIN → klik **Pair**.
4. Setelah terhubung, cukup klik **Sync Now** kapan saja (atau biarkan *auto-sync* berjalan otomatis saat aplikasi dibuka).

### Resolusi Konflik Data
- **Tugas, Plan, Kalender, Keuangan, Pengingat:** Menggunakan *Last-Write-Wins (LWW)* berbasis stempel waktu UTC (`updated_at`) dengan *soft-delete tombstone*.
- **Catatan Harian (Daily Notes):** Jika tanggal yang sama diedit secara offline di Laptop dan HP secara bersamaan dengan isi berbeda, DailyPlan **tidak menimpa tulisan Anda** — salinan dari perangkat lain disimpan otomatis sebagai **Conflict Copy** agar bisa digabungkan manual dengan aman.

### Solusi Saat di Wi-Fi Publik (AP Isolation)
Jika Wi-Fi kampus/kafe memblokir komunikasi antar perangkat (*AP Isolation*):
1. Nyalakan **Hotspot Seluler** di HP Anda (data seluler boleh **dimatikan** — **0 kuota internet**).
2. Hubungkan Laptop ke Hotspot HP tersebut.
3. Lakukan pairing / **Sync Now** seperti biasa, lalu matikan Hotspot setelah selesai.

---

## 6. Notifikasi Lokal & Backup/Restore JSON

- **Notifikasi Lokal:** Atur pengingat di **Settings → Local Notifications & Reminders** (atau centang *Remind at due time* saat membuat tugas).
  - Di **Windows**, background scheduler mengecek pengingat jatuh tempo setiap 15 detik saat aplikasi aktif.
  - Di **Android 13+**, izinkan notifikasi saat diminta agar pengingat terjadwal bekerja melalui sistem notifikasi lokal.
- **Backup & Restore JSON:**
  - Buka **Settings → Local Backup & Restore** → klik **Export Backup (.json)** untuk menyimpan salinan lengkap seluruh 9 tabel bisnis Anda.
  - File backup **sengaja tidak menyertakan kunci rahasia LAN Sync (`peer_key:*`)** agar aman disimpan di flashdisk/Google Drive pribadi.
  - Untuk memulihkan di perangkat baru, pilih file `.json` pada tombol **Import Backup** (bersifat idempoten, aman diimpor ulang tanpa menduplikasi data).

---

## 7. Panduan Teknis Ringkas (Build `.exe` & `.apk`)

### Lingkungan & Guardrail Perangkat Hemat RAM (8 GB RAM)
- Proyek ini dioptimalkan untuk laptop 8 GB RAM (`jobs = 2` pada `.cargo/config.toml` dan `[profile.dev] debug = 0` pada `Cargo.toml`). Jalankan perintah `npm` dan `cargo` **secara berurutan** (jangan paralel).
- **Lokasi Database SQLite di Windows:** `%APPDATA%\com.dailyplan.app\daily_plan.sqlite` (otomatis migrasi aman dari Schema v1 → v2).

### Perintah Pengembangan & Build Windows
```powershell
# 1. Jalankan seluruh unit test (Rust + UI)
cargo test -j 2 -p dailyplan-core -q
npm test

# 2. Build frontend produksi + standalone Windows DailyPlan.exe
npm run build
cargo build -j 2 -p dailyplan-tauri --features custom-protocol
Copy-Item -Force "target\debug\dailyplan-tauri.exe" "DailyPlan.exe"
```

### Build Android `.apk` Tanpa Menginstal Android SDK di Laptop
1. Push repository ini ke **private repository GitHub** Anda.
2. Buka tab **Actions** → pilih workflow **Build Android APK** (`.github/workflows/build-android.yml`) → klik **Run workflow**.
3. Setelah selesai, unduh artefak `.apk` (`aarch64`) dari hasil workflow dan instal di HP Android Anda.

---

## 8. Troubleshooting

| Gejala | Penyebab & Solusi |
| --- | --- |
| **LAN Sync ditolak / timeout** | Pastikan kedua perangkat di subnet Wi-Fi yang sama, izinkan port `47831` pada Windows Defender Firewall (Private Network), atau gunakan **Hotspot HP (0 kuota)** jika Wi-Fi publik mengaktifkan *AP Isolation*. |
| **Clock skew error saat Sync** | Selisih jam sistem antara Laptop dan HP melebihi 60 detik. Aktifkan *Set time automatically* di Windows & Android. |
| **Print PDF terpotong atau masih gelap** | Pastikan membuka jendela **Monthly Recap** terlebih dahulu lalu klik tombol **Print / Save PDF** di toolbar modal (bukan `Ctrl+P` dari tab utama). |
| **Ikon `.exe` belum berubah di Explorer** | Jalankan `ie4uinit.exe -show` di PowerShell atau salin `DailyPlan.exe` ke folder tujuan baru agar Windows Explorer me-refresh cache ikon. |
