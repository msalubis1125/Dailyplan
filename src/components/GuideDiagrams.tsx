import type { GuideSectionId } from "./UserGuideModal";

interface GuideDiagramProps {
  sectionId: GuideSectionId;
}

/**
 * Crisp vector step-by-step visual diagrams for each User Guide section.
 * Uses CSS variables so every diagram adapts automatically to Light and Dark modes.
 */
export function GuideDiagram({ sectionId }: GuideDiagramProps) {
  if (sectionId === "quickstart") {
    return (
      <figure className="guide-diagram-box">
        <svg
          viewBox="0 0 680 150"
          className="guide-diagram-svg"
          role="img"
          aria-label="Alur Mulai Cepat: Quick Add di Today, Pantau Progress Rings, lalu Kelola di 6 Tab"
        >
          <defs>
            <marker id="arr-q" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--accent)" />
            </marker>
          </defs>
          {/* Step 1 */}
          <rect x="14" y="20" width="190" height="110" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="40" cy="46" r="13" fill="var(--accent-soft)" />
          <text x="40" y="51" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">1</text>
          <text x="62" y="50" fill="var(--text)" fontSize="13" fontWeight="700">Quick Add</text>
          <text x="28" y="76" fill="var(--muted)" fontSize="11.5">Catat tugas hari ini di</text>
          <text x="28" y="94" fill="var(--muted)" fontSize="11.5">tab Today &amp; set jamnya.</text>
          <rect x="28" y="106" width="96" height="14" rx="7" fill="var(--accent-soft)" />
          <text x="76" y="116" textAnchor="middle" fill="var(--accent)" fontSize="9.5" fontWeight="600">100% SQLite Lokal</text>

          <line x1="206" y1="75" x2="238" y2="75" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-q)" />

          {/* Step 2 */}
          <rect x="245" y="20" width="190" height="110" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="271" cy="46" r="13" fill="var(--accent-soft)" />
          <text x="271" y="51" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">2</text>
          <text x="293" y="50" fill="var(--text)" fontSize="13" fontWeight="700">Progress Rings</text>
          <text x="259" y="76" fill="var(--muted)" fontSize="11.5">Pantau 3 cincin harian:</text>
          <text x="259" y="94" fill="var(--muted)" fontSize="11.5">Tasks · Plans · Notes.</text>
          <circle cx="272" cy="113" r="6" fill="none" stroke="#4F46E5" strokeWidth="2.5" />
          <circle cx="290" cy="113" r="6" fill="none" stroke="#D97706" strokeWidth="2.5" />
          <circle cx="308" cy="113" r="6" fill="none" stroke="#059669" strokeWidth="2.5" />

          <line x1="437" y1="75" x2="469" y2="75" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-q)" />

          {/* Step 3 */}
          <rect x="476" y="20" width="190" height="110" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="502" cy="46" r="13" fill="var(--accent-soft)" />
          <text x="502" y="51" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">3</text>
          <text x="524" y="50" fill="var(--text)" fontSize="13" fontWeight="700">6 Tab Terpadu</text>
          <text x="490" y="76" fill="var(--muted)" fontSize="11.5">Today · Plans · Calendar</text>
          <text x="490" y="94" fill="var(--muted)" fontSize="11.5">Notes · Finance · Settings</text>
          <text x="490" y="116" fill="#1F6F4A" fontSize="10.5" fontWeight="600">Sidebar / Bottom Nav HP</text>
        </svg>
        <figcaption className="guide-diagram-caption">
          Alur harian: mulai dari Today, pantau progres 7 hari, lalu kelola detail di 6 tab.
        </figcaption>
      </figure>
    );
  }

  if (sectionId === "plans_finance") {
    return (
      <figure className="guide-diagram-box">
        <svg
          viewBox="0 0 680 165"
          className="guide-diagram-svg"
          role="img"
          aria-label="Alur Target Plan dan Keuangan: Buat Plan, Tambah Biaya dan Target Harian, Mark Paid, Otomatis Expense dan Cek After Target Plans"
        >
          <defs>
            <marker id="arr-pf" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--accent)" />
            </marker>
          </defs>
          {/* Step 1 */}
          <rect x="10" y="20" width="145" height="122" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="32" cy="44" r="12" fill="var(--accent-soft)" />
          <text x="32" y="48" textAnchor="middle" fill="var(--accent)" fontSize="12" fontWeight="700">1</text>
          <text x="50" y="48" fill="var(--text)" fontSize="12" fontWeight="700">Buat Plan</text>
          <text x="22" y="74" fill="var(--muted)" fontSize="11">Contoh:</text>
          <text x="22" y="92" fill="var(--text)" fontSize="11" fontWeight="600">• Test TOEFL</text>
          <text x="22" y="110" fill="var(--text)" fontSize="11" fontWeight="600">• Project Sistem</text>

          <line x1="157" y1="81" x2="177" y2="81" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-pf)" />

          {/* Step 2 */}
          <rect x="183" y="20" width="152" height="122" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="205" cy="44" r="12" fill="var(--accent-soft)" />
          <text x="205" y="48" textAnchor="middle" fill="var(--accent)" fontSize="12" fontWeight="700">2</text>
          <text x="223" y="48" fill="var(--text)" fontSize="12" fontWeight="700">Biaya &amp; Target</text>
          <text x="195" y="74" fill="var(--muted)" fontSize="11">+ Cost Item (Rp)</text>
          <text x="195" y="92" fill="var(--muted)" fontSize="11">  mis. Rp 300.000</text>
          <text x="195" y="112" fill="var(--accent)" fontSize="11" fontWeight="600">+ Add Daily Target</text>

          <line x1="337" y1="81" x2="357" y2="81" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-pf)" />

          {/* Step 3 */}
          <rect x="363" y="20" width="142" height="122" rx="12" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
          <circle cx="385" cy="44" r="12" fill="var(--accent)" />
          <text x="385" y="48" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="700">3</text>
          <text x="403" y="48" fill="var(--text)" fontSize="12" fontWeight="700">Mark Paid</text>
          <text x="375" y="74" fill="var(--muted)" fontSize="11">1 klik saat lunas:</text>
          <text x="375" y="92" fill="#059669" fontSize="11" fontWeight="600">✓ Status: Paid</text>
          <text x="375" y="110" fill="#DC2626" fontSize="11" fontWeight="600">→ Auto Expense</text>

          <line x1="507" y1="81" x2="527" y2="81" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-pf)" />

          {/* Step 4 */}
          <rect x="533" y="20" width="138" height="122" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="555" cy="44" r="12" fill="var(--accent-soft)" />
          <text x="555" y="48" textAnchor="middle" fill="var(--accent)" fontSize="12" fontWeight="700">4</text>
          <text x="573" y="48" fill="var(--text)" fontSize="12" fontWeight="700">Cek Saldo</text>
          <text x="545" y="74" fill="var(--muted)" fontSize="11">Tab Finance:</text>
          <text x="545" y="92" fill="var(--text)" fontSize="10.5" fontWeight="600">After Target Plans</text>
          <text x="545" y="110" fill="var(--muted)" fontSize="10">Net − Biaya Planned</text>
        </svg>
        <figcaption className="guide-diagram-caption">
          Integrasi otomatis: menandai biaya Plan sebagai Paid langsung mencatat Expense &amp; memperbarui kesiapan dana.
        </figcaption>
      </figure>
    );
  }

  if (sectionId === "recap_pdf") {
    return (
      <figure className="guide-diagram-box">
        <svg
          viewBox="0 0 680 150"
          className="guide-diagram-svg"
          role="img"
          aria-label="Alur Rekap Bulanan dan Cetak PDF: Buka Monthly Recap, Atur Filter, lalu Print atau Save PDF A4"
        >
          <defs>
            <marker id="arr-r" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--accent)" />
            </marker>
          </defs>
          <rect x="14" y="20" width="190" height="110" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="40" cy="46" r="13" fill="var(--accent-soft)" />
          <text x="40" y="51" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">1</text>
          <text x="62" y="50" fill="var(--text)" fontSize="13" fontWeight="700">Buka Recap</text>
          <text x="28" y="76" fill="var(--muted)" fontSize="11.5">Klik Monthly Recap di</text>
          <text x="28" y="94" fill="var(--muted)" fontSize="11.5">Today / Finance &amp; pilih</text>
          <text x="28" y="112" fill="var(--text)" fontSize="11.5" fontWeight="600">Bulan (YYYY-MM)</text>

          <line x1="206" y1="75" x2="238" y2="75" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-r)" />

          <rect x="245" y="20" width="190" height="110" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <circle cx="271" cy="46" r="13" fill="var(--accent-soft)" />
          <text x="271" y="51" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">2</text>
          <text x="293" y="50" fill="var(--text)" fontSize="13" fontWeight="700">Atur Filter</text>
          <text x="259" y="76" fill="var(--muted)" fontSize="11.5">• Pilih 4 Pilar / Bagian</text>
          <text x="259" y="94" fill="var(--muted)" fontSize="11.5">• All / Income / Expense</text>
          <text x="259" y="112" fill="var(--muted)" fontSize="11.5">• Filter 1 Target Plan</text>

          <line x1="437" y1="75" x2="469" y2="75" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-r)" />

          <rect x="476" y="20" width="190" height="110" rx="12" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
          <circle cx="502" cy="46" r="13" fill="var(--accent)" />
          <text x="502" y="51" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="700">3</text>
          <text x="524" y="50" fill="var(--text)" fontSize="13" fontWeight="700">Print / PDF</text>
          <text x="490" y="76" fill="var(--muted)" fontSize="11.5">Klik Print / Save PDF.</text>
          <text x="490" y="94" fill="var(--muted)" fontSize="11.5">Otomatis format A4</text>
          <text x="490" y="112" fill="#059669" fontSize="11.5" fontWeight="600">✓ Kertas putih bersih</text>
        </svg>
        <figcaption className="guide-diagram-caption">
          Filter langsung memperbarui preview dan otomatis terbawa ke cetakan PDF A4 tanpa menampilkan bar tombol.
        </figcaption>
      </figure>
    );
  }

  if (sectionId === "lan_sync") {
    return (
      <figure className="guide-diagram-box">
        <svg
          viewBox="0 0 680 165"
          className="guide-diagram-svg"
          role="img"
          aria-label="Diagram Sinkronisasi Lokal Laptop dan HP melalui Wi-Fi atau Hotspot yang sama dengan enkripsi AES-256-GCM"
        >
          <defs>
            <marker id="arr-l1" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#1F6F4A" />
            </marker>
            <marker id="arr-l2" markerWidth="8" markerHeight="8" refX="1" refY="4" orient="auto">
              <path d="M8,0 L0,4 L8,8 Z" fill="#1F6F4A" />
            </marker>
          </defs>

          {/* Laptop */}
          <rect x="16" y="24" width="175" height="118" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <text x="103" y="50" textAnchor="middle" fill="var(--text)" fontSize="13" fontWeight="700">Windows Laptop</text>
          <text x="103" y="72" textAnchor="middle" fill="var(--muted)" fontSize="11">1. Klik Show Pairing PIN</text>
          <rect x="46" y="84" width="114" height="24" rx="6" fill="var(--accent-soft)" />
          <text x="103" y="100" textAnchor="middle" fill="var(--accent)" fontSize="12" fontWeight="700">PIN: 6-Digit</text>
          <text x="103" y="128" textAnchor="middle" fill="var(--muted)" fontSize="10.5">IP: 192.168.1.10 : 47831</text>

          {/* Middle LAN Shield */}
          <line x1="196" y1="82" x2="246" y2="82" stroke="#1F6F4A" strokeWidth="2.2" markerStart="url(#arr-l2)" markerEnd="url(#arr-l1)" />

          <rect x="252" y="18" width="176" height="130" rx="14" fill="var(--surface)" stroke="#1F6F4A" strokeWidth="1.8" strokeDasharray="5 3" />
          <text x="340" y="44" textAnchor="middle" fill="#1F6F4A" fontSize="12.5" fontWeight="700">Same-Subnet LAN</text>
          <text x="340" y="66" textAnchor="middle" fill="var(--text)" fontSize="11" fontWeight="600">Wi-Fi Rumah / Kantor</text>
          <text x="340" y="84" textAnchor="middle" fill="var(--muted)" fontSize="10.5">atau Hotspot HP (0 Kuota)</text>
          <rect x="276" y="96" width="128" height="20" rx="10" fill="var(--accent-soft)" />
          <text x="340" y="109" textAnchor="middle" fill="var(--accent)" fontSize="10" fontWeight="700">AES-256-GCM · Zero Cloud</text>
          <text x="340" y="135" textAnchor="middle" fill="var(--muted)" fontSize="10">Notes: Conflict Copy Safe</text>

          <line x1="434" y1="82" x2="484" y2="82" stroke="#1F6F4A" strokeWidth="2.2" markerStart="url(#arr-l2)" markerEnd="url(#arr-l1)" />

          {/* Android Phone */}
          <rect x="489" y="24" width="175" height="118" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
          <text x="576" y="50" textAnchor="middle" fill="var(--text)" fontSize="13" fontWeight="700">Android Phone</text>
          <text x="576" y="72" textAnchor="middle" fill="var(--muted)" fontSize="11">2. Masukkan IP &amp; PIN</text>
          <rect x="520" y="84" width="112" height="24" rx="6" fill="var(--accent)" />
          <text x="576" y="100" textAnchor="middle" fill="#ffffff" fontSize="11.5" fontWeight="700">Pair → Sync Now</text>
          <text x="576" y="128" textAnchor="middle" fill="var(--muted)" fontSize="10.5">Auto-sync saat app dibuka</text>
        </svg>
        <figcaption className="guide-diagram-caption">
          Koneksi langsung antar perangkat dalam subnet yang sama — aman tanpa server pihak ketiga.
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="guide-diagram-box">
      <svg
        viewBox="0 0 680 150"
        className="guide-diagram-svg"
        role="img"
        aria-label="Alur Backup JSON dan Build Android APK via GitHub Actions"
      >
        <defs>
          <marker id="arr-b" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="var(--accent)" />
          </marker>
        </defs>
        {/* Backup flow */}
        <rect x="14" y="18" width="190" height="114" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
        <circle cx="40" cy="44" r="13" fill="var(--accent-soft)" />
        <text x="40" y="49" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">1</text>
        <text x="62" y="48" fill="var(--text)" fontSize="13" fontWeight="700">Export JSON</text>
        <text x="28" y="74" fill="var(--muted)" fontSize="11.5">Settings → Local Backup</text>
        <text x="28" y="92" fill="var(--muted)" fontSize="11.5">Seluruh 9 tabel diekspor</text>
        <text x="28" y="114" fill="#059669" fontSize="10.5" fontWeight="600">✓ Tanpa kunci peer_key</text>

        <line x1="206" y1="75" x2="238" y2="75" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-b)" />

        {/* Restore flow */}
        <rect x="245" y="18" width="190" height="114" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
        <circle cx="271" cy="44" r="13" fill="var(--accent-soft)" />
        <text x="271" y="49" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">2</text>
        <text x="293" y="48" fill="var(--text)" fontSize="13" fontWeight="700">Restore Aman</text>
        <text x="259" y="74" fill="var(--muted)" fontSize="11.5">Import file .json kapan</text>
        <text x="259" y="92" fill="var(--muted)" fontSize="11.5">saja di perangkat baru.</text>
        <text x="259" y="114" fill="var(--accent)" fontSize="10.5" fontWeight="600">Idempoten (Anti-Duplikat)</text>

        <line x1="437" y1="75" x2="469" y2="75" stroke="var(--accent)" strokeWidth="2" markerEnd="url(#arr-b)" />

        {/* Android APK CI */}
        <rect x="476" y="18" width="190" height="114" rx="12" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.5" />
        <circle cx="502" cy="44" r="13" fill="var(--accent-soft)" />
        <text x="502" y="49" textAnchor="middle" fill="var(--accent)" fontSize="13" fontWeight="700">3</text>
        <text x="524" y="48" fill="var(--text)" fontSize="13" fontWeight="700">Build Android</text>
        <text x="490" y="74" fill="var(--muted)" fontSize="11.5">Push ke GitHub Private</text>
        <text x="490" y="92" fill="var(--muted)" fontSize="11.5">→ Actions → Run workflow</text>
        <text x="490" y="114" fill="#1F6F4A" fontSize="10.5" fontWeight="600">Unduh .apk (0 GB SDK lokal)</text>
      </svg>
      <figcaption className="guide-diagram-caption">
        Data mudah dipulihkan kapan saja via JSON, dan APK Android dibangun di cloud tanpa membebani laptop 8 GB RAM.
      </figcaption>
    </figure>
  );
}
