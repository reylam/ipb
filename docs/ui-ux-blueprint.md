# Rancangan UI/UX Frontend (Desktop & Mobile)

## NALARIS · *Autonomous Merchandising, Inventory & Profit Strategist Agent*

**Peran Penyusun:** *Senior UI/UX Designer & Frontend Reviewer*  
**Tanggal Revisi:** 24 Desember 2026  
**Kompetisi:** Tech League 2026 (GDG on Campus IPB University) · *Software Development*  
**Batas Pengumpulan:** 6 Januari 2027, pukul 23.59 WIB (tanpa penambahan fitur besar)  
**Tumpukan Teknologi:** React 18, Vite 6, Tailwind CSS 3.4, TanStack *React Query* 5 (`fe/`)  
**Sinkronisasi Dokumen:** `docs/requirements.md` (`v2.1`), `docs/design.md` (`v2.1`), `docs/test-plan.md` (`v2.1`), basis kode `main` (`351f50f`)

> **Ringkasan Singkat Revisi:** Dokumen ini merapikan tampilan **NALARIS** agar nyaman dan mudah dipahami saat pertama kali dibuka oleh pemilik UMKM F&B maupun juri. Fokus utamanya adalah memangkas kepadatan di layar **Strategi AI (HITL)**, menyeragamkan seluruh label ke **Bahasa Indonesia**, memperbaiki ketepatan kode warna Tailwind, dan menyiapkan daftar periksa sebelum rekaman video satu *take* (90 detik sampai 3 menit). Tidak ada fitur besar baru yang ditambahkan menjelang batas waktu 6 Januari 2027.

---

## 1. Filosofi Desain & Identitas Visual

### Konsep Utama: Tenang, Terang, dan Mudah Dipindai
Pemilik kafe atau toko roti sering membuka aplikasi di sela jam sibuk. Karena itu, **NALARIS** memakai pendekatan visual ala aplikasi keuangan modern (*fintech*) yang bersih: latar belakang terang abu-biru lembut, kartu putih rapi, ruang kosong yang lega, dan **satu warna biru royal** untuk seluruh aksi utama. Tidak ada efek lampu neon, ikon *sparkle* berlebihan, atau tampilan gelap ala aplikasi kripto.

### Palet Warna & Token Tailwind CSS (Sudah Diselaraskan)

| Peran Warna | Kode Hex | Kelas Tailwind CSS | Penggunaan |
|---|---|---|---|
| **Biru Royal (Brand Primer)** | `#043FA5` | `bg-[#043FA5]` / `text-[#043FA5]` | Tombol utama (*Setujui & Terapkan*, *Investigasi Sekarang*, *Jalankan*), menu aktif, titik notifikasi |
| **Biru Royal (Hover)** | `#033285` | `hover:bg-[#033285]` | Warna tombol utama saat disentuh kursor |
| **Biru Lembut (Latar Aktif)** | `#EEF4FD` | `bg-[#EEF4FD] text-[#043FA5]` | Latar menu samping yang sedang dipilih dan sorotan ringan |
| **Kanvas Utama** | `#F4F7FC` / `#F8FAFC` | `bg-[#F4F7FC]` / `bg-[#F8FAFC]` | Latar halaman agar mata tidak cepat lelah |
| **Permukaan Kartu** | `#FFFFFF` | `bg-white border border-slate-200` | Kartu ringkasan, daftar stok, panel keputusan, kartu menu |
| **Teks Utama** | `#0F172A` | `text-slate-900` | Judul halaman, angka besar, label utama |
| **Teks Sekunder** | `#475569` | `text-slate-600` | Kalimat penjelasan, keterangan sumbu grafik, teks bantu |
| **Hijau (Aman / Laba Naik)** | `#059669` | `bg-emerald-600` / `text-emerald-600` | Pemeriksaan lolos, stok aman, estimasi tambahan laba positif |
| **Kuning (Waspada / Simulasi)** | `#D97706` | `bg-amber-600` / `text-amber-600` | Peringatan aktif, status menunggu persetujuan, penanda *Data Simulasi* |
| **Merah (Kritis / Tolak)** | `#DC2626` | `bg-red-600` / `text-red-600` | Bahan segera kedaluwarsa, tombol *Tolak*, risiko rugi |

*Catatan teknis: kode warna di atas sudah disamakan tepat dengan nilai standar Tailwind CSS (`#059669` = `emerald-600`, `#D97706` = `amber-600`, `#DC2626` = `red-600`). Pastikan seluruh tombol utama memakai `#043FA5`, bukan hitam (`#041319` / `#000`).*

### Tipografi, Angka & Jarak
* **Huruf Utama:** `Plus Jakarta Sans` (jelas dan ramah untuk Bahasa Indonesia), dengan `Inter` sebagai cadangan.
* **Angka Sejajar (`tabular-nums`):** Wajib dipakai pada seluruh angka uang, persentase, dan kuota (`Rp542.000`, `3,95%`, `Sisa 40/40`) agar rapi lurus saat dibandingkan atau berubah otomatis.
* **Skala Jarak (Kelipatan 8 px):** ruang dalam kartu `16 px` (`p-4`) di ponsel, `24 px` (`p-6`) di komputer; jarak antarkartu `16-20 px` (`gap-4 lg:gap-5`).
* **Garis Tepi & Bayangan:** gunakan garis tipis rapi (`rounded-xl border border-slate-200`) daripada bayangan tebal. Bayangan lembut (`shadow-sm`) hanya untuk elemen mengambang seperti bilah bawah di ponsel.

---

## 2. Arsitektur Informasi & Strategi *Responsive* (Desktop vs Mobile)

### Struktur Aplikasi Saat Ini (Multi-Toko)
* **Halaman Publik:** Beranda (`/`), Masuk (`/login`), dan Daftar (`/register`).
* **Portal Pemilik (`OwnerLayout`):** Halaman terproteksi dengan navigasi menu samping di komputer dan *drawer* (menu geser) di ponsel.
* **Halaman Pembeli (`Storefront`, `/toko/:slug`):** Katalog pemesanan per toko yang langsung menerapkan promo dan penawaran tambahan setelah disetujui pemilik.

### Penyederhanaan Navigasi Samping (6 Menu menjadi 4 Menu Alur Kerja)
Enam menu sejajar di tampilan lama membuat pengguna baru bingung harus mulai dari mana. Dengan merampingkannya menjadi 4 menu berurutan sesuai alur kerja, fungsi utama aplikasi langsung terlihat dalam 3 detik:

| Urutan | Nama Menu Baru | Menggabungkan Menu Lama | Peran Utama |
|---|---|---|---|
| **1** | **Ringkasan** (`/dashboard`) | `Dashboard` | Melihat risiko uang hari ini, memicu investigasi, dan membuka pintasan **Simulasi Harga (*What-If*)** |
| **2** | **Katalog & Stok** (`/catalog`) | `Catalog & Stock` + `R&D Lab` (sebagai sub-tab sekunder) | Mengelola bahan, *batch* kedaluwarsa, catatan bahan terbuang (*waste*), resep menu, dan ide menu baru |
| **3** | **Strategi AI** (`/agent`) | `AI Strategist` | Pusat persetujuan pemilik sebelum perubahan diterapkan ke halaman pembeli |
| **4** | **Operasional & Evaluasi** (`/operations`) | `Operations` + `Evaluations` (sebagai sub-tab) | Memantau promo aktif, menjalankan simulasi *What-If*, dan melihat evaluasi simulasi Hari+3 |
| **Tautan Bawah** | **Storefront** (`/toko/:slug`) | `Storefront` | Tautan cepat untuk membuka halaman pembeli di tab baru |

**Alur kerja dalam satu kalimat:** Deteksi (**Ringkasan**) -> Putuskan (**Strategi AI**) -> Terapkan (**Storefront**) -> Ukur (**Operasional & Evaluasi**).

**Tombol "Atur ulang data contoh" (P0 #5):** Ditempatkan di kanan atas halaman **Ringkasan** dan **Strategi AI** sebagai tombol *outline* kecil yang sopan. Tujuannya agar tim atau juri bisa mengembalikan kondisi data toko ke titik awal yang bersih sebelum mencoba skenario lain atau merekam video. *(Status kode: endpoint `POST /api/presets/:mode/load` dengan mode `baseline_reset` sudah tersedia di `be/src/app.ts` baris 1037, tetapi fungsi pemanggilnya belum ada di `fe/src/services/api.ts` sehingga perlu ditambahkan.)*

**Pintasan Simulasi *What-If* (P1 #8):** Karena menu samping dirampingkan, letakkan tombol pintasan **"Simulasi Harga (*What-If*)"** di bagian atas halaman **Ringkasan** (dan di samping baris *Tanya AI*) agar pemilik langsung bisa mencoba simulasi perubahan harga bahan, promo, dan komisi tanpa harus mencari di dalam submenu.

### Strategi Navigasi & *Breakpoint*

| Elemen | Ponsel (`360-767 px`) | Tablet (`768-1023 px`) | Komputer (`>= 1024 px`) |
|---|---|---|---|
| **Bilah Atas** | Tombol menu geser, nama toko, tautan cepat `Storefront` | Sama, dengan ruang tambahan untuk judul | Pindah ke menu samping kiri tetap (`w-56`), lebar konten `max-w-[1200px]` |
| **Navigasi Pemilik** | Menu geser (*drawer*) berisi 4 menu utama | Menu geser (*drawer*) atau tab mendatar | Menu samping kiri tetap + titik biru jika ada persetujuan menunggu |
| **Aksi Utama HITL** | Bilah keputusan menempel di bawah: **Setujui**, **Ubah Kuota**, **Tolak** | Panel kanan atau bilah bawah | Panel keputusan tetap (*sticky*) di kolom kanan |
| **Aksi Utama Pembeli** | Bilah keranjang menempel di bawah + *Bottom Sheet* | Panel geser samping `380 px` | Panel keranjang tetap di kanan (`w-80 lg:w-96`) |
| **Ukuran Area Sentuh** | Minimal `44 x 44 px` | Minimal `44 x 44 px` | Minimal `36-40 px` |

---

## 3. Audit Tampilan Saat Ini, Rencana Perombakan & Pemetaan Bahasa

### 5 Masalah Utama pada Pemakaian Pertama Kali

| No | Masalah Saat Ini | Solusi Perombakan | Dampak ke Pengguna |
|---|---|---|---|
| **1** | Terlalu banyak menu sejajar (6 menu) sehingga alur utama tidak langsung terlihat | Rampingkan menjadi 4 menu sesuai urutan kerja; masukkan *R&D Lab* sebagai sub-tab di **Katalog & Stok** | Pengguna baru langsung paham mulai dari **Ringkasan** |
| **2** | Istilah teknis pengembang tampil ke pemilik (contoh: KPI ke-4 `Agent Tool Tokens` di `OverviewPage.tsx`, `DOI exceeds DTE`, `Anchor M01 -> Upsell M04`) | Ganti KPI ke-4 dengan metrik bisnis (**Nilai Stok Berisiko *Waste*** atau **Rata-Rata Margin / Porsi**); terjemahkan istilah stok menjadi *"Stok cukup 19 hari, basi dalam 4 hari"* | Pemilik kafe langsung mengerti risiko uang tanpa belajar istilah teknis |
| **3** | Layar **Strategi AI** terlalu padat karena seluruh detail terbuka sekaligus | Pisahkan menjadi **lapisan utama** (5 komponen inti keputusan) dan **lapisan detail** (panel lipat tertutup *default*) | Layar terasa jauh lebih tenang dan keputusan bisa diambil dalam waktu kurang dari 1 menit |
| **4** | Bahasa tercampur antara label Inggris di `formatters.ts` dan isi analisis berbahasa Indonesia | Terapkan Bahasa Indonesia penuh untuk seluruh label antarmuka; istilah asing yang dipertahankan ditulis *miring* | Pengalaman baca terasa utuh dan profesional |
| **5** | Tidak ada satu fokus utama di halaman **Ringkasan** | Tampilkan 1 kartu prioritas paling atas (**Perlu Keputusan Hari Ini**), ringkas bar *Tanya AI*, batasi Radar Stok *default* 3 sampai 5 bahan paling kritis + tautan `Lihat semua` | Mata langsung tertuju ke masalah yang paling mendesak |

### Tabel Pemetaan Kode Status ke Label Manusia (P0 #4)
Seluruh kode mentah dari `fe/src/lib/formatters.ts` wajib diterjemahkan ke Bahasa Indonesia yang ramah dan konsisten sebelum tampil di layar:

| Kelompok | Kode di Sistem | Label Lama (Inggris) | Label Baru (Bahasa Indonesia) |
|---|---|---|---|
| **Status Persetujuan** | `PENDING_APPROVAL` | `Pending Approval` | Menunggu persetujuan |
| **Status Persetujuan** | `APPROVED` | `Approved & Live` | Disetujui & aktif |
| **Status Persetujuan** | `MODIFIED_APPROVED` (`modified_approved`) | `Modified & Live` | Disetujui dengan perubahan |
| **Status Persetujuan** | `REJECTED` | `Rejected` | Ditolak |
| **Status Proses Agen** | `RUNNING` | `Running` | Sedang berjalan |
| **Status Proses Agen** | `COMPLETED_APPROVED` | `Active on Storefront` | Selesai & aktif di toko |
| **Status Proses Agen** | `COMPLETED_REJECTED` | `Rejected` | Selesai (ditolak) |
| **Status Proses Agen** | `COMPLETED_READONLY` | `Read-only Analysis` | Selesai (analisis saja) |
| **Status Proses Agen** | `FAILED` | `Failed` | Gagal diproses |
| **Status Aturan Promo** | `ACTIVE` | `Active` | Aktif |
| **Status Aturan Promo** | `PAUSED` | `Paused` | Dijeda |
| **Status Aturan Promo** | `EXHAUSTED` | `Quota Reached` | Kuota habis |
| **Status Aturan Promo** | `DRAFT_STAGED` | `Staged Draft` | Draf siap tinjau |
| **Status Stok Bahan** | `KRITIS` | `Critical` | Kritis (segera habis/basi) |
| **Status Stok Bahan** | `EXPIRED_BLOCKED` | `Expired (Blocked)` | Kedaluwarsa (diblokir) |
| **Status Stok Bahan** | `AMAN` | `Healthy` | Aman |
| **Status Evaluasi** | `ON_TRACK` | `On Track` | Sesuai target |
| **Status Evaluasi** | `ABOVE_TARGET` | `Above Target` | Di atas target |
| **Status Evaluasi** | `WATCH` | `Watch` | Perlu dipantau |
| **Kanal Penjualan** | `DIRECT_WEB` | `Direct / Web` | Langsung / Web |
| **Kanal Penjualan** | `GOFOOD` / `GRABFOOD` / `SHOPEEFOOD` | `GoFood` / `GrabFood` / `ShopeeFood` | *GoFood* / *GrabFood* / *ShopeeFood* (tetap nama merek) |
| **Arah Tren** | `NAIK` / `STABIL` / `TURUN` | `Rising` / `Stable` / `Falling` | Naik / Stabil / Turun |
| **Tingkat Peringatan** | `NORMAL` / `WATCH` / `ANOMALY` | `Normal` / `Watch` / `Attention` | Normal / Waspada / Perlu perhatian |
| **Alasan Penolakan** | `SAME_CATEGORY_MAIN_DRINK` | *Same main category...* | Kategori minuman utama sama (risiko kanibalisasi) |
| **Alasan Penolakan** | `HIGH_BASELINE_ATTACH_RATE` | *Already frequently co-purchased...* | Sudah sering dibeli bersamaan (> 25%) |
| **Alasan Penolakan** | `USES_SPIKED_INGREDIENT` | *Uses an ingredient experiencing...* | Memakai bahan yang sedang naik harga |
| **Alasan Penolakan** | `BELOW_NORMAL_FLOOR` | *Promo price below full recipe HPP* | Harga promo di bawah HPP penuh |
| **Alasan Penolakan** | `BELOW_EMERGENCY_FLOOR` | *Promo price below incremental...* | Harga promo di bawah biaya bahan tambahan |
| **Alasan Penolakan** | `EXCLUDED_BY_OWNER` | *Excluded by store owner* | Dikecualikan oleh pemilik toko |
| **Alasan Penolakan** | `EXPIRED_BLOCKED` | *Batch past food-safety...* | *Batch* melewati batas aman konsumsi |
| **Kategori Menu** | `MAIN_DRINK` / `FOOD_SNACK` / `DESSERT` / `ADD_ON` | *Main Drinks / Snacks...* | Minuman utama / Camilan / Pencuci mulut / Tambahan |
| **Kuadran Menu** | `STAR` / `PLOWHORSE` / `PUZZLE` / `DOG` | *Stars / Plowhorses...* | *Stars* (laku, untung besar) / *Plowhorses* (laku, untung tipis) / *Puzzles* (jarang laku, untung besar) / *Dogs* (jarang laku, untung tipis) |

---

## 4. Blueprint Detail 6 Layar NALARIS v2.1, *Wireframe* Teks & Visualisasi Mockup

### Layar 1: **Ringkasan** (`OverviewPage.tsx`)
**Tujuan:** Dalam 5 detik, pemilik tahu risiko terbesar hari ini, bisa langsung meminta investigasi, membuka pintasan simulasi harga, atau mengatur ulang data contoh.

* **Komponen Utama (Urutan Atas ke Bawah):**
  1. **Bilah Judul + Pintasan:** Judul `Ringkasan`, tombol pintasan **`Simulasi Harga (What-If)`** (P1 #8), dan tombol kecil **`Atur ulang data contoh`** (P0 #5).
  2. **4 Kartu KPI Bisnis:** Menu Aktif, Bahan Kritis (segera kedaluwarsa), Peringatan Aktif, dan **Nilai Stok Berisiko *Waste*** (menggantikan `Agent Tool Tokens`).
  3. **1 Kartu Fokus Utama (*Perlu Keputusan Hari Ini*):** Menyorot satu masalah paling mendesak dalam nominal Rupiah dan tombol biru primer **`Investigasi Sekarang`**.
  4. **Bar *Tanya AI* (1 Baris Ringkas):** Input pertanyaan cepat (contoh: *"Harga susu naik 20%, cari bundling aman"*) + tombol `Jalankan`.
  5. **Grid 2 Kolom:**
     * **Kiri (Radar Stok):** Default 3 sampai 5 bahan paling kritis dengan kalimat sederhana (*"Stok cukup 19 hari, basi dalam 4 hari"*) + tautan `Lihat semua`.
     * **Kanan (Matriks 4 Kuadran Menu):** Grafik sebar di komputer; otomatis berubah menjadi **4 tab kartu saring** (*Stars*, *Plowhorses*, *Puzzles*, *Dogs*) di layar ponsel.

### Layar 2: **Katalog & Stok** (`CatalogPage.tsx`)
**Tujuan:** Satu tempat untuk mengelola bahan baku, *batch* kedaluwarsa, catatan *waste*, resep menu, dan ide menu baru.

* **Tab *Sticky* di Atas:** `Bahan Baku & Batch`, `Menu & Resep`, `R&D Menu` (dipindah dari menu samping utama), dan `Profil Toko`.
* **Fitur Kunci:** Impor Excel/spreadsheet (`ingredientSheet.ts`), edit harga beli langsung (*inline*), penanda otomatis `Kedaluwarsa (diblokir)` agar tidak dipakai dalam promo, serta **Kartu Analisis Penyebab *Waste*** dengan 5 kategori penyebab (`ORDER_BERLEBIH`, `TRAFIK_RENDAH`, `PENYIMPANAN`, `KUALITAS_PEMASOK`, `PRODUKSI_BERLEBIH`). *(Catatan: nama kode kategori di kode saat ini masih berbahasa Inggris `OVER_ORDERING`, `LOW_TRAFFIC`, `STORAGE_ISSUE`, `SUPPLIER_DEFECT`, `OVER_PREP`; terjemahkan label tampilannya di UI tanpa mengubah nilai enum backend.)*

---

### Layar 3: **Strategi AI & Gerbang HITL** (`AgentHitlPage.tsx`)
**Tujuan:** Membantu pemilik mengambil keputusan yang aman dan percaya diri dalam kurang dari 1 menit dengan **2 lapisan tampilan** (lapisan utama ringkas + lapisan detail tertutup *default*).

#### Aturan Lapisan Utama (P0 #1: Hanya 5 Komponen)
1. **Estimasi Dampak Laba:** Judul promo singkat, nilai tambahan laba utama (contoh: `+Rp39.000`), dan penanda jelas **`Data Simulasi`**.
2. **Ringkasan Pemeriksaan Keamanan:** Satu kartu ringkas berisi status `6 / 6 Lolos` (Keamanan Pangan, Anti-Kanibalisasi, Batas Margin, Stok Bahan Bersama, Kuota & Jam, Umur Simpan PO).
3. **Stok Bahan Bersama:** 3 kotak berdampingan (*Stok Layak Pakai*, *Terkunci Menu Utama*, *Surplus Aman Promo*). *Catatan kode: komponen ini tampil saat kasus stok berlebih (`MODE_2_OVERSTOCK`) aktif.*
4. **Cek Stok Fisik & Kuota:** Tombol `-` dan `+` berukuran besar untuk memverifikasi stok asli di kulkas dan menyesuaikan kuota promo harian. Jika stok fisik diisi `0` atau tidak mencukupi kebutuhan menu utama, tombol **Setujui & Terapkan** otomatis dikunci.
5. **Tombol Keputusan:** **Setujui & Terapkan** (`#043FA5`), **Ubah Kuota & Setujui** (outline `#043FA5`), dan **Tolak & Susun Ulang** (outline `#DC2626`).

#### Aturan Lapisan Detail (P0 #1, P0 #2 & P0 #3: Tertutup *Default*, Buka 1 Klik)
Semua elemen di bawah ini **dilipat secara *default*** dan bisa dibuka satu klik:
1. **Jejak Analisis Agen (P0 #2):** Menampilkan **urutan langkah**, nama ***tool* yang dipanggil**, **ringkasan hasil** (bahasa manusia + fakta angka), dan **status** langkah.
   * **Penanganan Jalur Cadangan (P0 #3, Opsi B):** Tidak ada banner teknis dan tidak ada kata *"fallback"*, *"mode aman"*, atau *"engine backend"*. Jika jalur cadangan aktif di belakang layar, cukup tampilkan **satu baris netral** di bagian atas atau bawah daftar jejak analisis: *"Ringkasan disusun langsung dari perhitungan data toko."*
2. **Keamanan Margin Lintas Kanal:** Tabel 4 kanal (*Langsung/Web*, *ShopeeFood*, *GoFood*, *GrabFood*) lengkap label **`Asumsi`** pada persentase komisi.
3. **Tabel Proyeksi 3 Skenario:** Rincian perbandingan sebelum vs sesudah untuk asumsi konversi `10%`, `20%`, dan `40%` (berlabel `Data Simulasi`).
4. **Draf Pesanan Pembelian (PO):** Usulan restok bahan yang mulai menipis.
5. **Pengaturan Notifikasi *Webhook* (Opsional):** Alamat tautan untuk mengirim ringkasan ke Discord, Slack, atau sistem lain.

#### *Wireframe* Teks Layar HITL (Desktop)

```text
+---------------------------------------------------------------------------------------------------+
| [nalaris]       | Strategi AI  [Menunggu Persetujuan]                 [Atur ulang data contoh]    |
|                 |---------------------------------------------------------------------------------|
| > Ringkasan     |  KOLOM KIRI (Lapisan Utama ~60%)           |  KOLOM KANAN (Keputusan ~40%)      |
| > Katalog & Stok|                                            |                                    |
| [*Strategi AI*] |  +--------------------------------------+  |  +------------------------------+  |
| > Operasional   |  | PENYELAMATAN STOK BERLEBIH           |  |  | Cek Stok Fisik & Kuota       |  |
|   & Evaluasi    |  | Tambah Rp9.000 dapat Choux Cream     |  |  |                              |  |
|                 |  | +----------------------------------+ |  |  | Stok fisik Krim Kental (L)   |  |
|-----------------|  | | +Rp39.000       [Data Simulasi]  | |  |  |  [ - ]     4,5      [ + ]    |  |
| > Storefront -> |  | | Estimasi tambahan laba (40%)     | |  |  |                              |  |
|                 |  | +----------------------------------+ |  |  | Kuota promo harian (porsi)   |  |
|                 |  +--------------------------------------+  |  |  [ - ]      42      [ + ]    |  |
|                 |                                            |  |                              |  |
|                 |  +--------------------------------------+  |  | (Info: stok 0 mengunci       |  |
|                 |  | Ringkasan Keamanan       [6/6 Lolos] |  |  |  tombol Setujui)             |  |
|                 |  | [v Pangan] [v Anti-Kanib.] [v Margin]|  |  |                              |  |
|                 |  | [v Stok Bersama] [v Kuota] [v PO]    |  |  | [   Setujui & Terapkan     ] |  |
|                 |  +--------------------------------------+  |  | [  Ubah Kuota & Setujui    ] |  |
|                 |                                            |  | [   Tolak & Susun Ulang    ] |  |
|                 |  +--------------------------------------+  |  +------------------------------+  |
|                 |  | Stok Bahan Bersama (Krim Kental)     |  |                                    |
|                 |  | Layak Pakai | Terkunci | Surplus Aman|  |                                    |
|                 |  |    4,5 L    |   0,5 L  |    4,0 L    |  |                                    |
|                 |  +--------------------------------------+  |                                    |
|                 |                                            |                                    |
|                 |  DETAIL PENDUKUNG (Tertutup default)       |                                    |
|                 |  [>] Jejak Analisis Agen (8 langkah)       |                                    |
|                 |      (Urutan, tool, hasil, status +        |                                    |
|                 |       1 baris netral bila cadangan aktif)  |                                    |
|                 |  [>] Keamanan Margin Kanal (4 · Asumsi)    |                                    |
|                 |  [>] Tabel Proyeksi 3 Skenario (Simulasi)  |                                    |
|                 |  [>] Draf Pesanan Pembelian (PO)           |                                    |
|                 |  [>] Pengaturan Webhook (Opsional)         |                                    |
+---------------------------------------------------------------------------------------------------+
```

#### *Wireframe* Teks Layar HITL (Ponsel `360-430 px`)

```text
+-----------------------------------+
| [=] Strategi AI  [Menunggu...]    |
+-----------------------------------+
| +-------------------------------+ |
| | PENYELAMATAN STOK BERLEBIH    | |
| | Tambah Rp9.000 dpt Choux Cream| |
| | +Rp39.000    [Data Simulasi]  | |
| | [v 6/6 Pemeriksaan Lolos]     | |
| +-------------------------------+ |
|                                   |
| +-------------------------------+ |
| | [>] Jejak Analisis (8)        | |
| | [>] Margin Kanal (4 · Asumsi) | |
| | [>] Stok Bahan Bersama        | |
| | [>] Skenario, Draf PO, Webhook| |
| +-------------------------------+ |
|                                   |
| +-------------------------------+ |
| | Cek Stok Fisik Krim (L)       | |
| |  [ - ]     4,5      [ + ]     | |
| | Kuota promo harian (porsi)    | |
| |  [ - ]      42      [ + ]     | |
| +-------------------------------+ |
+-----------------------------------+
| [ Setujui ] [Ubah Kuota] [Tolak]  |  <-- menempel di bawah (min. 44 px)
+-----------------------------------+
```

#### Visualisasi Mockup Desain Baru (Gaya PATRA)

![Mockup Layar Strategi AI dan Gerbang HITL Desktop](mockups/hitl-desktop-v2.png)

*Gambar 1. Usulan tampilan **Strategi AI (HITL)** di desktop: lapisan utama hanya memuat 5 komponen keputusan inti, sementara 5 panel detail pendukung dilipat rapi dan bisa dibuka satu klik.*

![Mockup Layar Ringkasan Desktop dan Strategi AI Mobile](mockups/dashboard-mobile-hitl-v2.png)

*Gambar 2. Kiri: **Ringkasan** desktop dengan 4 menu samping, KPI bisnis (tanpa angka token), kartu prioritas utama, pintasan **Simulasi Harga (*What-If*)**, dan tombol **Atur ulang data contoh**. Kanan: **Strategi AI** di ponsel lengkap bilah keputusan 3 tombol menempel di bawah.*

---

### Layar 4: **Operasional & Evaluasi** (`OperationsPage.tsx` & `EvaluationsPage.tsx`)
**Tujuan:** Memantau promo yang sedang aktif, menguji skenario harga sebelum diterapkan, dan meninjau hasil evaluasi simulasi.

* **Sub-tab 1 · Promo Aktif:** Daftar promo dan penawaran tambahan yang sedang berjalan, dilengkapi tombol `Jeda` / `Aktifkan` serta sisa kuota.
* **Sub-tab 2 · Simulator *What-If* Multikanal:**
  * Pengatur kenaikan harga bahan, perubahan harga jual, nilai voucer, dan pilihan kanal penjualan.
  * **Komisi Kanal Berlabel Asumsi (P1 #6):** Nilai komisi bawaan (`Langsung / Web 0%`, `ShopeeFood 15%`, `GoFood 20%`, `GrabFood 20%`) wajib diberi label **`Asumsi (dapat diubah)`** beserta kotak isian persen komisi agar pemilik bisa menyesuaikan dengan kontrak masing-masing. *(Status kode: saat ini nilai komisi di `fe/src/pages/OperationsPage.tsx` baris 43-48 masih tetap/hardcoded, sehingga input ubah komisi oleh pengguna perlu ditambahkan pada tahap P1.)*
  * **Kejujuran Pengukuran Performa (P1 #9):** Klaim waktu respon `"< 1 ms"` dan `"paritas 100%"` antara perhitungan lokal (`fe/src/lib/whatIfEngine.ts`) dan *backend* **dihapus sampai ada bukti uji terukur**. Saat ini statusnya ditulis **belum diuji** (tambahkan pengujian dan catat angka hasil ukur sebelum final).
  * **Label Data Simulasi (P1 #6):** Pertahankan penanda **`Data Simulasi`** di dekat grafik proyeksi.
* **Sub-tab 3 · Evaluasi Pasca-Promo (Simulasi Hari+3):**
  * **Banner Wajib Terlihat:** `DATA SIMULASI HARI+3: Angka di bawah adalah simulasi ilustratif, bukan transaksi riil 3 hari.`
  * 4 kartu perbandingan (`Konversi Penawaran`, `Bahan Terselamatkan`, `Margin Gabungan`, `Status Anti-Kanibalisasi`).
  * **Dampak Keberlanjutan (untuk narasi proposal):** Penurunan *waste* pangan mendukung **SDG 12 (Target 12.3)** dan perlindungan margin UMKM mendukung **SDG 8 (Target 8.2 & 8.3)**.
* **Sub-tab 4 · Statistik Lanjutan (*Progressive Disclosure*):** Metrik statistik *Holt-Winters*, *Z-Score & MAD*, dan *Apriori Lift* disimpan terpisah di balik panel lipat agar tidak membingungkan pemilik toko.

---

### Layar 5: **Storefront Pembeli** (`/toko/:slug`)
**Tujuan:** Membuktikan bahwa promo yang disetujui pemilik langsung aktif secara nyata di halaman pembeli dengan hitung mundur kuota otomatis.

* **Pengatur Jam Operasional:** Gunakan bingkai garis putus-putus lembut (`border-dashed border-amber-300 bg-amber-50/70`) untuk membedakan pengatur jam (`09.00 Jam Ramai` vs `15.00 Jam Sepi 14.00-17.00`) dari katalog toko asli, tanpa memakai label *"Demo"*.
* **Komputer (`8 / 4`):** Kiri grid 3 kolom katalog menu; kanan panel keranjang dengan kartu **Rekomendasi Hemat** dan hitung mundur kuota (`Sisa 40 / 40`). Saat kuota mencapai `0`, tawaran otomatis menghilang.
* **Ponsel (`< 768 px`):** Kartu menu mendatar dengan foto kotak `72 x 72 px` di kiri, bilah keranjang menempel di bawah, dan *Bottom Sheet* untuk keranjang serta penawaran tambahan.

---

## 5. 10 Tips Praktis Agar Tampilan Terasa Natural

1. **Tetap Setia pada Gaya PATRA:** Gunakan biru royal `#043FA5` di atas kanvas terang `#F4F7FC` dan kartu putih `#FFFFFF`. Hindari ungu neon atau efek kaca berlebihan.
2. **Gunakan Bahasa Sehari-Hari:** Ubah istilah teknis menjadi kalimat yang langsung dipahami pemilik kafe, dan terjemahkan seluruh kode status menggunakan tabel pemetaan pada Bagian 3.
3. **Buka Detail Seperlunya (*Progressive Disclosure*):** Di komputer maupun ponsel, tampilkan ringkasan keputusan dan angka dampak dulu; detail teknis dibuka satu klik.
4. **Area Sentuh Nyaman di Ponsel:** Pastikan tombol `-`, `+`, `Setujui`, `Ubah Kuota`, dan `Tolak` minimal `44 x 44 px`.
5. **Hierarki Angka 3 Tingkat:** Angka utama besar (`text-2xl font-bold tabular-nums`), angka pendukung sedang (`text-sm font-semibold`), dan keterangan kecil (`text-xs text-slate-500`).
6. **Jaga Ketenangan Saat Jalur Cadangan Aktif:** Jangan tampilkan banner peringatan teknis atau istilah mesin internal. Jika jalur cadangan aktif, cukup satu baris netral di dalam jejak analisis: *"Ringkasan disusun langsung dari perhitungan data toko."*
7. **Siapkan untuk Rekaman 720p/1080p:** Hindari teks lebih kecil dari `12 px` pada tabel penting dan jaga kontras warna agar tetap tajam saat ditonton juri di layar kecil.
8. **Ubah Grafik Sebar di Ponsel:** Ganti grafik kuadran menjadi 4 tab kartu saring di layar `360 px` agar tidak perlu mencubit layar (*pinch-zoom*).
9. **Animasi Seperlunya (`150-250 ms`):** Gunakan hanya untuk memberi umpan balik nyata seperti membuka panel lipat atau saat sisa kuota turun `40 -> 39`.
10. **Satu Keluarga Ikon (`lucide-react`):** Pertahankan ketebalan garis seragam di seluruh halaman.

---

## 6. Tabel Perubahan, Panduan *Handoff* & *Checklist* Pra-Rekam Video

### Tabel Perubahan Lengkap (Sebelum vs Sesudah)

| Prioritas | Sebelum | Sesudah | Alasan | File Terdampak & Status Kode |
|---|---|---|---|---|
| **P0** | 6 menu sejajar di sidebar (`Dashboard`, `Catalog & Stock`, `R&D Lab`, `AI Strategist`, `Operations`, `Evaluations`) | 4 menu berurutan sesuai alur kerja (`Ringkasan`, `Katalog & Stok`, `Strategi AI`, `Operasional & Evaluasi`) + `Storefront` | Menghilangkan kebingungan saat pertama kali dibuka | `fe/src/components/layout/OwnerLayout.tsx` (belum diubah) |
| **P0** | Layar HITL menampilkan semua panel terbuka sekaligus (judul, kanal, PO, 6 *guardrail*, 8 langkah jejak, grafik, tabel, stok bersama, kuota, *webhook*, 3 tombol) | Lapisan utama hanya 5 komponen (dampak laba, ringkasan keamanan, stok bersama, cek stok & kuota, tombol keputusan). Lipat margin kanal, tabel skenario, draf PO, dan *webhook* | Menurunkan kepadatan visual dan mempercepat keputusan pemilik | `fe/src/pages/AgentHitlPage.tsx` (sebagian sudah ada *accordion* mobile; perlu diterapkan *default* tertutup di desktop juga) |
| **P0** | Jejak agen terbuka penuh di desktop tanpa ringkasan 1 baris | Panel lipat 1 klik yang menampilkan urutan langkah, *tool* yang dipanggil, ringkasan hasil, dan status | Memudahkan juri mengecek bukti *tool calling* tanpa memenuhi layar | `fe/src/pages/AgentHitlPage.tsx` (`TraceAccordionList`, **perlu dicek** struktur field *tool* & status) |
| **P0** | Status/penanganan jalur cadangan tidak distandardisasi | Jika jalur cadangan aktif, tampilkan **1 baris netral** di dalam jejak analisis tanpa banner teknis: *"Ringkasan disusun langsung dari perhitungan data toko."* | Menjaga ketenangan pemilik sekaligus mematuhi aturan proyek | `fe/src/pages/AgentHitlPage.tsx` & payload API agen (**perlu dicek** field penanda di respons `GET /api/agent/runs/:id`) |
| **P0** | Label UI & status masih berbahasa Inggris (`Pending Approval`, `Modified & Live`, `Critical`, dll.) | Seluruh label berbahasa Indonesia sesuai Tabel Pemetaan Bagian 3 (contoh: `modified_approved` -> `"Disetujui dengan perubahan"`); istilah asing ditulis *miring* | Menghilangkan tampilan bahasa campur aduk | `fe/src/lib/formatters.ts` dan seluruh `fe/src/pages/*.tsx` (belum diterjemahkan) |
| **P0** | Belum ada tombol reset di antarmuka pemilik | Tombol **"Atur ulang data contoh"** di **Ringkasan** dan **Strategi AI** | Memudahkan pengulangan uji & persiapan rekaman video bersih | `be/src/app.ts` baris 1037 (endpoint **sudah ada**); `fe/src/services/api.ts` (*wrapper* **belum ada**); `OverviewPage.tsx` & `AgentHitlPage.tsx` (**perlu ditambahkan**) |
| **P1** | KPI ke-4 **Ringkasan** menampilkan `Agent Tool Tokens (713 / Cap 2,500 tok)` dan istilah `DOI exceeds DTE` | KPI ke-4 diganti **Nilai Stok Berisiko *Waste***; `DOI/DTE` diubah ke kalimat awam (*"Stok cukup X hari, basi dalam Y hari"*) | Pemilik fokus pada uang dan risiko, bukan metrik pengembang | `fe/src/pages/OverviewPage.tsx` baris 266 (KPI token masih tampil) |
| **P1** | Komisi kanal (`0%/15%/20%/20%`) tidak berlabel asumsi dan tidak bisa diubah | Tambah label **`Asumsi`** + input ubah persentase komisi per kanal; pertahankan label **`Data Simulasi`** | Transparansi perhitungan untuk tiap kontrak kafe/restoran | `fe/src/pages/OperationsPage.tsx` baris 43-48 (masih nilai tetap, input **belum ada**); `fe/src/lib/whatIfEngine.ts` (**perlu dicek** dukungan parameter komisi kustom) |
| **P1** | Ketidakcocokan warna di dokumen lama (`#059669` ditulis `emerald-700`, dst.) | Disamakan tepat: `#059669` = `emerald-600`, `#D97706` = `amber-600`, `#DC2626` = `red-600` | Konsistensi spesifikasi desain ke kode Tailwind | Dokumen ini & audit kelas Tailwind di `fe/src/` (**perlu dicek**) |
| **P1** | Tidak ada pintasan langsung dari **Ringkasan** ke simulator *What-If* | Tombol **`Simulasi Harga (What-If)`** di bilah atas **Ringkasan** | Menjaga akses cepat fitur simulasi setelah menu dirampingkan | `fe/src/pages/OverviewPage.tsx` & tab awal `fe/src/pages/OperationsPage.tsx` (**perlu dicek** dukungan *query param* `?tab=whatif`) |
| **P1** | Klaim `"< 1 ms"` dan `"paritas 100%"` ditulis tanpa bukti uji | Dihapus dan ditandai jujur **"belum diuji"** sampai ada hasil benchmark otomatis | Menjaga kredibilitas saat tanya jawab juri Final | Dokumen ini & penambahan tes paritas/benchmark di `fe/` atau `be/` |
| **P2** | Bilah keputusan bawah di ponsel (`AgentHitlPage.tsx` baris 1095-1121) baru punya `Reject` dan `Approve & Publish` | Lengkapi menjadi 3 tombol sentuh `>= 44 px`: **Setujui**, **Ubah Kuota**, **Tolak**; tambah *padding* bawah agar konten tidak tertutup bilah | Kemudahan penggunaan satu tangan di ponsel | `fe/src/pages/AgentHitlPage.tsx` (belum punya tombol Ubah Kuota di bilah bawah) |
| **P2** | Grafik sebar kuadran di ponsel berpotensi sempit | Pastikan 4 tab kartu saring berfungsi mulus di lebar `360 px` tanpa geser ke samping | Pengalaman ponsel lebih rapi | `fe/src/pages/OverviewPage.tsx` (**perlu dicek** perilaku aktual di layar `360 px`) |

### *Checklist* Uji Sebelum Rekam Video (90 Detik sampai 3 Menit, Satu *Take*)
Lakukan seluruh pengecekan ini minimal 1 kali sebelum menekan tombol rekam:

- [ ] **1. Reset Data Awal:** Klik tombol **Atur ulang data contoh**, muat ulang halaman, dan pastikan stok bahan kritis, daftar menu, serta status awal kembali bersih.
- [ ] **2. Resolusi & Keterbacaan:** Atur layar `1280x720` (atau `1920x1080` dengan *zoom* browser `110%`), pastikan tidak ada teks penting terpotong atau lebih kecil dari `12 px`.
- [ ] **3. Konsistensi Bahasa & Aturan Tampilan:** Cek tidak ada teks Inggris tersisa di label utama (termasuk `modified_approved` yang harus tampil `"Disetujui dengan perubahan"`), tidak ada label `"Demo"`, tidak ada banner teknis jalur cadangan, dan seluruh tombol utama berwarna biru royal `#043FA5`.
- [ ] **4. Alur **Ringkasan** (0.00-0.25):** Tampilkan 4 KPI bisnis (bukan token), kartu **Perlu Keputusan Hari Ini**, pintasan **Simulasi Harga (*What-If*)**, lalu klik **Investigasi Sekarang**.
- [ ] **5. Alur **Strategi AI / HITL** (0.25-1.15):**
  - [ ] Lapisan utama rapi (estimasi laba + `Data Simulasi`, ringkasan `6/6 Lolos`, stok bahan bersama, cek stok fisik & kuota, 3 tombol).
  - [ ] Klik 1 kali **Jejak Analisis Agen** untuk menunjukkan urutan langkah, *tool*, ringkasan hasil, dan status (lalu tutup lagi bila perlu).
  - [ ] Tunjukkan sekilas 1 panel lipat **Keamanan Margin Kanal** (label `Asumsi`) lalu coba ubah kuota atau stok fisik.
  - [ ] Klik **Setujui & Terapkan** dan pastikan status berubah ke `"Disetujui & aktif"` (atau `"Disetujui dengan perubahan"` jika kuota diubah).
- [ ] **6. Alur **Storefront** (1.15-2.00):** Buka tab `/toko/:slug`, pilih jam sepi (`15.00`), tambahkan menu utama, pastikan penawaran tambahan muncul, selesaikan pesanan, dan buktikan **sisa kuota langsung berkurang 1** (contoh `42 -> 41`).
- [ ] **7. Alur **Operasional & Evaluasi** (2.00-2.30):** Buka simulator *What-If* (pastikan label `Data Simulasi` & `Asumsi` terlihat) dan buka sub-tab Evaluasi Hari+3 (pastikan *banner* data simulasi terlihat jelas).
- [ ] **8. Uji Kesiapan Error (Sebelum Rekam):** Pastikan tidak ada pesan error merah di konsol browser (*DevTools Console*), koneksi database stabil, dan bila respon AI melambat, alur tetap berjalan tenang dengan satu baris netral di jejak analisis.
- [ ] **9. Durasi Latihan:** Latih sekali dengan *stopwatch* agar durasi pas di rentang **1 menit 45 detik sampai 2 menit 30 detik** (aman di dalam batas 90 detik sampai 3 menit tanpa potongan layar).
