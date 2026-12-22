# Rancangan UI/UX Frontend (Desktop & Mobile)
## `[Nama Produk Terpilih]` — *Autonomous Merchandising, Inventory & Profit Strategist Agent*

**Disusun oleh:** Senior UI/UX Designer Guide  
**Tanggal:** 22 Desember 2026  
**Kompetisi:** Tech League 2026 (GDG on Campus IPB University) — *Software Development*  
**Sinkronisasi Dokumen:** `docs/requirements.md` (`v1.3`), `docs/design.md` (`v1.2`), `docs/test-plan.md` (`v1.1`)  
**Target Pembaca:** Tim Frontend (`apps/web` — React + Vite + Tailwind CSS), Designer (Poster 4:5 & Video Demo *1-Take*), dan tim presentasi.

---

## 1. Filosofi Desain & Identitas Visual

### Konsep Utama: *Warm Specialty Coffee meets Crisp Fintech SaaS*
Kesalahan paling umum pada proyek lomba AI adalah memakai tampilan *dark mode* neon ungu-biru yang terasa seperti "dashboard kripto / sci-fi", padahal pengguna kita adalah **pemilik kedai kopi/kafe UMKM** yang memeriksa toko di sela jam sibuk sambil berdiri memegang ponsel.

Karena itu, arah visual produk ini menggabungkan dua rasa sekaligus:
* **Hangat & membumi** seperti merek kedai kopi modern (*off-white* krem hangat, teks hitam arang lembut, bukan putih silau `#FFFFFF` polos).
* **Bersih & terpercaya** seperti aplikasi finansial modern (angka Rupiah rata kanan dengan *tabular numbers*, hierarki kartu jelas, warna semantik hemat dan tegas).

### Palet Warna & Token Tailwind CSS

| Peran Warna | Kode Hex | Token Tailwind / CSS | Penggunaan |
|---|---|---|---|
| **Canvas Utama** | `#FAF9F6` | `bg-[#FAF9F6]` | Latar halaman agar mata tidak cepat lelah saat dipakai lama atau direkam 1080p |
| **Permukaan Kartu** | `#FFFFFF` | `bg-white border border-stone-200` | Kartu KPI, panel Radar Stok, kartu Menu Storefront |
| **Teks Utama** | `#1C1917` | `text-stone-900` | Judul, angka utama, label penting |
| **Teks Sekunder** | `#57534E` | `text-stone-600` | Deskripsi pendukung, label sumbu grafik, *microcopy* |
| **Aksen Utama (Brand)** | `#15803D` | `bg-green-700 hover:bg-green-800` | Tombol utama (*Approve*, *Jalankan Investigasi*), status *AMAN*, kenaikan laba |
| **Aksen Hangat (Kafe)** | `#92400E` | `text-amber-800 bg-amber-50` | Badge *Traffic Driver*, *brand highlight* kopi, penanda simulasi |
| **Peringatan (Warning)** | `#D97706` | `text-amber-700 bg-amber-50 border-amber-200` | Promo jam sepi (`14.00–17.00`), status *WASPADA*, *fallback* mode aman |
| **Kritis / Ditolak** | `#DC2626` | `text-red-700 bg-red-50 border-red-200` | Bahan `DOI > DTE`, `EXPIRED_BLOCKED`, *margin leak* (`CM 3,95%`), kandidat ditolak |
| **Info / Netral AI** | `#0F766E` | `text-teal-700 bg-teal-50` | Badge langkah *Agent Trace*, indikator *Read-Only Inquiry* |

### Tipografi, Angka & Jarak
* **Font Utama:** `Plus Jakarta Sans` (judul & tombol — ramah, modern, sangat bagus untuk Bahasa Indonesia) atau `Inter` sebagai cadangan.
* **Wajib `tabular-nums` pada SEMUA angka finansial & kuota:** (`Rp542.000`, `3,95%`, `Sisa 40/40`) agar digit sejajar lurus saat dibandingkan di tabel atau berubah *real-time* saat *checkout*.
* **Skala Jarak (8pt Grid):** padding kartu `16px` (`p-4`) di Mobile, `24px` (`p-6`) di Desktop; jarak antarkartu `16px–20px` (`gap-4 lg:gap-5`).
* **Sudut & Elevasi:** *flat border* tipis (`rounded-xl border border-stone-200`) lebih tajam dan natural dibanding *drop shadow* tebal. Gunakan `shadow-sm` hanya untuk elemen mengambang (*Bottom Sheet*, *Sticky Cart Bar*, *Top Bar*).

---

## 2. Arsitektur Informasi & Strategi *Responsive* (Desktop vs Mobile)

### Prinsip Akses: *0-Click Demo Workspace* (Tanpa Login Blocker)
Selaras dengan aturan Guidebook Tech League 2026 (tautan aplikasi & QR Code Poster wajib bisa dibuka langsung tanpa hambatan login hingga 19 Januari 2027), layar pertama langsung membuka ruang kerja demo dengan **`Role Switcher`** yang jelas di atas:
* **Mode Pemilik (`Dashboard`):** 3 tab inti — `Overview & Radar`, `Investigasi & HITL`, `Evaluasi Hari+3`.
* **Mode Pembeli (`Mock Storefront`):** 1 halaman simulator kasir/*web-order* lengkap *Smart Upsell Drawer*.

### Strategi Navigasi & *Breakpoint*

| Elemen | **Mobile (`360–767 px`)** | **Tablet (`768–1023 px`)** | **Desktop (`≥ 1024 px`)** |
|---|---|---|---|
| **Top Bar** | Ringkas: Logo + *Segmented Switch* (`Pemilik` \| `Pembeli`) + ikon `Reset` | Sama + badge preset aktif (`Mode 1` / `Mode 2`) | Lengkap: Logo, *Role Switcher*, Badge Preset, dan tombol `Reset Demo` |
| **Navigasi Pemilik** | ***Bottom Navigation Bar*** tetap di bawah (3 ikon: `Radar`, `Agen/HITL`, `Evaluasi`) — mudah dijangkau jempol | *Top Sub-Tabs* horizontal | *Top Sub-Tabs* horizontal di bawah *Top Bar* (`max-w-7xl mx-auto`) |
| **Aksi Utama Pembeli** | ***Sticky Bottom Cart Bar*** + *Smart Upsell* berbentuk ***Bottom Sheet*** | *Drawer* samping 380 px | *Cart Sidebar* tetap di kanan (`w-80 lg:w-96`) + *Smart Upsell Drawer* |
| **Target Sentuh** | Minimal `44 × 44 px` untuk semua tombol, *stepper*, dan kartu | Minimal `44 × 44 px` | Minimal `36–40 px` dengan hover state halus |

---

## 3. Blueprint Detail 4 Layar (Desktop & Mobile)

### Layar 1 — `Overview & Radar` (Pemilik Kafe)

**Tujuan:** Dalam **5 detik**, pemilik langsung tahu: *ada masalah apa hari ini, seberapa mendesak, dan satu tombol untuk meminta agen menyelidikinya.*

* **Desktop Layout (`max-w-7xl`):**
  1. **Baris KPI Ringkas (4 Kartu Sejajar):** Menu Aktif (`12`), Bahan Kritis `DOI > DTE` (badge merah), *Margin Leak* Terdeteksi, Efisiensi Token Agen (`≤ 2.500 tok`).
  2. **Banner *Proactive Anomaly Watchdog*:** Muncul otomatis di posisi paling mencolok bila ada anomali aktif (mis. *"Surplus Susu Segar 6,0 L — DTE 1 hari, Rp120.000 berisiko terbuang"* atau *"CM Es Kopi Susu Aren turun ke 3,95%"*) disertai 1 tombol primer **`Jalankan Investigasi Agen`**.
  3. **Panel *Dual-Mode Trigger*:** 1 baris input teks bebas (*placeholder*: `Contoh: "Harga susu naik jadi Rp24.000/L"`) + tombol `Kirim`, didampingi 2 *quick chip* skenario: **`Mode 1: Susu Rp24.000/L`** & **`Mode 2: Overstock Susu (DTE 1)`**.
  4. **Grid 2 Kolom (50/50 atau 45/55):**
     * **Kiri — Radar Stok `DOI vs DTE`:** Daftar 10 bahan kritis dengan *horizontal progress bar* berwarna (`Hijau = Aman`, `Merah = Kritis DOI > DTE`, `Abu bergaris = EXPIRED_BLOCKED`).
     * **Kanan — Matriks 4 Kuadran Kasavana-Smith:** *Scatter chart* interaktif dengan garis batas vertikal **`5,83%`** (*menu mix*) dan garis horizontal rata-rata tertimbang CM. Menu *Traffic Driver* ditandai *ring* cokelat hangat + badge bintang/anchor.
* **Adaptasi Mobile (`< 768 px`):**
  * **Urutan vertikal (*single column*):** Banner *Watchdog* → *Dual-Mode Trigger* (*chips* *horizontal scroll*) → KPI grid `2×2` → Radar Stok (diurutkan paling kritis di atas) → **Matriks 4 Kuadran otomatis berubah menjadi *Quadrant Filter Cards*** (4 tab pil: `Stars`, `Plowhorses`, `Puzzles`, `Dogs`) karena *scatter plot* penuh selalu terlalu sempit dan sulit diklik di layar 360 px.

---

### Layar 2 — `Investigasi Agen & Gerbang HITL` (5 Elemen Wajib)

**Tujuan:** Membangun **kepercayaan pemilik kafe** agar tidak merasa "diatur oleh kotak hitam", sekaligus mempercepat keputusan dari analisis sampai aksi nyata dalam **< 1 menit**.

* **Desktop Layout (2 Kolom Asimetris: `7 / 5`):**
  * **Banner *Safe Fallback* (kondisional):** Hanya muncul bila `used_fallback = true` (*"Mode Aman Deterministik aktif — API AI sedang melambat, namun seluruh angka & rencana tetap valid."*).
  * **Kolom Kiri (Bukti & Transparansi AI):**
    1. ***Agent Trace* (Stepper Vertikal):** Setiap langkah *tool* menampilkan nomor urut, judul bahasa manusia, *bullet* fakta angka deterministik, alasan bisnis 1 kalimat, durasi (`84 ms`), dan *chip* token kecil (`258 tok`). Di atasnya tampil 1 bar kecil: `Total output tool: 1.135 / 2.500 tok`.
    2. **Kandidat Ditolak (*Explicit Rejection Cards*):** Kartu bernuansa merah lembut (`bg-red-50/60`) berisi nama menu + *chip* alasan manusiawi (bukan kode mentah: ubah `SAME_CATEGORY_MAIN_DRINK` → *"Sesama minuman utama — risiko kanibalisasi"*, `USES_SPIKED_INGREDIENT` → *"Memakai susu yang naik harga"*, `HIGH_BASELINE_ATTACH_RATE` → *"Sudah sering dibeli bareng > 25%"*).
  * **Kolom Kanan (Panel Keputusan *Sticky*):**
    3. **Proyeksi Sebelum vs Sesudah (3 Skenario):** Grafik batang ringkas + tabel perbandingan **`Konservatif (10%)`**, **`Moderat (20%)`**, **`Optimis (40%)`** lengkap *pill* permanen **`Asumsi Simulasi`** (contoh *Golden Benchmark*: `Rp430.000 → Rp458.000 / Rp486.000 / Rp542.000`).
    4. **Cek Stok Fisik 1 Menit & Edit Kuota:** Input angka besar + tombol `-` / `+` khusus **1 bahan kritis** yang terdeteksi (*"Cek kulkas: sisa susu segar saat ini (liter)"*), diikuti *stepper/slider* kuota harian (`max_quota`, default `40`). Bila stok diubah jadi `0` (atau `≤ kebutuhan harian`), muncul peringatan merah dan tombol `Approve` otomatis terkunci.
    5. **3 Tombol Keputusan Jelas:** **`Approve & Terapkan`** (hijau primer), **`Modifikasi & Approve`** (outline hijau), dan **`Reject`** (outline merah → membuka *modal/drawer* alasan wajib + tombol **`Reject & Susun Ulang Rencana`**).
* **Adaptasi Mobile (`< 768 px`):**
  * Menggunakan ***Progressive Disclosure*** (disusun vertikal tanpa membanjiri layar):
    1. **Ringkasan Dampak Utama** di paling atas (`+Rp112.000` skenario 40%, *asumsi simulasi*) + badge status `MENUNGGU PERSETUJUAN`.
    2. **Accordion Tertutup Default** untuk *Agent Trace* (tampilkan ringkasan *"4 langkah investigasi selesai • 1.135 tok"*) dan *Kandidat Ditolak* (*"2 menu ditolak otomatis"*) — bisa dibuka satu ketukan.
    3. **Kartu Cek Stok Fisik 1 Menit** dengan tombol `-` / `+` berukuran besar (`48 px`) agar nyaman ditekan satu tangan di depan kulkas dapur.
    4. ***Sticky Bottom Decision Bar***: tombol utama `Approve & Terapkan` + tombol `Ubah Kuota` + tombol `Reject`.

---

### Layar 3 — `Evaluasi Pasca-Promo (Simulasi Hari+3)`

**Tujuan:** Menutup siklus *closed-loop* dan membuktikan kepada juri maupun pemilik bahwa rekomendasi dipantau dampaknya secara jujur.

* **Banner Permanen (Wajib Selalu Terlihat):** Strip kuning hangat berbingkai tipis di paling atas halaman:  
  `DATA SIMULASI PASCA-EKSEKUSI (HARI+3) — Angka di bawah adalah simulasi ilustratif, bukan transaksi riil 3 hari.`
* **Desktop Layout:** Grid `2×2` berisi 4 kartu perbandingan **Proyeksi vs Realisasi (Simulasi)**:
  1. Konversi *Upsell* (dengan *progress bar* target vs simulasi)
  2. *Waste* Bahan Terselamatkan (Liter & Rupiah)
  3. *Blended Margin* Menu Terdampak
  4. Status Anti-Kanibalisasi (badge hijau besar **`AMAN`** + catatan 1 kalimat stabilitas penjualan menu utama lain)
* **Adaptasi Mobile:** Tumpukan vertikal 4 kartu ringkas dengan label `Proyeksi` dan `Realisasi` bersebelahan dalam 2 sub-kolom kecil.

---

### Layar 4 — `Mock Storefront` (Simulator Pembeli / Kasir)

**Tujuan:** Membuktikan syarat ***beyond text generation*** — keputusan yang di-*Approve* pemilik **langsung hidup** di pengalaman belanja pembeli dengan kuota *real-time* dan pemotongan stok FEFO.

* **Control Bar Simulasi (Diberi Label Halus "Mode Demo"):**
  * Pemilih **Simulasi Jam Operasional** berupa *segmented toggle* 2 tombol cepat: **`09.00 (Jam Ramai)`** | **`15.00 (Jam Sepi 14–17)`** plus slider opsional jam `08–21 WIB`. Dengan membedakan visual bar ini memakai garis putus-putus halus (`border-dashed border-amber-300 bg-amber-50/70`), pembeli langsung paham bahwa ini *control bar* simulator — bukan bagian dari UI toko asli.
* **Desktop Layout (`8 / 4`):**
  * **Kiri — Katalog 12 Menu:** Grid `3 kolom` kartu menu dengan foto/ilustrasi bernuansa hangat (atau *placeholder* warna kopi/matcha/cokelat minimalis bila belum ada foto asli), kategori kecil, harga reguler (dicoret rapi bila ada diskon jam sepi aktif), dan tombol `+ Tambah` responsif.
  * **Kanan — *Cart Sidebar* + *Smart Upsell Card*:** Begitu *Es Kopi Susu Aren* masuk keranjang, muncul kartu beraksen hangat **`Rekomendasi Hemat`** (mis. *"Tambah Rp5.000 dapat Mini Milk Pudding"*) lengkap dengan **hitung mundur kuota (*live pill*):** `Sisa 40 / 40 kuota`. Saat *checkout* selesai, angka langsung turun menjadi `Sisa 39 / 40` dan menampilkan *toast* sukses (*"Pesanan diterima! Stok susu terpotong otomatis (FEFO)."*). Bila kuota mencapai `0`, penawaran **otomatis menghilang**.
* **Adaptasi Mobile (`< 768 px`):**
  * Katalog menu tampil `2 kolom` rapat (atau `1 kolom` horizontal *list card* yang lebih nyaman dibaca di layar `360 px` — *recommended*: gambar kotak `72×72 px` di kiri, nama + harga di tengah, tombol `+` bulat di kanan).
  * ***Sticky Bottom Cart Bar*** muncul setelah minimal 1 item dipilih (`1 item • Rp20.000 — Lihat Keranjang`).
  * Saat bar diketuk, terbuka ***Bottom Sheet* Keranjang + *Smart Upsell Drawer*** dari bawah layar (pengguna langsung melihat tawaran `Tambah Rp5.000` + sisa kuota + tombol `Checkout` di area jempol).

---

## 4. 10 Tips Praktis Senior UI/UX Agar Terlihat Natural (Bukan Template AI Kaku)

1. **Hindari Estetika "AI Klise" (Ungu Neon, *Glassmorphism*, *Sparkle* Berlebihan):** Gunakan satu warna aksen hijau-daun (`#15803D`) dan aksen hangat cokelat-kafe (`#92400E`). Pemilik kafe lebih percaya tampilan yang bersih seperti aplikasi kasir/bank modern.
2. **Gunakan *Microcopy* Bahasa Indonesia Sehari-Hari:** Ganti istilah robotik (`EXECUTE_RULE`, `SAME_CATEGORY_MAIN_DRINK`, `INFERENCING`) menjadi bahasa manusia (*"Terapkan ke Toko"*, *"Sesama minuman utama — risiko kanibalisasi"*, *"Sedang memeriksa resep & stok..."*). Kode teknis cukup disimpan di *tooltip* atau log backend.
3. **Terapkan *Progressive Disclosure* di Mobile:** Jangan tampilkan 6 langkah *Agent Trace* + tabel 4 kolom + form stok terbuka semua sekaligus. Utamakan **1 angka keputusan utama** di atas, lalu detailnya dibuka lewat *accordion*.
4. **Pastikan *Touch Target* Minimal `44×44 px`:** Terutama untuk tombol `-` / `+` **Cek Stok Fisik 1 Menit**, tombol `+ Tambah` menu, dan tombol *Approve* di *bottom bar* ponsel.
5. **Bangun Hierarki Angka 3 Tingkat:**
   * *Tier 1 (Hero):* `text-2xl font-bold tabular-nums` → `+Rp112.000` / `Sisa 40/40`
   * *Tier 2 (Pendukung):* `text-sm font-semibold text-stone-800` → `HPP Rp14.600`
   * *Tier 3 (Konteks):* `text-xs text-stone-500` → `Asumsi konversi 40% dari 80 cup`
6. **Rancang 4 *State* Wajib untuk Setiap Komponen:** Jangan hanya mendesain *happy path*. Siapkan *skeleton loading* yang halus saat polling `800 ms`, *empty state* ramah saat belum ada promo aktif (*"Belum ada promo aktif — jalankan investigasi agen dari Radar"*), *error banner* ramah saat kuota habis (`409`), dan *fallback badge* bila Gemini API melambat.
7. **Desain untuk Keterbacaan Video *1-Take* (720p/1080p) & Poster 4:5:** Hindari font `< 12 px` pada tabel penting. Pastikan jarak antarkartu lega dan kontras teks tinggi (`WCAG AA ≥ 4.5:1`) supaya angka `Rp542.000` dan `Sisa 40 → 39` tetap terbaca tajam saat juri menonton video di layar kecil.
8. **Ubah *Scatter Chart* Menjadi *Filter Cards* di Mobile:** Grafik kuadran yang memaksa *pinch-zoom* di HP merusak UX. *Responsive fallback* berbasis 4 tab kartu (`Stars`, `Plowhorses`, `Puzzles`, `Dogs`) jauh lebih natural dan cepat dipahami.
9. **Animasi Mikro Ringan & Fungsional (`150–250 ms`):** Gunakan transisi lembut hanya untuk memberi *feedback* nyata — *fade-in* tiap langkah *Agent Trace* saat *polling*, *slide-up* pada *Smart Upsell Bottom Sheet*, dan efek *pulse* singkat saat angka kuota berubah `40 → 39`.
10. **Satu Keluarga Ikon Konsisten (`lucide-react`):** Gunakan *stroke width* seragam (`1.75` atau `2`), tanpa mencampur ikon 3D, emoji warna-warni berlebihan, dan ikon *filled/outlined* berbeda-beda.

---

## 5. Panduan *Handoff* Designer → Frontend (`React + Tailwind CSS`)

### Ringkasan *Breakpoint* Utama
* `default` (`< 640px`): Mobile 1 kolom, *Bottom Nav*, *Sticky Cart Bar*, *Bottom Sheet*, *Quadrant Cards*.
* `md:` (`768px–1023px`): Tablet 2 kolom ringkas, *Top Sub-Tabs*, *Drawer* samping.
* `lg:` / `xl:` (`≥ 1024px`): Desktop `max-w-7xl mx-auto px-6`, 2 kolom asimetris (`7/5` di HITL, `8/4` di Storefront), *Scatter Chart* Kasavana-Smith penuh.

### Urutan Pengerjaan Komponen (Selaras Prioritas `P0` / `P1`)
1. **Tahap 1 (`P0` — Fondasi & Navigasi):** *Design tokens* Tailwind (`index.css` + font `Plus Jakarta Sans`), `TopBar` + *Role Switcher* + `MobileBottomNav`, tombol `Reset Demo`.
2. **Tahap 2 (`P0` — Layar 1 *Overview & Radar*):** `AnomalyWatchdogBanner`, `DualModeTrigger`, `InventoryRadarCard`, `MenuQuadrantView` (*Scatter* di Desktop + *Filter Cards* di Mobile).
3. **Tahap 3 (`P0` — Layar 2 *Investigasi & HITL*):** `AgentTraceStepper`, `RejectedCandidatesList`, `ProjectionScenarioCards` (`10%/20%/40%` + badge *"Asumsi Simulasi"*), `PhysicalStockAndQuotaForm`, `HitlDecisionBar` + *Modal Reject & Re-plan*.
4. **Tahap 4 (`P0` — Layar 4 *Mock Storefront*):** `SimHourControlBar`, `MenuCatalogGrid`, `CartPanel` (*Sidebar* Desktop / *Bottom Sheet* Mobile), `SmartUpsellBanner` dengan *live quota countdown* + *Toast* FEFO.
5. **Tahap 5 (`P1` — Layar 3 *Evaluasi Hari+3* & Polish):** `SimulationDisclaimerBanner`, 4 kartu metrik komparasi, *skeleton loading*, uji kontras & tangkapan layar untuk **Proposal Teknis** (3–6 screenshot wajib) serta **Poster 4:5**.

### Daftar Aset Visual Minimal
* 1 logo sederhana produk (SVG bersih, bekerja bagus di ukuran `24 px` *favicon* maupun *header* Poster).
* 12 *thumbnail* menu kafe bergaya fotografi hangat seragam (*aspect-ratio* `4:3` atau `1:1`, atau ilustrasi vektor/ikon kategori minimalis yang rapi jika waktu produksi foto ketat).
* 1 komponen *badge* kategori bersih (`MAIN_DRINK`, `FOOD_SNACK`, `DESSERT`, `ADD_ON`) agar visual menu langsung bisa dibedakan sekilas.
