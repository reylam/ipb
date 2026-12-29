# Software Requirements Specification (SRS)
## NALARIS, *Autonomous Merchandising, Inventory & Profit Strategist Agent*

| Atribut | Nilai |
|---|---|
| **Versi Dokumen** | `v2.2 (Sync with Auto-Tuned ML, Multi-Model Fallback, Smart Re-plan & Production Hardening)` |
| **Tanggal** | 28 Desember 2026 |
| **Kompetisi** | Tech League 2026 (GDG on Campus IPB University), Cabang *Software Development* |
| **Tema** | *"Agentic Era: Human-AI Collaboration in the Digital Economy"* |
| **Status** | Terkunci & Tersinkronisasi dengan Implementasi Aktual |
| **Dokumen Terkait** | `docs/design.md` (`v2.2`), `docs/test-plan.md` (`v2.2`), `docs/ui-ux-blueprint.md` (`v2.2`) |

---

## Usulan Nama Produk (Ditunda untuk Diskusi Tim)

Seluruh bagian dokumen ini tetap menggunakan placeholder **`[Nama Produk Terpilih]`** sampai tim menyepakati salah satu opsi berikut dalam diskusi internal:

| Opsi | Nama Produk | *Tagline* | Alasan Pemilihan |
|---|---|---|---|
| **1 (Rekomendasi)** | **LabaLoop** | *Closed-Loop Human-AI Profit & Inventory Strategist* | Ringkas, mudah diucapkan juri Indonesia, memadukan fokus *laba* UMKM, siklus tertutup (*back-of-house* ke *front-of-house*), dan *Human-in-the-Loop*. |
| **2** | **MarginPilot** | *Autonomous Merchandising & Profit Copilot for F&B* | Terasa modern dan *SaaS-ready*, langsung menekankan pencegahan *silent profit leakage* dan perlindungan margin. |
| **3** | **RacikLaba** | *Smart Menu Engineering & Perishable Clearance Agent* | Kuat secara identitas F&B lokal Indonesia dan mencerminkan seni *menu engineering* (meracik kombinasi promo & resep). |

---

## 1. *Executive Summary* & *Product Vision*

### 1.1 Visi Produk
**`[Nama Produk Terpilih]`** adalah aplikasi web *POS-agnostic* berbasis *agentic AI* untuk kolaborasi manusia-AI di sektor UMKM F&B. Produk ini berperan sebagai **"lapisan otak" otonom** yang menghubungkan data *back-of-house* (stok bahan baku, *Bill of Materials* / BOM, tanggal kedaluwarsa, dan kenaikan harga pokok produksi / HPP) langsung ke konfigurasi *front-of-house* (jadwal jam promo dan *smart upsell* saat *checkout*).

Alih-alih sekadar menjadi *chatbot* pasif yang memberi saran umum, agen menyelidiki akar masalah melalui serangkaian *deterministic tools*, menerapkan disiplin *menu engineering* (*traffic driver protection* dan *anti-cannibalization*), menyusun proyeksi tiga skenario bebas halusinasi angka, lalu menyerahkan keputusan akhir kepada pemilik toko melalui gerbang *Human-in-the-Loop (HITL)* sebelum aturan promo aktif di *Mock Storefront*.

### 1.2 Satu Pelanggan Utama (*Ideal Customer Profile*)
* **Segmen:** Pemilik UMKM F&B berkembang (kedai kopi *specialty*, *artisan bakery & pastry*, atau *beverage bar* skala **1 sampai 5 cabang**, sekitar **50 sampai 300+ transaksi/hari**) yang sudah memakai POS digital dan aplikasi pesan antar, tetapi belum memiliki analis data maupun sistem *enterprise* (bukan jaringan raksasa seperti Kopi Kenangan dan bukan warung manual tanpa POS).
* **Karakteristik:** Aktif menjalankan promo dan voucher untuk menarik pelanggan (baik *direct/web order* maupun *delivery*), sudah memiliki pencatatan resep dasar dan stok harian, tetapi **belum memiliki analis finansial, *supply-chain planner*, atau sistem *enterprise* mahal**.
* **Prinsip *Low-Friction UMKM* (Anti-*Data-Entry-Fatigue*):** Sistem dirancang agar pemilik tidak direpotkan input manual berlapis, cukup melacak **Pareto Top 10–15 bahan kritis**, membaca riwayat transaksi secara ***POS-agnostic*** (integrasi/ekspor CSV, bukan ketik struk satu per satu), memicu investigasi lewat **1 kalimat natural**, dan melakukan **cek stok fisik 1 menit** hanya untuk bahan yang sedang kritis.
* **Konteks Demo MVP:** 1 kafe sintetis (**Kopi Ruang Rasa**), 12 menu inti, 100% data sintetis, dengan asumsi *channel* skenario demo **Direct/Web Order (komisi 0%)**. Struktur data tetap mendukung kolom komisi *channel* untuk skenario *delivery*.

### 1.3 Tiga Masalah Inti yang Diselesaikan
1. ***Silent Profit Leakage***: Toko terlihat ramai dan omzet tinggi, tetapi laba bersih anjlok diam-diam ketika kenaikan harga bahan baku terjadi bersamaan dengan promo/voucher yang menumpuk.
2. ***Perishable Food Waste***: Bahan kritis cepat basi menumpuk melampaui sisa umur simpan (*DOI > DTE*), sementara pemilik bingung cara menghabiskannya tanpa merusak persepsi harga reguler.
3. **Salah Strategi Promo & Kanibalisasi**: Menaikkan harga menu penarik massa (*traffic driver*) yang membuat pelanggan kabur, atau membuat *bundling*/diskon pada produk yang justru mengkanibalisasi menu bermargin tebal.

### 1.4 Posisi Kompetitif (Ringkas)
> *Catatan:* Ringkasan ini disajikan sebagai konteks posisi produk. Daftar tautan sumber resmi dan verifikasi referensi eksternal akan dilampirkan pada dokumen **Proposal Teknis**.

| Pemain / Kategori | Kapabilitas Utama | Keterbatasan Relatif terhadap Produk Kita |
|---|---|---|
| **POS UMKM Lokal** (Moka, majoo, Pawoon, Olsera, Qasir) | Pencatatan transaksi, stok/BOM dasar, dan pembuatan promo manual. | Bersifat pasif; tidak menyelidiki kebocoran margin, tidak ada agen *menu engineering*, dan tidak memfilter kanibalisasi secara otomatis. |
| **OLIN by ESB** | Rekomendasi promo dan *upselling* berbasis AI. | Terikat ekosistem ESB (disebut membutuhkan minimal 3 bulan data historis · `[belum terverifikasi]`). |
| **Toast IQ & Square Managerbot** | Kemampuan *agentic* untuk operasional restoran. | Tidak beroperasi di Indonesia dan biaya tinggi (Toast IQ Grow disebut USD 499/bulan · `[belum terverifikasi]`). |
| **MarketMan** | Kuat di *recipe costing* dan manajemen inventori dapur. | Tidak mengeksekusi aturan promo atau *smart upsell* langsung ke layar *checkout* kasir/storefront. |
| **`[Nama Produk Terpilih]` (USP)** | **Lapisan otak *POS-agnostic*** penghubung *back-of-house* ↔ *front-of-house*, logika *traffic driver* & *anti-cannibalization*, proyeksi deterministik, gerbang *HITL*, dan eksekusi kuota *real-time*. | Fokus MVP pada 1 kafe sintetis dengan *Mock Storefront*; integrasi *write-back* ke POS pihak ketiga masuk *roadmap*. |

---

## 2. *Competition Compliance Matrix*

### 2.1 Kepatuhan terhadap 4 Syarat Wajib AI Agent
Bobot kriteria AI Agent & *HITL*: **25% (*Preliminary*) / 30% (*Final*)**.

| Syarat Wajib | Implementasi pada `[Nama Produk Terpilih]` | Bukti Verifikasi (Demo & Kode) |
|---|---|---|
| **1. *Beyond text generation*** | Bukan *chatbot* Q&A pasif. Sistem mendeteksi anomali, memvalidasi kelayakan finansial & stok, menghitung skenario laba, dan memodifikasi tabel konfigurasi promo/upsell toko. | Perubahan nyata pada halaman *Mock Storefront* (banner jadwal promo & *smart upsell drawer* dengan hitung mundur kuota). |
| **2. *Tool calling / action execution*** | Agen memanggil **6 *deterministic tools*** via Gemini API *function calling* untuk *query* database PostgreSQL, komputasi ekonomi, simulasi 3 skenario, dan *staging*/eksekusi konfigurasi. | Log eksekusi terstruktur pada `agent_tool_logs` dan tampilan *Agent Trace* yang menampilkan nama *tool* serta fakta angka output. |
| **3. *Reasoning & adaptive task decomposition*** | Agen memecah pemicu teks bebas atau radar stok menjadi sub-tugas yang **bercabang sesuai temuan data** (contoh: *non-Traffic Driver* berhenti tanpa memanggil *tool upsell*; *DTE ≤ 2* memicu aturan *pricing floor* darurat). | Perbandingan alur eksekusi Mode 1 (*Traffic Driver* vs *non-Traffic Driver*) dan Mode 2 (*Overstock Clearance*) serta *re-plan* saat *Reject*. |
| **4. *Human-in-the-loop (HITL)*** | Tidak ada aturan harga, jadwal promo, atau *upsell* yang aktif sebelum pemilik meninjau 5 elemen wajib (trace, kandidat ditolak, proyeksi, cek stok fisik 1 menit, edit kuota) lalu menekan *Approve* / *Modify & Approve* / *Reject*. | Status `PENDING_APPROVAL` → *Storefront* belum berubah sebelum *Approve*; *Reject* dengan alasan mempertahankan *state* lama dan memicu *re-plan*. |

### 2.2 Kepatuhan terhadap Bobot Rubrik Penilaian (Guidebook Resmi hal. 23–24)

| Kriteria Rubrik (Resmi) | Bobot *Preliminary* (hal. 23) | Bobot *Final* (hal. 24) | Strategi Pemenuhan Produk & Artefak |
|---|---|---|---|
| **Implementasi Agen AI & Kolaborasi Manusia** / **Demonstrasi Live & Eksekusi Agen AI** | **25%** | **30%** | 6 *deterministic tools*, percabangan adaptif, *Agent Trace* transparan, 5 elemen gerbang *HITL*, *re-plan* pasca-*Reject*, serta *live demo* tanpa kendala. |
| **Fungsionalitas & Kualitas Teknis Produk** / **Fungsionalitas & Stabilitas Aplikasi** | **20%** | **20%** | Alur *end-to-end* Dashboard ↔ Storefront ↔ Evaluasi Hari+3; *retry*/*fallback* saat Gemini API lambat/gagal; validasi input; proteksi kuota atomik; README 9 bagian. |
| **Identifikasi Masalah & Nilai Solusi** | **20%** | Tidak dinilai | Fokus tajam pada pemilik kafe UMKM 1–10 cabang dengan 3 masalah terukur, diferensiasi kompetitif jelas, & *Golden Benchmark* berbasis angka nyata. |
| **Arsitektur Sistem & Rekayasa Teknis** | **15%** | Tidak dinilai | Nol transaksi mentah ke LLM; output *tool* JSON ringkas (80–300 token, total ≤ 2.500 token/siklus); *zero math hallucination*; skema DB ringkas (12 tabel inti). |
| **Penguasaan Teknis & Tanya Jawab** | Tidak dinilai | **25%** | Pemisahan bersih *Analytics Engine* (SQL/TS murni) vs *Agent Orchestrator* vs UI, dokumentasi arsitektur lengkap (`design.md`), cakupan *unit test* (`test-plan.md`), dan kesiapan *code ownership*. |
| **Kualitas Presentasi & *Pitch Deck*** | Tidak dinilai | **15%** | Maks. 15 slide PDF (≤ 20 MB), alokasi 10 menit presentasi + demo + 10 menit tanya jawab, wajib memuat daftar *library/dependency* + lisensi serta deklarasi penggunaan alat AI. |
| **Rancangan UI/UX & Visual Poster** / **UI/UX & Kesiapan Pengguna** | **10%** | **10%** | Tampilan bersih & modern: Radar stok DOI/DTE, matriks 4 kuadran, *Agent Trace* ramah pemilik awam, *smart upsell drawer* responsif, Poster 4:5 (`1080×1350 px`) dengan QR preview tanpa login. |
| **Potensi Dampak & Keberlanjutan** | **10%** | Tidak dinilai | Dampak finansial terukur (+Rp112.000 pada skenario 40% *Golden Benchmark*), pengurangan *food waste*, model *POS-agnostic* & *roadmap* pasca-kompetisi. |
| **Total Bobot** | **100%** | **100%** | *Telah disinkronkan 100% dengan Guidebook resmi Tech League 2026 hal. 23–24.* |

### 2.3 Kepatuhan Administratif & Batasan Kompetisi (Guidebook Resmi hal. 5, 9, 12, 16–25)

| Ketentuan | Target / Batas Waktu / Format Wajib | Status Perencanaan |
|---|---|---|
| **Masa Pengembangan** | Mulai 21 Desember 2026 (~16 hari kerja efektif; *buffer* 5–6 Jan) | Terjadwal pada Bagian 7 |
| **Submission & *Code Freeze*** | **6 Januari 2027, pukul 23.59 WIB** (terlambat 1 menit = ditolak otomatis; kode, arsitektur & fitur inti dikunci) | 5–6 Jan ditetapkan sebagai *buffer* |
| **Pengumuman Finalis & Konfirmasi** | **11 Januari 2027** (konfirmasi kehadiran maks. **11 Jan 2027 23.59 WIB**) | Pasca-*code freeze* |
| ***Technical Meeting* Finalis** | **12 Januari 2027** (daring via Zoom) | Pasca-*code freeze* |
| ***Deadline Pitch Deck* Final** | **16 Januari 2027, pukul 23.59 WIB**: PDF ≤ 20 MB, maks. 15 slide (di luar cover & lampiran), wajib daftar *library*/lisensi & deklarasi AI; `SoftDev_Nama Tim_Nama Ketua Tim_PitchDeck.pdf` | Pasca-*code freeze* |
| **Presentasi & *Live Demo* Final** | **17 Januari 2027**: 10 menit pemaparan + *live demo* + 10 menit tanya jawab (pemulihan kendala maks. 2 menit; wajib video cadangan) | *Pre-flight checklist* di `docs/test-plan.md` |
| **Voting Juara Favorit & *Uptime* Live** | **11–19 Januari 2027 pukul 23.59 WIB**: tautan aplikasi & QR Code poster **wajib aktif tanpa login**; dijaga s.d. **Awarding 30 Januari 2027** | *0-click Demo Workspace* + info kredensial di README |
| **Pengumuman Juara & *Awarding*** | Pengumuman Juara: **20 Januari 2027**; *Awarding* *offline*: **30 Januari 2027** | Minimal 1 perwakilan tim wajib hadir |
| **Proposal Teknis** | PDF ≤ 10 MB, A4, Times New Roman (14 judul / 12 isi), spasi 1,5, *justified*, margin Kiri 4 / Atas-Kanan-Bawah 3 cm, maks. 10 hal isi + 1 hal Daftar Pustaka IEEE + 5 hal Lampiran (3–6 screenshot); `SoftDev_Nama Tim_Nama Ketua Tim_Proposal.pdf` | Slot khusus peran *Proposal* (Bagian 7) |
| **Poster Karya** | Vertikal **4:5**, `1080×1350 px`, JPG/PNG ≤ 5 MB, memuat identitas tim, judul, fitur/arsitektur, visual UI, dan **QR Code preview tanpa login**; `SoftDev_Nama Tim_Nama Ketua Tim_Poster` | Slot khusus peran *Designer* (Bagian 7) |
| **Video Demo** | **90 detik – 3 menit**, min. 720p (**di luar rentang = `-5 poin`**), *1-take* berkelanjutan tanpa potongan penyembunyi error, YouTube *Unlisted* / GDrive *public link* | Slot rekaman khusus 3–4 Jan 2027 |
| **Surat Pernyataan Orisinalitas** | PDF ≤ 2 MB, memakai template resmi; `SoftDev_Nama Tim_Nama Ketua Tim_Orisinalitas.pdf` | Slot khusus peran *Proposal* (26–29 Des) |
| **Deklarasi Penggunaan Alat AI (KRITIS)** | AI sebagai alat bantu (*brainstorming*, dokumentasi, *debugging*, *refactoring*) **wajib dideklarasikan** pada **Surat Pernyataan Orisinalitas** & **Pitch Deck**. Tanpa deklarasi = **diskualifikasi** (hal. 25). | Wajib diverifikasi 29 Des & 16 Jan |
| **Data & Privasi** | 100% data sintetis; nol data pribadi asli tanpa izin tertulis | Terjamin oleh skrip *seeder* deterministik |
| **Repositori Publik & README** | `README.md` memuat 9 bagian wajib (lihat `NFR-DOC-01`) | Draft finalisasi 2 Jan, cek akhir 6 Jan |

---

## 3. Persona & *User Journey*

### 3.1 Persona

#### Persona 1 · Pemilik Kafe UMKM (*Primary User*)
* **Nama:** Raka Pratama (31 tahun) · *Data sintetis / ilustratif*
* **Profil:** Pemilik *Kopi Ruang Rasa* (2 cabang, 12 menu inti, 15 staf paruh waktu). Aktif menjalankan promo voucher di *Direct/Web Order* dan kanal *delivery*.
* **Tujuan:** Menjaga margin tetap sehat saat harga bahan berfluktuasi, menekan pembuangan bahan cepat basi (terutama susu segar), dan memastikan promo benar-benar mendatangkan laba, bukan sekadar ramai.
* ***Pain Points*:** Tidak punya waktu mengolah ribuan baris POS di Excel; sering baru sadar rugi di akhir bulan; bingung menentukan apakah harga minuman terlaris aman dinaikkan atau harus dipasangkan dengan *upsell*.
* **Kebiasaan Operasional:** Memeriksa ringkasan toko lewat laptop/tablet di sela operasional jam 10.00 dan 16.00; bersedia meluangkan waktu **1 menit** untuk mengecek stok fisik sebelum menyetujui promo.

#### Persona 2 · Pembeli Kafe (*Secondary User / Mock Storefront*)
* **Nama:** Nadia Putri (24 tahun) · *Data sintetis / ilustratif*
* **Profil:** Pelanggan *Direct/Web Order* (komisi 0%) yang biasa memesan kopi susu di pagi hari atau jam istirahat sore.
* **Tujuan:** Memesan cepat dengan harga jelas dan mendapat penawaran pelengkap yang benar-benar relevan (misalnya camilan/puding/shot tambahan, bukan tawaran minuman kedua yang tidak masuk akal).
* ***Pain Points*:** Kecewa jika promo yang tertera ternyata sudah habis kuota saat hendak membayar.

### 3.2 *End-to-End User Journeys*

#### Journey A · Mode 1: *Cost-Spike & Margin Leak* (Skenario Utama Demo)
1. **Pemicu:** Raka membuka *Dashboard Admin*, mengetik *"Harga susu naik jadi Rp24.000/L"* (atau menekan tombol cepat *Skenario Mode 1*).
2. **Investigasi Agen:** Sistem menampilkan progres *Agent Trace* saat agen memanggil *tool* secara berurutan: cek peran produk → deteksi *Es Kopi Susu Aren* masuk **64% keranjang pelanggan baru** (*Traffic Driver*) → hitung dampak margin (`Harga Bersih Rp15.200`, `HPP Rp14.600`, `CM Rp600` / `3,95%`) → analisis jam sepi (**14.00–17.00 WIB**) → saring kandidat *upsell* (tolak *Roti Bakar Susu* & *Matcha*; loloskan *Butter Croissant* & *Extra Espresso Shot*) → simulasi proyeksi 14 hari → *stage* draf aturan promo.
3. **Gerbang HITL:** Raka memeriksa 5 elemen wajib (trace, kandidat ditolak + alasan, proyeksi 3 skenario, konfirmasi stok fisik 1 menit & kuota, tombol keputusan).
4. **Persetujuan:** Raka menekan ***Approve & Terapkan***. Status berubah menjadi `APPROVED_ACTIVE`.
5. **Eksekusi Storefront:** Nadia membuka *Mock Storefront*, memilih *Es Kopi Susu Aren* pada simulasi jam sepi 14.00–17.00, melihat promo jam sepi aktif dan *smart upsell drawer* menawarkan *Butter Croissant* atau *Extra Espresso Shot*.

#### Journey B · Mode 2: *Overstock Clearance* (`DOI > DTE` · Dataset Penuh 12 Menu / Selaras *Golden Benchmark*)
1. **Pemicu:** Radar stok mendeteksi batch **Susu Segar** (`22,0 L` pada dataset penuh 12 menu, `DTE = 1 hari`, pemakaian normal seluruh menu bersusu `16,0 L/hari` → surplus **`6,0 L` / `Rp120.000`** terancam basi; *pada fixture unit test terisolasi 2 menu: stok `20,0 L`, pemakaian `14,0 L/hari`, surplus sama-sama `6,0 L`*). Raka menekan tombol cepat *Skenario Mode 2* (yang memuat *preset* harga susu `Rp20.000/L`, tanpa voucher aktif).
2. **Investigasi Agen:** Agen menghitung prioritas `CM / liter susu` (*Es Kopi Susu Aren* Rp40.000/L vs *Choco Milkshake* Rp35.000/L) → menolak *Choco Milkshake* (sesama minuman) → memilih *Mini Milk Pudding* (`150 ml` susu `Rp3.000` + biaya baru `Rp1.500` = `HPP Rp4.500`) dengan promo *"Tambah Rp5.000"* (lolos *pricing floor* darurat `DTE ≤ 2: Rp5.000 > Rp1.500`) → menetapkan kuota maksimal `40 porsi` (`6 L`) dan memperluas jam promo (*all-day*) karena tidak akan habis bila dibatasi jam sepi saja → menyajikan sensitivitas konversi `10%`, `20%`, dan `40%`.
3. **Gerbang HITL (1-Minute Stock Check):** Raka memastikan stok susu fisik di chiller masih `22,0 L` (atau `20,0 L` pada *fixture* benchmark), meninjau kuota `40`, lalu menekan ***Approve & Terapkan*** (atau menyesuaikan kuota lewat ***Modifikasi & Approve***).
4. **Eksekusi Storefront:** Nadia menambahkan *Es Kopi Susu Aren* ke keranjang → *smart upsell drawer* menampilkan *"Tambah Rp5.000 dapat Mini Milk Pudding · Sisa 40 kuota"*. Setelah *checkout*, kuota otomatis berkurang menjadi `39`.
5. **Evaluasi Hari+3 (Simulasi):** Raka membuka tab **Evaluasi Pasca-Promo (Simulasi)** untuk membandingkan proyeksi vs realisasi konversi, *waste* terselamatkan, *blended margin*, dan status anti-kanibalisasi.

#### Journey C · *Reject & Re-plan*
1. Pada gerbang HITL (Mode 1 atau Mode 2), Raka menekan ***Reject*** dan wajib mengisi alasan (misalnya: *"Butter Croissant sedang hampir habis di cabang, utamakan opsi non-roti"*).
2. Sistem memastikan **tidak ada perubahan** pada *Mock Storefront* maupun konfigurasi promo aktif.
3. Agen mencatat alasan penolakan ke `approval_requests`, lalu menyusun ulang rencana alternatif (`re-plan`) dengan mematuhi batasan baru dari pemilik, dan kembali berhenti di gerbang HITL.

---

## 4. *Functional Requirements* per Modul

Format: *User Story* + *Acceptance Criteria* (**Given–When–Then**). Prioritas tercantum per modul di Bagian 7.

### 4.1 Modul Data, Menu, Resep (BOM) & Inventori Batch

* **`FR-DATA-01` · Katalog Menu & Kategori**
  * *User Story:* Sebagai pemilik kafe, saya ingin melihat katalog 10–15 menu lengkap dengan kategori (`MAIN_DRINK`, `FOOD_SNACK`, `DESSERT`, `ADD_ON`), harga jual reguler, dan status aktif agar agen dapat memisahkan produk utama dan komplementer.
  * *AC (Given–When–Then):*
    * **Given** database telah di-*seed* dengan data kafe sintetis, **When** pemilik membuka halaman Menu & Resep, **Then** sistem menampilkan 12 menu (termasuk seluruh menu wajib skenario demo) beserta kategori, harga jual, HPP resep dinamis, dan biaya kemasan.
* **`FR-DATA-02` · *Bill of Materials* (BOM) & Harga Bahan Kritis**
  * *User Story:* Sebagai pemilik kafe, saya ingin memetakan resep per porsi untuk Top 10–15 bahan kritis agar setiap perubahan harga bahan langsung memperbarui HPP seluruh menu terkait.
  * *AC:*
    * **Given** harga bahan `susu_segar` berubah dari `Rp20/ml` menjadi `Rp24/ml`, **When** sistem menghitung ulang HPP *Es Kopi Susu Aren* (`150 ml` susu), **Then** HPP naik tepat `Rp600` (dari `Rp14.000` menjadi `Rp14.600`), sementara menu tanpa susu tidak berubah.
* **`FR-DATA-03` · Batch Inventori & Umur Simpan (`DTE`)**
  * *User Story:* Sebagai pemilik kafe, saya ingin mencatat stok bahan per *batch* lengkap dengan tanggal kedaluwarsa (`DTE`) dan status *food safety* agar bahan yang akan basi cepat terdeteksi dan bahan kedaluwarsa tidak pernah dipakai.
  * *AC:*
    * **Given** terdapat *batch* dengan `DTE ≤ 0`, **When** radar stok atau agen mengevaluasi bahan tersebut, **Then** *batch* ditandai `EXPIRED_BLOCKED` dan **dilarang keras** masuk ke stok layak pakai maupun rekomendasi promo.
* **`FR-DATA-04` · *Sales Channel* & Anti *Double-Counting* Kemasan**
  * *User Story:* Sebagai pemilik kafe, saya ingin sistem menghitung komisi *channel* (`DIRECT_WEB` = 0%, *delivery* dapat dikonfigurasi) dan memastikan biaya kemasan tidak dihitung dua kali agar nilai *Contribution Margin* akurat.
  * *AC:*
    * **Given** skenario demo menggunakan *channel* `DIRECT_WEB` (komisi 0%) dan biaya kemasan sudah termasuk di `hpp_resep`, **When** sistem menghitung CM, **Then** biaya kemasan tidak dikurangkan kembali dari harga jual bersih (menggunakan *flag* `packaging_included_in_hpp`).

### 4.2 Modul *Dual-Mode Trigger*

* **`FR-TRIG-01` · Pemicu Teks Bebas (*Natural Language*) & *Quick Status Inquiry* (`P2`)**
  * *User Story:* Sebagai pemilik kafe, saya ingin mengetik masalah operasional dalam bahasa sehari-hari (tanpa OCR/upload nota) agar agen dapat memulai investigasi otomatis, atau menanyakan ringkasan stok & penjualan saat ini.
  * *AC:*
    * **Given** pemilik mengetik `"Harga susu naik jadi Rp24.000/L"` dan menekan *Jalankan Investigasi*, **When** backend memproses input, **Then** agen mengekstrak entitas (`bahan = susu_segar`, `harga_baru = 24000/L`) dan memulai alur *Mode 1: Cost-Spike*.
    * **Given** *(opsional `P2`)* pemilik mengetik pertanyaan baca seperti `"Stok susu hari ini berapa?"` atau `"Menu paling laku minggu ini apa?"`, **When** backend memproses input, **Then** agen menjawab berbasis *tool* baca (`scan_inventory_radar` / `analyze_menu_roles` / `analyze_hourly_traffic`) **tanpa** memanggil `stage_store_actions` (tidak memicu gerbang HITL). Pertanyaan di luar cakupan data toko ditolak halus tanpa halusinasi.
* **`FR-TRIG-02` · Dua Tombol Skenario Cepat (*Scenario Preset Loader*) & *Proactive Anomaly Watchdog***
  * *User Story:* Sebagai pemilik kafe / juri demo, saya ingin radar otomatis menandai anomali aktif di Dashboard tanpa menunggu saya mengetik, sekaligus memiliki 2 tombol skenario cepat (Mode 1 & Mode 2) yang menyiapkan *baseline state* secara bersih agar demo dapat diulang tanpa bentrok data.
  * *AC:*
    * **Given** terdapat bahan dengan `DOI > DTE` (layak pakai) atau *Traffic Driver* dengan CM kritis pada database, **When** pemilik membuka *Dashboard Overview*, **Then** *Proactive Anomaly Watchdog* menampilkan banner peringatan dengan tombol **"Jalankan Investigasi Agen"** tanpa menunggu input teks manual.
    * **Given** pengguna menekan *Skenario Mode 2 (Overstock Clearance)* setelah selesai menjalankan Mode 1, **When** *preset loader* berjalan, **Then** harga susu di-*reset* ke `Rp20.000/L`, voucher Mode 1 dinonaktifkan, batch susu segar diatur **`pemakaian_harian + 6,0 L`** (`22,0 L` pada dataset penuh 12 menu) dengan `DTE = 1 hari`, dan investigasi Mode 2 langsung dijalankan pada *state* bersih.
* **`FR-TRIG-03` · Validasi Input & Keamanan Input**
  * *User Story:* Sebagai sistem, saya ingin menolak input kosong, harga negatif/tidak masuk akal, atau perintah di luar domain operasional agar agen tidak membuang token API.
  * *AC:*
    * **Given** pengguna mengirim string kosong atau harga `"Rp -5000"`, **When** validasi backend berjalan, **Then** API mengembalikan `400 Bad Request` dengan pesan ramah pengguna dalam Bahasa Indonesia tanpa memanggil Gemini API.

### 4.3 Modul *Agentic Investigation* & 6 *Deterministic Tools*

* **`FR-AGNT-01` · Pemisahan Komputasi & Penalaran**
  * *User Story:* Sebagai *AI Architect*, saya ingin seluruh agregasi transaksi, kalkulasi CM, DOI/DTE, *attach rate*, pola jam, dan proyeksi dijalankan oleh fungsi SQL/TypeScript deterministik agar tidak pernah terjadi halusinasi matematika maupun pemborosan token.
  * *AC:*
    * **Given** agen menjalankan satu siklus investigasi lengkap, **When** payload prompt dan respons *tool* diaudit, **Then** tidak ada daftar baris transaksi mentah (`orders`/`order_items`) yang dikirim ke LLM, setiap output *tool* berupa JSON ringkas (~80–300 token), dan total seluruh output *tool* per siklus `≤ 2.500 token`.
* **`FR-AGNT-02` · Enam *Deterministic Tools***
  * Agen wajib memiliki tepat 6 *tool* dengan kontrak terstruktur (skema JSON lengkap di `docs/design.md`):
    1. `analyze_menu_roles`: menghitung *menu mix*, CM, 4 kuadran, *basket attachment*, dan penanda *Traffic Driver* (termasuk pangsa keranjang pelanggan baru).
    2. `scan_inventory_radar`: menghitung DOI, DTE, surplus bahan kritis (`DOI > DTE`), memblokir batch `DTE ≤ 0`, dan mengurutkan prioritas menu berbahan sama (`CM / takaran bahan kritis` + status *Traffic Driver*).
    3. `analyze_hourly_traffic`: mengelompokkan transaksi 60 hari ke *peak hours* dan *off-peak hours* (**14.00–17.00 WIB**) serta menghitung kapasitas transaksi harian per jendela jam.
    4. `find_upsell_candidates`: mencari pasangan *anchor* + kandidat *upsell* yang lolos 3 filter anti-kanibalisasi dan mencatat kandidat yang **ditolak beserta alasan eksplisit**.
    5. `simulate_profit_scenarios`: menghasilkan proyeksi **sebelum vs sesudah** dalam 3 skenario (**konservatif, moderat, optimis**); horizon **14 hari** untuk Mode 1 dan **sampai DTE** untuk Mode 2.
    6. `stage_store_actions`: menyimpan draf aturan promo & *smart upsell* dalam status `PENDING_APPROVAL` (atau menerapkan ke status `ACTIVE` hanya setelah konfirmasi *HITL* valid).
* **`FR-AGNT-03` · Percabangan Adaptif (*Adaptive Task Decomposition*)**
  * *User Story:* Sebagai pemilik kafe, saya ingin agen menyesuaikan langkah investigasinya berdasarkan temuan data, bukan selalu menjalankan urutan kaku.
  * *AC:*
    * **Given** SKU yang mengalami kebocoran margin **bukan** *Traffic Driver*, **When** agen menerima hasil `analyze_menu_roles`, **Then** agen merekomendasikan kenaikan harga atau penghentian promo **dan berhenti tanpa memanggil `find_upsell_candidates`**.
    * **Given** SKU yang mengalami kebocoran margin **adalah** *Traffic Driver*, **When** agen menerima hasil `analyze_menu_roles`, **Then** agen memanggil `analyze_hourly_traffic`, `find_upsell_candidates`, `simulate_profit_scenarios`, dan `stage_store_actions`.
* **`FR-AGNT-04` · *Agent Trace* Terstruktur Buatan Sistem**
  * *User Story:* Sebagai pemilik kafe, saya ingin melihat jejak investigasi yang ringkas, jelas, dan jujur untuk memahami dasar rekomendasi agen.
  * *AC:*
    * **Given** agen menyelesaikan siklus investigasi, **When** *Dashboard* merender panel *Agent Trace*, **Then** setiap langkah menampilkan log terstruktur buatan sistem (**nomor langkah, nama *tool*, fakta angka deterministik, ringkasan alasan bisnis**), **bukan** *raw internal reasoning / chain-of-thought* mentah dari LLM.
* **`FR-AGNT-05` · *Re-plan* Pasca-*Reject* & *Cross-Run Feedback Memory* (`P1`)**
  * *User Story:* Sebagai pemilik kafe, saya ingin agen menyusun ulang rencana yang menghormati alasan penolakan saya **dan** mengingat catatan penolakan terakhir lintas sesi tanpa harus saya ulangi terus-menerus.
  * *AC:*
    * **Given** pemilik menolak proposal dengan alasan `"Kecualikan Butter Croissant"`, **When** agen menjalankan siklus *re-plan*, **Then** `find_upsell_candidates` menerapkan *exclusion filter* tersebut dan mengajukan kandidat alternatif yang lolos (mis. *Extra Espresso Shot*).
    * **Given** *(fitur `P1`)* terdapat 1–5 catatan `REJECTED` terakhir pada `approval_requests`, **When** siklus investigasi baru dimulai (tanpa *clear memory*), **Then** backend menyuntikkan ringkasan 3–5 alasan penolakan terakhir (~60–120 token) sebagai *Riwayat Preferensi Pemilik* ke konteks agen. Tombol *Reset Demo* menyediakan opsi `clear_feedback_memory` agar skenario demo standar selalu bersih.

### 4.4 Modul *Economic Rules*, *Menu Engineering* & *Anti-Cannibalization*

* **`FR-ECON-01` · Enam Variabel Wajib Keputusan**
  Setiap keputusan rekomendasi agen wajib memperhitungkan keenam variabel berikut secara bersamaan:
  1. **Popularitas (*menu mix*)**: persentase volume porsi menu dibandingkan rata-rata toko.
  2. ***Contribution Margin* (CM)**: `Harga Jual Bersih - HPP Resep - Biaya Kemasan/Komisi`, dengan `Harga Jual Bersih` sudah dipotong diskon/voucher dan tanpa penghitungan ganda kemasan.
  3. ***Bill of Materials* (BOM)**: takaran bahan kritis per porsi (Top 10–15 bahan mahal dan cepat basi).
  4. ***Days of Inventory* (DOI)**: `sisa stok layak pakai / rata-rata pemakaian harian`.
  5. ***Days to Expiry* (DTE)**: sisa hari sebelum bahan rusak/kedaluwarsa.
  6. **Kanibalisasi & *Basket Attachment***: persentase transaksi bersama item lain dan pangsa keranjang pelanggan baru.

* **`FR-ECON-02` · Klasifikasi 4 Kuadran (Kasavana-Smith) & Status *Traffic Driver***
  * *AC:*
    * **Ambang batas popularitas (Aturan 70% Kasavana-Smith):** `70% × (100% / jumlah menu aktif)`. Untuk **12 menu aktif**, batas popularitas = **`5,83%`** (*menu mix* `≥ 5,83%` = populer; `< 5,83%` = kurang populer).
    * **Ambang batas margin:** **rata-rata tertimbang CM** seluruh menu aktif (`weighted_avg_cm = total_cm / total_qty`).
    * ***Stars*** (populer, CM tinggi): pertahankan harga; jangan asal didiskon.
    * ***Plowhorses*** (populer, CM rendah): periksa *basket attachment* & pangsa keranjang pelanggan baru. Tandai **`TRAFFIC_DRIVER`** apabila memenuhi salah satu syarat:
      1. Hadir di **`≥ 50%`** keranjang pelanggan baru (`is_new_customer = true`), **atau**
      2. (**`≥ 50%` *co-purchase rate*** **DAN** muncul di **`≥ 25%` total transaksi** toko), menjaga agar menu bervolume kecil tidak salah terklasifikasi sebagai *Traffic Driver*.
    * ***Puzzles*** (kurang populer, CM tinggi): kandidat utama untuk didorong lewat *upsell* atau reposisi.
    * ***Dogs*** (kurang populer, CM rendah): kandidat dihapus dari menu, kecuali berperan aktif menghabiskan sisa bahan kritis yang berlebih.

* **`FR-ECON-03` · Aturan Mode 1: *Cost-Spike & Margin Leak***
  * *AC:*
    * **Given** sebuah SKU mengalami penurunan CM di bawah ambang aman akibat kenaikan bahan dan/atau voucher bertumpuk:
      * Jika **bukan** *Traffic Driver*: rekomendasikan kenaikan harga jual atau penghentian voucher, **tanpa** memanggil `find_upsell_candidates`.
      * Jika **adalah** *Traffic Driver*: larang kenaikan harga gegabah; cari *upsell* yang **tidak memakai bahan yang naik harga**, tolak item **satu kategori**, batasi diskon *anchor* hanya pada **jam sepi (14.00–17.00 WIB)**, dan proyeksikan dampak selama **14 hari**.

* **`FR-ECON-04` · Aturan Mode 2: *Overstock Clearance* (`DOI > DTE`)**
  * *AC:*
    * Prioritas antara menu berbahan sama wajib dihitung dari **`CM per porsi / takaran bahan kritis`** ditambah status *Traffic Driver*.
    * Pasangan *anchor* (laku) + *upsell* komplementer (memakai bahan berlebih) wajib lolos **3 filter & 1 guardrail**:
      1. **Kategori komplementer**: minuman utama (`MAIN_DRINK`) dipasangkan dengan camilan/dessert/add-on (`FOOD_SNACK` / `DESSERT` / `ADD_ON`); **dilarang** memasangkan sesama minuman utama.
      2. ***Baseline attach rate* rendah**: tolak item yang tanpa promo sudah dibeli bersama *anchor* pada **`> 25%`** transaksi.
      3. ***Pricing floor***:
         * Normal (`DTE > 2`): `harga_upsell > full_HPP`.
         * Darurat (`DTE ≤ 2`): `harga_upsell > biaya_tambahan_baru` (kemasan + bahan non-berlebih), karena bahan berlebih yang akan basi diperlakukan sebagai *sunk cost*.
      4. **Guardrail kuota & jendela jam**: `max_quota ≤ floor(surplus_stok / takaran_bahan_per_porsi)`. Prioritaskan jam sepi (14.00–17.00 WIB), tetapi **perluas jam promo secara otomatis** (mis. *all-day*) bila kapasitas transaksi jam sepi tidak mencukupi untuk menghabiskan surplus sebelum `DTE`.

* **`FR-ECON-05` · Keamanan Pangan (*Food Safety*) & Asumsi Produksi *Batch***
  * *AC:*
    * Bahan dengan `DTE ≤ 0` dilarang dipakai atau dijual dalam kondisi apa pun.
    * Perhitungan kelayakan wajib memperhitungkan waktu persiapan (*prep time*) dan umur simpan produk olahan (mis. *Mini Milk Pudding* dibuat *small batch* per pesanan sehingga porsi tak terjual tidak menambah biaya baru; jika suatu menu tidak mendukung *made-to-order*, sistem wajib menambahkan estimasi biaya porsi terbuang ke simulasi).

* **`FR-ECON-06` · Transparansi Asumsi Elastisitas & *Zero Math Hallucination***
  * *AC:*
    * **Given** UI menampilkan angka finansial (HPP, CM, *waste*, proyeksi, persentase perubahan), **When** komponen dirender, **Then** seluruh angka diambil langsung dari field JSON output *tool* deterministik (bukan diparsing dari prosa LLM), dan tingkat konversi/elastisitas dari data sintetis diberi label eksplisit **"Asumsi Simulasi"**.

### 4.5 Modul *Human-in-the-Loop (HITL) Gate*, *Stock Check* & Kuota

* **`FR-HITL-01` · 5 Elemen Wajib Gerbang Persetujuan**
  * *User Story:* Sebagai pemilik kafe, saya ingin melihat seluruh bukti keputusan dalam satu panel sebelum menyetujui perubahan harga atau promo toko.
  * *AC:*
    * **Given** agen menyelesaikan *staging* rekomendasi (`PENDING_APPROVAL`), **When** pemilik membuka panel HITL, **Then** sistem wajib menampilkan:
      1. ***Agent Trace*** terstruktur buatan sistem.
      2. **Daftar kandidat ditolak** beserta alasan spesifik per item.
      3. **Proyeksi Sebelum vs Sesudah** (konservatif, moderat, optimis; untuk *Golden Benchmark* wajib menampilkan ketiganya: konversi 10%, 20%, dan 40%).
      4. **Konfirmasi stok fisik cepat (1 menit)** (input angka stok aktual di dapur) & **editor kuota harian** (`max_quota`).
      5. **3 Tombol Keputusan**: *Approve & Terapkan*, *Modifikasi & Approve*, dan *Reject* (wajib disertai alasan teks/pilihan).
* **`FR-HITL-02` · Pengaman Stok Fisik Nol**
  * *AC:*
    * **Given** pemilik mengubah konfirmasi stok fisik bahan kritis menjadi `0` (atau `≤ surplus` hingga `DOI ≤ DTE`), **When** pemilik mencoba menekan *Approve & Terapkan*, **Then** tombol eksekusi promo *overstock* diblokir dan sistem menawarkan opsi *"Batalkan / Jalankan Ulang Agen dengan Stok Aktual"*.
* **`FR-HITL-03` · *Modifikasi & Approve***
  * *AC:*
    * **Given** pemilik menurunkan kuota dari `40` menjadi `25` lalu menekan *Modifikasi & Approve*, **When** sistem menyimpan keputusan, **Then** `upsell_rules.max_quota` diaktifkan sebesar `25`, audit log menyimpan nilai awal agen vs nilai modifikasi manusia, dan *Storefront* menampilkan sisa kuota `25`.
* **`FR-HITL-04` · *Reject* Aman**
  * *AC:*
    * **Given** pemilik menekan *Reject* dengan alasan, **When** request berhasil diproses, **Then** tidak ada aturan promo/upsell baru yang diaktifkan di *Storefront*, status tercatat `REJECTED`, dan tombol *"Susun Ulang Rencana (Re-plan)"* tersedia.

### 4.6 Modul *Mock Storefront Execution* & *Real-Time Quota Countdown*

* **`FR-SHOP-01` · Aktivasi Instan Pasca-*Approve***
  * *AC:*
    * **Given** pemilik menyetujui rekomendasi agen, **When** pelanggan membuka atau me-*refresh* *Mock Storefront*, **Then** banner jadwal promo dan *smart upsell drawer* (muncul saat item *anchor* masuk keranjang) langsung mencerminkan konfigurasi terbaru.
* **`FR-SHOP-02` · Kontrol Simulasi Jam Operasional (Untuk Demo)**
  * *User Story:* Sebagai juri/presenter demo, saya ingin dapat mengubah simulasi jam toko (mis. 15.00 WIB vs 09.00 WIB) agar aturan promo khusus jam sepi (**14.00–17.00 WIB**) bisa dibuktikan tanpa menunggu sore hari.
  * *AC:*
    * **Given** aturan promo Mode 1 hanya aktif `14:00–17:00 WIB`, **When** simulasi jam diatur ke `15:00`, **Then** badge promo & *upsell* aktif; **When** diatur ke `09:00`, **Then** promo jam sepi tidak aktif dan harga kembali reguler.
* **`FR-SHOP-03` · Pengurangan Kuota Atomik, *FEFO Auto-Deduction* & Penonaktifan Otomatis**
  * *AC:*
    * **Given** tersisa `1` kuota *upsell* Mini Milk Pudding, **When** dua transaksi *checkout* terjadi bersamaan, **Then** transaksi di dalam transaksi database atomik hanya mengizinkan 1 transaksi berhasil mengambil promo (`used_quota = max_quota`), transaksi kedua menerima notifikasi ramah `"Kuota promo baru saja habis"`, dan penawaran *upsell* otomatis menghilang dari *drawer* saat `remaining_quota = 0`.
    * **Given** sebuah transaksi *checkout* berhasil diproses, **When** transaksi database di-*commit*, **Then** sistem otomatis memotong `ingredient_batches.remaining_qty` sesuai resep (`menu_recipes`) secara **FEFO (*First-Expired, First-Out*)** dari *batch* layak pakai (`status = 'AVAILABLE'` dan `expires_at > NOW()`) paling cepat kedaluwarsa, sehingga stok keluar tetap mutakhir tanpa input manual pemilik.

### 4.7 Modul *Post-Execution Evaluation* (Hari+3 dari Transaksi Nyata)

> Pembaruan: evaluasi kini dihitung dari pesanan nyata sejak keputusan disetujui sampai Hari+3, dibandingkan dengan rata-rata 7 hari sebelum keputusan. Metrik tanpa data cukup berstatus `NO_DATA` (tidak ada angka simulasi atau benchmark tetap).

* **`FR-EVAL-01` · Dasbor Evaluasi Proyeksi vs Realisasi**
  * *AC:*
    * **Given** sebuah aturan promo berstatus aktif, **When** pemilik membuka tab Evaluasi Hari+3, **Then** sistem menampilkan perbandingan **proyeksi vs realisasi** untuk: tingkat konversi *upsell*, jumlah *waste* terselamatkan (liter/kg & Rp), *blended margin*, dan status *anti-cannibalization* (apakah penjualan menu *main drink* lain turun tidak wajar).
* **`FR-EVAL-02` · Label Simulasi Eksplisit**
  * *AC:*
    * **Given** halaman Evaluasi Hari+3 menampilkan angka pasca-eksekusi, **When** komponen dirender, **Then** wajib terdapat badge/banner permanen bertuliskan **"Data Simulasi Pasca-Eksekusi (Hari+3)"** agar tidak menyesatkan juri atau pengguna.

---

## 5. *Golden Dataset Requirements*

### 5.1 Profil Kafe Sintetis
* **Nama Kafe:** Kopi Ruang Rasa *(100% fiktif & data sintetis)*
* **Channel Demo:** `DIRECT_WEB` (komisi **0%**). Kolom komisi *channel* tetap tersedia di skema DB (`GOFOOD`, `GRABFOOD`, dll.).
* **Jumlah Menu:** **12 menu** (dalam rentang 10–15 menu), mencakup seluruh menu wajib skenario Mode 1 & Mode 2.
* **Rentang Historis:** **60 hari terakhir** dengan **4.500–5.000 struk (`orders` / `receipt_id`)** (~75–83 struk/hari, menghasilkan **~8.000–10.000 baris `order_items`**) yang memiliki timestamp, `is_new_customer`, `sales_channel`, dan rata-rata **~1,5 cup *Es Kopi Susu Aren*** pada struk yang memesannya agar kemunculan **64% keranjang** dan volume **~80 cup/hari** sinkron secara matematis.

### 5.2 Daftar 12 Menu Inti & Peran Skenario

| Kode | Nama Menu | Kategori | Harga Reguler | Bahan Kritis Utama (BOM per porsi) | Peran di Demo / Dataset |
|---|---|---|---|---|---|
| `M01` | **Es Kopi Susu Aren** | `MAIN_DRINK` | Rp20.000 | `susu_segar` 150 ml, `kopi_espresso` 18 g, `gula_aren` 25 ml | *Anchor* / *Traffic Driver* (Plowhorse; 64% keranjang pelanggan baru; 80 cup/hari di Golden Benchmark) |
| `M02` | **Choco Milkshake** | `MAIN_DRINK` | Rp25.000 | `susu_segar` 200 ml, `bubuk_cokelat` 30 g, `es_krim_vanila` 40 g | **Ditolak Mode 2** (sesama minuman utama; 10 cup/hari di Golden Benchmark) |
| `M03` | **Mini Milk Pudding** | `DESSERT` | Rp10.000 *(promo +Rp5.000)* | `susu_segar` 150 ml + biaya baru Rp1.500 (gula/agar/kemasan) | **Kandidat Lolos Mode 2** (*made-to-order small batch*; HPP penuh Rp4.500) |
| `M04` | **Butter Croissant** | `FOOD_SNACK` | Rp18.000 | `croissant_dough` 1 pcs, `butter_impor` 15 g *(tanpa susu cair)* | **Kandidat Lolos Mode 1** (*Puzzle*, attach rate awal < 25%) |
| `M05` | **Extra Espresso Shot** | `ADD_ON` | Rp6.000 | `kopi_espresso` 9 g *(tanpa susu cair)* | **Kandidat Lolos Mode 1** (*Add-on* margin tinggi, attach rate awal < 25%) |
| `M06` | **Roti Bakar Susu** | `FOOD_SNACK` | Rp16.000 | `roti_tawar` 2 lbr, `susu_segar` 50 ml, `susu_kental_manis` 20 g | **Ditolak Mode 1** (memakai bahan `susu_segar` yang naik harga; target *live* 10 porsi/hari = 0,5 L susu) |
| `M07` | **Matcha Latte** *(Matcha)* | `MAIN_DRINK` | Rp24.000 | `bubuk_matcha` 12 g, `susu_segar` 150 ml | **Ditolak Mode 1** (sesama minuman utama + memakai susu; target *live* 10 cup/hari = 1,5 L susu) |
| `M08` | **Americano** | `MAIN_DRINK` | Rp15.000 | `kopi_espresso` 18 g *(tanpa susu)* | Menu pelengkap (*Star*, margin tinggi) |
| `M09` | **Lemon Tea** | `MAIN_DRINK` | Rp14.000 | `teh_hitam` 5 g, `sirup_lemon` 20 ml *(tanpa susu)* | Menu pelengkap |
| `M10` | **Chocolate Brownie** | `DESSERT` | Rp17.000 | `bubuk_cokelat` 25 g, `butter_impor` 20 g *(tanpa susu cair)* | Menu pelengkap (*Puzzle* / pembanding) |
| `M11` | **French Fries** | `FOOD_SNACK` | Rp15.000 | `kentang_beku` 120 g, `minyak_goreng` 25 ml | Menu pelengkap (*Plowhorse non-Traffic Driver* untuk uji percabangan) |
| `M12` | **Banana Bread** | `FOOD_SNACK` | Rp14.000 | `adonan_pisang` 1 slice *(tanpa susu cair)* | Menu pelengkap (*Dog* atau pembanding) |

> **Pemisahan Eksplisit Susu Segar (*Fixture* vs *Live Dataset* · Keputusan Final):**
> * **A. *Unit Test Golden Benchmark* (*Fixture* Terisolasi 2 Menu Bersusu):** Hanya mencakup *Es Kopi Susu Aren* (`12,0 L/hari`) + *Choco Milkshake* (`2,0 L/hari`) = **`14,0 L/hari`**, stok **`20,0 L`** (`DTE = 1`), surplus **`6,0 L (Rp120.000)`**, laba bersih harian `Rp430.000 → Rp542.000 (+Rp112.000 / +26,05%)`.
> * **B. Dataset Penuh 12 Menu (*Demo Live* Mode 2):** *Roti Bakar Susu* (`0,5 L/hari`) dan *Matcha Latte* (`1,5 L/hari`) tetap memakai susu segar agar konsisten dengan Mode 1, sehingga total pemakaian normal seluruh menu susu = **`16,0 L/hari`** (`12,0 + 2,0 + 0,5 + 1,5`). *Scenario Preset Loader* Mode 2 mengatur stok susu segar = **`pemakaian_harian + 6,0 L` = `22,0 L`** (`DTE = 1 hari`). Dengan demikian surplus tetap tepat **`6,0 L (Rp120.000)`**, kuota tetap **`40 porsi`**, dan **delta profit bersih tetap tepat `+Rp112.000`** (sensitivitas 10% = `+Rp28.000`, 20% = `+Rp56.000`). Persentase *uplift* pada *live dashboard* otomatis dihitung terhadap *baseline* laba seluruh menu susu aktif.

### 5.3 Top 10 Bahan Kritis (BOM Sintetis)

| Kode Bahan | Nama Bahan | Satuan | Harga Dasar (*Normal*) | Harga *Mode 1* | Umur Simpan Default | Catatan |
|---|---|---|---|---|---|---|
| `ING-01` | **Susu Segar** | `ml` | `Rp20/ml` (`Rp20.000/L`) | **`Rp24/ml` (`Rp24.000/L`)** | Pendek (batch *DTE = 1 hari* di Mode 2) | Bahan utama pemicu Mode 1 & Mode 2 |
| `ING-02` | Biji Kopi Espresso | `g` | `Rp250/g` | Tetap | Panjang (30 hari) | Dipakai *Es Kopi Susu Aren*, *Americano*, *Extra Shot* |
| `ING-03` | Sirup Gula Aren | `ml` | `Rp40/ml` | Tetap | Sedang (14 hari) | Dipakai *Es Kopi Susu Aren* |
| `ING-04` | Bubuk Matcha | `g` | `Rp600/g` | Tetap | Sedang (21 hari) | Dipakai *Matcha Latte* |
| `ING-05` | Bubuk Cokelat | `g` | `Rp150/g` | Tetap | Sedang (21 hari) | Dipakai *Choco Milkshake*, *Brownie* |
| `ING-06` | Es Krim Vanila | `g` | `Rp100/g` | Tetap | Pendek (7 hari) | Dipakai *Choco Milkshake* |
| `ING-07` | *Croissant Dough* | `pcs` | `Rp7.500/pcs` | Tetap | Pendek (3 hari) | Dipakai *Butter Croissant* |
| `ING-08` | *Butter* Impor | `g` | `Rp200/g` | Tetap | Sedang (14 hari) | Dipakai *Butter Croissant*, *Brownie* |
| `ING-09` | Roti Tawar | `lbr` | `Rp1.500/lbr` | Tetap | Pendek (3 hari) | Dipakai *Roti Bakar Susu* |
| `ING-10` | Kentang Beku | `g` | `Rp35/g` | Tetap | Sedang (14 hari) | Dipakai *French Fries* |

### 5.4 Spesifikasi Eksak Skenario Mode 1 (*Cost-Spike & Margin Leak*)
* **Pemicu:** Susu segar naik dari `Rp20.000/L` ke `Rp24.000/L` (`+Rp4/ml` × `150 ml` = `+Rp600/cup`) + voucher aktif `Rp4.800` pada *Es Kopi Susu Aren*.
* **Perhitungan Deterministik (*Channel Direct/Web 0%*):**
  * Harga Jual Reguler: `Rp20.000`
  * Voucher Aktif: `Rp4.800`
  * **Harga Jual Bersih:** `Rp20.000 - Rp4.800 = Rp15.200`
  * **HPP Resep Baru** (sudah termasuk kemasan): `Rp14.000 + Rp600 = Rp14.600`
  * ***Contribution Margin* (CM):** `Rp15.200 - Rp14.600 = Rp600` (**`3,95%`** dari harga bersih `Rp15.200`).
* **Status *Traffic Driver*:** *Es Kopi Susu Aren* hadir di **64% keranjang pelanggan baru** (`is_new_customer = true`).
* **Evaluasi Kandidat *Upsell*:**
  * **Lolos:** *Butter Croissant* (komplementer `FOOD_SNACK`, tanpa susu, *attach rate* awal `≤ 25%`) & *Extra Espresso Shot* (`ADD_ON`, tanpa susu, *attach rate* awal `≤ 25%`).
  * **Ditolak:** *Roti Bakar Susu* (alasan: mengandung `susu_segar` yang sedang naik harga) & *Matcha Latte* (alasan: sesama `MAIN_DRINK` (risiko kanibalisasi), serta mengandung `susu_segar`).
* **Aturan Jadwal:** Diskon *anchor* dibatasi pada jam sepi (**14.00–17.00 WIB**). Horizon proyeksi: **14 hari**.

### 5.5 Spesifikasi Eksak *Golden Benchmark* Mode 2 (*Overstock Clearance*)
*(Terpisah dari Mode 1; harga susu segar masih **`Rp20.000/L` = `Rp20/ml`**, tanpa voucher Rp4.800 aktif).*

* **Kondisi Stok:** *Susu segar* `20 liter` (`20.000 ml`), **`DTE = 1 hari`**.
* **Pemakaian Normal per Hari:**
  * **Menu A · Es Kopi Susu Aren:** Harga `Rp20.000`, HPP `Rp14.000` (`150 ml` susu `Rp3.000` + `Rp11.000` lain-lain), CM **`Rp6.000`**, volume `80 cup/hari` (`12 L`), efisiensi **`Rp40.000 CM / liter susu`**. Total CM harian = `80 × Rp6.000 = Rp480.000`.
  * **Menu B · Choco Milkshake:** Harga `Rp25.000`, HPP `Rp18.000` (`200 ml` susu `Rp4.000` + `Rp14.000` lain-lain), CM **`Rp7.000`**, volume `10 cup/hari` (`2 L`), efisiensi **`Rp35.000 CM / liter susu`**. Total CM harian = `10 × Rp7.000 = Rp70.000`.
  * **Total Pemakaian Normal:** `12 L + 2 L = 14 L` → **Surplus terancam basi = `6 L` (`Rp120.000`)**.
* **Keputusan Agen:**
  * Tolak promo *Choco Milkshake* (alasan: sesama `MAIN_DRINK`, risiko kanibalisasi, serta CM/liter susu lebih rendah dari *Es Kopi Susu Aren*).
  * Pilih ***Mini Milk Pudding*** (`150 ml` susu `Rp3.000` + biaya tambahan baru `Rp1.500` = **HPP penuh `Rp4.500`**).
  * Promo: ***"Beli Es Kopi Susu Aren, tambah Rp5.000 dapat Mini Milk Pudding"***.
  * Lolos *Pricing Floor* darurat (`DTE = 1 ≤ 2`): harga upsell `Rp5.000 > biaya tambahan baru Rp1.500`.
  * Kuota maksimal: **`40 porsi`** (`40 × 150 ml = 6.000 ml = 6 L`).
  * Jendela jam: diperluas menjadi ***All-Day*** (sesuai Guardrail 4) karena volume *anchor* `80 cup/hari` diperlukan untuk menyerap kuota sebelum `DTE = 1 hari` berakhir.
  * Asumsi produksi: dibuat *small batch* per pesanan (*made-to-order*), sehingga puding tak terjual tidak menambah biaya baru. *(Jika skenario berubah menjadi produksi batch besar di muka, simulasi wajib menambahkan biaya porsi tak terjual).*

#### Tabel Proyeksi & Sensitivitas Wajib (Ketiganya Wajib Ditampilkan di UI)
> *Catatan Transparansi:* Tingkat konversi **40%** adalah **asumsi simulasi**, bukan data historis aktual. Oleh sebab itu, UI wajib menampilkan ketiga tingkat konversi berikut secara berdampingan.

| Skenario | Konversi (dari 80 *anchor*/hari) | Porsi Terjual | Susu Diselamatkan | Sisa *Waste* Susu | Kontribusi di atas *Full HPP* Puding (`+Rp500`/porsi) | Total Laba Bersih Harian | Selisih vs Sebelum |
|---|---|---|---|---|---|---|---|
| **Sebelum (Baseline)** | 0% | 0 | 0 L | `6,0 L` (`-Rp120.000`) | Rp0 | **`Rp430.000`** | Acuan |
| **Konservatif** | **10%** | `8 porsi` | `1,2 L` | `4,8 L` (`-Rp96.000`) | `+Rp4.000` | **`Rp458.000`** | `+Rp28.000` (`+6,51%`) |
| **Moderat** | **20%** | `16 porsi` | `2,4 L` | `3,6 L` (`-Rp72.000`) | `+Rp8.000` | **`Rp486.000`** | `+Rp56.000` (`+13,02%`) |
| **Optimis (Benchmark)** | **40%** | `32 porsi` | `4,8 L` | `1,2 L` (`-Rp24.000`) | `+Rp16.000` | **`Rp542.000`** | **`+Rp112.000` (`+26,05%`)** |

*Verifikasi rumus:* `Total = Rp480.000 (Menu A) + Rp70.000 (Menu B) + (Porsi × Rp500) - (Sisa Liter × Rp20.000)`.
*Contoh 40%:* `Rp480.000 + Rp70.000 + Rp16.000 - Rp24.000 = Rp542.000`.

### 5.6 Distribusi Jam Ramai / Sepi & Pola 60 Hari
* **Jam Ramai (*Peak Hours*):**
  * Pagi: `08.00–11.00 WIB` (~35% transaksi harian)
  * Siang: `11.30–13.30 WIB` (~25% transaksi harian)
  * Sore–Malam: `17.30–20.30 WIB` (~25% transaksi harian)
* **Jam Sepi (*Off-Peak Hours*):** **`14.00–17.00 WIB`** (~15% transaksi harian), target utama pembatasan diskon *anchor* Mode 1.
* **Kontrol *Attach Rate* Historis:**
  * *Butter Croissant*, *Extra Espresso Shot*, dan *Mini Milk Pudding* diset dengan *baseline attach rate* bersama *Es Kopi Susu Aren* masing-masing **`≤ 20%`** (lolos batas `< 25%`).
  * Minimal 1 menu pembanding lain dapat diset **`> 25%`** untuk pengujian filter penolakan *attach rate* tinggi di `docs/test-plan.md`.
* **Kontrol Pelanggan Baru:** Minimal 64% struk pelanggan baru (`is_new_customer = true`) dalam 60 hari memuat *Es Kopi Susu Aren*.

---

## 6. *Non-Functional Requirements* (`NFR`)

| ID | Kategori | Persyaratan Terukur |
|---|---|---|
| **`NFR-TOK-01`** | Efisiensi Token | Output setiap *tool* berbentuk JSON ringkas **~80–300 token**. Total seluruh output *tool* per siklus investigasi **maksimal 2.500 token**. Dilarang mengirim transaksi mentah ke LLM. |
| **`NFR-TOK-02`** | Estimasi Total LLM | Total input + output LLM (termasuk *system prompt*, *tool declarations*, dan respons agen) **diestimasi terpisah** (target awal `4.500–7.500 token/siklus`) dan **wajib diukur aktual** saat prototipe. |
| **`NFR-ACC-01`** | *Zero Math Hallucination* | 100% angka finansial pada kartu proyeksi, radar stok, dan evaluasi UI berasal dari field JSON output *tool* deterministik. Agen hanya menarasikan angka yang sudah dihitung sistem. |
| **`NFR-LAT-01`** | Latensi | *Query*/komputasi per *tool* SQL **< 500 ms** (p95). Total 1 siklus investigasi agen (multi-*tool calling*) ditargetkan **< 12 detik**. |
| **`NFR-REL-01`** | Reliabilitas Demo *1-Take* | Kegagalan/timeout/rate-limit Gemini API wajib ditangani dengan *retry* (`exponential backoff`), batas waktu (*timeout*), serta *graceful fallback* informatif tanpa layar putih atau *crash*. |
| **`NFR-SEC-01`** | Keamanan & Privasi | 100% data sintetis (nol PII asli). `GEMINI_API_KEY` dan kredensial DB hanya di *server-side environment variables* (tidak pernah diekspos ke *bundle frontend*). Input tervalidasi & *parameterized queries* via Prisma. |
| **`NFR-AVL-01`** | Aksesibilitas & *Uptime* | *Live deployment* & tautan QR Code Poster aktif **tanpa hambatan login (*0-click Demo Workspace* dengan *role switcher* Admin ↔ Storefront)** minimal s.d. **19 Januari 2027 23.59 WIB** dan dijaga s.d. **Awarding 30 Januari 2027**. Info akun/role demo tetap dicantumkan di `README.md` bagian 8. |
| **`NFR-DB-01`** | Kesederhanaan Skema | Desain database di `docs/design.md` tepat **12 tabel inti** (menggabungkan *vouchers* ke `promo_rules`, *sales_channels* ke `orders`, dan *promo_evaluations* ke `approval_requests`). |
| **`NFR-DOC-01`** | Kepatuhan README | Repositori publik wajib memuat `README.md` dengan **9 bagian**: (1) *Project Header*, (2) *Key Features*, (3) *Tech Stack*, (4) *System Prerequisites*, (5) *Environment Variables*, (6) *Getting Started*, (7) *Usage Example*, (8) *Demo Credentials*, (9) *License & Acknowledgments*. |

---

## 7. *Scope Lock*, Prioritas `P0/P1/P2` & Jadwal Harian

### 7.1 *Tech Stack* Acuan
* **Frontend:** TypeScript, React, Vite, Tailwind CSS
* **Backend:** Node.js, Express.js, Prisma ORM
* **Database:** PostgreSQL / Supabase
* **AI Layer:** Google Gemini API (*function calling*)

### 7.2 Prioritas Fitur (`P0` / `P1` / `P2`) & *Out-of-Scope*

| Prioritas | Modul / Fitur | Keterangan |
|---|---|---|
| **`P0` (Wajib Demo)** | *Golden Dataset Seeder* (12 menu, BOM, batch `DTE`, 4.500–5.000 struk 60 hari / ~8.000–10.000 `order_items`) | Fondasi validitas Mode 1 & Mode 2 |
| **`P0` (Wajib Demo)** | *Analytics Engine* & 6 *Deterministic Tools* | Termasuk 3 filter + 1 guardrail + 3 skenario proyeksi |
| **`P0` (Wajib Demo)** | *Agent Orchestrator* (Gemini *function calling*, percabangan adaptif, *Agent Trace* terstruktur) | Termasuk *fallback/retry* |
| **`P0` (Wajib Demo)** | *Dual-Mode Trigger* (input teks bebas + 2 tombol *Scenario Preset Loader*) | Tanpa OCR |
| **`P0` (Wajib Demo)** | Gerbang *HITL* lengkap 5 elemen (*Trace*, ditolak, proyeksi, cek stok 1 menit & kuota, *Approve/Modify/Reject*) | Termasuk alur *Reject* aman |
| **`P0` (Wajib Demo)** | *Mock Storefront* + *Smart Upsell Drawer* + Kontrol Simulasi Jam + Kuota Atomik + **FEFO *Auto-Deduction*** | Bukti *beyond text generation* & *perpetual inventory* |
| **`P0` (Wajib Demo)** | *Dashboard Admin* inti (Radar stok DOI/DTE, ***Proactive Anomaly Watchdog***, Matriks 4 Kuadran, panel HITL) | Fokus keterbacaan *1-take demo* tanpa UI teknis berlebihan |
| **`P0` (Wajib Demo)** | Deployment publik (*0-click Demo Workspace* tanpa login-blocker) + `README.md` 9 bagian | Wajib sebelum *code freeze* & QR Code Poster |
| **`P1` (Penting)** | Tab **Evaluasi Pasca-Promo (Hari+3 dari transaksi nyata)** dengan status "belum cukup data" yang jujur | Memperkuat nilai *closed-loop* & dampak |
| **`P1` (Penting)** | Alur **Re-plan otomatis** pasca-*Reject* + ***Cross-Run Feedback Memory*** (3–5 catatan `REJECTED` terakhir dari `approval_requests`, nol tabel baru) | Memperkuat *reasoning* & *Human-AI Collaboration* |
| **`P1` (Penting)** | Audit log pemakaian token per siklus agen di panel teknis/debug | Bukti efisiensi API AI (15% *Prelim*) |
| **`P2` (Boleh Dipotong)** | ***Read-Only Quick Inquiry*** (tanya stok/penjualan lewat 3 *tool* baca tanpa memicu HITL) | Nilai tambah opsional bila `P0` & `P1` selesai |
| **`P2` (Boleh Dipotong)** | Impor CSV penjualan sederhana (*POS-agnostic*) & simulasi komparasi *channel delivery* (GoFood/GrabFood dengan komisi > 0%) | Kolom tetap ada di DB, UI opsional |
| **`P2` (Boleh Dipotong)** | Export ringkasan rekomendasi ke CSV/PDF | Nilai tambah jika waktu tersisa |
| **Out-of-Scope (*Roadmap*)** | OCR nota supplier, **WhatsApp Bot Alert** (*approval* via chat), *write-back* ke server produksi Moka/majoo, model *deep learning*/LSTM | Ditegaskan sebagai rencana pasca-kompetisi |

### 7.3 Jadwal Harian Tim (4 Peran: **BE**, **FE**, **Proposal**, **Designer**)
Periode: **21 Desember 2026 – 6 Januari 2027** (17 hari kalender; **5 & 6 Januari 2027 adalah *buffer***; *code freeze* **6 Januari 2027 pukul 23.59 WIB**).

| Tanggal | Hari | BE (Backend & AI Agent) | FE (Frontend & Storefront) | Proposal (Dokumen & Verifikasi) | Designer (UI/UX, Poster & Video) |
|---|---|---|---|---|---|
| **21 Des** | H1 | Finalisasi `requirements.md` & mulai `design.md` | Setup repo React+Vite+Tailwind & struktur folder | Kumpulkan sumber resmi kompetitor (OLIN, Toast, POS lokal) | *Moodboard*, *design system* (warna, tipografi), *wireframe* awal |
| **22 Des** | H2 | Finalisasi `design.md` & `test-plan.md`, setup Prisma + Supabase | Layout shell Dashboard & Storefront (*mock state*) | Susun bab Masalah, ICP, & Posisi Kompetitif Proposal | *Hi-fi wireframe* Dashboard Radar Stok, 4 Kuadran & panel HITL |
| **23 Des** | H3 | Implementasi skema DB (10–12 tabel) & *Golden Dataset seeder* (60 hari) | Halaman Radar Stok DOI/DTE & tabel Menu/BOM | Susun bab Solusi, Logika Ekonomi & *Golden Benchmark* | *Hi-fi wireframe* *Mock Storefront* & *Smart Upsell Drawer* |
| **24 Des** | H4 | Tool 1 (`analyze_menu_roles`), Tool 2 (`scan_inventory_radar`), Tool 3 (`analyze_hourly_traffic`) | Visualisasi Matriks 4 Kuadran & kontrol simulasi jam | Tulis draf arsitektur AI & efisiensi token pada Proposal | Finalisasi komponen UI, ikon, dan *asset* kafe sintetis |
| **25 Des** | H5 | Tool 4 (`find_upsell_candidates`), Tool 5 (`simulate_profit_scenarios`), Tool 6 (`stage_store_actions`) | Komponen *Dual-Mode Trigger* & *Scenario Preset Loader* | Review sinkronisasi angka Proposal vs *Golden Benchmark* | Mulai kerangka layout **Poster 4:5** |
| **26 Des** | H6 | Integrasi *Agent Orchestrator* (Gemini *function calling*) & *Agent Trace* terstruktur | Panel *Agent Trace*, daftar kandidat ditolak & kartu 3 skenario | *Drafting* **Surat Orisinalitas** & cek format administratif | Lanjut desain **Poster 4:5** (infografik alur agen & dampak) |
| **27 Des** | H7 | *Unit test* ekonomi (*Golden Benchmark*, Mode 1, *pricing floor*) & audit token | Panel HITL (cek stok fisik 1 menit, edit kuota, *Approve/Modify/Reject*) | Melengkapi bab Dampak, *Roadmap*, & daftar pustaka resmi | Review konsistensi visual UI bersama FE |
| **28 Des** | H8 | Endpoint REST API lengkap (trigger, trace, HITL, checkout atomik, reset preset) | Integrasi *Dashboard* ke API nyata (Mode 1 & Mode 2) | Revisi draf **Proposal Teknis** putaran 1 bersama BE/FE | Finalisasi **Poster 4:5** (siap *review* tim) |
| **29 Des** | H9 | Alur *re-plan* pasca-*Reject*, *retry/fallback* Gemini API, validasi input | Integrasi *Mock Storefront*, *Smart Upsell Drawer* & *countdown* kuota | Finalisasi **Surat Orisinalitas** (tanda tangan & meterai bila perlu) | Penyusunan *storyboard* & *shotlist* **Video Demo 1-Take** (±2m15s) |
| **30 Des** | H10 | Endpoint Evaluasi Hari+3 (Simulasi) & pengujian *race condition* kuota | Halaman Evaluasi Hari+3 (label simulasi) & *polish* UI/responsivitas | Proofread menyeluruh **Proposal Teknis** | *Mockup* tampilan aplikasi untuk disisipkan ke **Poster 4:5** & Proposal |
| **31 Des** | H11 | *Audit* `zero math hallucination` & token budget + *E2E test* otomatis | *Error states*, *loading states*, *1-click Demo Login* | Cek kepatuhan 4 syarat AI Agent & rubrik pada Proposal | Uji keterbacaan teks layar untuk rekaman 720p/1080p |
| **1 Jan** | H12 | Deploy BE + DB produksi (cek latensi & env vars) | Deploy FE produksi & uji integrasi *end-to-end* live | Finalisasi PDF **Proposal Teknis** (layout akhir) | Siapkan *thumbnail* / *opening slide* video (sesuai aturan *1-take*) |
| **2 Jan** | H13 | *Fix* bug hasil uji live & kunci skrip demo *Scenario Preset* | *Fix* bug UI/UX hasil uji live & uji lintas perangkat | Susun **`README.md` 9 bagian** lengkap + kredensial demo | Latihan *screen recording* & cek audio narasi **Video 1-Take** |
| **3 Jan** | H14 | Dampingi gladi resik skenario demo Mode 1, Mode 2 & *Reject* | Perbaikan mikro UI bila ada gangguan visual saat latihan | Verifikasi silang angka Proposal, Poster, README, & aplikasi | **Rekam Video Demo 1-Take** (90 dtk – 3 mnt, ≥720p, tanpa potongan error) |
| **4 Jan** | H15 | Cek ulang keamanan env var, *logging*, & stabilitas server live | Cek ulang akses publik tanpa hambatan login | Cek kelengkapan berkas: Proposal, Poster 4:5, Surat Orisinalitas, Link Repo | Finalisasi ekspor & kualitas file **Video Demo** & **Poster 4:5** |
| **5 Jan** | **BUFFER 1** | *Buffer* perbaikan bug kritis, regresi *test-plan.md* | *Buffer* perbaikan bug UI kritis & cek tampilan live | *Final proofread* seluruh dokumen pengumpulan | *Re-take* cadangan jika ada defect di Video / Poster |
| **6 Jan** | **BUFFER 2 & FREEZE** | *Final smoke test* & ***code freeze* sebelum 23.59 WIB** | *Final smoke test* link live & tampilan | **Submit seluruh berkas jauh sebelum 23.59 WIB** | Verifikasi semua media dapat dibuka di perangkat lain |

#### Jadwal Pasca-*Code Freeze*
* **7–16 Januari 2027:** Pemeliharaan *uptime* deployment, persiapan *pitch deck* & Q&A penguasaan teknis (*Code Ownership* 25% Final).
* **17 Januari 2027:** **Live Demo Final** (eksekusi *pre-flight checklist* dari `docs/test-plan.md`).
* **19 Januari 2027, 23.59 WIB:** Batas minimal kewajiban *live deployment* aktif.
* **30 Januari 2027:** **Awarding**: *live deployment* tetap dijaga aktif hingga hari ini.


---

## 9. Addendum Sinkronisasi v2.0 · NALARIS (Multi-Tenant UMKM F&B, Local ML & R&D)

Penyelarasan cakupan produk final **NALARIS** yang telah diimplementasikan dan diverifikasi otomatis:

1. **Multi-Tenant UMKM F&B & Pendaftaran Kosong (Real Production Flow):**
   - Tidak lagi terbatas pada 1 kafe statis; pemilik usaha mendaftar dengan jenis bisnis (*Coffee Shop*, *Bakery & Pastry*, *Fast Casual*, *Beverage Bar*, atau *Custom*) dan memulai dari **0 bahan baku & 0 menu**, sementara 2 akun seed (*Kopi Ruang Rasa* & *Roti Wangi Bakery*) tersedia via **Masuk Cepat 1-Klik** di `/login` untuk pengujian cepat juri.
2. **Pengurangan Ketergantungan Biaya LLM (Hybrid Local ML Engine):**
   - Peramalan permintaan 7 hari (*Holt-Winters*), deteksi anomali (*Z-Score + MAD*), tambang asosiasi keranjang (*Apriori Lift*), optimasi harga/elastisitas (*What-If Multi-Channel*), dan **Finance & Risk Critic Agent** berjalan lokal (`< 5 ms`, Rp0 token LLM). Gemini (`gemini-2.5-flash`) digunakan secara hemat khusus untuk orkestrasi *function calling* 7 tool dan sintesis R&D.
3. **Alur Lengkap *Beyond Text Generation*:**
   - **Impor Bahan `.xlsx` / Google Sheets** (dengan tabel edit pratinjau) & **Impor CSV POS**.
   - **R&D Produk & Tren Pasar** (`/rnd`): membantu toko baru maupun lama merancang produk baru sesuai tren F&B + kalkulasi HPP/margin deterministik + 1-klik terapkan ke katalog.
   - **Operasional Live & Simulator What-If** (`/operations`): kontrol *Pause/Aktifkan* promo & upsell aktif, pantau struk masuk real-time, uji sensitivitas harga lintas kanal (*Direct/GoFood/GrabFood/ShopeeFood*), dan lihat output model ML lokal.
   - **Evaluasi Telemetri Riil + QR Code Toko + Laporan Eksekutif PDF**: QR Code `/toko/:slug` siap scan di meja kasir/poster, telemetri transaksi riil berdampingan dengan evaluasi Hari+3 dari transaksi nyata, serta ekspor Laporan Eksekutif siap cetak PDF.
   - **Webhook Eksternal HTTPS**: notifikasi otomatis ke Discord/Slack/n8n setelah keputusan HITL disetujui pemilik.

---

## 10. Addendum Sinkronisasi v2.1 (Pembaruan 24 Desember 2026)

Seluruh perubahan terbaru dari tim (termasuk restrukturisasi oleh Rey serta penguatan guardrail & performa):

1. **Pemisahan Repositori Standalone (`be/` & `fe/`):**
   - Struktur monorepo lama (`apps/api`, `apps/web`, `packages/shared`) resmi dipecah menjadi 2 aplikasi mandiri: `be/` (Express 5, Prisma, Vitest, serta `be/src/shared/`) dan `fe/` (React 18, Vite, Tailwind CSS).
   - Redesain tampilan publik dan portal pemilik di `fe/` dengan tata letak bersih, tab katalog dan form *Add Menu* yang *sticky*, serta *route-level code splitting*.
2. **Pencatatan & Analisis Penyebab *Food Waste* (`Catalog & Stock`):**
   - Batch kedaluwarsa (`EXPIRED_BLOCKED` atau melewati `expiresAt`) otomatis dikunci dari `usable_qty` dan masuk ke ringkasan `waste_summary` (`GET /api/catalog`).
   - Pemilik dapat mengonfirmasi penyebab waste per batch (`OVER_ORDERING`, `LOW_TRAFFIC`, `STORAGE_ISSUE`, `SUPPLIER_DEFECT`, `OVER_PREP`) melalui `PATCH /api/catalog/batches/:id/waste` lengkap dengan saran pencegahan konkret.
3. **Perlindungan Cadangan Bahan Menu Prioritas (Anti-Kanibalisasi Bahan Bersama):**
   - Proyeksi Mode 2 menampilkan rincian transparan **Total Usable**, **Locked (Menu Prioritas)**, dan **Safe Surplus** (`stockProtection`) di gerbang HITL (`4. Physical Stock Check & Quota`).
   - Critic Agent kini menjalankan **6 guardrail keras** (penambahan Check #6 `SHARED_INGREDIENT_PROTECTION`) yang otomatis memotong kuota berlebih atau menghapus upsell bila surplus aman = 0.
4. **Indikator Keamanan Margin Lintas Kanal di Gerbang HITL:**
   - Proyeksi Mode 2 menyertakan evaluasi margin bersih pada 4 kanal (`Direct / Web 0%`, `ShopeeFood 15%`, `GoFood 20%`, `GrabFood 20%`) dengan status `SAFE`, `CLEARANCE_ONLY`, atau `LOSS_RISK`, lengkap dengan mirror lokal di frontend agar run historis tetap menampilkan indikator.
5. **Helper Ekonomi F&B Murni (`be/src/shared/economics.ts`):**
   - Menambahkan 4 fungsi deterministik siap pakai (belum mengubah UI): `computeEffectiveUsageWithYield`, `computeInventoryVariance`, `computeFoodSafetyCutoff`, dan `calibrateConversionRate`.
6. **Optimasi Performa & Stabilitas API:**
   - What-If simulator berjalan instan (`< 1 ms`) di client-side (`fe/src/lib/whatIfEngine.ts`) dengan paritas 100% terhadap backend.
   - `resolveGeminiModel()` otomatis menormalisasi alias model lama (`gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`) ke `gemini-4-hydrogen` dan menjaga pesan *trace* tetap ramah pemilik toko.
   - Optimasi Supabase pool (`connection_limit=5`, `pool_timeout=20`, auto `pgbouncer=true` di port `6543`), cache terpusat `CachedStoreRepository` (TTL 60 detik + *in-flight deduplication*), agregasi SQL `getOrderAnalyticsSummary()` untuk Dashboard, eliminasi N+1 (`getApprovalsByRunIds`) & `latest_run_detail` untuk `/agent`, serta optimasi penulisan log tool pada `Full Audit`.

---

## 11. Addendum Sinkronisasi v2.2 (Pembaruan 28 Desember 2026 · Commit `b87b568`)

Ringkasan keputusan produk, arsitektur AI, dan pengerasan produksi yang telah diimplementasikan serta diverifikasi pada `main` (`b87b568`):

1. **Penajaman Target 1 Pelanggan Utama (*Sweet Spot* UMKM F&B):**
   - Menetapkan fokus segmen pada **UMKM F&B berkembang skala 1 sampai 5 cabang (50 sampai 300+ transaksi/hari)** yang sudah memakai POS digital & aplikasi pesan antar tetapi belum memiliki tim data atau ERP *enterprise* (menghindari jaringan ratusan cabang dan warung manual).
2. **Keputusan Skala Dataset (60 Hari Bawaan, Siap 365 Hari Riil):**
   - Dataset bawaan (*golden seed*) dipertahankan pada **60 hari (4.800 orders, ~9.360 `order_items`)** untuk menjaga stabilitas *query* Supabase/Vercel serta validitas 7 tes *Golden Benchmark*. Tidak diganti ke 1 tahun dummy agar evaluasi ML tidak sekadar menghafal generator sintetis.
   - Mesin Local ML & impor CSV POS tetap mendukung jendela historis dinamis **30 sampai 365 hari** bila pemilik mengunggah data transaksi riil yang lebih panjang.
3. **Upgrade Local ML ke Auto-Tuned Holt 80/20:**
   - Menghilangkan parameter statis $\alpha = 0{,}35, \beta = 0{,}15$. Untuk seri $\ge 10$ hari, `forecastIngredientDemand()` menjalankan *grid search* 20 pasangan $(\alpha, \beta)$ menggunakan pemisahan kronologis **80% latih / 20% uji** dan membandingkan akurasi **MAPE / RMSE** terhadap *Naive Weekday/Weekend Baseline*.
4. **Penguatan Orkestrator Agen AI & Reliabilitas Kuota:**
   - Menaikkan `timeoutMs` (`8s` -> `25s`), `maxTurns` (`6` -> `8`), menambahkan *short-circuit* pasca-`stage_store_actions` (menghemat 1 putaran LLM dan mencegah timeout akhir menimpa draf Gemini), serta *pre-fetch* `DATA AWAL TERVERIFIKASI` (`analyze_menu_roles`/`analyze_hourly_traffic` atau `scan_inventory_radar`).
   - Menambahkan **rotasi *multi-model fallback*** otomatis (`gemini-4-hydrogen` -> `gemini-3.6-flash` -> `gemini-3.5-flash-lite`, dapat diatur melalui `GEMINI_FALLBACK_MODELS`) dengan *pinning* per sesi dan ***cooldown* 5 menit** di memori saat model terkena `429`/`RESOURCE_EXHAUSTED`. Untuk Free Tier dan pengujian Preliminary direkomendasikan `GEMINI_MODEL=gemini-3.5-flash-lite` (500 RPD, latensi rendah).
   - Parser prompt (`extractSpikedTargets`) kini mendukung **kenaikan persen (`10%`)**, **multi-bahan** lintas prompt awal dan catatan `(Re-plan: ...)`, serta sinonim bahan (`chocolat` -> `cokelat`).
   - Akumulasi pengecualian re-plan lintas rantai `parentRunId` mencegah *ping-pong* (`M03 <-> M08`), ditambah `isPureScenarioUpdateReason()` agar penambahan kondisi harga baru (mis. *"coklat harga naik jadi 10%"*) tidak memblokir menu *upsell* yang masih valid.
5. **Keamanan Satuan, Evaluasi Dinamis, Hardening Produksi & Bahasa:**
   - Validasi dan input stok fisik kini aman untuk seluruh satuan (`ml`/`g` dibagi `1000`, `pcs`/`lbr` tetap utuh) dengan pembagi rentang hari aktual.
   - Evaluasi Hari+3 (`evaluationService.ts`) sepenuhnya dinamis mengikuti katalog dan data live toko aktif (tanpa *hardcode* menu kopi).
   - Produksi diperkeras dengan *rate limiter* (`15 req/menit` endpoint AI, `40 req/menit` auth & checkout publik), batas `express.json({ limit: '1mb' })`, dan kewajiban `AUTH_SECRET` pada `NODE_ENV=production`.
   - Seluruh output Critic Agent, tren pasar R&D, evaluasi Hari+3, dan label panel ML diseragamkan ke Bahasa Indonesia.
