# NALARIS · Inventaris Website, Kebutuhan UI/UX & Seluruh Teks

**Tanggal:** 26 Desember 2026
**Sumber:** seluruh file `fe/src` (11 halaman, 2 layout, 4 komponen UI, `formatters.ts`, `ingredientSheet.ts`), konten dinamis dari `be/src` (watchdog, critic agent, deterministic tools, R&D, evaluasi, waste analytics, data seed), serta `docs/requirements.md` v2.1.
**Dokumen pendamping:** `docs/design-system.md` (token visual & komponen), `docs/ui-ux-blueprint.md` (rencana perombakan).

Cara membaca dokumen ini:
- **Bagian 1 sampai 3** menjelaskan produknya, siapa penggunanya, dan daftar layar yang harus didesain.
- **Bagian 4 sampai 14** membahas satu per satu halaman: tujuan, isi, UI/UX yang perlu dibuat, dan **seluruh teks yang tampil** (disalin persis dari kode).
- **Bagian 15** berisi teks dinamis dari backend dan data contoh untuk mockup.
- **Bagian 16** berisi catatan copywriting yang perlu diperbaiki.

Konvensi penulisan teks:
- Teks di dalam tanda `"..."` adalah teks persis yang tampil di layar.
- `{nama}` adalah nilai dinamis (angka, nama toko, nama menu, dan sebagainya).
- Kolom **Bahasa** menandai teks yang masih Inggris (**EN**) atau sudah Indonesia (**ID**).

---

## Daftar Isi

1. [Ringkasan Produk](#1-ringkasan-produk)
2. [Pengguna, Tujuan & Alur Utama](#2-pengguna-tujuan--alur-utama)
3. [Peta Situs & Daftar Layar yang Perlu Didesain](#3-peta-situs--daftar-layar-yang-perlu-didesain)
4. [Elemen Global (Navbar, Sidebar, Toast, Loading)](#4-elemen-global)
5. [Landing Page `/`](#5-landing-page-)
6. [Login `/login`](#6-login-login)
7. [Register `/register`](#7-register-register)
8. [Ringkasan `/dashboard`](#8-ringkasan-dashboard)
9. [Strategi AI / Gerbang HITL `/agent`](#9-strategi-ai--gerbang-hitl-agent)
10. [Katalog & Stok `/catalog`](#10-katalog--stok-catalog)
11. [R&D Menu Baru `/rnd`](#11-rd-menu-baru-rnd)
12. [Operasional `/operations`](#12-operasional-operations)
13. [Evaluasi Promo `/evaluations`](#13-evaluasi-promo-evaluations)
14. [Halaman Toko Pembeli `/toko/:slug`](#14-halaman-toko-pembeli-tokoslug)
15. [Teks Dinamis dari Backend & Data Contoh](#15-teks-dinamis-dari-backend--data-contoh)
16. [Catatan Copywriting yang Perlu Dibereskan](#16-catatan-copywriting-yang-perlu-dibereskan)

---

## 1. Ringkasan Produk

**NALARIS** adalah aplikasi web untuk pemilik UMKM F&B (kedai kopi, bakery, resto kasual, minuman, atau usaha kustom). Fungsinya menjaga **margin laba** dan menekan **food waste** bahan cepat basi.

Yang membedakannya dari chatbot biasa: NALARIS adalah **agen AI** yang:
1. **Mendeteksi** masalah sendiri (harga bahan naik, stok hampir basi, margin menu tergerus).
2. **Menyelidiki** dengan 7 alat hitung deterministik (angka dihitung kode, bukan dikarang AI).
3. **Mengusulkan** promo, bundel, atau upsell lengkap dengan proyeksi 3 skenario laba.
4. **Meminta persetujuan pemilik** (Human-in-the-Loop / HITL) setelah lolos 6 pemeriksaan keamanan.
5. **Menerapkan** promo langsung ke halaman toko publik dengan kuota real-time dan pemotongan stok FEFO (First Expired, First Out).
6. **Mengukur** hasilnya (evaluasi simulasi Hari+3, ekspor laporan PDF).

**Konteks kompetisi:** Tech League 2026 · GDG on Campus IPB University, cabang Software Development, tema *"Agentic Era: Human-AI Collaboration in the Digital Economy"*.

**Tiga masalah inti yang diselesaikan** (dari `requirements.md`):

| # | Masalah | Contoh nyata |
|---|---|---|
| 1 | *Silent profit leakage* | Toko ramai, tapi laba anjlok diam-diam karena harga susu naik bersamaan dengan voucher yang menumpuk |
| 2 | *Perishable food waste* | Susu segar menumpuk melebihi sisa umur simpan, pemilik bingung cara menghabiskannya |
| 3 | Salah strategi promo & kanibalisasi | Menaikkan harga menu penarik pelanggan, atau membuat bundel yang memakan menu bermargin tinggi |

---

## 2. Pengguna, Tujuan & Alur Utama

### 2.1 Persona

| Persona | Siapa | Tujuan | Kendala | Layar yang dipakai |
|---|---|---|---|---|
| **Pemilik toko** (utama) | Raka Pratama, 31 th, pemilik *Kopi Ruang Rasa* (2 cabang, 12 menu) | Margin sehat saat harga bahan naik turun, susu tidak terbuang, promo benar-benar menghasilkan laba | Tidak sempat mengolah ribuan baris data POS di Excel, sering baru sadar rugi di akhir bulan | Semua halaman portal |
| **Pembeli** (sekunder) | Nadia Putri, 24 th, pelanggan pesan langsung lewat web | Pesan cepat, harga jelas, dapat tawaran pelengkap yang relevan | Kecewa kalau promo ternyata sudah habis kuota saat bayar | `/toko/:slug` |
| **Juri kompetisi** (tersirat) | Menilai produk lewat demo, video 1-take, dan poster | Paham alur & nilai produk dalam hitungan detik | Waktu menilai terbatas | Landing, Login 1-klik, alur Ringkasan → Strategi AI → Toko |

Kebiasaan pemilik yang memengaruhi desain: membuka ringkasan lewat **laptop/tablet** sekitar jam 10.00 dan 16.00, dan bersedia meluangkan **1 menit** untuk cek stok fisik sebelum menyetujui promo.

### 2.2 Alur Utama (Siklus Deteksi → Putuskan → Terapkan → Ukur)

```
[Landing] → [Login 1-klik / Register]
                │
                ▼
1. DETEKSI   Ringkasan: KPI, "Perlu Ditindaklanjuti", Radar Stok, Matriks Menu
                │  klik "Investigasi" / ketik pertanyaan / "Audit Toko"
                ▼
2. PUTUSKAN  Strategi AI: rekomendasi + keamanan + proyeksi + cek stok fisik
                │  "Setujui & Terapkan" / "Ubah Kuota & Setujui" / "Tolak"
                ▼
3. TERAPKAN  Halaman Toko: promo & "Bundle Offer" muncul, kuota berkurang tiap checkout
                │
                ▼
4. UKUR      Operasional (aturan live, struk) & Evaluasi (proyeksi vs Hari+3, PDF)

Pendukung:   Katalog & Stok (bahan, batch, menu, resep, impor, QR toko)
             R&D Menu Baru (tren pasar → 3 konsep menu → terbitkan ke katalog)
```

### 2.3 Tiga Skenario Demo (Journey)

| Journey | Pemicu | Hasil yang ditunjukkan UI |
|---|---|---|
| **A · Harga naik** (Mode 1, *Cost-Spike*) | Pemilik mengetik *"Harga susu naik jadi Rp24.000/L"* | Agen mendeteksi Es Kopi Susu Aren adalah *Traffic Driver* (ada di 64% keranjang pelanggan baru), margin tinggal Rp600 (3,95%). Rekomendasi: jangan naikkan harga, pasang upsell Butter Croissant / Extra Espresso Shot di jam sepi 14.00 sampai 17.00 |
| **B · Stok berlebih** (Mode 2, *Overstock*) | Radar mendeteksi Susu Segar 22 L, kedaluwarsa 1 hari, surplus 6 L (Rp120.000) | Rekomendasi: "Tambah Rp5.000 dapat Mini Milk Pudding", kuota 40 porsi. Di toko, kuota turun 40 → 39 setelah checkout |
| **C · Tolak & susun ulang** | Pemilik menolak dengan alasan, misalnya *"Butter Croissant sedang hampir habis"* | Toko tidak berubah, agen menyusun rencana alternatif dan kembali ke gerbang HITL |

---

## 3. Peta Situs & Daftar Layar yang Perlu Didesain

### 3.1 Peta Situs

| Area | Rute | Nama di menu | Login? |
|---|---|---|---|
| Publik | `/` | Landing | Tidak |
| Publik | `/login` | Sign in | Tidak |
| Publik | `/register` | Create store account | Tidak |
| Pembeli | `/toko/:slug` | Halaman Toko | Tidak |
| Portal | `/dashboard` | Ringkasan | Ya |
| Portal | `/catalog` | Katalog & Stok › sub-tab "Katalog & Stok" | Ya |
| Portal | `/rnd` | Katalog & Stok › sub-tab "R&D Menu Baru" | Ya |
| Portal | `/agent`, `/agent/:runId` | Strategi AI | Ya |
| Portal | `/operations` | Operasional & Evaluasi › sub-tab "Operasional" | Ya |
| Portal | `/evaluations` | Operasional & Evaluasi › sub-tab "Evaluasi Promo" | Ya |

### 3.2 Daftar Frame yang Perlu Didesain

Kolom **D** = desktop (1440 px), **M** = mobile (390 px). ✔ = wajib, ○ = disarankan.

| # | Layar / State | D | M | Catatan |
|---|---|---|---|---|
| 1 | Landing (8 section + footer) | ✔ | ✔ | Navbar 2 state: atas (putih) & scroll (pill biru) |
| 2 | Login (normal, error, loading 1-klik) | ✔ | ✔ | |
| 3 | Register (normal, chip format terpilih, error) | ✔ | ✔ | |
| 4 | Ringkasan · toko berisi data | ✔ | ✔ | Mobile: matriks jadi tab kuadran |
| 5 | Ringkasan · toko kosong (onboarding) | ✔ | ○ | 2 kartu jalur awal |
| 6 | Ringkasan · loading & error | ○ | ○ | Skeleton + kartu "Coba Lagi" |
| 7 | Strategi AI · rekomendasi menunggu persetujuan (Mode 2 stok berlebih) | ✔ | ✔ | Layar terpenting. Mobile: hero gradien + sticky bar |
| 8 | Strategi AI · Mode 1 harga naik | ✔ | ○ | Info "Bukan menu penarik pelanggan" bila relevan |
| 9 | Strategi AI · accordion terbuka (Jejak Analisis, Kandidat Ditolak, Draf PO) | ✔ | ○ | |
| 10 | Strategi AI · stok fisik tidak cukup (tombol terkunci) | ✔ | ✔ | Peringatan rose |
| 11 | Strategi AI · modal Tolak | ✔ | ✔ | Mobile = bottom sheet |
| 12 | Strategi AI · sudah disetujui / ditolak | ✔ | ○ | Kartu hasil keputusan |
| 13 | Strategi AI · mode baca saja | ○ | ○ | Jawaban tanpa draf promo |
| 14 | Strategi AI · belum ada analisis (empty) | ○ | ○ | |
| 15 | Katalog · tab Bahan (dengan impor pratinjau) | ✔ | ✔ | Tab sticky |
| 16 | Katalog · tab Menu & Resep | ✔ | ○ | Form "Add New Menu" sticky |
| 17 | Katalog · tab Profil Toko (QR, impor POS) | ✔ | ○ | |
| 18 | R&D · brief + tren | ✔ | ✔ | |
| 19 | R&D · hasil 3 konsep (salah satu sudah diterbitkan) | ✔ | ○ | |
| 20 | Operasional · Live Rules & Receipts | ✔ | ○ | |
| 21 | Operasional · What-If Simulator | ✔ | ○ | Slider + kurva |
| 22 | Operasional · Local ML Models | ✔ | ○ | Tabel prakiraan, lift, anomali |
| 23 | Evaluasi · berisi data | ✔ | ✔ | |
| 24 | Evaluasi · kosong | ○ | ○ | |
| 25 | Halaman Toko · katalog + keranjang + Bundle Offer | ✔ | ✔ | Mobile: tombol keranjang mengambang + bottom sheet |
| 26 | Halaman Toko · keranjang kosong, toko tidak ditemukan | ○ | ○ | |
| 27 | Drawer navigasi portal (mobile) | | ✔ | |
| 28 | Toast 4 varian | ✔ | | Komponen, bukan layar |

**Minimum untuk presentasi:** frame 1, 2, 4, 7 (D+M), 10, 11, 15, 25 (D+M), 23.

---

## 4. Elemen Global

### 4.1 Navbar Publik (Landing)

**Tujuan:** navigasi ke section landing dan mengarahkan pengunjung ke daftar/masuk.
**UI/UX:** dua state. Di atas halaman: bar putih selebar layar. Setelah scroll: berubah menjadi pill biru mengambang. Section aktif ditandai otomatis saat scroll. Di mobile: tombol menu bulat membuka kartu dropdown.

| Elemen | Teks | Bahasa |
|---|---|---|
| Logo | "nalaris" | |
| Menu | "Platform" · "Capabilities" · "Channels" · "How it works" | EN |
| Tombol (belum login) | "Sign in" · "Get started" | EN |
| Tombol (sudah login) | "{nama toko}" + ikon panah. Mobile: "Open {nama toko}" | EN |
| Aksesibilitas | "Primary navigation", "Toggle menu" | EN |

### 4.2 Footer Publik

**Tujuan:** tautan cepat, ajakan daftar terakhir, identitas merek.
**UI/UX:** latar biru brand dengan tepi atas bergelombang, 3 kolom tautan, form email, wordmark raksasa "NALARIS" dengan 3 badge mengambang yang menghindar dari kursor.

| Bagian | Teks |
|---|---|
| Kolom 1 judul | "Platform" |
| Kolom 1 tautan | "FEFO Inventory" · "Menu Engineering" · "AI Profit Strategist" |
| Kolom 2 judul | "Workflows" |
| Kolom 2 tautan | "Margin Watchdog" · "Delivery Channels" · "Three-Step Setup" |
| Kolom 3 judul | "Workspace" |
| Kolom 3 tautan | "Sign in" · "Create store account" · "Kopi Ruang Rasa" · "Roti Wangi Bakery" |
| Ajakan | "Launch your F&B profit workspace today." |
| Form email | label "Work email", placeholder "you@yourstore.com", tombol "GET STARTED" |
| Wordmark | "NALARIS" |
| Badge mengambang | "FEFO Sync" · "MARGIN +18%" · "QR Storefront" |
| Bar legal | "© 2026 NALARIS · Tech League 2026 · GDG on Campus IPB University" |
| Bar legal kanan | "FEFO Atomic Sync" · "HITL Verified" |

Semua teks footer: **EN**.

### 4.3 Sidebar Portal Pemilik

**Tujuan:** navigasi 4 langkah alur kerja + akses cepat ke halaman toko + identitas pengguna.
**UI/UX:** desktop sidebar tetap lebar 224 px. Mobile: topbar 56 px + drawer kiri. Titik biru kecil di "Strategi AI" bila ada rekomendasi menunggu. Sub-tab berbentuk segmented control muncul di atas konten untuk menu yang punya 2 halaman.

| Elemen | Teks | Bahasa |
|---|---|---|
| Logo + nama | "nalaris" · "{nama toko}" (atau "Workspace") | |
| Jenis usaha | "Coffee Shop / Cafe" · "Bakery & Pastry" · "Fast Casual & Bowls" · "Beverage Bar" · "Custom F&B Store" (fallback "F&B Store") | EN |
| Menu 1 | "Ringkasan" | ID |
| Menu 2 | "Katalog & Stok" (sub-tab: "Katalog & Stok" · "R&D Menu Baru") | ID |
| Menu 3 | "Strategi AI" (tooltip titik: "Ada rekomendasi menunggu persetujuan") | ID |
| Menu 4 | "Operasional & Evaluasi" (sub-tab: "Operasional" · "Evaluasi Promo") | ID |
| Tautan bawah | "Halaman Toko" (buka tab baru) | ID |
| Pengguna | "{nama lengkap}" · "{email}" | |
| Keluar | "Keluar" | ID |
| Topbar mobile | "{nama toko}" atau "NALARIS" · tautan "Halaman Toko" | ID |
| Aksesibilitas | "Navigasi ruang kerja", "Buka navigasi", "Tutup navigasi" | ID |

### 4.4 Toast (Notifikasi)

**UI/UX:** muncul di kanan bawah, maksimal 4 sekaligus, hilang otomatis setelah 5,2 detik, ada tombol tutup ("Tutup notifikasi"). 4 varian: sukses, info, peringatan, error. Daftar teks toast per halaman ada di bagian masing-masing.

### 4.5 Loading & State Umum

- Loading halaman: skeleton shimmer biru meniru bentuk konten.
- Loading tombol: ikon berputar menggantikan ikon tombol.
- Tidak ada teks "Loading..." kecuali tombol PDF ("Generating PDF...").

---

## 5. Landing Page `/`

**Tujuan halaman:** meyakinkan pemilik F&B (dan juri) bahwa NALARIS adalah "sistem operasi laba" yang menghubungkan biaya bahan, stok kedaluwarsa, dan promo AI, lalu mengarahkan mereka untuk mendaftar.
**Target konversi:** isi email → `/register?email=...`.
**Bahasa saat ini:** seluruhnya **EN**.

### 5.1 Hero + Preview Dashboard Interaktif

**UI/UX yang perlu dibuat:** judul besar di tengah, paragraf, form email, lalu **mockup dashboard dalam bingkai browser** yang bisa diklik (pilih kanal, toggle lonjakan harga susu, margin langsung berubah).

| Elemen | Teks |
|---|---|
| H1 | "The profit operating system for modern F&B teams" |
| Paragraf | "NALARIS connects ingredient costs, FEFO batch expiry, and AI merchandising into one real-time dashboard, keeping margins protected under owner control." |
| Form | label tersembunyi "Work email", placeholder "Enter your work email", tombol "Get started free" |
| Catatan bawah | "Start from 0 SKUs or import Excel · Owner approval before every live promo" |
| URL bingkai | "https://app.nalaris.id/dashboard" |
| Sidebar mockup | "nalaris" · "Dashboard" · "Catalog & FEFO" · "AI Strategist" · "R&D Lab" · "Live Operations" · "Evaluations" · "Storefront" |
| Header mockup | "Dashboard" · "Kopi Ruang Rasa · Live telemetry" · badge "FEFO Active" |
| KPI 1 | "Net Contribution (7d)" · "Rp 14.82M" · "6.4% vs last week" |
| KPI 2 | "Avg Food Cost (HPP)" · "31.4%" · "2.1% below cap" |
| KPI 3 | "Expiring Stock (DTE)" · "2 Batches" · "Fresh Milk · 36h left" |
| KPI 4 | "Smart Upsell Lift" · "+18.2%" · "14 / 25 daily quota" |
| Grafik | "Projected Net Margin (Holt-Winters 7d)" · "Rp 14.82M" · "from Rp 13.92M" · badge "Next 7 Days" · label hari "Mon" sampai "Sun", "Mon+" |
| Simulator | "What-If Margin Simulator" · badge "Interactive" · "Iced Aren Latte · Menu price Rp 24.000" |
| Pilihan kanal | "Direct Storefront · 0% fee" · "ShopeeFood · 15% fee" · "GoFood · 20% fee" · "GrabFood · 20% fee" |
| Toggle | "Simulate +20% Fresh Milk cost spike" |
| Hasil | "Recipe HPP + Channel Fee" · "Net Margin / Cup" · "{Rp}" · "{persen}" |

### 5.2 Strip Format Bisnis

| Elemen | Teks |
|---|---|
| Kalimat | "Purpose-built for multi-format F&B operators. Start with a tailored template or build from zero SKUs." |
| Daftar | "Coffee Shops" · "Bakery & Pastry" · "Fast Casual" · "Beverage Bars" · "Multi-Outlet Kitchens" |

### 5.3 Platform (`#platform`) · Bento 2×2

**UI/UX:** 4 kartu fitur berlatar biru sangat muda, masing-masing dengan ilustrasi UI mini.

| Elemen | Teks |
|---|---|
| Eyebrow | "Everything your F&B operation needs" |
| H2 | "One platform. Every profit workflow." |
| Paragraf | "One workspace for batch-level inventory, recipe costing, local ML forecasting, and customer storefront promos." |
| **Kartu 1** judul | "FEFO Batch & Cost Tracking" |
| Kartu 1 isi | "Track ingredient unit prices and expiry batches. Every order deducts the earliest-expiring stock atomically before waste occurs." |
| Kartu 1 link | "Explore catalog" |
| Kartu 1 ilustrasi | "Fresh Milk 1L · Batch B-14" / "12.4 L left · Expires in 36h" / "Priority FEFO"; "Arabica Espresso Roast · B-09" / "6.8 kg left · Expires in 18d" / "Healthy"; "French Butter Sheet · B-21" / "4.2 kg left · Expires in 48h" / "Watch DTE" |
| **Kartu 2** judul | "Kasavana-Smith Menu Control" |
| Kartu 2 isi | "Classify every SKU into Stars, Plowhorses, Puzzles, and Dogs using live recipe HPP across Direct, GoFood, GrabFood, and ShopeeFood." |
| Kartu 2 link | "See menu matrix" |
| Kartu 2 ilustrasi | "Iced Aren Latte" · "Star Menu" · "Contribution Margin" · "54.6% (Rp 13.100)" · "Almond Croissant · Puzzle (Upsell Target)" · "61.2% margin" · "Classic Americano · Plowhorse (Traffic Driver)" · "48.0% margin" |
| **Kartu 3** judul | "Local Quantitative ML Engine" |
| Kartu 3 isi | "Run 7-day Holt-Winters demand forecasting, Z-Score + MAD anomaly detection, and market basket lift mining locally in milliseconds." |
| Kartu 3 link | "Explore analytics" |
| Kartu 3 ilustrasi | "Basket Lift" · "Aren Latte → Butter Croissant" · "Z-Score Watch" · "Milk unit cost spike detected" |
| **Kartu 4** judul | "Live Storefront & Smart Upsell" |
| Kartu 4 isi | "Publish approved offers straight to your public store URL with downloadable QR codes, atomic quota limits, and real-time receipts." |
| Kartu 4 link | "Open public storefront" |
| Kartu 4 ilustrasi | "Approved Rule" · "FEFO Deduct" (dan ikon langkah) |

### 5.4 Capabilities (`#capabilities`) · 3 Kartu Fitur Bergantian

| Kartu | Eyebrow | Judul | Paragraf | Poin-poin |
|---|---|---|---|---|
| 1 | "Real-time visibility" | "See every margin leak. The moment it happens." | "Most F&B owners spot ingredient spikes or expiring stock after money is already lost. NALARIS monitors DOI vs. DTE and recipe costs continuously." | "Instant cost-spike impact mapped across every affected recipe" · "Perishable radar comparing Days of Inventory against Days to Expiry" · "Bulk import ingredients from Excel (.xlsx), Google Sheets, or POS CSV" · "Export executive profit & promo evaluation reports as PDF in one click" |
| 2 | "Human-in-the-loop controls" | "Set the guardrails once. NALARIS enforces them always." | "Autonomous analysis should never mean reckless discounting. Every recommendation passes a deterministic Finance Critic before asking for your final sign-off." | "5 hard Finance & Risk Critic checks block margin-negative promos" · "Reject with feedback to trigger an immediate AI re-plan" · "Pause or resume live storefront promos & send Discord/Slack/n8n webhooks" |
| 3 | "AI Strategist & R&D Lab" | "Your store's profit strategist works 24/7." | "Ask in plain language or trigger a full store audit. The agent calls 7 verified tools, explains rejected candidates, and even designs new seasonal menu concepts with instant BOM costing." | "7 deterministic tools for HPP, stock, elasticity, PO restock & staging" · "Transparent Agent Trace showing every fact and rejected candidate" · "R&D Product Ideation grounded in market trends and current stock" · "One-click apply from R&D recipe blueprint straight into your catalog" |

Ilustrasi di tiap kartu:
- **Kartu 1** "Live anomaly watchdog" · "Just now" · "Fresh Milk price rose +18% (Rp 24.000/L)" / "4 dairy beverages affected · Margin down Rp 1.450/cup" · "Overstock alert · Batch #B14 expires in 36h" / "DOI 3.8d exceeds DTE 1.5d · Smart upsell staged" · "Executive PDF report ready" / "3-day promo lift & saved food waste summary"
- **Kartu 2** "Finance Critic · 5/5 Guardrails Passed" · "HITL Gate" · "Projected Lift" "+Rp 640K" · "Daily Quota Cap" "25 cups/day" · "Margin floor protection" "34.2% net margin (min 25%)" · "Physical stock check confirmed" · tombol "Approve & Publish"
- **Kartu 3** ubin "FEFO Scan" · "HPP Audit" · "R&D BOM" · "Webhook"; kartu agen "NALARIS Strategist" · "3 scenarios verified" · "Staged off-peak bundle & smart upsell to clear 12.4 L Fresh Milk before expiry while lifting contribution margin by +Rp 640.000 over 3 days."

### 5.5 Metrik

| Angka | Judul | Sub |
|---|---|---|
| "<5ms" | "Local ML inference speed" | "Holt-Winters, Z-Score & basket lift run locally at zero LLM cost" |
| "7" | "Deterministic analytics tools" | "Every HPP, FEFO, and scenario calculation verified in code" |
| "5" | "Finance & risk guardrails" | "Automated critic audit before any promo reaches your approval queue" |
| "100%" | "Owner-approved actions" | "Nothing goes live on your storefront until you click Approve" |

### 5.6 Channels (`#ecosystem`)

| Elemen | Teks |
|---|---|
| Eyebrow | "Channels & Data Sources" |
| H2 | "Works with the tools your store already uses" |
| Paragraf | "Import inventory from Excel or Google Sheets, upload POS CSV exports, model delivery commissions, and dispatch approval webhooks to Discord, Slack, or n8n." |
| Tombol | "Connect your store" |
| 16 ubin | "GoFood" · "GrabFood" · "ShopeeFood" · "Direct Web" · "Excel .xlsx" · "Google Sheets" · "POS CSV" · "QR Menu" · "FEFO Ledger" · "NALARIS" (ubin tengah) · "Discord Hook" · "Slack Hook" · "n8n Flow" · "PDF Report" · "Kasavana Matrix" · "Supabase DB" |

### 5.7 How It Works (`#how-it-works`)

| Elemen | Teks |
|---|---|
| Eyebrow | "How it works" |
| H2 | "Up and running in three steps" |
| Paragraf | "Launch from zero SKUs or import your ingredient sheet in minutes." |
| Langkah 1 | "Import ingredients & recipes" · "Upload Excel (.xlsx), paste a Google Sheet link, or log perishable batches with expiry dates directly." · chip ".xlsx" "Sheets" "POS CSV" |
| Langkah 2 | "Run AI profit audit" · "Trigger a full store audit or ask in plain English. Deterministic tools model scenarios and pass 5 Finance Critic rules." · "Guardrail Check" · "Stage Recommendation" |
| Langkah 3 | "Approve & go live" · "Verify physical stock, confirm daily quota, and publish promos straight to /toko/:slug with atomic FEFO sync." · "Live · FEFO Synced" |

### 5.8 CTA Akhir

| Elemen | Teks |
|---|---|
| H2 | "Take full control of F&B margins and perishable stock today" |
| Paragraf | "Create your store workspace in minutes, complete with recipe costing, FEFO tracking, AI profit audits, and a live QR storefront." |
| Form | placeholder "Enter your work email", tombol "Get started free" |
| Catatan | "Multi-tenant store isolation · Instant storefront QR · 100% owner approved" |

---

## 6. Login `/login`

**Tujuan halaman:** masuk ke portal secepat mungkin. Untuk juri disediakan **akses 1-klik** ke 2 toko contoh.
**UI/UX yang perlu dibuat:** latar putih dengan gradien biru lembut, kartu tengah berisi form, blok 1-klik dengan 2 kartu toko, link ke register. State: normal, error (kotak merah di atas form), loading (spinner di tombol/kartu).
**Bahasa:** **EN**.

| Elemen | Teks |
|---|---|
| Top bar | "nalaris" · tombol "Back to home" |
| Judul | "Sign in to NALARIS" |
| Sub | "Manage recipes, FEFO stock batches, and owner-approved promos." |
| Field 1 | "Work email" · placeholder "you@yourstore.com" |
| Field 2 | "Password" · placeholder "Enter your password" · ikon "Show password" / "Hide password" |
| Tombol | "Sign in" |
| Blok 1-klik | "1-Click Store Access" · "Pre-seeded stores" |
| Kartu toko 1 | "Kopi Ruang Rasa" · "Coffee Shop · Bogor" |
| Kartu toko 2 | "Roti Wangi Bakery" · "Bakery · Bandung" |
| Bawah | "New to NALARIS?" · "Create a store account" |
| Footer | "© 2026 NALARIS · Tech League 2026 · GDG on Campus IPB University" |
| Error | "Please enter both your email and password." · "Invalid email or password." · "Unable to sign in to store account." |
| Toast sukses | "Signed in successfully" · atau "Signed in" + "Welcome back to {nama toko}." |

---

## 7. Register `/register`

**Tujuan halaman:** membuat workspace toko baru dari nol (0 bahan, 0 menu).
**UI/UX:** sama dengan login, ditambah chip pilihan jenis usaha. Email bisa terisi otomatis dari form landing.
**Bahasa:** **EN**.

| Elemen | Teks |
|---|---|
| Top bar | "nalaris" · "Back to home" |
| Judul | "Create your store workspace" |
| Sub | "Start from zero SKUs or import your Excel/Google Sheet in minutes." |
| Field 1 | "Store name" · placeholder "e.g. Kopi Ruang Rasa" |
| Field 2 | "Work email" · placeholder "you@yourstore.com" |
| Field 3 | "Password" · placeholder "Min. 6 characters" |
| Chip | "Store format": "Coffee Shop" · "Bakery & Pastry" · "Fast Casual" · "Beverage Bar" · "Custom F&B" |
| Tombol | "Create workspace" |
| Bawah | "Already have an account?" · "Sign in" |
| Error | "Please enter a store name, valid email, and password (min. 6 characters)." · "Unable to register store." |
| Toast sukses | "{nama toko} created" · "Start by importing your ingredients and recipes." |

---

## 8. Ringkasan `/dashboard`

**Tujuan halaman:** dalam 5 detik pemilik tahu kondisi toko hari ini (berapa rupiah yang berisiko, bahan apa yang mendesak) dan punya satu jalan cepat untuk meminta analisis AI.
**Pertanyaan yang dijawab layar ini:** "Apa yang perlu saya urus hari ini?"
**Bahasa:** **ID**.

### 8.1 UI/UX yang Perlu Dibuat

1. **Header** dengan judul, nama toko + jam WIB, dan 3 aksi (Tinjau Persetujuan muncul hanya bila ada HITL menunggu).
2. **Bar KPI 4 sel** (merah bila ada bahan kritis / nilai berisiko, kuning bila ada peringatan).
3. **Baris 2 kolom:** kartu "Tanya Strategi AI" (input + 2 prompt cepat) dan kartu "Perlu Ditindaklanjuti" (daftar peringatan dengan tombol Investigasi, default tampil 2).
4. **Baris 2 kolom:** "Radar Stok" (default 5 bahan, progress bar berwarna, kalimat awam) dan "Matriks Menu" (scatter 4 kuadran di desktop, tab kuadran + daftar di mobile).
5. **Peluang Pasar** (3 tren, hanya bila toko belum punya menu).
6. **State onboarding** untuk toko kosong, **loading**, dan **error**.

### 8.2 Seluruh Teks

| Bagian | Teks |
|---|---|
| Judul | "Ringkasan" |
| Sub | "{nama toko} · {Fri, 26 Dec 2026 · 10:15 WIB}" |
| Tombol | "Tinjau Persetujuan" · "Audit Toko" · ikon muat ulang ("Muat ulang ringkasan") |
| KPI 1 | "Menu Aktif" · "{n}" · "{n} pesanan (60 hari)" |
| KPI 2 | "Bahan Kritis" · "{n}" · "Habis lebih lama dari umur simpan" |
| KPI 3 | "Peringatan Aktif" · "{n}" · "Stok & margin" |
| KPI 4 | "Nilai Stok Berisiko Waste" · "{Rp}" · "Bahan yang basi sebelum terpakai" |
| Tanya AI judul | "Tanya Strategi AI" · (kanan) "{n} catatan pemilik tersimpan" |
| Tanya AI sub | "Ceritakan kenaikan harga bahan, cek risiko stok, atau minta usulan promo bundel." |
| Input | placeholder 'mis. "Harga susu naik 20%, cari bundel aman"' · tombol "Jalankan" |
| Prompt cepat | "Bundel stok hampir kedaluwarsa" · "Harga susu naik 20%" |
| Error input | "Tulis kondisi toko atau pertanyaan singkat terlebih dahulu." |
| Peringatan judul | "Perlu Ditindaklanjuti ({n})" · "Lihat semua ({n})" / "Tampilkan lebih sedikit" |
| Peringatan kosong | "Belum ada stok kritis atau kebocoran margin. Toko dalam kondisi aman." |
| Peringatan tombol | "Investigasi" |
| Radar judul | "Radar Stok" · "{n} bahan · {n} kritis" |
| Radar baris | "{nama bahan}" · "Stok {qty} · pakai {qty}/hari" · status "Kritis" / "Diblokir" / "Aman" |
| Radar kalimat | "Cukup {n} hari, kedaluwarsa dalam {n} hari" · "Cukup {n} hari, batch aktif aman" · "Belum ada pemakaian, ..." · "Semua batch kedaluwarsa, tidak dipakai" |
| Radar kanan | "Berisiko {Rp}" · "{n} batch kedaluwarsa diblokir" |
| Radar tombol | "Lihat semua ({n} bahan)" / "Tampilkan bahan paling kritis saja" |
| Matriks judul | "Matriks Menu (Kasavana-Smith)" |
| Matriks sub | "Batas populer {persen} · Rata-rata margin/porsi {Rp}" |
| Legenda | "Traffic Driver" (tooltip: "Menu penarik pelanggan baru. Harganya dijaga, promo diarahkan ke menu pendamping.") |
| Kuadran | "Stars ({n})" · "Plowhorses ({n})" · "Puzzles ({n})" · "Dogs ({n})" |
| Tooltip titik | "{nama menu}" · badge kuadran · "Traffic Driver ({persen})" · "Porsi penjualan" · "Margin / porsi" · "Margin %" |
| Daftar mobile | "{nama menu}" · "Porsi penjualan {persen}" · "{Rp}" · "{persen}" |
| Peluang Pasar | "Peluang Pasar" · "Buka R&D Menu" · per kartu "{judul tren}" · "Margin {n}%" · "{ringkasan}" · "{rentang harga}" |
| Onboarding kartu 1 | "R&D Menu Baru" · "Rancang menu pertama dengan margin sehat" · "Lihat tren pasar yang cocok dengan jenis usaha Anda, susun resep lengkap beserta HPP, lalu terbitkan langsung ke katalog." · "Buka R&D Menu" |
| Onboarding kartu 2 | "Katalog & Spreadsheet" · "Impor bahan dan resep yang sudah ada" · "Unggah file Excel (.xlsx), tempel tautan Google Sheets publik, atau catat batch bahan secara manual agar pelacakan FEFO aktif." · "Buka Katalog" |
| Error halaman | "Ringkasan toko belum bisa dimuat" · "Coba Lagi" |
| Toast error | "Permintaan belum diproses" · "Analisis AI belum bisa dijalankan." |

---

## 9. Strategi AI / Gerbang HITL `/agent`

**Tujuan halaman:** pemilik memahami **apa** yang diusulkan agen, **kenapa** aman, dan **berapa** dampaknya, lalu memutuskan dalam kurang dari 1 menit. Ini layar terpenting untuk penilaian (bukti kolaborasi manusia-AI).
**Bahasa:** **ID**.

### 9.1 UI/UX yang Perlu Dibuat

**Lapisan utama (selalu terlihat):**
1. Header: judul, badge status, badge "Hasil Susun Ulang", kalimat pemicu, tombol "Investigasi Baru", chip 5 analisis terakhir.
2. Kartu rekomendasi: jenis masalah, headline, jam promo, ringkasan bisnis, penawaran bundel/upsell yang disiapkan.
3. Panel **keamanan margin 4 kanal** (hijau/kuning/merah).
4. Panel **pemeriksaan keamanan** (skor + chip 6 guardrail).
5. Kolom kanan (sticky): **proyeksi sebelum vs sesudah** (grafik + tabel), **cek stok fisik & kuota** (perlindungan stok bersama 3 angka, stepper stok, stepper kuota), **panel keputusan** (3 tombol + webhook opsional).

**Lapisan detail (accordion tertutup):** Jejak Analisis, Kandidat Ditolak, Draf PO Restok.

**Mobile:** kartu hero gradien biru berisi angka dampak di atas, sticky bottom bar "Tolak" + "Setujui & Terapkan".

**State tambahan:** loading, belum ada analisis, sedang dianalisis (polling), baca saja, stok fisik tidak cukup, sudah disetujui, sudah ditolak, modal tolak.

### 9.2 Seluruh Teks

| Bagian | Teks |
|---|---|
| Judul | "Strategi AI" |
| Badge status run | "Sedang Dianalisis" · "Menunggu Persetujuan" · "Aktif di Toko" · "Ditolak" · "Analisis Baca Saja" · "Gagal" |
| Badge status keputusan | "Menunggu Persetujuan" · "Disetujui & Aktif" · "Diubah & Aktif" · "Ditolak" |
| Badge replan | "Hasil Susun Ulang" |
| Pemicu | 'Pemicu: "{kalimat pemicu}"' |
| Tombol | "Investigasi Baru" |
| Chip riwayat | "Stok Berlebih · {5 karakter id}" · "Harga Naik · {id}" · "Cek Cepat · {id}" |
| Hero mobile | badge "Asumsi Simulasi" · "{label skenario}" · "+{Rp}" · "{headline}" |
| Eyebrow kartu | "Pengurangan Stok Berlebih" / "Kenaikan Harga & Kebocoran Margin" |
| Headline | "{headline dari agen}" |
| Chip jam | "{08:00–22:00 WIB}" atau "All day (...)" |
| Ringkasan | "{ringkasan bisnis dari agen}" |
| Panel upsell | "Penawaran Bundel & Upsell yang Disiapkan ({n})" · per baris "{judul}" · "Maksimal {n} porsi/hari" · "+{Rp}" |
| Panel kanal | "Keamanan Margin per Kanal (harga promo {Rp})" · per kanal "{Direct / Web | GoFood | GrabFood | ShopeeFood} {n}%" · "Bersih {Rp}" · status "Aman" / "Khusus Clearance" / "Risiko Rugi · Hindari" |
| Panel audit | "Pemeriksaan Keamanan Rencana" · "Skor {n}/100 · {n}/{n} lolos" (+ " · direvisi otomatis" / " · perlu ditinjau") · chip "✓ {nama guardrail}" atau "↻ {nama guardrail}" · daftar revisi |
| Info Mode 1 | "Bukan menu penarik pelanggan · Upsell dilewati" · "Penyesuaian harga langsung atau pencabutan voucher aman diterapkan pada menu ini." |
| Accordion 1 | "Jejak Analisis ({n} langkah)" · "Urutan pemeriksaan agen beserta angka dari data toko dan stok Anda." |
| Accordion 2 | "Kandidat Ditolak ({n})" · "Menu yang disaring otomatis karena berisiko kanibalisasi atau merusak margin." · kosong: "Tidak ada kandidat yang ditolak pada analisis ini." |
| Alasan tolak kandidat | "Sesama minuman utama, berisiko kanibalisasi" · "Sudah sering dibeli bersama (> 25%)" · "Memakai bahan yang sedang naik harga" · "Harga promo di bawah HPP resep penuh" · "Harga promo di bawah biaya bahan tambahan" · "Dikecualikan oleh pemilik toko" · "Batch kedaluwarsa, diblokir demi keamanan pangan" |
| Accordion 3 | "Draf PO Restok · {nama bahan}" · "Usulan belanja bahan yang aman terhadap umur simpan. Tidak dikirim otomatis." · "Jumlah disarankan" · "+{qty} {satuan} (perkiraan {Rp})" · "{catatan supplier}" |
| Proyeksi | "Proyeksi Sebelum vs Sesudah" · badge "Skenario Simulasi" |
| Grafik | batang "Sebelum" · "{10%}" · "{20%}" · "{40%}"; tooltip "{label}" · "{Rp}" · "{+Rp} vs awal" |
| Tabel | kolom "Skenario" · "Laba Bersih" · "Selisih"; baris "{n}% ({n} porsi)" atau "{label skenario}" |
| Cek stok | "Cek Stok Fisik 1 Menit & Kuota" |
| Stok bersama | "Perlindungan Stok Bersama · {nama bahan}" · "Layak Pakai" · "Dikunci Menu Utama" · "Surplus Aman Promo" · "Dicadangkan untuk: {menu, menu}" |
| Stepper stok | "Cek stok fisik {nama bahan} di dapur ({L / kg / satuan})" · tombol "Kurangi stok" / "Tambah stok" |
| Peringatan stok | "Stok fisik tidak cukup untuk promo stok berlebih. Tombol setujui dikunci." |
| Stepper kuota | "Kuota promo harian" · "Saran: {n}" · tombol "Kurangi kuota" / "Tambah kuota" (langkah 5) |
| Panel keputusan | "Keputusan Pemilik" |
| Tombol 1 | "Setujui & Terapkan" |
| Tombol 2 | "Ubah Kuota & Setujui (Kuota {n})" |
| Tombol 3 | "Tolak" |
| Webhook | "Notifikasi webhook (opsional)" · "· aktif" · "URL HTTPS Discord, Slack, atau n8n. Dikirim setelah Anda menyetujui." · placeholder "https://discord.com/api/webhooks/..." |
| Hasil keputusan | "{Disetujui & Aktif / Diubah & Aktif / Ditolak}" · "Alasan: {alasan}" · "Kuota akhir: {n} (saran {n})" · tombol "Buka Halaman Toko" · "Evaluasi Hari+3" |
| Sticky bar mobile | "Tolak" · "Setujui & Terapkan" |
| Modal judul | "Tolak Rekomendasi" (tombol "Tutup") |
| Modal field | "Alasan penolakan (wajib)" · placeholder "mis. Stok bahan pelengkap sedang menipis minggu ini" |
| Modal error | "Tulis alasan penolakan (minimal 3 karakter)." |
| Modal chip | "Kecualikan menu saat menyusun ulang" · "{kode menu}" / "Dikecualikan: {kode menu}" |
| Modal tombol | "Tolak Saja" · "Tolak & Susun Ulang" |
| Baca saja | "Mode Baca Saja • Halaman Toko Tidak Berubah" · "{jawaban}" (fallback "Pertanyaan dijawab tanpa membuat draf promo.") · "Jejak Tool Baca ({n} langkah)" |
| Kosong | "Belum ada analisis AI" · "Tulis kondisi toko atau investigasi peringatan dari halaman Ringkasan." · "Buka Ringkasan" |
| Toast | sukses "Rekomendasi disetujui & diterapkan" atau "Diterapkan dengan kuota {n}" + "Perubahan sudah aktif di halaman toko." (+ " Notifikasi webhook terkirim ke {host}." / " Notifikasi webhook belum terkirim, tetapi perubahan toko sudah tersimpan.") · info "Rencana sebelumnya ditolak" + "Strategi AI sudah menyusun rencana alternatif." · peringatan "Draf ditolak" + "Halaman toko publik tidak berubah." · error "Keputusan gagal disimpan" + "Keputusan belum bisa disimpan." |

Teks jejak analisis dan nama guardrail berasal dari backend, lihat Bagian 15.

---

## 10. Katalog & Stok `/catalog`

**Tujuan halaman:** satu tempat untuk mengelola data dasar yang dipakai semua analisis: bahan baku + harga, batch stok + tanggal kedaluwarsa, catatan waste, menu + resep (BOM), profil toko, link/QR toko, dan impor data.
**Bahasa saat ini:** **EN** (toast sebagian ID). Perlu diterjemahkan.

### 10.1 UI/UX yang Perlu Dibuat

1. Header + bar ringkasan 3 sel.
2. **Tab underline sticky:** Bahan & Stok · Menu & Resep · Profil Toko.
3. **Tab Bahan:** kartu impor massal (unduh templat, pilih file, URL Google Sheets, tabel pratinjau yang bisa diedit) → tabel bahan (cari, edit harga inline, hapus) + analisis stok kedaluwarsa & waste (dropdown penyebab) | form tambah bahan + form restok batch.
4. **Tab Menu:** grid kartu menu (kategori, harga, HPP, margin) | form tambah menu sticky dengan penyusun resep.
5. **Tab Profil:** form profil toko · kartu halaman toko publik (URL, salin, QR, unduh) · kartu impor struk POS CSV.

### 10.2 Seluruh Teks

| Bagian | Teks |
|---|---|
| Judul | "Catalog & Stock" |
| Sub | "Manage raw ingredients, perishable expiry batches, menu recipes (BOM), and store settings." |
| Ringkasan | "Tracked Ingredients" · "{n} · {n} batches" · "Active Menu SKUs" · "{n} live on storefront" · "Avg Contribution Margin" · "{persen}" |
| Tab | "Ingredients & Stock ({n})" · "Menus & Recipes ({n})" · "Store Profile" |
| **Impor** judul | "Bulk Import Ingredients (Excel .xlsx / Google Sheets)" |
| Impor sub | "Upload an Excel/CSV file or paste a public Google Sheets link, edit values in the preview table, and save in bulk." |
| Impor tombol | "Download .xlsx Template" · "Choose .xlsx / .csv File" · "Fetch Sheet" |
| Impor URL | "Public Google Sheets URL" · placeholder "Paste public Google Sheets URL (https://docs.google.com/spreadsheets/d/...)" |
| Pratinjau | "Import Preview & Inline Editor ({sumber})" · "Review or edit values below before saving to your store catalog." · "Cancel" · "Save {n} Ingredients" |
| Pratinjau kolom | "Ingredient Name" · "Unit" · "Unit Cost (Rp)" · "Shelf Life (d)" · "Initial Stock" · "Remove" (ikon "Hapus baris") |
| Satuan | "ml" · "g" · "pcs" · "lbr" |
| **Tabel bahan** | "Ingredients List" · placeholder "Search ingredients..." |
| Kolom | "Ingredient" · "Unit Cost" · "Usable Stock" · "Action" |
| Baris | "{nama}" · "{kode} • {n} batch" · "{Rp}/{satuan}" (tooltip "Klik untuk ubah harga bahan", simpan "Simpan harga") · "{qty}" · hapus "Hapus {nama}" |
| Kosong | "No ingredients yet. Add one using the form or import a spreadsheet." · "No ingredients match your search." |
| **Waste** judul | "Expired Stock & Waste Analysis" |
| Waste sub | "Expired batches are locked from production and tracked strictly as waste." |
| Waste badge | "{Rp} · {n} blocked" |
| Waste kosong | "Zero expired batches recorded. All active stock is within safe shelf life." |
| Waste penyebab utama | "Top cause: {label}" · "{tips pencegahan}" |
| Waste baris | "{nama bahan} · {kode batch}" · "{qty} · Loss {Rp}" · dropdown ("Waste cause for {kode batch}") |
| Pilihan penyebab | "Over-Ordering" · "Low Traffic / Weather" · "Storage / Chiller Issue" · "Supplier Quality Defect" · "Over-Prep" |
| **Form bahan** | "Add Raw Ingredient" · "Ingredient name" (placeholder "e.g. Fresh Milk") · "Unit" ("Gram (g)" · "Milliliter (ml)" · "Pieces (pcs)" · "Sheets (lbr)") · "Cost (Rp / unit)" ("e.g. 20") · "Shelf life (days)" ("7") · "Initial stock (opt.)" ("0") · tombol "Save Ingredient" |
| **Form restok** | "Restock New Batch" · "Ingredient" ("Select ingredient...") · "Quantity" ("e.g. 2000") · "Expiry date" · tombol "Record Incoming Batch" |
| **Tab menu** | "Menus & Contribution Margin" · placeholder "Search menus..." |
| Kartu menu | badge kategori · "{nama}" · "Price" · "HPP" · "Margin" · hapus "Delete {nama}" |
| Kategori | "Main Drinks" · "Snacks & Sides" · "Desserts" · "Add-ons" |
| Kosong | "No menu items registered yet. Add your first SKU on the right." · "No menus match your search." |
| **Form menu** | "Add New Menu" · "Menu name" ("e.g. Iced Caramel Latte") · "Category" · "Selling price (Rp)" ("24000") · "Packaging / other" ("1500") · "Recipe / BOM (Optional)" ("Select ingredient..." · "Qty") · tombol "Save Menu" |
| **Profil** | "Store Profile" · "Store name" · "Business format" · "City" · tombol "Save Changes" |
| Halaman toko | "Public Customer Storefront" · "Share this link or QR code with your customers. Approved promos and smart upsells publish here automatically." · "{URL toko}" · "Copy" / "Copied" |
| QR | "Table Tent & Counter QR Code" · "Scan from any phone to open your live menu, off-peak promos, and smart upsells with no login required." · "Open Storefront" · "Download QR PNG" (alt "Storefront QR Code for {nama toko}") |
| Impor POS | "Import POS Receipts (CSV)" · "Upload a POS CSV export to refresh your Kasavana-Smith menu matrix and local ML forecasts automatically." · "Download CSV Template" · "Upload POS CSV File" · "Columns: receipt_id, menu_code, qty, ordered_at" |
| Toast (ID) | "Bahan baku ditambahkan" · "Gagal menambah bahan" / "Periksa input Anda." · "Harga bahan diperbarui" / "HPP & margin seluruh menu terkait otomatis dihitung ulang." · "Bahan baku dihapus" · "Stok batch baru dicatat" · "Menu baru ditambahkan" · "Gagal menambah menu" · "Menu dihapus" · "Profil usaha disimpan" |
| Toast impor (ID) | "{n} bahan dibaca dari Google Sheets" / "Periksa atau ubah data di tabel pratinjau sebelum menyimpan." · "Gagal membaca Google Sheets" / "Pastikan tautan dapat diakses publik." · "{n} bahan terbaca dari {nama file}" / "Anda dapat mengedit satuan, harga, dan stok awal sebelum menyimpan." · "Gagal membaca file spreadsheet" / "Format file tidak didukung." · "{n} bahan baku tersimpan" / "{n} bahan baru ditambahkan, {n} bahan diperbarui." · "Gagal menyimpan impor bahan" / "Periksa kembali nilai angka tiap baris." · "Impor Transaksi POS Berhasil" / "{n} struk ({n} item) berhasil diimpor, {n} duplikat dilewati." · "Gagal impor CSV" / "Format CSV tidak valid." |
| Toast waste (EN) | "Waste cause updated" / "Root-cause breakdown recalculated." · "Unable to update waste cause" / "Please try again." |
| Error file (ID) | "File spreadsheet kosong." · "Tidak ada baris data pada sheet pertama." · "Kolom nama bahan tidak ditemukan. Gunakan header seperti: nama_bahan, satuan, harga_satuan, umur_simpan, stok_awal." |
| Isi templat .xlsx | sheet "BahanBaku", contoh "Susu Segar" · "Biji Kopi Espresso" · "Gula Aren Cair" |

---

## 11. R&D Menu Baru `/rnd`

**Tujuan halaman:** membantu toko (baru maupun lama) merancang menu baru yang mengikuti tren pasar, lengkap dengan resep dan perhitungan HPP/margin, lalu menerbitkannya ke katalog dengan 1 klik.
**Bahasa saat ini:** **EN**.

### 11.1 UI/UX yang Perlu Dibuat

1. Header + tombol ke Katalog.
2. **Form brief** satu baris: tujuan konsep, target harga, target margin, tombol Generate.
3. **Grid tren pasar** 3 kolom (klik untuk mengisi brief, state terpilih).
4. **Hasil 3 konsep**: banner peluang stok berlebih, 3 kartu dengan nama & harga yang bisa diedit, ekonomi (harga/HPP/margin), daftar resep dengan badge "In Stock"/"New Item", tombol terbitkan → state "Published".

### 11.2 Seluruh Teks

| Bagian | Teks |
|---|---|
| Judul | "R&D Lab" |
| Sub | "Research F&B trends, generate BOM recipes with deterministic HPP, and publish directly to catalog." |
| Tombol kanan | "Catalog & Stock" |
| Brief | "Product R&D Brief" · "Describe a menu goal or click any market trend below to pre-fill." |
| Field | "Concept goal" (placeholder 'e.g. "Iced oat coffee under Rp 10,000 HPP for students"') · "Target Price (Rp)" ("Auto") · "Target Margin (%)" |
| Tombol | "Generate" |
| Tren | "Market Trends" · "Select a trend to pre-fill the brief above" |
| Kartu tren | "{judul}" · momentum "Fast Rising" / "High Demand" / "Emerging Trend" · "{ringkasan}" · "{bahan · bahan · bahan}" · "{rentang harga}" · "Target CM {n}%" |
| Hasil | "3 Ready-to-Test Concepts ({nama toko})" · "Adjust names or selling prices if needed, then click Apply to Catalog to create ingredients and recipes automatically." |
| Banner | "{peluang stok berlebih dari backend}" |
| Kartu konsep | badge kategori · "{tag tren}" · "Product Name (editable)" · "{pitch}" · "Price" · "HPP / Serving" · "Margin (CM)" · "Recipe BOM ({n} ingredients)" · "{bahan}" + "In Stock" / "New Item" · "{qty} {satuan}" |
| Tombol | "Apply to Store Catalog" → "Published to Catalog" |
| Toast | "Unable to run R&D ideation" / "Please try again shortly." · "{nama menu} added to catalog" / "{n} new ingredients created with starter batches." atau "All recipe ingredients linked to your existing catalog stock." · "Unable to publish product" / "Check product name and price." · "Enter a product brief first" / "Or click one of the trending F&B concept cards above." |

---

## 12. Operasional `/operations`

**Tujuan halaman:** memantau dan mengendalikan apa yang sedang berjalan di toko (promo aktif, struk masuk), menguji skenario harga tanpa risiko, dan melihat hasil model statistik lokal.
**Bahasa saat ini:** **EN**.

### 12.1 UI/UX yang Perlu Dibuat

1. Header + tombol Refresh, tab underline 3 tab.
2. **Live:** bar ringkasan 3 sel → daftar aturan promo/upsell dengan tombol Pause/Resume | tabel 25 struk terakhir.
3. **What-If:** panel kontrol (pilih menu, 4 kartu kanal, 2 slider, input voucher) | hasil (4 angka, kurva sensitivitas laba, harga optimal, titik impas).
4. **ML:** banner mesin lokal → tabel prakiraan 7 hari | daftar lift keranjang + detektor anomali.

### 12.2 Seluruh Teks

| Bagian | Teks |
|---|---|
| Judul | "Operations" |
| Sub | "Control live promos, monitor storefront receipts, simulate multi-channel elasticity, and inspect local ML telemetry." |
| Tombol | "Refresh" |
| Tab | "Live Rules & Receipts" · "What-If Simulator" · "Local ML Models" |
| Ringkasan | "Active Storefront Rules" · "{n} live now" · "Latest 25 Orders Revenue" · "{Rp}" · "Upsell Redemptions" · "{n} / {n}" |
| Aturan | "Promo & Smart Upsell Rules" · "Pause or resume live rules displayed on /toko/{slug}." |
| Aturan kosong | "No active promo or upsell rules yet. Run an AI Strategist investigation and click Approve to publish." |
| Baris promo | badge "Promo · {Active / Paused / Quota Reached / Staged Draft / Rejected}" · "{judul}" · "Discount {Rp} · {jam}" · tombol "Pause" / "Resume" |
| Baris upsell | badge "Upsell · {status}" · "{judul}" · "{Rp} · Quota {n}/{n} · {jam}" · "Pause" / "Resume" |
| Struk | "Recent Receipts (Latest 25)" · "Live checkout orders from /toko/{slug} and imported POS CSV logs." |
| Kolom struk | "Receipt" · "Items" · "Channel" · "Net Total"; isi "{id}" · "{tanggal}" · "{qty}× {menu}" · "{Direct / Web, ...}" · "{Rp}" |
| Struk kosong | "No receipts recorded yet." |
| What-If kontrol | "Price Elasticity Model Parameters" · "Computed instantaneously in the local log-linear elasticity engine." |
| What-If kosong | "Add a menu item in Catalog first to run What-If simulations." |
| Field | "Select Menu" · "Sales Channel" ("Direct / Web" · "GoFood" · "GrabFood" · "ShopeeFood", masing-masing "Fee {n}%") · "Ingredient Cost Shock" ("+{n}%") · "Selling Price Adjustment" ("+{n}%") · "Extra Voucher Discount (Rp)" |
| What-If hasil | "Profit Sensitivity Curve: {menu}" · "Elasticity {n} · Channel fee {n}% · Break-even: {Rp}" · badge "Optimal Price: {Rp}" |
| Angka | "Simulated Price" · "Margin / Serving" · "Est. Daily Profit" · "Delta vs Baseline" |
| Grafik | tooltip "Est. Daily Profit" · "Selling Price: {Rp}" |
| ML banner | "{label mesin}" · "All 7-day demand forecasts, Z-Score/MAD anomaly scans, and market basket lift rules execute locally with zero LLM token overhead." · "{n} ms · Rp0 LLM" |
| Prakiraan | "7-Day Ingredient Demand Forecast (Holt-Winters)" · kolom "Ingredient" · "7-Day Demand" · "Forecast DOI" · "Trend"; sub-baris "Stock {qty} · Weekend factor {n}" · tren "Rising" / "Stable" / "Falling" |
| Prakiraan kosong | "No ingredients available to forecast yet." |
| Lift | "Market Basket Association Mining (Lift)" · "Statistical pairing strength used to filter smart upsell candidates." · "{menu → menu}" · "Lift {n}" · "Confidence {n} · Support {n}" · "{n} co-orders" · tag "Organic Strong" / "Upsell Opportunity" / "Neutral" |
| Lift kosong | "Not enough multi-item orders yet to compute basket lift." |
| Anomali | "Statistical Anomaly Detector (Z-Score & MAD)" · "{metrik}" · "Z={n} · MAD={n}" · status "Normal" / "Watch" / "Attention" |
| Toast | "Rule paused" / "Rule resumed" + "Changes apply immediately on your public storefront." · "Unable to update rule status" / "Please try again." |

---

## 13. Evaluasi Promo `/evaluations`

**Tujuan halaman:** menutup siklus. Pemilik melihat apakah promo yang disetujui benar-benar berdampak (proyeksi vs benchmark simulasi Hari+3), apakah ada kanibalisasi, dan bisa mengekspor laporan PDF.
**Bahasa saat ini:** **EN**.

### 13.1 UI/UX yang Perlu Dibuat

1. Header + tombol primer "Export PDF".
2. Bar telemetri langsung 4 sel.
3. Label penanda **data simulasi** (wajib jelas).
4. Chip pemilih promo yang dievaluasi.
5. Grid 2×2 kartu metrik (proyeksi vs benchmark + status).
6. Kartu status anti-kanibalisasi + tombol ke toko.
7. State kosong.

### 13.2 Seluruh Teks

| Bagian | Teks |
|---|---|
| Judul | "Evaluations" |
| Sub | "Compare live store telemetry against post-approval Day+3 simulation benchmarks." |
| Tombol | "Export PDF" / "Generating PDF..." |
| Telemetri | "Recorded Receipts" · "{n}" · "Live database" · "Latest 25 Revenue" · "{Rp}" · "Net sales" · "Upsell Redemptions" · "{n} / {n}" · "Atomic quota" · "Active Rules" · "{n}" · "Published on storefront" |
| Label simulasi | "Day+3 Post-Execution Evaluation (Simulated Benchmark). Compare against live store database telemetry above." |
| Chip | "{headline}" + "Overstock" / "Cost-Spike" |
| Kartu metrik | "{label metrik}" · status "Above Target" / "Watch" / "On Track" · "Projected" · "{nilai}" · "Day+3 Benchmark" · "{nilai}" |
| Anti-kanibalisasi | "Anti-Cannibalization Status: Healthy / Watch" · "{catatan}" · tombol "Open Storefront" |
| Kosong | "No approved promos yet" · "Run an investigation from the Dashboard and approve a recommendation at the HITL gate." · "Go to Dashboard" |
| Toast | "Executive PDF downloaded" · "Unable to download PDF" / "Please try again shortly." |

Label metrik dari backend ada di Bagian 15.4.

---

## 14. Halaman Toko Pembeli `/toko/:slug`

**Tujuan halaman:** membuktikan bahwa keputusan pemilik di gerbang HITL **langsung aktif** di pengalaman belanja pembeli: harga promo, penawaran bundel yang relevan, dan kuota yang berkurang secara nyata.
**Pengguna:** pembeli (Nadia), dibuka lewat link atau scan QR, tanpa login.
**Bahasa saat ini:** **campuran** (mayoritas EN, tombol keranjang mobile dan toast ID).

### 14.1 UI/UX yang Perlu Dibuat

1. Header sticky: logo NALARIS + "{nama toko} · {kota}" + badge jenis usaha.
2. Banner promo aktif.
3. Judul menu + jumlah item + chip filter kategori.
4. Grid kartu menu (ikon kategori, badge diskon, harga + harga coret, tombol tambah → stepper).
5. **Keranjang** (desktop sidebar kanan sticky, mobile tombol mengambang + bottom sheet): daftar item + stepper, **kartu Bundle Offer** dengan sisa kuota, total, tombol pesan.
6. State: keranjang kosong, kategori kosong, toko tidak ditemukan, loading, kuota habis (409).

### 14.2 Seluruh Teks

| Bagian | Teks |
|---|---|
| Header | "NALARIS" · "{nama toko} · {kota}" · badge "{Coffee Shop / Cafe, ...}" |
| Banner promo | "Active store promos:" · chip "{judul} (-{Rp} · {jam})" |
| Judul | "{nama toko} Menu" · "{n} of {n} items" |
| Chip filter | "All ({n})" · "Main Drinks" · "Snacks & Sides" · "Desserts" · "Add-ons" |
| Kartu menu | badge kategori · "{nama menu}" · "{Rp}" · harga coret "{Rp}" · badge diskon "-{Rp}" · tombol "Add" (mobile ikon +) |
| Kosong kategori | "No menu items in this category yet." |
| Keranjang | "Order Cart ({n})" · "Clear" |
| Keranjang kosong | "Select items from the menu to start your order." |
| Item | "{nama}" · "{Rp}" · harga coret |
| Bundle Offer | "Bundle Offer" · "{n} / {n} left" · "{nama menu upsell}" · "{judul penawaran}" · "+{Rp}" · tombol "Add Offer" / "Added (Remove)" |
| Total | "Total" · "{Rp}" · tombol "Place Order" |
| Tombol mobile | "{n}" · "Lihat Keranjang" · "{Rp}" |
| Toko tidak ada | "Store not found" · "Double-check the store ordering link and try again." · "Back to home" |
| Toast (ID) | "Pesanan {id struk} berhasil" / "Total {Rp}. Sisa kuota promo: {n}." · "Kuota promo habis" / "{pesan server}" · "Pesanan gagal" / "Terjadi kendala pada server." |

---

## 15. Teks Dinamis dari Backend & Data Contoh

Teks berikut tidak tertulis di frontend, tetapi **tampil di layar** dan perlu diperhitungkan saat membuat mockup (panjang teks, jumlah baris).

### 15.1 Peringatan "Perlu Ditindaklanjuti" (Watchdog)

| Jenis | Judul | Ringkasan |
|---|---|---|
| Stok berlebih | "Surplus {bahan} {n} {L}, kedaluwarsa dalam {n} hari" | "Stok layak pakai {qty} melebihi pemakaian normal {qty}/hari. Nilai berisiko terbuang: Rp{n}." |
| Margin tergerus | "Margin {menu} tergerus, tinggal {n}%" | "Menu penarik pelanggan (ada di {n}% keranjang pelanggan baru) hanya menyisakan Rp{n}/porsi setelah kenaikan harga bahan dan voucher aktif." |

### 15.2 Langkah Jejak Analisis Agen

1. "Memeriksa Peran Menu & Status Traffic Driver"
2. "Memindai Radar Stok DOI vs DTE & Keamanan Pangan"
3. "Menganalisis Pola Jam Ramai vs Jam Sepi (60 Hari)"
4. "Menyaring Kandidat Upsell & Pencegahan Kanibalisasi"
5. "Menghitung Proyeksi Laba 3 Skenario (Deterministik)" atau "Menghitung Proyeksi Pemulihan Margin 14 Hari"
6. "Menyusun Draf PO Restok {bahan}"
7. "Pemeriksaan Kualitas Rencana: Terverifikasi Aman ({skor}/100)" atau "...: Disesuaikan Otomatis ({skor}/100)"
8. "Menyiapkan Draf Aturan Toko & Menunggu Persetujuan Anda"

Tiap langkah berisi 2 sampai 5 baris fakta berangka dan satu kalimat alasan.

### 15.3 Enam Guardrail (Chip Pemeriksaan Keamanan)

| # | Label |
|---|---|
| 1 | "Keamanan Pangan & Blokir Kedaluwarsa" |
| 2 | "Anti-Cannibalization Guard" |
| 3 | "Contribution Margin Floor" |
| 4 | "Operating Window & Quota Fit" |
| 5 | "Keamanan Umur Simpan Draf PO" |
| 6 | "Perlindungan Stok Bahan Menu Prioritas" |

Status verdict: "Terverifikasi Aman" · "Terverifikasi Aman dengan Penyesuaian" · "Perlu Peninjauan".

### 15.4 Metrik Evaluasi Hari+3

| Mode stok berlebih | Mode harga naik |
|---|---|
| "Smart Upsell Conversion" | "Off-Peak Complementary Upsell" |
| "Perishable Stock Saved" | "Margin Recovery (vs 3.95% baseline)" |
| "Blended Menu Margin" (proyeksi "28.0%", benchmark "29.4%") | "New Customer Retention" |
| "Anti-Cannibalization Delta" (proyeksi "Drop <= 5%", benchmark "-1.2% (Healthy)") | "Anti-Cannibalization Delta" |

Contoh nilai: "{n}% conv. · {n}/{n} quota", "{n} L (Rp{n})".

### 15.5 Tips Pencegahan Waste (EN)

| Penyebab | Tips |
|---|---|
| Over-Ordering | "Lower the next purchase order size by 15% to 20% or split deliveries into smaller, more frequent batches." |
| Low Traffic / Weather | "Trigger off-peak clearance bundles earlier (1 to 2 days before expiry) when daily foot traffic drops." |
| Storage / Chiller Issue | "Verify chiller temperature logs (2 to 4 C) and enforce strict FEFO rotation labels at the front shelf." |
| Supplier Quality Defect | "Inspect shelf life upon receiving and raise a quality review or replacement request with the supplier." |
| Over-Prep | "Switch slow-moving pre-batched items to smaller batches or made-to-order preparation during quiet hours." |

### 15.6 Tren Pasar R&D

"Oat & Sea Salt Cream Coffee" · "Matcha Fusion & Dirty Matcha" · "Mini Burnt Cheesecake & Soft Cookie" · "Savory Croissant & Artisan Toast" · "Sambal Matah & Salted Egg Rice Bowl" · "Low-Sugar Botanical & Sparkling Fruit Tea"

### 15.7 Data Contoh untuk Mockup

**Kopi Ruang Rasa** (Coffee Shop, Bogor) · login `kopi@nalaris.id`

| Kode | Menu | Kategori | Harga |
|---|---|---|---|
| M01 | Es Kopi Susu Aren *(Traffic Driver)* | Main Drinks | Rp20.000 |
| M02 | Choco Milkshake | Main Drinks | Rp25.000 |
| M03 | Mini Milk Pudding | Desserts | Rp10.000 |
| M04 | Butter Croissant | Snacks & Sides | Rp18.000 |
| M05 | Extra Espresso Shot | Add-ons | Rp6.000 |
| M06 | Roti Bakar Susu | Snacks & Sides | Rp16.000 |
| M07 | Matcha Latte | Main Drinks | Rp24.000 |
| M08 | Americano | Main Drinks | Rp15.000 |
| M09 | Lemon Tea | Main Drinks | Rp14.000 |
| M10 | Chocolate Brownie | Desserts | Rp17.000 |
| M11 | French Fries | Snacks & Sides | Rp15.000 |
| M12 | Banana Bread | Snacks & Sides | Rp14.000 |

Bahan kritis: Susu Segar · Biji Kopi Espresso · Sirup Gula Aren · Bubuk Matcha · Bubuk Cokelat · Es Krim Vanila · Croissant Dough · Butter Impor · Roti Tawar · Kentang Beku.

**Roti Wangi Bakery** (Bakery & Pastry, Bandung) · login `bakery@nalaris.id`
Menu: Butter Croissant · Roti Sobek Cokelat · Burnt Cheesecake Slice · Choux Cream Vanilla · Cinnamon Roll · Banana Muffin · Es Kopi Susu Botol · Extra Butter Glaze.
Bahan: Tepung Terigu Protein Tinggi · Butter Unsalted · Krim Kental (Whipping Cream) · Cokelat Couverture · Susu UHT · Telur Ayam.

**Template toko baru lainnya** (dipakai saat register):
- Fast Casual: Ayam Geprek Sambal Matah · Rice Bowl Ayam Teriyaki · Nasi Goreng Kampung · Kulit Ayam Krispi · Tahu Crispy Lada Garam · Es Teh Manis · Telur Ceplok Setengah Matang · Extra Sambal Korek.
- Beverage Bar: Brown Sugar Boba Milk · Matcha Cream Latte · Mango Fresh Tea · Croffle Original · Mini Milk Pudding · Extra Boba Pearl · Extra Cheese Foam.

**Angka demo kunci** (dari `requirements.md`): margin Es Kopi Susu Aren Rp600 / 3,95% setelah susu naik ke Rp24.000/L · jam sepi 14.00 sampai 17.00 WIB · surplus susu 6 L (Rp120.000) · penawaran "Tambah Rp5.000 dapat Mini Milk Pudding" · kuota 40 porsi.

---

## 16. Catatan Copywriting yang Perlu Dibereskan

| # | Temuan | Lokasi | Saran |
|---|---|---|---|
| C-1 | Bahasa campur: navigasi, Ringkasan, dan Strategi AI sudah ID, tetapi Katalog, R&D, Operasional, Evaluasi, Halaman Toko, Landing, Login, Register masih EN. Contoh paling terasa: menu "Katalog & Stok" membuka halaman berjudul "Catalog & Stock". | Bagian 10 sampai 14 | Tetapkan satu bahasa. Untuk UMKM lokal dan juri Indonesia, disarankan ID penuh di portal dan toko |
| C-2 | Label status di `formatters.ts` campur: status run ID, tetapi status aturan ("Active", "Paused", "Quota Reached"), inventori ("Critical", "Healthy"), tren ("Rising"), evaluasi ("On Track") masih EN | Operasional, Evaluasi | Terjemahkan: "Aktif", "Dijeda", "Kuota Habis", "Kritis", "Aman", "Naik", "Sesuai Target" |
| C-3 | Nama guardrail campur: 3 ID, 3 EN | Strategi AI | Contoh: "Pencegah Kanibalisasi", "Batas Bawah Margin", "Kesesuaian Jam & Kuota" |
| C-4 | Landing menyebut "5 Finance & risk guardrails", "5/5 Guardrails Passed", "5 hard Finance & Risk Critic checks", "pass 5 Finance Critic rules", padahal sistem punya 6 | Landing 5.4, 5.5, 5.7 | Ubah ke 6 |
| C-5 | Mockup sidebar di hero landing masih 7 menu lama | Landing 5.1 | Samakan dengan 4 menu portal |
| C-6 | Teks fakta penutup critic agent menyebut "Seluruh 5 pemeriksaan keamanan" | Jejak Analisis langkah 7 | Ubah ke 6 dan tambahkan perlindungan stok bersama |
| C-7 | Nilai proyeksi evaluasi memakai pola spasi, tanda hubung, spasi di antara dua angka (rentang persen dan rentang liter), bentuk yang dilarang oleh aturan workspace | `evaluationService.ts` | Ganti dengan "sampai" atau "{a}%–{b}%" tanpa spasi |
| C-8 | "Mode Baca Saja • Halaman Toko Tidak Berubah" memakai bullet `•`, padahal pemisah lain memakai `·`. Hal yang sama di tabel bahan ("{kode} • {n} batch") | Strategi AI, Katalog | Seragamkan ke `·` |
| C-9 | Jam dinding memakai nama hari/bulan Inggris (tampil langsung: "Kopi Ruang Rasa · Sat, Dec 26, 2026 · 17:15 WIB") | Ringkasan | Pakai format `id-ID` ("Sab, 26 Des 2026") |
| C-10 | `formatHourRange` menampilkan "All day (...)" dalam Inggris | Strategi AI, Operasional, Halaman Toko | "Sepanjang hari (...)" |
| C-11 | Format Rupiah landing ("Rp 14.82M", "Rp 24.000", "+Rp 640K") berbeda dari portal ("Rp14.820.000") | Landing | Seragamkan; singkatan "jt"/"rb" bila perlu |
| C-12 | `suggestedTriggerText` dari watchdog berbahasa Inggris ("{bahan} has {n} L overstock expiring in {n} days"), lalu tampil sebagai 'Pemicu: "..."' di layar Strategi AI berbahasa Indonesia | `watchdogService.ts` | Terjemahkan ke ID |
| C-13 | Tips pencegahan waste dan label penyebab waste masih EN | Katalog | Terjemahkan |
| C-14 | Placeholder R&D memakai pemisah ribuan koma ("Rp 10,000"), sedangkan seluruh aplikasi memakai titik | R&D | "Rp10.000" |
| C-15 | Pola spasi, tanda hubung, spasi juga muncul di: rentang harga kartu tren R&D (6 kartu), deskripsi tren "contribution margins (68% ... 75%)", judul PDF "Laporan Eksekutif & Audit Agen {pemisah} {toko}" dan subjudul "NALARIS {pemisah} Autonomous Merchandising..." | `rndService.ts`, `pdfReportService.ts:311-312` | Ganti dengan "sampai", koma, atau `·` |
| C-16 | Pemisah jam tidak seragam: headline memakai "14.00-17.00", sedangkan jejak analisis memakai en dash "08.00–21.00 WIB" | `orchestrator.ts`, `deterministicTools.ts` | Pilih satu, disarankan "14.00 sampai 17.00 WIB" |
| C-17 | Waktu struk tampil "Dec 23, 08:56 PM" (EN, 12 jam), sementara bagian lain memakai 24 jam + WIB | Operasional · Recent Receipts | "23 Des, 20.56 WIB" |
| C-18 | Form login berbahasa Inggris, tetapi pesan dari server berbahasa Indonesia ("Email atau kata sandi salah."). Toast "Signed in successfully" juga EN | Login | Satukan bahasa |
| C-19 | Label sumbu grafik memakai singkatan Inggris ("-90k", "600k", "12k") | Strategi AI, Operasional, Ringkasan | "-90 rb", "600 rb" |
| C-20 | Laporan PDF menampilkan label mesin "Deterministic Zero-Hallucination Engine" dan tab ML menampilkan banner "NALARIS LOCAL QUANTITATIVE ML (...)" + "25 ms · Rp0 LLM". Ini mendekati larangan menampilkan label status mesin di UI | `pdfReportService.ts:566`, Operasional · Local ML | Pertimbangkan diganti judul netral, misal "Model Analitik Lokal" |

Semua aturan workspace lainnya sudah dipatuhi: tidak ada label "Demo"/"Mode Demo", tidak ada banner status fallback, tidak ada ikon sparkle, dan tombol primer seluruhnya biru `#043FA5`.

---

## 17. Teks Tambahan (Audit Kedua: Kode Backend + Observasi Langsung di `localhost:5174`)

Bagian ini melengkapi bagian 1 sampai 16. Sumbernya dua: pembacaan ulang seluruh string backend yang sampai ke layar, dan penelusuran browser headless ke 23 layar × 2 ukuran (desktop 1440 px, mobile 390 px) dengan akun `kopi@nalaris.id`. Setiap baris yang tampil di browser dicocokkan otomatis ke dokumen ini; yang belum ada dicatat di bawah.

### 17.1 Sistem & Browser

| Elemen | Teks |
|---|---|
| Judul tab (semua halaman, tidak berubah per halaman) | "NALARIS \| Profit & Inventory OS for Modern F&B" |
| Favicon | Belum ada (request `/favicon.ico` berbalas 404) |
| Error umum API | "Permintaan gagal diproses." |
| Error unduh PDF | "Gagal mengunduh laporan PDF." |
| Nama file PDF | "Laporan-Eksekutif-NALARIS.pdf" |
| Login gagal (dari server) | "Email atau kata sandi salah." |
| Error impor CSV (fallback) | "Gagal membaca file CSV." |
| Error impor Google Sheets | "Format tautan spreadsheet tidak valid." · "Tautan spreadsheet wajib menggunakan HTTPS." · "Saat ini tautan langsung hanya mendukung Google Sheets (https://docs.google.com/spreadsheets/...). Untuk file Excel lokal, gunakan unggah file .xlsx." · "ID Google Sheets tidak ditemukan di tautan. Pastikan formatnya https://docs.google.com/spreadsheets/d/&lt;ID&gt;/..." · fallback "Gagal membaca tautan spreadsheet." |
| Error webhook | "Format URL webhook tidak valid." · "Webhook hanya mengizinkan protokol HTTPS." · "URL webhook tidak boleh mengandung kredensial." · "Target host internal/lokal diblokir demi keamanan." · "Gagal menghubungi endpoint webhook." |

Dikecualikan (hanya untuk developer, tidak pernah tampil ke pengguna): "useAuth harus digunakan di dalam AuthProvider."

### 17.2 Template Judul & Ringkasan Rekomendasi Agen

Sumber: `be/src/agent/orchestrator.ts`. Ini yang tampil sebagai judul biru besar, paragraf ringkasan, dan kartu penawaran di layar Strategi AI.

| Skenario | Judul (headline) | Ringkasan (business summary) | Judul penawaran |
|---|---|---|---|
| Mode 2 Stok Berlebih, ada kandidat | "Clearance {bahan}: Tambah Rp{harga} dapat {menu}" | "Surplus {qty} {bahan} (DTE {n} hari). {fakta upsell}.{catatan pemilik} Tingkat konversi 10%/20%/40% adalah asumsi simulasi." | "Promo hemat: tambah Rp{harga} dapat {menu}" |
| Mode 2, tidak ada kandidat | "Tidak ada kandidat upsell valid untuk overstock {bahan}" | sama seperti di atas | (kosong) |
| Mode 1 Harga Naik, menu bukan Traffic Driver | "Penyesuaian Harga / Stop Promo: {menu}" | "{menu} bukan Traffic Driver. Agen tidak memanggil tool upsell dan merekomendasikan kenaikan harga atau penghentian promo langsung. {fakta}" | (kosong) |
| Mode 1, menu Traffic Driver | "Lindungi {menu}: Promo Jam Sepi 14.00-17.00 + Upsell Tanpa {bahan}" | "{menu} adalah Traffic Driver ({n}% pelanggan baru). Voucher dibatasi jam sepi 14.00-17.00 WIB dan dipasangkan dengan {menu A} / {menu B}.{catatan pemilik}" | Promo: "Promo Jam Sepi (14.00-17.00 WIB) {menu}" · Upsell: "Saran Cerdas: Tambahkan {menu} (Rp{harga})" |
| Default bila AI tidak mengisi | "Rekomendasi Agen AI" | "Draf rekomendasi berdasarkan hasil analisis deterministik." | Promo default "Promo Jam Sepi" |

Sisipan catatan pemilik: Mode 2 " Menghormati preferensi pemilik: mengecualikan {menu}." · Mode 1 " Menghormati catatan pemilik: mengecualikan {menu}." (dua kalimat berbeda untuk hal yang sama).

Pesan penutup agen: "Draf Overstock Clearance untuk {bahan} siap ditinjau di gerbang HITL." · "Draf perlindungan margin untuk Traffic Driver {menu} siap ditinjau di gerbang HITL." · "{menu} bukan Traffic Driver, rekomendasi kenaikan harga/stop promo telah disiapkan tanpa tool upsell." · Toko kosong: "Toko belum memiliki menu. Tambahkan bahan baku dan menu terlebih dahulu di halaman Katalog & Stok."

Teks lain dari backend: catatan PO "Batas aman umur simpan {n} hari; cakupan stok ditargetkan {n} hari agar terhindar dari overstock." · catatan R&D "Bahan {bahan} mendekati kedaluwarsa (DTE &lt;= 2 hari), cocok diprioritaskan pada resep R&D baru." · label mesin ML "NALARIS Local Quantitative ML (Holt-Winters + Z-Score/MAD + Apriori Lift)" (tampil kapital di tab ML).

### 17.3 Contoh Nyata Layar Strategi AI (Mode 2, Croissant Dough)

Yang terlihat di browser, untuk mockup realistis:

- Pemicu: "Croissant Dough has 48 pcs overstock expiring in 2 days" (EN, lihat C-12)
- Chip riwayat: "Stok Berlebih · y9vwi" · "Stok Berlebih · rbn88" · "Stok Berlebih · w4cqm" · "Harga Naik · pjubc" · "Stok Berlebih · koo26"
- Judul: "Clearance Croissant Dough: Tambah Rp9.000 dapat Butter Croissant"
- Ringkasan: "Surplus 0.0 L/kg Croissant Dough (DTE 2 hari). Lolos: Butter Croissant (+Rp9.000). Tingkat konversi 10%/20%/40% adalah asumsi simulasi."
- Blok: "PENAWARAN BUNDEL & UPSELL YANG DISIAPKAN (1)" · "Promo hemat: tambah Rp9.000 dapat Butter Croissant" · "Maksimal 48 porsi/hari" · "+Rp9.000"
- Blok kanal "KEAMANAN MARGIN PER KANAL (HARGA PROMO RP9.000)": Direct / Web 0% Bersih Rp9.000 Aman · ShopeeFood 15% Bersih Rp7.650 Aman · GoFood 20% Bersih Rp7.200 Khusus Clearance · GrabFood 20% Bersih Rp7.200 Khusus Clearance
- "Pemeriksaan Keamanan Rencana" · "Skor 100/100 · 6/6 lolos"
- Kartu kanan: "Proyeksi Sebelum vs Sesudah" · "Skenario Simulasi" · tabel "Skenario / Laba Bersih / Selisih": 10% (8 porsi) -Rp288.000 +Rp72.000 · 20% (16 porsi) -Rp216.000 +Rp144.000 · 40% (32 porsi) -Rp72.000 +Rp288.000
- Hero mobile: "Asumsi Simulasi" · "Optimis / Benchmark (40%)" · "+Rp288.000"
- "Cek Stok Fisik 1 Menit & Kuota" · "Perlindungan Stok Bersama · Croissant Dough" · Layak Pakai 60 pcs · Dikunci Menu Utama 12 pcs · Surplus Aman Promo 48 pcs · "Cek stok fisik Croissant Dough di dapur (pcs)" · "Kuota promo harian" · "Saran: 48"
- Tombol: "Setujui & Terapkan" · "Ubah Kuota & Setujui (Kuota 48)" · "Tolak" · "Notifikasi webhook (opsional)"

Isi "Jejak Analisis (7 langkah)" saat dibuka:
1. "Croissant Dough: stok layak pakai 60 pcs, pemakaian 6 pcs/hari (DOI 10 vs DTE 2 hari)" · "Surplus aman untuk promo: 48 pcs (dikunci untuk menu prioritas: 12 pcs)" · "0 batch yang sudah kedaluwarsa otomatis dikunci agar tidak dipakai atau dijual" · "DOI melebihi DTE sehingga diperlukan strategi clearance cepat berbasis efisiensi CM per liter bahan dan perlindungan kategori."
2. "Es Kopi Susu Aren (PLOWHORSE): mix 43.48% vs ambang 5.83%" · "Hadir di 64% keranjang pelanggan baru → Traffic Driver: YA" · "Karena berstatus Traffic Driver, kenaikan harga reguler berisiko menurunkan kunjungan pelanggan baru. Strategi dialihkan ke pembatasan diskon jam sepi dan upsell komplementer."
3. "Rata-rata volume M01: 80 porsi/hari" · "Jam sepi 14.00-17.00 WIB menyumbang 15% transaksi (12 porsi M01/hari)" · "Diskon anchor diprioritaskan pada jam sepi 14.00-17.00 WIB agar tidak memakan margin jam ramai, kecuali stok akan kedaluwarsa sebelum habis."
4. "Jam promo diperluas sepanjang hari (08.00–21.00 WIB) karena trafik jam sepi belum cukup menghabiskan kuota 48 porsi" · "Semua kandidat wajib lolos 3 penyaringan utama (produk pendamping berbeda kategori, belum sering dibeli bareng, dan harga aman di atas biaya modal) serta penyesuaian kuota harian."
5. "Sebelum promo: net -Rp360.000 (waste Rp360.000)" · "Konservatif (10%): 8 porsi → net -Rp288.000 (+Rp72.000, waste turun 16.67%)" · "Moderat (20%): 16 porsi → net -Rp216.000 (+Rp144.000, waste turun 33.33%)" · "Optimis / Benchmark (40%): 32 porsi → net -Rp72.000 (+Rp288.000, waste turun 66.67%)" · "Konversi 10%, 20%, dan 40% adalah asumsi simulasi (bukan jaminan realisasi). Semua angka berasal langsung dari rumus deterministik backend."
6. "Rencana siap ditinjau, status: Menunggu Persetujuan Pemilik" · "Draf tersimpan: 0 promo, 1 saran pendamping"
7. "Pemeriksaan Kualitas Rencana: Terverifikasi Aman (100/100)" · "Skor kelayakan finansial & keamanan: 100/100 (Terverifikasi Aman)" · "Seluruh 5 pemeriksaan keamanan (kedaluwarsa, batas margin, anti-kanibalisasi, kapasitas jam, dan umur simpan stok) lulus dengan baik" · "Sistem memeriksa keamanan harga, stok, dan margin rencana secara otomatis sebelum diajukan untuk persetujuan Anda." · "Pemeriksaan kualitas selesai: skor 100/100 (Terverifikasi Aman), halaman toko belum berubah sebelum Anda menyetujui" · "Tidak ada perubahan harga atau promo yang diterapkan otomatis tanpa persetujuan Anda terlebih dahulu."

Catatan: langkah 2 dan 3 membahas Es Kopi Susu Aren / M01 walaupun kasusnya Croissant Dough (anchor Mode 2 tetap menu Traffic Driver). Ini bisa membingungkan pemilik.

### 17.4 Pesan Webhook (Discord / Slack / n8n)

```
**[NALARIS]** Keputusan HITL Disetujui, **{nama toko}**
Rencana: {headline}
Status: {status} | Kuota aktif: {kuota}
Draf PO Restok: {bahan} {qty} {unit} (est. Rp{biaya})
```

User-Agent "NALARIS-Agent-Webhook/1.0", event `HITL_APPROVED`, nama toko default "NALARIS Store". Baris status menampilkan kode mentah (`APPROVED`, `MODIFIED`), bukan label Indonesia.

### 17.5 Isi Laporan PDF Eksekutif

Sumber: `be/src/services/pdfReportService.ts`. PDF ini termasuk artefak yang dilihat pemilik dan juri, jadi perlu didesain juga.

| Bagian | Teks |
|---|---|
| Kop | "UMKM F&B NALARIS" · kode dokumen "NLR-{SLUG}" · judul "Laporan Eksekutif & Audit Agen {pemisah} {toko}" · subjudul "NALARIS {pemisah} Autonomous Merchandising, Inventory & Profit Strategist" · "Laporan Eksekutif Profit, Model ML Lokal & Audit Keputusan Agen HITL" · blok judul "Laporan" / "Eksekutif & Audit Agen" · "Dari: NALARIS Local ML & Profit Strategist Agent" · "Kepada: Pemilik Usaha {toko}" |
| I. Identitas Usaha & Telemetri Transaksi Riil | Nama Usaha / Slug · Jenis Usaha & Kota · Tanggal & Waktu Cetak · Omzet Struk Terbaru (Riil) "{Rp} ({n} struk terbaru)" · Penebusan Upsell Riil "{a} / {b} porsi terpakai" · Mesin ML Lokal "Holt-Winters + Z-Score/MAD + Lift ({n} ms, Rp0 biaya LLM)" |
| II. Audit Keputusan Agen (HITL) & Evaluasi Pasca-Promo | Rencana Disetujui (kosong: "Belum ada persetujuan HITL aktif") · Status Persetujuan & Kuota "{status} • Kuota aktif: {n}" · Pemeriksaan Kualitas "Skor {n}/100 ({verdict})" / "Lulus seluruh pemeriksaan keamanan margin" · Draf PO Restok "{bahan}: +{qty} {unit} (est. {Rp})" / "Tidak diperlukan pada siklus ini" · Anti-Kanibalisasi "{status}, {catatan}" / "Aman, Penyaringan 3 lapis aktif" |
| III. Peramalan Kebutuhan Bahan 7 Hari (Holt-Winters Lokal) | Kolom: Bahan Baku · Stok Layak · Prediksi 7 Hr · DOI Pred. · Tren Permintaan ("{n} hr", "Naik/Stabil/Turun (+n%)") |
| IV. Aturan Promo & Smart Upsell Aktif di Halaman Toko | Kolom: Jenis (Promo/Upsell) · Judul Aturan · Nilai / Kuota ("Diskon {Rp}", "{Rp} ({a}/{b})") · Jam WIB ("08.00-21.00") · Status |
| V. Ringkasan Metrik Evaluasi (Proyeksi vs Simulasi Hari+3) | Kolom: Indikator Kinerja · Proyeksi Awal · Simulasi Hari+3 · Status |
| VI. Market Basket Lift & Detektor Anomali Statistik (Z-Score / MAD) | Kolom lift: Pasangan Menu ("{A} -&gt; {B}") · Conf. · Supp. · Lift ("{n}x") · Sinyal. Kolom anomali: Metrik Pantauan Anomali · Nilai Terakhir · Skor Z / MAD ("Z={z} / MAD={m}") · Status ("{tingkat} ({n}/100)") |
| Tanda tangan | "Diverifikasi Sistem Otomatis" · "NALARIS Local ML & Critic Agent" · "Deterministic Zero-Hallucination Engine" · "Disetujui Pemilik Usaha (HITL)" · "Tanggal: {tanggal}" |
| Footer tiap halaman | "NALARIS \| {kode} • Dicetak: {tanggal jam} WIB • Halaman {n} dari {total}" |
| Kosong | "Belum ada data tersedia" |
| Label status (ID) | Menunggu Persetujuan · Disetujui & Aktif · Dimodifikasi & Aktif · Ditolak · Aktif · Dijeda · Kuota Habis · Sesuai Target · Melampaui Target · Perlu Pantau · Normal · Perlu Perhatian · Terverifikasi Aman · Terverifikasi dengan Catatan · Perlu Peninjauan · Kuat Organik · Peluang Upsell · Netral · Naik · Stabil · Turun · Aman · Peringatan |

Catatan: label status di PDF sudah Bahasa Indonesia penuh, sedangkan label yang sama di web masih EN (C-2). Daftar PDF ini bisa langsung jadi acuan terjemahan.

### 17.6 Kartu Tren Pasar R&D (isi lengkap)

| Judul | Badge | Deskripsi | Bahan | Harga | Target |
|---|---|---|---|---|---|
| Oat & Sea Salt Cream Coffee | Fast Rising | Oat milk lattes and sea salt cream toppers command strong willingness to pay while reducing exposure to fresh dairy cost swings. | Espresso Beans · Oat Milk · Palm Sugar / Caramel · Whipping Cream | Rp22.000 sampai Rp32.000 | Target CM 62% |
| Matcha Fusion & Dirty Matcha | High Demand | Pairing matcha with strawberry, coconut, or espresso lifts off-peak afternoon volume without cannibalizing core black coffee. | Matcha Powder · Fresh / Oat Milk · Strawberry Puree · Liquid Sugar | Rp24.000 sampai Rp34.000 | Target CM 64% |
| Mini Burnt Cheesecake & Soft Cookie | Fast Rising | Single-serve portions keep ticket prices accessible while accelerating inventory turnover on cream cheese and whipping cream. | Cream Cheese · Whipping Cream · Eggs · Pastry Flour · Dark Chocolate | Rp16.000 sampai Rp28.000 | Target CM 58% |
| Savory Croissant & Artisan Toast | High Demand | Savory bakes like Smoked Beef Cheese Croissant or Garlic Cream Toast lift average order value across morning and lunch hours. | Croissant Dough · Cheddar / Mozzarella · Butter · Smoked Beef / Chicken | Rp24.000 sampai Rp38.000 | Target CM 56% |
| Low-Sugar Botanical & Sparkling Fruit Tea | Emerging Trend | Tea-forward sparkling fruit refreshers deliver the highest contribution margins (68% sampai 75%) with zero dairy cost risk. | Jasmine / Earl Grey Tea · Yuzu / Lychee Syrup · Sparkling Water · Mint & Lemon | Rp16.000 sampai Rp24.000 | Target CM 70% |
| Sambal Matah & Salted Egg Rice Bowl | Fast Rising | Compact bowl format keeps prep time under 5 minutes with tight portion control on protein and signature sauces. | Steamed Rice · Chicken Fillet · Salted Egg / Sambal Matah · Eggs | Rp24.000 sampai Rp35.000 | Target CM 55% |

Di layar, kata "sampai" pada kolom harga dan deskripsi sebenarnya tertulis dengan pola spasi, tanda hubung, spasi (lihat C-15). Seluruh isi kartu masih EN.

### 17.7 Data Nyata Saat Observasi (Kopi Ruang Rasa, 26 Des 2026)

| Layar | Isi |
|---|---|
| Ringkasan · KPI | Menu Aktif 12 (4.800 pesanan (60 hari)) · Bahan Kritis 4 (Habis lebih lama dari umur simpan) · Peringatan Aktif 4 (Stok & margin) · Nilai Stok Berisiko Waste Rp815.000 (Bahan yang basi sebelum terpakai) |
| Ringkasan · Perlu Ditindaklanjuti (4) | "Surplus Es Krim Vanila 1600 g, kedaluwarsa dalam 4 hari" + "Stok layak pakai 3200 g melebihi pemakaian normal 400 g/hari. Nilai berisiko terbuang: Rp160.000." · "Surplus Croissant Dough 54 pcs, kedaluwarsa dalam 1 hari" (Rp405.000) · "Surplus Butter Impor 800 g, kedaluwarsa dalam 10 hari" (Rp160.000) · "Surplus Roti Tawar 60 lbr, kedaluwarsa dalam 1 hari" (Rp90.000) |
| Ringkasan · Radar Stok | "10 bahan · 4 kritis" · baris "Stok 60 pcs · pakai 6 pcs/hari" / "Cukup 10 hari, kedaluwarsa dalam 1 hari" / "Berisiko Rp405.000" · Susu Segar "Stok 0 ml · pakai 16,3 L/hari" / "Semua batch kedaluwarsa, tidak dipakai" / "2 batch kedaluwarsa diblokir" / status "Diblokir" |
| Ringkasan · Matriks Menu | "Batas populer 5,83% · Rata-rata margin/porsi Rp6.543" · Stars (1) · Plowhorses (3) · Puzzles (6) · Dogs (2). Mobile: tab per kuadran, baris "Porsi penjualan 43,48%" + harga + margin |
| Ringkasan · Tanya Strategi AI | "1 catatan pemilik tersimpan" |
| Katalog | Tracked Ingredients 10 (11 batches) · Active Menu SKUs 12 (live on storefront) · Avg Contribution Margin 45,80% · kolom "Ingredient / Unit Cost / Usable Stock / Action" · baris "Susu Segar · ING-01 • 2 batch · Rp20/ml · 0 ml" · waste "Rp340.000 · 2 blocked" · "Top cause: Over-Ordering" · batch "Susu Segar · MILK-A-101 · 16,0 L · Loss Rp320.000" dan "MILK-EXP-001 · 1,0 L · Loss Rp20.000" |
| Operasional · Live | Active Storefront Rules 0 (live now) · Latest 25 Orders Revenue Rp1.007.000 · Upsell Redemptions 0 / 0 · "Pause or resume live rules displayed on /toko/kopi-ruang-rasa." · kosong "No active promo or upsell rules yet. Run an AI Strategist investigation and click Approve to publish." · "Live checkout orders from /toko/kopi-ruang-rasa and imported POS CSV logs." · kolom "Receipt / Items / Channel / Net Total" · contoh "KRR-60D-04798 · Dec 23, 08:56 PM · 1× Americano, 1× Lemon Tea · Direct / Web · Rp29.000" |
| Operasional · What-If | "Profit Sensitivity Curve: Es Kopi Susu Aren" · "Elasticity -1.25 · Channel fee 0% · Break-even: Rp17.000" · "Optimal Price: Rp25.000" · Simulated Price Rp20.000 · Margin / Serving Rp3.200 (16%) · Est. Daily Profit Rp256.000 · Delta vs Baseline -Rp224.000 · dropdown "{menu} (Rp{harga})" |
| Operasional · Local ML | Banner "25 ms · Rp0 LLM" · kolom "Ingredient / 7-Day Demand / Forecast DOI / Trend" · baris "Stock 80 lbr · Weekend factor 1.09×", "Falling (-8%)", "90+ d" · lift "Roti Bakar Susu → Matcha Latte · Lift 7.2× · Confidence 90% · Support 11,25% · 540 co-orders" · anomali "Omzet Harian (Rp)" dan "Volume Struk Harian" "Attention (100/100)" |
| Evaluasi | Recorded Receipts 25 · Latest 25 Revenue Rp1.007.000 · Upsell Redemptions 0 / 0 · Active Rules 0 · Smart Upsell Conversion "Above Target" · Perishable Stock Saved "On Track" "0.6 L (Rp12.000)" · Blended Menu Margin 28.0% lalu 29.4% · Anti-Cannibalization Delta "Drop &lt;= 5%" lalu "-1.2% (Healthy)" · "Anti-Cannibalization Status: Healthy" · "Choco Milkshake and Matcha Latte volume remained stable (-1.2%, within normal daily variance)." |
| Halaman Toko | Header "NALARIS · Kopi Ruang Rasa · Bogor" · "Kopi Ruang Rasa Menu" · "12 of 12 items" · filter "All (12) · Main Drinks · Snacks & Sides · Desserts · Add-ons" · keranjang "Order Cart (2)" · "Clear" · "Total" · "Place Order" · kosong "Select items from the menu to start your order." |

---

## 18. Temuan dari Observasi Langsung (Bug & UX)

Temuan ini **tidak terlihat dari membaca kode saja**; semuanya muncul ketika aplikasi dijalankan. Perlu dipertimbangkan saat mendesain ulang dan sebelum demo.

| # | Temuan | Bukti | Saran |
|---|---|---|---|
| B-1 | Ringkasan Mode 2 menulis "Surplus 0.0 L/kg Croissant Dough". Bahan bersatuan `pcs` dibagi 1000 lalu diberi label L/kg | `orchestrator.ts:663-665` | Format sesuai unit bahan ("48 pcs") |
| B-2 | Input "Cek stok fisik Croissant Dough di dapur (pcs)" terisi 0.1, padahal stok layak 60 pcs. Akar masalahnya sama (dibagi 1000) | `AgentHitlPage.tsx:245` | Pakai unit asli bahan |
| B-3 | Halaman Evaluasi menampilkan benchmark Hari+3 ("35% conv. · 4/40 quota", "Above Target", "Healthy") padahal Active Rules 0 dan Upsell Redemptions 0 / 0. Angkanya bertentangan di satu layar | Evaluasi | Saat belum ada rencana disetujui, tampilkan empty state, bukan benchmark |
| B-4 | Data contoh berhenti 23 Des, observasi 26 Des. Akibatnya detektor anomali menandai omzet dan volume "Attention (100/100)" dengan Z=-75, semua tren bahan "Falling (-8%)", dan ramalan Croissant Dough 0,58 pcs/7 hari bertentangan dengan radar "pakai 6 pcs/hari" | Operasional · Local ML, Ringkasan | Jalankan ulang seed atau geser tanggal data sebelum demo/rekam layar |
| B-5 | "Optimal Price: Rp25.000" selalu sama dengan batas atas rentang kurva (kurva terus naik), jadi rekomendasinya menyesatkan | Operasional · What-If | Tandai sebagai "batas rentang simulasi" atau perlebar rentang |
| B-6 | Chip riwayat run menampilkan potongan ID acak ("Stok Berlebih · y9vwi"), tidak bermakna bagi pemilik | Strategi AI | Ganti dengan tanggal/jam atau nama bahan |
| B-7 | Login salah pada percobaan pertama: tombol berputar lebih dari 4 detik tanpa pesan. Percobaan kedua baru memunculkan "Email atau kata sandi salah." | Login (desktop) | Beri batas waktu dan pesan saat respons lambat |
| B-8 | Tombol tambah menu di Halaman Toko versi mobile hanya ikon "+" tanpa `aria-label`, sehingga tidak terbaca pembaca layar | Halaman Toko mobile | `aria-label="Tambah {menu}"` |
| B-9 | Toast "Signed in successfully" menimpa footer drawer mobile (nama pengguna dan "Keluar") saat menu dibuka | Mobile, setelah login | Posisikan toast di atas drawer atau tutup otomatis lebih cepat |
| B-10 | Tidak ada favicon (404), tab browser tampil ikon kosong | Semua halaman | Tambah favicon dari logo |
| B-11 | Judul tab tidak berubah per halaman, selalu "NALARIS \| Profit & Inventory OS for Modern F&B" | Semua halaman | "Ringkasan · NALARIS", "Strategi AI · NALARIS", dst. |
| B-12 | Bar aksi bawah mobile Strategi AI hanya memuat "Tolak" dan "Setujui & Terapkan"; "Ubah Kuota & Setujui" hanya ada di dalam kartu | Strategi AI mobile | Pastikan alur ubah kuota tetap terjangkau di mobile |

---

## 19. Cakupan Audit

| Sudah dicakup | Keterangan |
|---|---|
| Semua halaman & tab | 10 rute + 3 tab Katalog + 3 tab Operasional + Jejak/Kandidat terbuka, desktop dan mobile |
| State | kosong, error validasi login/register, login salah, keranjang terisi, drawer mobile, toast |
| Teks frontend | seluruh JSX, placeholder, aria-label, title, opsi dropdown |
| Teks backend yang sampai ke layar | watchdog, agen (headline, ringkasan, jejak), critic, evaluasi, waste, R&D, ML, impor, webhook, PDF |

Sengaja tidak dicakup: pesan khusus developer, log server, prompt sistem Gemini (tidak tampil ke pengguna), dan isi file proposal `.docx`/`.pdf` di folder `docs/`. Tindakan yang mengubah data (Setujui, Tolak, Place Order, Generate R&D, impor) tidak dijalankan saat observasi agar data toko tidak berubah. Jadi layar hasilnya (status "Disetujui & Aktif", toast sukses, struk baru) diambil dari kode, bukan dari layar langsung.
