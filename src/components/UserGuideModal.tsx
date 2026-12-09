import { useEffect, useState } from "react";
import { BookOpen, X } from "lucide-react";

import { BrandLogo } from "./BrandLogo";
import { GuideDiagram } from "./GuideDiagrams";

interface UserGuideModalProps {
  onClose: () => void;
}

export type GuideSectionId =
  | "quickstart"
  | "plans_finance"
  | "recap_pdf"
  | "lan_sync"
  | "backup_tech";

interface GuideSection {
  id: GuideSectionId;
  label: string;
  title: string;
  items: { heading: string; body: string }[];
}

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "quickstart",
    label: "Mulai Cepat",
    title: "Navigasi & 6 Tab Utama",
    items: [
      {
        heading: "100% Lokal & Tanpa Server",
        body: "Seluruh data aktivitas, catatan, kalender, target plan, dan keuangan tersimpan lokal di SQLite perangkat Anda (WAL mode). Anda tetap bisa menggunakan seluruh fitur tanpa koneksi internet.",
      },
      {
        heading: "Today · Plans & Tasks · Calendar · Daily Notes · Finance · Settings",
        body: "Di desktop, gunakan sidebar kiri (bisa di-minimize lewat tombol kiri atas). Di Android/mobile, gunakan 6 tab di bottom navigation. Ganti mode terang/gelap kapan saja lewat tombol Bulan/Matahari di pojok kanan atas.",
      },
      {
        heading: "Daily Progress Rings & Quick Add",
        body: "Buka tab Today untuk melihat 3 cincin progres (tugas hari ini, progres target plan, dan konsistensi jurnal 7 hari) serta input tugas cepat di bagian Quick Add.",
      },
    ],
  },
  {
    id: "plans_finance",
    label: "Target Plan & Keuangan",
    title: "Integrasi Target Plan, Biaya & Buku Kas (IDR)",
    items: [
      {
        heading: "Studi Kasus 1 — Test TOEFL (Rp 300.000 + Target Belajar)",
        body: "Di tab Plans & Tasks, klik New Project → buat 'Test TOEFL' → klik pill Plan tersebut untuk membuka panel Budget & Cost Items. Tambahkan biaya 'Biaya Pendaftaran TOEFL' (300000), lalu klik 'Add Daily Target' untuk membuat rutinitas belajar harian.",
      },
      {
        heading: "Otomatisasi 1-Klik: Mark Paid → Expense",
        body: "Saat biaya Plan sudah dibayar, klik 'Mark Paid'. Status biaya otomatis menjadi Paid dan langsung tercatat sebagai Expense di tab Finance secara atomik & anti-duplikat.",
      },
      {
        heading: "Kesiapan Dana (After Target Plans)",
        body: "Di tab Finance, kartu 'After Target Plans' menghitung: Net Balance − Total Biaya Plan Berstatus Planned. Jika positif (hijau), saldo Anda cukup untuk seluruh Target Plan aktif; jika negatif (merah), Anda langsung tahu kekurangan dana yang perlu disiapkan.",
      },
    ],
  },
  {
    id: "recap_pdf",
    label: "Rekap & PDF",
    title: "Rekap Bulanan 4 Pilar, Filter & Cetak PDF A4",
    items: [
      {
        heading: "Membuka Preview Rekap Bulanan",
        body: "Klik tombol 'Monthly Recap' di header tab Today atau Finance, lalu pilih bulan (YYYY-MM). Laporan merangkum 4 pilar: Keuangan & Transaksi, Target Plans, Produktivitas Tugas/Kalender, serta Konsistensi Jurnal & Mood.",
      },
      {
        heading: "Filter Instan Sebelum Cetak",
        body: "Gunakan bar filter di bawah toolbar untuk menyembunyikan/menampilkan pilar tertentu (Sections), menyaring tipe transaksi (All Tx / Income / Expense), atau memfokuskan laporan pada 1 Target Plan saja. Bar filter otomatis disembunyikan saat dicetak.",
      },
      {
        heading: "Cetak / Simpan sebagai PDF A4",
        body: "Klik 'Print / Save PDF'. Di Windows pilih 'Microsoft Print to PDF'; di Android pilih 'Save as PDF'. Layout otomatis menjadi kertas A4 putih bersih dengan teks vektor tajam meskipun aplikasi sedang di Dark Mode.",
      },
    ],
  },
  {
    id: "lan_sync",
    label: "LAN Sync & Hotspot",
    title: "Sinkronisasi Terenkripsi Laptop ↔ HP (Zero-Server)",
    items: [
      {
        heading: "Syarat Same-Subnet & Keamanan",
        body: "Sinkronisasi hanya diizinkan jika Laptop dan HP berada pada subnet privat yang sama (RFC 1918), dipasangkan dengan PIN 6-digit sekali pakai (berlaku 2 menit), dan dienkripsi AES-256-GCM.",
      },
      {
        heading: "Langkah Pairing Pertama Kali",
        body: "Di Laptop (Settings → Same-Subnet LAN Sync) klik 'Show Pairing PIN'. Di HP masukkan Local IP Laptop, port 47831, dan PIN 6-digit lalu klik 'Pair'. Setelah itu cukup klik 'Sync Now' atau biarkan auto-sync berjalan saat aplikasi dibuka.",
      },
      {
        heading: "Solusi Wi-Fi Publik (Hotspot HP 0 Kuota)",
        body: "Jika Wi-Fi kampus/kafe memblokir koneksi antar perangkat (AP Isolation), nyalakan Hotspot Seluler di HP (data seluler boleh dimatikan / 0 kuota), sambungkan Laptop ke Hotspot HP, lalu lakukan Sync Now.",
      },
      {
        heading: "Keamanan Catatan Harian (Conflict Copy)",
        body: "Jika Daily Note di tanggal yang sama diedit offline di kedua perangkat dengan isi berbeda, DailyPlan tidak menimpa tulisan Anda — versi perangkat lain disimpan sebagai Conflict Copy agar bisa digabungkan manual.",
      },
    ],
  },
  {
    id: "backup_tech",
    label: "Backup & Teknis",
    title: "Backup JSON, Notifikasi & Build Teknis",
    items: [
      {
        heading: "Backup & Restore JSON Portabel",
        body: "Di Settings → Local Backup & Restore, klik 'Export Backup (.json)' untuk menyimpan salinan lengkap seluruh data. File backup tidak pernah mengekspor kunci rahasia LAN Sync (peer_key:*). Import bersifat idempoten tanpa menduplikasi data.",
      },
      {
        heading: "Notifikasi & Pengingat Lokal",
        body: "Atur pengingat di Settings → Local Notifications & Reminders atau centang 'Remind at due time' saat membuat tugas. Windows mengecek pengingat jatuh tempo tiap 15 detik; Android menggunakan notifikasi terjadwal sistem.",
      },
      {
        heading: "Build Windows & Android APK",
        body: "Windows: jalankan DailyPlan.exe (database di %APPDATA%\\com.dailyplan.app\\daily_plan.sqlite). Android: push ke private repo GitHub dan jalankan workflow 'Build Android APK' di tab Actions tanpa perlu menginstal Android SDK di laptop. Panduan lengkap tersedia di docs/USER_GUIDE.md.",
      },
    ],
  },
];

export function UserGuideModal({ onClose }: UserGuideModalProps) {
  const [activeId, setActiveId] = useState<GuideSectionId>("quickstart");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const activeSection =
    GUIDE_SECTIONS.find((s) => s.id === activeId) ?? GUIDE_SECTIONS[0];

  return (
    <div
      className="recap-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="DailyPlan User Guide"
    >
      <div className="guide-toolbar">
        <div className="guide-toolbar-title">
          <BookOpen size={16} className="brand-icon" />
          <strong>Panduan dailyPlan (v0.3.0)</strong>
        </div>
        <button
          type="button"
          className="btn btn-compact"
          aria-label="Close User Guide"
          onClick={onClose}
        >
          <X size={14} />
          <span>Close</span>
        </button>
      </div>

      <div className="recap-filter-bar" role="tablist" aria-label="Guide topics">
        <div className="recap-filter-group">
          {GUIDE_SECTIONS.map((sec) => (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={sec.id === activeId}
              className={`filter-chip ${sec.id === activeId ? "active" : ""}`}
              onClick={() => setActiveId(sec.id)}
            >
              {sec.label}
            </button>
          ))}
        </div>
      </div>

      <div className="recap-scroll-area">
        <article className="recap-sheet">
          <header className="recap-sheet-header">
            <div className="recap-brand">
              <BrandLogo size={28} className="brand-mark" />
              <div>
                <div className="recap-brand-name">dailyPlan</div>
                <div className="recap-brand-sub">Panduan Pengguna &amp; Teknis Offline</div>
              </div>
            </div>
            <div className="recap-header-meta">
              <h1 className="recap-sheet-title">{activeSection.title}</h1>
              <div className="meta-text mono">v0.3.0 · Schema v2 · Local-First</div>
            </div>
          </header>

          <GuideDiagram sectionId={activeSection.id} />

          <div className="guide-cards-stack">
            {activeSection.items.map((item) => (
              <section key={item.heading} className="guide-item-card">
                <h2 className="guide-item-title">{item.heading}</h2>
                <p className="guide-item-body">{item.body}</p>
              </section>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
