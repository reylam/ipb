# Rancangan UI/UX Frontend (Desktop & Mobile)

## NALARIS · *Autonomous Merchandising, Inventory & Profit Strategist Agent*

**Disusun oleh:** Senior UI/UX Designer Guide  
**Tanggal:** 24 Desember 2026  
**Kompetisi:** Tech League 2026 (GDG on Campus IPB University) · *Software Development*  
**Sinkronisasi Dokumen:** `docs/requirements.md` (`v2.1`), `docs/design.md` (`v2.1`), `docs/test-plan.md` (`v2.1`), basis kode `main` (`351f50f`)  
**Target Pembaca:** Tim Frontend (`fe/` · React 18 + Vite 6 + Tailwind CSS 3.4 + TanStack React Query 5), Designer (Poster 4:5 & Video *1-Take*), dan tim penyusun Proposal Teknis.

---

## 1. Filosofi Desain & Identitas Visual

### Konsep Utama: *PATRA-Inspired Crisp Fintech SaaS*
Tampilan aplikasi bisnis F&B harus menenangkan, profesional, dan cepat dipindai oleh pemilik kafe maupun juri kompetisi di sela jam sibuk. Karena itu, NALARIS meninggalkan gaya *dark mode* neon ungu-biru dan juga memperbarui konsep kopi-hijau versi awal menjadi sistem desain **bersih, terang, dan presisi bergaya PATRA**.

* **Terang & lega** di atas kanvas abu-biru lembut (`#F4F7FC` / `#F8FAFC`) dengan kartu putih bersih (`#FFFFFF`) sehingga nyaman dilihat lama di layar laptop maupun saat direkam 1080p.
* **Konsisten & terpercaya** seperti aplikasi finansial modern: seluruh tombol primer, tab aktif, dan aksen utama memakai satu warna brand biru royal (`#043FA5`), tanpa mencampur tombol primer hitam (`#041319` / `#000`).

### Palet Warna & Token Tailwind CSS

| Peran Warna | Kode Hex | Token Tailwind / CSS | Penggunaan |
|---|---|---|---|
| **Brand Primer (Royal Blue)** | `#043FA5` | `bg-[#043FA5]` / `text-[#043FA5]` | Tombol primer (*Approve*, *Run*, *Investigasi*), tab aktif, titik notifikasi |
| **Brand Hover** | `#033285` | `hover:bg-[#033285]` | State hover seluruh tombol primer |
| **Active Tint** | `#EEF4FD` | `bg-[#EEF4FD] text-[#043FA5]` | Latar item menu sidebar aktif dan highlight ringan |
| **Canvas Utama** | `#F4F7FC` / `#F8FAFC` | `bg-[#F4F7FC]` / `bg-[#F8FAFC]` | Latar halaman portal pemilik agar mata tidak cepat lelah |
| **Permukaan Kartu** | `#FFFFFF` | `bg-white border border-slate-200` | Kartu KPI, panel Radar Stok, kartu rekomendasi HITL, kartu Menu Storefront |
| **Teks Utama** | `#0F172A` | `text-slate-900` | Judul, angka utama, label penting |
| **Teks Sekunder** | `#475569` | `text-slate-600` | Deskripsi pendukung, label sumbu grafik, *microcopy* |
| **Sukses / Aman** | `#059669` | `text-emerald-700 bg-emerald-50 border-emerald-200` | Status stok aman, guardrail lolos, kanal `SAFE`, kenaikan laba |
| **Waspada / Sorotan** | `#D97706` | `text-amber-700 bg-amber-50 border-amber-200` | Badge *Traffic Driver*, jam sepi (`14.00-17.00`), kanal `CLEARANCE_ONLY`, label simulasi |
| **Kritis / Risiko Rugi** | `#DC2626` | `text-rose-700 bg-rose-50 border-rose-200` | Bahan kritis/kedaluwarsa (`EXPIRED_BLOCKED`), kanal `LOSS_RISK`, kandidat ditolak |

### Tipografi, Angka & Jarak
* **Font Utama:** `Plus Jakarta Sans` (judul & tombol, ramah dan sangat terbaca untuk Bahasa Indonesia) dengan `Inter` sebagai cadangan.
* **Wajib `tabular-nums` pada SEMUA angka finansial & kuota:** (`Rp542.000`, `3,95%`, `Sisa 40/40`) agar digit sejajar lurus saat dibandingkan di tabel atau berubah *real-time* saat *checkout*.
* **Skala Jarak (8pt Grid):** padding kartu `16px` (`p-4`) di Mobile, `24px` (`p-6`) di Desktop; jarak antarkartu `16px-20px` (`gap-4 lg:gap-5`).
* **Sudut & Elevasi:** *flat border* tipis (`rounded-xl border border-slate-200`) lebih tajam dan natural dibanding *drop shadow* tebal. Gunakan `shadow-sm` hanya untuk elemen mengambang (*Bottom Sheet*, *Sticky Cart Bar*, *Top Bar*).

---

## 2. Arsitektur Informasi & Strategi *Responsive* (Desktop vs Mobile)

### Struktur Aplikasi Aktual (Multi-Tenant)
Berbeda dari draf awal yang menggabungkan seluruh layar di balik satu *Role Switcher* 4 layar, NALARIS v2.1 kini berjalan sebagai platform web multi-toko dengan pemisahan peran yang jelas:

* **Area Publik:** `Landing Page` (`/`), `Login` (`/login`), dan `Register` (`/register`).
* **Portal Pemilik (`OwnerLayout`):** Akses terproteksi dengan navigasi *sidebar* tetap di desktop dan *drawer* di mobile, memuat ruang kerja operasional pemilik toko.
* **Storefront Pembeli (`/toko/:slug`):** Halaman pemesanan publik per toko yang langsung menerima aturan promo dan *smart upsell* begitu disetujui pemilik.

### Penyederhanaan Navigasi Sidebar (Saat Ini vs Rekomendasi)
Saat ini, sidebar menampilkan 6 menu setara (`Dashboard`, `Catalog & Stock`, `R&D Lab`, `AI Strategist`, `Operations`, `Evaluations`) plus tautan `Storefront`. Bagi pengguna pertama kali, 6 menu sejajar membuat alur utama tidak langsung terlihat.

**Rekomendasi Perampingan (6 Menu menjadi 4 Menu Alur Kerja):**

| Urutan | Menu Rekomendasi | Menggabungkan Menu Lama | Alasan UX |
|---|---|---|---|
| **1** | **Ringkasan** (`/dashboard`) | `Dashboard` | Titik masuk tunggal untuk melihat kondisi toko hari ini dan memicu investigasi |
| **2** | **Katalog & Stok** (`/catalog`) | `Catalog & Stock` + `R&D Lab` (sub-tab/aksi sekunder) | Data bahan, batch kedaluwarsa, catatan *waste*, dan menu ada di satu tempat |
| **3** | **Strategi AI (HITL)** (`/agent`) | `AI Strategist` | Pusat pengambilan keputusan utama (persetujuan pemilik sebelum perubahan live) |
| **4** | **Operasional & Evaluasi** (`/operations`) | `Operations` + `Evaluations` (sub-tab) | Pemantauan promo aktif, simulator *What-If*, dan evaluasi dampak Hari+3 |
| **Tautan Bawah** | **Storefront** (`/toko/:slug`) | `Storefront` | Tetap di bawah garis pemisah sebagai tautan cepat untuk membuka halaman pembeli |

*Alur inti langsung terbaca dalam 3 detik:* **Deteksi (Ringkasan) -> Putuskan (Strategi AI) -> Terapkan (Storefront) -> Ukur (Evaluasi).**

### Strategi Navigasi & *Breakpoint*

| Elemen | Mobile (`360-767 px`) | Tablet (`768-1023 px`) | Desktop (`>= 1024 px`) |
|---|---|---|---|
| **Header / Top Bar** | Ringkas: tombol menu *drawer*, nama toko, tautan cepat `Storefront` | Sama dengan tambahan ruang judul halaman | Navigasi pindah ke *sidebar* kiri tetap (`w-56`), area konten `max-w-[1200px]` |
| **Navigasi Pemilik** | *Slide-over Drawer* (atau *Bottom Nav* 4 ikon untuk alur utama) | *Slide-over Drawer* / tab horizontal | *Sidebar* kiri tetap dengan 4 menu utama + indikator titik biru saat ada HITL menunggu |
| **Aksi Utama Pembeli** | *Sticky Bottom Cart Bar* + *Smart Upsell* berbentuk *Bottom Sheet* | *Drawer* samping `380 px` | *Cart Sidebar* tetap di kanan (`w-80 lg:w-96`) + *Smart Upsell Drawer* |
| **Target Sentuh** | Minimal `44 x 44 px` untuk semua tombol, *stepper*, dan kartu | Minimal `44 x 44 px` | Minimal `36-40 px` dengan hover state halus |

---

## 3. Audit UI/UX Desain Saat Ini & Rencana Perombakan (*First-Time User Experience*)

Berdasarkan tinjauan langsung terhadap tampilan `Dashboard` dan `AI Strategist` saat ini (contoh toko *Roti Wangi Bakery*), fondasi warna dan kerapian komponen sudah sangat baik. Namun, **kepadatan informasi dan bahasa teknis membuat layar terasa penuh serta membingungkan saat pertama kali dibuka**.

| # | Masalah Saat Ini | Solusi Perombakan | Dampak ke Pengguna |
|---|---|---|---|
| **1** | **Overload menu sidebar (6 item setara):** `R&D Lab` dan `Evaluations` bersaing perhatian dengan fitur inti penyelamatan margin dan *waste*. | Rampingkan menjadi **4 menu utama berurutan sesuai alur kerja** (lihat tabel Bagian 2). Pindahkan `R&D Lab` menjadi sub-tab/aksi sekunder di `Katalog & Stok`. | Pengguna baru & juri langsung paham harus mulai dari mana dalam 3 detik. |
| **2** | **Metrik teknis & jargon developer bocor ke pemilik kafe:** KPI ke-4 di `Dashboard` menampilkan `Agent Tool Tokens (713 / Cap 2,500 tok)`. Label seperti `DOI exceeds DTE`, `DOI 19.03d / DTE 4d`, `Anchor M01 -> Upsell M04`, dan `Avg CM` memaksa pemilik menerjemahkan istilah teknis. | Ganti KPI ke-4 menjadi metrik bisnis: **Nilai Stok Berisiko Waste** (atau **Rata-Rata Margin / Porsi**). Ubah istilah stok ke bahasa sehari-hari (*"Stok cukup 19 hari, kedaluwarsa dalam 4 hari"*). Simpan kode SKU dan angka token di *tooltip* atau panel detail teknis. | Pemilik UMKM langsung mengerti risiko uang yang hilang tanpa perlu belajar istilah akuntansi/AI. |
| **3** | **Kepadatan ekstrem di layar `AI Strategist` (HITL):** Satu layar memuat judul, penawaran, status 4 kanal, draf PO restok, 6 badge guardrail, 8 langkah *Agent Trace*, grafik + tabel sebelum/sesudah, kartu *Protected Shared Stock*, input stok fisik, input kuota, webhook, dan 3 tombol keputusan sekaligus. | Terapkan ***Progressive Disclosure* 2 Lapis** (di Desktop maupun Mobile): **Lapisan Utama (Selalu Terlihat)** hanya menampilkan Judul Keputusan, Estimasi Dampak Laba, Ringkasan Keamanan (`6/6 Aman · Stok Utama Terlindungi · 4 Kanal Dicek`), Cek Stok Fisik 1 Menit + Kuota, dan 3 Tombol Keputusan. **Lapisan Detail (Accordion Tertutup Default)** menyimpan *Agent Trace* 8 langkah, rincian Draf PO Restok, daftar kandidat ditolak, dan pengaturan *webhook*. | Mengurangi beban kognitif secara drastis; waktu keputusan turun di bawah 1 menit dan layar jauh lebih rapi. |
| **4** | **Bahasa campur aduk (Inggris + Indonesia):** Header layar dan label UI memakai Bahasa Inggris (`OVERSTOCK CLEARANCE`, `Physical Stock Check & Quota`), sedangkan isi analisis agen memakai Bahasa Indonesia (`Keamanan Pangan & Blokir Kedaluwarsa`, `Draf PO Restok`). | Standarisasi ke **satu bahasa konsisten**. Untuk target UMKM F&B Indonesia dan juri lokal, direkomendasikan **Bahasa Indonesia penuh** di seluruh label UI dan respons agen (istilah teknis ringan tetap boleh dalam *italic* bila perlu). | Pengalaman baca terasa natural, utuh, dan tidak terasa seperti aplikasi yang setengah diterjemahkan. |
| **5** | **Hierarki fokus `Dashboard` kurang tegas:** 4 kartu KPI, kotak `Ask AI Strategist`, daftar `Watchdog Alerts`, `Stock Radar` yang harus di-*scroll* di dalam kartu kecil, dan `Menu Engineering Matrix` semuanya berteriak di tingkat kontras yang sama. | Terapkan aturan **"1 Tugas Utama di Atas Lipatan"**: tempatkan 1 banner/kartu aksi prioritas (*"Perlu Keputusan Hari Ini: 3,99 L Krim Kental berisiko terbuang"* + tombol biru primer `Investigasi Sekarang`), ringkas *Ask AI* menjadi 1 baris ringkas, dan batasi `Stock Radar` default **3-5 bahan paling kritis** dengan tombol `Lihat semua`. | Mata langsung jatuh ke tindakan terpenting tanpa harus memindai lima kotak sekaligus. |

> **Catatan Aturan Desain:** Mekanisme pengaman/fallback backend wajib berjalan diam-diam di balik layar dan tidak pernah diekspos sebagai banner atau badge peringatan teknis di UI. Pastikan juga tidak ada label *"Demo"* / *"Mode Demo"* di antarmuka web.

---

## 4. Blueprint Detail Layar NALARIS v2.1 (Desktop & Mobile)

### Layar 1: `Ringkasan` (`OverviewPage.tsx`)
**Tujuan:** Dalam **5 detik**, pemilik langsung mengetahui: *berapa rupiah risiko hari ini, bahan apa yang paling mendesak, dan satu tombol untuk meminta analisis agen.*

* **Desktop Layout (`max-w-[1200px]`):**
  1. **Baris KPI Bisnis (4 Kartu Sejajar):** Menu Aktif, Bahan Kritis (segera kedaluwarsa), Peringatan Aktif, dan **Nilai Stok Berisiko Waste** (atau **Rata-Rata Margin / Porsi**) sebagai pengganti KPI token developer.
  2. **Kartu Prioritas Teratas (*Proactive Anomaly Watchdog*):** Menampilkan 1 temuan paling mendesak dalam bahasa uang nyata (mis. *"Surplus 3,99 L Krim Kental mendekati kedaluwarsa (1 hari) · Nilai berisiko: Rp179.460"*) dengan satu tombol biru primer **`Investigasi Sekarang`**.
  3. **Bar *Ask AI Strategist* (1 Baris Ringkas):** Input teks bebas (mis. *"Harga susu naik 20%, cari opsi bundling aman"*) + tombol `Jalankan`, disertai 2 *quick chip* skenario cepat.
  4. **Grid 2 Kolom (`50 / 50`):**
     * **Kiri (Radar Stok):** Default menampilkan 3-5 bahan paling kritis dengan *progress bar* berwarna (`Hijau = Aman`, `Merah = Kritis`, `Abu bergaris = Kedaluwarsa / Diblokir`) dan kalimat sederhana (*"Cukup 19 hari, basi dalam 4 hari"*), plus tautan `Lihat semua`.
     * **Kanan (Matriks 4 Kuadran Kasavana-Smith):** *Scatter chart* interaktif dengan garis batas popularitas dan rata-rata tertimbang margin kontribusi. Menu *Traffic Driver* diberi cincin aksen hangat (`#D97706`) dan keterangan singkat saat di-*hover*.
* **Adaptasi Mobile (`< 768 px`):**
  * Urutan vertikal satu kolom: Kartu Prioritas Watchdog -> Bar *Ask AI* -> Grid KPI `2x2` -> Radar Stok (3 bahan paling kritis) -> **Matriks 4 Kuadran otomatis berubah menjadi *Quadrant Filter Cards*** (4 tab pil: `Stars`, `Plowhorses`, `Puzzles`, `Dogs`) karena *scatter plot* penuh selalu terlalu sempit di layar `360 px`.

---

### Layar 2: `Katalog & Stok` (`CatalogPage.tsx`)
**Tujuan:** Tempat tunggal yang cepat bagi pemilik untuk mengelola bahan baku, memantau tanggal kedaluwarsa batch, mencatat *waste*, dan menyusun resep menu.

* **Tab Navigasi *Sticky*:** Tab tetap menempel di atas saat halaman di-*scroll* (`Bahan Baku & Batch`, `Menu & Resep`, `Profil Toko`), disertai formulir tambah menu yang *sticky* di layar besar agar pemilik tidak perlu bolak-balik menggulir ke atas.
* **Fitur Inti & Pembaruan v2.1:**
  * Impor data bahan baku dari Excel/spreadsheet (`ingredientSheet.ts`) dengan templat unduhan langsung dan edit harga beli *inline*.
  * **Kartu Analisis Akar Masalah Waste & Stok Kedaluwarsa (`wasteAnalyticsService`):** Batch yang telah melewati tanggal kedaluwarsa otomatis ditandai `EXPIRED_BLOCKED` dan tidak boleh dipakai dalam promo. Pemilik dapat mencatat alasan pemborosan ke dalam 5 kategori (`OVER_ORDERING`, `LOW_TRAFFIC`, `STORAGE_ISSUE`, `SUPPLIER_DEFECT`, `OVER_PREP`) dan melihat ringkasan total nilai *waste* untuk mencegah pengulangan bulan depan.
  * **R&D Menu (Tab Sekunder):** Analisis ide menu baru atau tren musiman ditempatkan rapi di sini sebagai alat eksplorasi, bukan menu utama yang mengganggu alur harian.

---

### Layar 3: `Strategi AI & Gerbang HITL` (`AgentHitlPage.tsx`)
**Tujuan:** Membangun kepercayaan pemilik melalui transparansi keputusan berbasis angka dan gerbang persetujuan manusia (*Human-in-the-Loop*) dalam **kurang dari 1 menit**.

* **Desktop Layout (2 Kolom Asimetris `7 / 5` dengan *Progressive Disclosure*):**
  * **Lapisan Utama (Selalu Terlihat di Atas Lipatan):**
    1. **Ringkasan Rekomendasi:** Judul promo yang diajukan, satu kalimat alasan bisnis, dan penawaran yang disiapkan.
    2. **Ringkasan Aman (1 Baris Padat):** Badge **`Skor 100/100 · 6/6 Guardrails Lolos`** (Keamanan Pangan, Anti-Kanibalisasi, Batas Margin, Kuota & Jam Operasional, Umur Simpan PO, dan Cek ke-6 **`SHARED_INGREDIENT_PROTECTION`**).
    3. **Panel Perlindungan Stok Bersama (*Protected Shared Stock*, 3 Kolom Ringkas):** Memperlihatkan secara transparan: *Stok Layak Pakai*, *Terkunci untuk Menu Utama*, dan *Surplus Aman Promo* sehingga pemilik yakin menu favorit tidak akan kehabisan bahan.
    4. **Panel Keamanan Margin Lintas Kanal (*Channel Margin Safety*, 4 Kanal):** Evaluasi kelayakan promo di `Direct / Web (0%)`, `ShopeeFood (15%)`, `GoFood (20%)`, dan `GrabFood (20%)` dengan badge jelas: `Aman`, `Khusus Clearance`, atau `Risiko Rugi · Hindari`.
    5. **Proyeksi Sebelum vs Sesudah (3 Skenario):** Grafik batang ringkas + tabel `10%` / `20%` / `40%` disertai label permanen **`Skenario Simulasi`**.
    6. **Cek Stok Fisik 1 Menit & Kuota Harian:** Stepper besar `-` / `+` untuk memverifikasi stok fisik bahan kritis dan mengubah kuota promo harian. Bila stok fisik diubah jadi `0` (atau tidak melebihi kebutuhan reguler), muncul peringatan merah dan tombol `Approve` otomatis terkunci.
    7. **3 Tombol Keputusan Jelas:** **`Setujui & Terapkan`** (biru primer `#043FA5`), **`Ubah Kuota & Setujui`** (outline biru), dan **`Tolak`** (outline merah -> membuka modal alasan wajib untuk penyusunan ulang rencana).
  * **Lapisan Detail (Accordion Tertutup Default):**
    * **Jejak Analisis (`Agent Trace` 8 Langkah):** Dibuka satu klik bila pemilik atau juri ingin memeriksa urutan penalaran dan fakta angka di tiap langkah.
    * **Kandidat Ditolak:** Daftar menu yang disaring otomatis beserta alasan manusiawi (*"Sesama minuman utama, berisiko kanibalisasi"*, *"Memakai bahan yang sedang naik harga"*, *"Sudah sering dibeli bersama > 25%"*).
    * **Draf PO Restok** & **Pengaturan Webhook POS**: Dirapikan ke dalam panel lipat agar tidak membanjiri pandangan pertama.
* **Adaptasi Mobile (`< 768 px`):**
  * Ringkasan dampak laba (`+Rp...`) di bagian paling atas -> accordion tertutup default untuk *Agent Trace*, *Kandidat Ditolak*, *Channel Margin*, dan *Draf PO* -> kartu Cek Stok Fisik dengan tombol `-` / `+` minimal `48 px` -> ***Sticky Bottom Decision Bar*** (`Setujui`, `Ubah Kuota`, `Tolak`).

---

### Layar 4: `Operasional & Simulator What-If` (`OperationsPage.tsx`)
**Tujuan:** Memantau promo yang sedang berjalan dan menguji skenario harga bahan, diskon, serta komisi kanal secara instan tanpa risiko mengubah data toko asli.

* **Tab 1 · Promo & Aturan Aktif:** Daftar aturan promo/*upsell* yang sedang berjalan dengan tombol `Jeda` / `Aktifkan` serta sisa kuota langsung.
* **Tab 2 · Simulator *What-If* Multi-Kanal (`< 1 ms`):** Perhitungan berjalan instan di sisi klien (`fe/src/lib/whatIfEngine.ts`) dengan paritas 100% terhadap kalkulasi backend. Slider kenaikan harga pangan, perubahan harga jual, nilai voucher, dan pilihan 4 kanal (`Direct / Web`, `ShopeeFood`, `GoFood`, `GrabFood`) langsung memperbarui grafik margin tanpa menunggu loading.
* **Tab 3 · Telemetri Model Statistik (*Progressive Disclosure*):** Metrik lanjutan (Holt-Winters, Z-Score & MAD, Apriori Lift) diletakkan dalam tab/panel lipat bertanda *"Statistik Lanjutan"* agar pemilik awam tidak merasa kewalahan saat membuka menu Operasional.

---

### Layar 5: `Evaluasi Pasca-Promo (Simulasi Hari+3)` (`EvaluationsPage.tsx`)
**Tujuan:** Menutup siklus kolaborasi manusia-AI dengan menunjukkan perbandingan proyeksi terhadap hasil simulasi serta dampak keberlanjutan bisnis.

* **Banner Permanen (Wajib Terlihat):** Strip kuning lembut di atas halaman: `DATA SIMULASI HARI+3: Angka di bawah adalah simulasi ilustratif untuk evaluasi proyeksi, bukan transaksi riil 3 hari.`
* **Desktop Layout (`2x2`) / Mobile (`1 kolom`):**
  1. Konversi *Upsell* (proyeksi vs simulasi)
  2. *Waste* Bahan Terselamatkan (unit & Rupiah)
  3. *Blended Margin* Menu Terdampak
  4. Status Anti-Kanibalisasi (badge hijau `AMAN`)
* **Keterkaitan Dampak Berkelanjutan (Untuk Narasi Proposal & Pemilik):** Ringkasan singkat bagaimana pengurangan *waste* bahan pangan dan perlindungan margin UMKM selaras dengan **SDG 12 (Target 12.3: pengurangan *food waste*)** dan **SDG 8 (Target 8.2 & 8.3: produktivitas ekonomi dan ketahanan UMKM)**.

---

### Layar 6: `Storefront Pembeli` (`/toko/:slug`)
**Tujuan:** Membuktikan bahwa keputusan pemilik yang disetujui di gerbang HITL **langsung aktif secara nyata** di pengalaman belanja pembeli dengan hitung mundur kuota dan pemotongan stok FEFO otomatis.

* **Bar Simulasi Jam Operasional:** Diberi garis putus-putus halus (`border-dashed border-amber-300 bg-amber-50/70`) untuk membedakan kontrol jam (`09.00 Jam Ramai` vs `15.00 Jam Sepi 14.00-17.00`) dari katalog toko asli, tanpa menggunakan label *"Demo"* atau *"Mode Demo"*.
* **Desktop Layout (`8 / 4`):**
  * **Kiri:** Grid 3 kolom kartu menu dengan kategori rapi, harga reguler (dicoret jika promo jam sepi aktif), dan tombol `+ Tambah`.
  * **Kanan:** *Cart Sidebar* tetap dengan kartu penawaran **`Rekomendasi Hemat`** (mis. *"Tambah Rp5.000 dapat Mini Milk Pudding"*) dan hitung mundur kuota *real-time* (`Sisa 40 / 40 kuota`). Saat kuota mencapai `0`, tawaran otomatis menghilang.
* **Adaptasi Mobile (`< 768 px`):**
  * Katalog tampil ringkas (1 kolom *list card* horizontal dengan gambar `72x72 px` di kiri agar nyaman di `360 px`).
  * ***Sticky Bottom Cart Bar*** muncul saat keranjang terisi (`1 item · Rp20.000`), membuka ***Bottom Sheet* Keranjang + *Smart Upsell Drawer*** di area jangkauan jempol.

---

## 5. 10 Tips Praktis Senior UI/UX Agar Terlihat Natural (Bukan Template AI Kaku)

1. **Hindari Estetika "AI Klise" (Ungu Neon, *Glassmorphism*, *Sparkle* Berlebihan):** Gunakan satu warna brand biru royal (`#043FA5`) di atas kanvas terang `#F4F7FC` dan kartu putih `#FFFFFF` ala PATRA. Pemilik bisnis lebih percaya tampilan yang bersih seperti aplikasi finansial modern.
2. **Gunakan *Microcopy* Bahasa Indonesia Sehari-Hari:** Ganti istilah robotik (`EXECUTE_RULE`, `SAME_CATEGORY_MAIN_DRINK`, `DOI exceeds DTE`) menjadi bahasa manusia (*"Terapkan ke Toko"*, *"Sesama minuman utama, berisiko kanibalisasi"*, *"Stok cukup 19 hari, basi dalam 4 hari"*). Kode teknis cukup disimpan di *tooltip* atau log backend.
3. **Terapkan *Progressive Disclosure* di Desktop & Mobile:** Jangan membuka seluruh 8 langkah *Agent Trace*, draf PO, *webhook*, dan tabel detail sekaligus. Utamakan **1 keputusan utama & angka dampaknya** di atas lipatan, lalu sediakan *accordion* untuk inspeksi mendalam.
4. **Pastikan *Touch Target* Minimal `44 x 44 px`:** Terutama untuk tombol `-` / `+` **Cek Stok Fisik 1 Menit**, tombol `+ Tambah` menu, dan tombol `Setujui` di *bottom bar* ponsel.
5. **Bangun Hierarki Angka 3 Tingkat:**
   * *Tier 1 (Hero):* `text-2xl font-bold tabular-nums` -> `+Rp112.000` / `Sisa 40/40`
   * *Tier 2 (Pendukung):* `text-sm font-semibold text-slate-800` -> `HPP Rp14.600`
   * *Tier 3 (Konteks):* `text-xs text-slate-500` -> `Asumsi konversi 40% dari 80 porsi`
6. **Rancang State Lengkap Tanpa Membuka Rahasia Mesin Internal:** Siapkan *skeleton loading* yang halus, *empty state* ramah (*"Belum ada promo aktif, jalankan analisis dari Ringkasan"*), dan pesan error manusiawi saat kuota habis (`409`). **Jangan pernah** menampilkan banner status fallback internal di UI; penanganan cadangan cukup bekerja diam-diam di backend/log.
7. **Desain untuk Keterbacaan Video *1-Take* (720p/1080p) & Poster 4:5:** Hindari font `< 12 px` pada tabel penting. Pastikan jarak antarkartu lega dan kontras teks tinggi (`WCAG AA >= 4.5:1`) supaya angka `Rp542.000` dan `Sisa 40 -> 39` tetap terbaca tajam saat juri menonton video di layar kecil.
8. **Ubah *Scatter Chart* Menjadi *Filter Cards* di Mobile:** Grafik kuadran yang memaksa *pinch-zoom* di HP merusak UX. *Responsive fallback* berbasis 4 tab kartu (`Stars`, `Plowhorses`, `Puzzles`, `Dogs`) jauh lebih natural dan cepat dipahami.
9. **Animasi Mikro Ringan & Fungsional (`150-250 ms`):** Gunakan transisi lembut hanya untuk memberi *feedback* nyata: *fade-in* tiap langkah *Agent Trace*, *slide-up* pada *Smart Upsell Bottom Sheet*, dan efek *pulse* singkat saat angka kuota berubah `40 -> 39`.
10. **Satu Keluarga Ikon Konsisten (`lucide-react`):** Gunakan *stroke width* seragam (`1.75` atau `2`), tanpa mencampur ikon 3D, emoji warna-warni berlebihan, dan ikon *filled/outlined* berbeda-beda.

---

## 6. Panduan *Handoff* & Prioritas Perombakan Frontend (`fe/`)

### Ringkasan *Breakpoint* Utama
* `default` (`< 640px`): Mobile 1 kolom, *Drawer* / *Bottom Nav*, *Sticky Cart Bar*, *Bottom Sheet*, *Quadrant Cards*.
* `md:` (`768px-1023px`): Tablet 2 kolom ringkas, *Drawer* samping.
* `lg:` / `xl:` (`>= 1024px`): Desktop `max-w-[1200px]`, sidebar tetap `w-56`, 2 kolom asimetris (`7/5` di HITL, `8/4` di Storefront), *Scatter Chart* Kasavana-Smith penuh.

### Prioritas Perombakan UI (Quick Wins Sebelum Proposal & Rekaman *1-Take*)

| Prioritas | Target File | Perombakan yang Dilakukan | Estimasi Dampak |
|---|---|---|---|
| **P0** | `fe/src/components/layout/OwnerLayout.tsx` | Rampingkan sidebar dari 6 menjadi **4 menu utama berurutan** sesuai alur kerja; terjemahkan label navigasi ke Bahasa Indonesia konsisten | Pengguna baru langsung paham alur aplikasi |
| **P0** | `fe/src/pages/OverviewPage.tsx` | Ganti kartu KPI `Agent Tool Tokens` menjadi KPI bisnis (`Nilai Stok Berisiko Waste`); terjemahkan label `DOI/DTE`; batasi `Stock Radar` default 3-5 item kritis + `Lihat semua` | Dashboard langsung tenang dan fokus pada uang/aksi |
| **P0** | `fe/src/pages/AgentHitlPage.tsx` | Terapkan *progressive disclosure* 2 lapis: lipat *Agent Trace* 8 langkah, *Kandidat Ditolak*, *Draf PO Restok*, dan *Webhook* menjadi accordion tertutup default; pertahankan ringkasan dampak, 6 guardrail, *Protected Shared Stock*, *Channel Margin Safety*, dan cek stok fisik di lapisan atas | Mengurangi kepadatan visual > 40% di layar paling penting |
| **P1** | `fe/src/pages/OperationsPage.tsx` | Beri label *"Statistik Lanjutan"* atau accordion pada tab model ML (`Holt-Winters`, `Z-Score`, `Apriori`) dan samakan bahasa UI | Pemilik non-teknis tidak terintimidasi istilah statistik |
| **P1** | Seluruh `fe/src/pages/*` | Pastikan konsistensi Bahasa Indonesia, ketiadaan label *"Demo"* maupun banner fallback teknis, serta audit kontras `WCAG AA` untuk tangkapan layar Proposal & Poster 4:5 | Siap presentasi dan rekaman video *1-take* |

### Daftar Aset Visual Minimal
* 1 logo sederhana NALARIS (SVG bersih, bekerja baik di ukuran `24 px` *favicon* maupun *header* Poster 4:5).
* Thumbnail menu kafe/bakery bergaya fotografi hangat seragam (*aspect-ratio* `4:3` atau `1:1`, atau ilustrasi ikon kategori minimalis jika waktu produksi ketat).
* 1 komponen badge kategori bersih (`MAIN_DRINK`, `FOOD_SNACK`, `DESSERT`, `ADD_ON`) agar jenis menu langsung terbedakan sekilas.
