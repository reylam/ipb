# NALARIS Design System & UI/UX (Observasi Kondisi Aktual)

**Tanggal observasi:** 26 Desember 2026
**Basis kode:** `main` @ `83f05f8` + perubahan lokal yang belum di-commit (`OwnerLayout.tsx`, `OverviewPage.tsx`, `AgentHitlPage.tsx`, `formatters.ts`, `api.ts`)
**Cakupan:** seluruh frontend `fe/src` (11 halaman, 2 layout, 4 komponen UI dasar, token Tailwind, CSS global)
**Dokumen terkait:** `docs/ui-ux-blueprint.md` berisi *rencana* perombakan. Dokumen ini merekam *apa yang benar-benar ada di kode sekarang*, lalu menandai jarak antara keduanya (Bagian 11).

> **Pembaruan 29 Desember 2026 (sumber kebenaran visual):** seluruh FE kini mengikuti `Nalaris.fig` **Page 1** ("Corporate Royal Blue"). Token aktif ada di `fe/tailwind.config.ts`: font tunggal Inter, royal `#144DB6` (hover `#0F3E99`), navy `#102653`, teks sekunder `#526684`, kanvas `#F5F8FD`, kartu putih radius 22 border `#DFE7F1`, latar lembut `#E7F0FF`, mint `#D9F1FF`, gradasi `bg-n-sidebar` / `bg-n-hero` / `bg-n-dark` / `bg-n-banner`. Komponen bersama ada di `fe/src/components/ds/index.tsx` (PageHeader, PillTabs, ChoiceChips, HeroCard, Card, Row, ProgressBar, foto menu). Bagian observasi di bawah merekam kondisi sebelum perombakan dan dipertahankan sebagai arsip; bila bertentangan, ikuti catatan ini dan `AGENTS.md`.

---

## Daftar Isi

1. [Ringkasan Karakter Visual](#1-ringkasan-karakter-visual)
2. [Peta Situs & Arsitektur Informasi](#2-peta-situs--arsitektur-informasi)
3. [Fondasi Visual (Design Tokens)](#3-fondasi-visual-design-tokens)
4. [Pustaka Komponen & Pola UI](#4-pustaka-komponen--pola-ui)
5. [Kerangka Layout](#5-kerangka-layout)
6. [Inventaris Layar](#6-inventaris-layar)
7. [Alur UX & Pola Interaksi](#7-alur-ux--pola-interaksi)
8. [Microcopy, Bahasa & Format Data](#8-microcopy-bahasa--format-data)
9. [Perilaku Responsif](#9-perilaku-responsif)
10. [Aksesibilitas](#10-aksesibilitas)
11. [Temuan Inkonsistensi & Rekomendasi](#11-temuan-inkonsistensi--rekomendasi)
12. [Lampiran: Resep Kelas Siap Pakai](#12-lampiran-resep-kelas-siap-pakai)

---

## 1. Ringkasan Karakter Visual

NALARIS memakai gaya **"PATRA crisp fintech SaaS"**: kanvas terang kebiruan, kartu putih ber-border tipis, satu warna brand biru royal `#043FA5`, tipografi kecil yang padat, dan hampir tanpa bayangan. Kesan yang dibangun: tenang, presisi, dan terpercaya seperti aplikasi keuangan modern.

| Karakter | Wujud di kode |
|---|---|
| Satu aksen dominan | `#043FA5` muncul 282 kali, jauh di atas warna lain. Hover selalu `#033285`. |
| Flat, border lebih penting dari shadow | Kartu standar `border border-slate-200/80 bg-white` tanpa shadow. Shadow hanya untuk elemen mengambang (toast, modal, navbar publik, cart sidebar). |
| Padat informasi | Mayoritas teks berukuran `11px` sampai `13px`. Judul halaman hanya `22px`. |
| Angka sebagai warga kelas satu | `tabular-nums` dipakai konsisten pada Rupiah, persen, kuota, dan tabel. |
| Gerak halus & fungsional | Animasi 160 sampai 600 ms dengan easing `cubic-bezier(0.22, 1, 0.36, 1)`, dan dihormati `prefers-reduced-motion`. |
| Dua "wajah" | **Wajah publik** (landing, auth) lebih lega dan editorial (heading `font-normal` besar, radius 22 sampai 26 px). **Wajah portal** (dashboard) lebih padat dan utilitarian (heading `font-semibold` kecil, radius 12 sampai 16 px). |

---

## 2. Peta Situs & Arsitektur Informasi

### 2.1 Rute

| Area | Rute | Halaman | Layout | Akses |
|---|---|---|---|---|
| Publik | `/` | `LandingPage` | `PublicLayout` (navbar morphing + footer biru) | Bebas |
| Auth | `/login` | `LoginPage` | Mandiri (kartu tengah) | Bebas |
| Auth | `/register` | `RegisterPage` | Mandiri (kartu tengah) | Bebas |
| Pembeli | `/toko/:slug` | `StorefrontPage` | Mandiri (header sticky + cart) | Bebas |
| Portal | `/dashboard` | `OverviewPage` ("Ringkasan") | `OwnerLayout` | Login |
| Portal | `/catalog` | `CatalogPage` | `OwnerLayout` + sub-tab | Login |
| Portal | `/rnd` | `RndPage` | `OwnerLayout` + sub-tab | Login |
| Portal | `/agent`, `/agent/:runId` | `AgentHitlPage` ("Strategi AI") | `OwnerLayout` | Login |
| Portal | `/operations` | `OperationsPage` | `OwnerLayout` + sub-tab | Login |
| Portal | `/evaluations` | `EvaluationsPage` | `OwnerLayout` + sub-tab | Login |
| Fallback | `*` | Redirect ke `/` | | |

Semua halaman kecuali Landing di-*lazy load* (`React.lazy`) dengan `PageLoader` berbentuk skeleton sebagai fallback, sehingga bundel berat (`xlsx`, `recharts`) tidak ikut di muatan awal.

### 2.2 Navigasi Portal (Sidebar 4 Menu)

Urutan menu mengikuti alur kerja **Deteksi → Putuskan → Terapkan → Ukur**:

| # | Label | Ikon (lucide) | Rute utama | Sub-tab |
|---|---|---|---|---|
| 1 | Ringkasan | `LayoutDashboard` | `/dashboard` | |
| 2 | Katalog & Stok | `Package` | `/catalog` | `Katalog & Stok` · `R&D Menu Baru` (`/rnd`) |
| 3 | Strategi AI | `Bot` | `/agent` | Titik biru `1.5×1.5` muncul bila ada rekomendasi menunggu persetujuan |
| 4 | Operasional & Evaluasi | `Activity` | `/operations` | `Operasional` · `Evaluasi Promo` (`/evaluations`) |
| Tautan bawah | Halaman Toko | `Store` + `ExternalLink` | `/toko/:slug` (tab baru) | |

Sub-tab dirender oleh `OwnerLayout` sebagai *segmented control* di atas konten, bukan oleh masing-masing halaman. Sidebar tetap aktif saat berada di sub-halaman.

### 2.3 Navigasi Publik

Navbar landing berisi 4 anchor (`Platform`, `Capabilities`, `Channels`, `How it works`) yang melakukan *smooth scroll* dan menandai section aktif berdasarkan posisi scroll (scroll-spy). Tombol kanan: `Sign in` + `Get started`, atau satu tombol bernama toko bila pengguna sudah login.

---

## 3. Fondasi Visual (Design Tokens)

### 3.1 Sumber Token

| Lokasi | Isi |
|---|---|
| `fe/tailwind.config.ts` | `primary #043FA5`, `secondary #73A6E9`, `accent #9EC1EB`, `canvas #F4F7FC`, font `Plus Jakarta Sans` dan `JetBrains Mono`, plugin `tailwindcss-animate` |
| `fe/src/index.css` | Warna body, scrollbar, 10 keyframes, kelas animasi, `reveal-box`, `stagger-grid`, `card-lift`, `app-skeleton`, `bg-expired-stripe`, `no-scrollbar`, blok `prefers-reduced-motion` |
| `fe/src/lib/formatters.ts` | Token semantik berbentuk objek: `QUADRANT_META`, `CATEGORY_META`, `RUN_STATUS_META`, `APPROVAL_STATUS_META` (label + kelas badge) |

> **Catatan:** token Tailwind `primary`/`canvas` sudah didefinisikan, tetapi hampir semua komponen menulis hex langsung (`bg-[#043FA5]`, `bg-[#F4F7FC]`). Lihat rekomendasi R-04.

### 3.2 Warna

#### Brand

| Token | Hex | Peran |
|---|---|---|
| Brand / Primary | `#043FA5` | Tombol primer, tab aktif, link, angka sorotan, ikon aksen, bar progress "aman", footer publik |
| Brand Hover | `#033285` | Hover semua tombol primer |
| Brand Gradient (logo) | `#043FA5 → #1A58C8` | `BrandMark` (kotak logo) |
| Secondary | `#73A6E9` | Scrollbar thumb, bullet trace, label kategori mode, bar grafik skenario non-optimal |
| Accent | `#9EC1EB` | Border kartu info/upsell, area grafik What-If, border toast info |

#### Tint Biru (permukaan aktif & info)

| Hex | Peran |
|---|---|
| `#EEF5FF` | Latar badge/chip biru, tombol *soft*, kartu upsell, pilihan aktif (paling sering, 40×) |
| `#EEF4FD` | Latar menu sidebar aktif |
| `#E9F1FD` | Kartu info "Baca Saja", panel upsell keranjang, stepper aktif storefront |
| `#E4EEFF` | Kotak ikon di bento landing |
| `#C7DCFA` | Border badge biru, border panel tint |

#### Permukaan & Netral

| Hex / Kelas | Peran |
|---|---|
| `#FFFFFF` | Kartu, sidebar, topbar, modal |
| `#F8FAFC` | Kanvas portal (`OwnerLayout`), latar input portal, kartu dalam (*inner card*) |
| `#F4F7FC` | Kanvas token (`canvas`), bento landing, kotak dalam kartu fitur |
| `#FAFBFD` | Body global, kanvas storefront, latar input auth, header tabel |
| `slate-200/80` | Border standar kartu |
| `slate-100` | Divider di dalam kartu |

#### Teks

Ada **dua sistem teks yang hidup berdampingan**:

| Peran | Sistem portal (Tailwind slate) | Sistem auth/storefront/HITL (hex kustom) |
|---|---|---|
| Teks utama | `text-slate-900` (`#0F172A`) | `#041319` |
| Teks sekunder | `text-slate-600` / `text-slate-500` | `#45474D` (label form) |
| Teks tersier / meta | `text-slate-400` | `#797C86` |
| Placeholder | `placeholder:text-slate-400` | `#94A3B8` |

#### Semantik (Status)

Pola baku semua badge/status: **`bg-{warna}-50` + `text-{warna}-700/800` + `border-{warna}-200`**.

| Makna | Keluarga | Contoh penggunaan |
|---|---|---|
| Sukses / Aman / Untung | `emerald` | Stok "Aman", kanal `SAFE`, guardrail lolos, margin ≥ 15%, "Aktif di Toko", selisih laba positif |
| Waspada / Simulasi / Jeda | `amber` | Kanal `CLEARANCE_ONLY`, label "Skenario Simulasi", "Menunggu Persetujuan", tombol `Pause`, Traffic Driver, metrik "Watch", tren "Emerging" |
| Kritis / Rugi / Tolak | `rose` (kadang `red`) | Bahan kritis, kanal `LOSS_RISK`, kandidat ditolak, tombol `Tolak`, margin < 15%, error form |
| Info / Proses | brand tint `#EEF5FF` | "Sedang Dianalisis", "Analisis Baca Saja", "Hasil Susun Ulang" |
| Netral / Diblokir | `slate` | Batch kedaluwarsa (`bg-slate-400` atau `.bg-expired-stripe`), status `Paused` |

**Ambang warna margin** yang konsisten di Ringkasan, Katalog, dan tooltip matriks: `cmPct < 15` → rose, selain itu → emerald. Di R&D ambangnya berbeda: `≥ 50` → emerald, selain itu → amber.

#### Warna Data & Kategori

| Set | Nilai |
|---|---|
| Kuadran Kasavana-Smith (`QUADRANT_META`) | Stars `#15803D` (emerald) · Plowhorses `#043FA5` (brand) · Puzzles `#D97706` (amber) · Dogs `#64748B` (slate) |
| Kategori menu (`CATEGORY_META`) | Main Drinks: tint biru brand · Snacks & Sides: `sky` · Desserts: `indigo` · Add-ons: `slate` |
| Grafik proyeksi HITL | Sebelum `#94A3B8` · skenario biasa `#73A6E9` · skenario optimis `#043FA5` · rugi `#E11D48` |
| Traffic Driver (scatter) | Stroke `#B45309` tebal 3 px, legenda titik amber |
| Gridline grafik | `#E2E8F0`, dash `3 3`; garis referensi `#94A3B8`, dash `4 4`; tick `#64748B` ukuran 10 sampai 11 px |

### 3.3 Tipografi

#### Keluarga Font

| Font | Dimuat | Dipakai di |
|---|---|---|
| **Inter** | Google Fonts 400 sampai 700 | Font aktual body (di-set langsung di `index.css` dan inline di `PublicLayout`) |
| **Plus Jakarta Sans** | Google Fonts 400 sampai 800 | Token `font-sans` Tailwind, tetapi tertimpa oleh deklarasi `font-family` Inter di `body` |
| **JetBrains Mono** | Google Fonts 400 sampai 600 | `font-mono`: ID struk, URL webhook, URL storefront, kuantitas BOM |

> Akibatnya, teks yang tampil hampir seluruhnya **Inter**. Plus Jakarta Sans hanya menjadi cadangan. Lihat R-05.

#### Skala Tipografi Portal (aktual)

| Peran | Kelas | Contoh |
|---|---|---|
| Judul halaman (H1) | `text-[22px] font-semibold tracking-[-0.02em] text-slate-900` | "Ringkasan", "Strategi AI" |
| Subjudul halaman | `text-[12.5px] text-slate-500` | "Kopi Ruang Rasa · Fri, 26 Dec 2026 · 10:15 WIB" |
| Judul kartu (H2) | `text-[14px]` sampai `text-[15px] font-semibold text-slate-900` | "Radar Stok", "Ingredients List" |
| Judul kartu varian HITL | `text-[14px] font-medium text-[#041319]` | "Proyeksi Sebelum vs Sesudah" |
| Eyebrow / overline | `text-[11px] font-semibold uppercase tracking-wide text-[#043FA5]` | "Penawaran Bundel & Upsell yang Disiapkan" |
| Angka KPI (hero) | `text-[22px]` sampai `text-[24px] font-semibold tabular-nums` | `Rp179.460` |
| Body / baris daftar | `text-[13px] font-medium text-slate-900` | Nama bahan, judul anomali |
| Deskripsi | `text-[12px] text-slate-500` | Ringkasan anomali |
| Meta / caption | `text-[11px]` sampai `text-[11.5px] text-slate-500` atau `text-slate-400` | "Stok 2,4 L · pakai 1,1 L/hari" |
| Micro (badge, label tabel) | `text-[10px]` sampai `text-[10.5px] font-medium` | Badge kategori, label kanal |

Frekuensi ukuran teratas di seluruh kode: `text-xs` (131), `text-[11px]` (120), `text-[12px]` (76), `text-[14px]` (44), `text-[13px]` (35).

#### Skala Tipografi Publik (landing & auth)

| Peran | Kelas |
|---|---|
| Hero H1 | `text-[38px] sm:text-[52px] lg:text-[60px] font-normal leading-[1.08] tracking-[-0.035em]` |
| Section H2 | `text-[32px] sm:text-[44px] lg:text-[48px] font-normal leading-[1.15] tracking-[-0.03em]` |
| Feature H3 | `text-[28px] sm:text-[36px] font-normal tracking-[-0.03em]` |
| Bento H3 | `text-[18px] font-medium` |
| Lead paragraph | `text-[16px] sm:text-[18px] leading-[1.5] text-slate-600` |
| Eyebrow | `text-[12px] font-semibold uppercase tracking-[0.08em] text-[#043FA5]` |
| Angka metrik | `text-[44px] sm:text-[56px] font-normal text-[#043FA5] tabular-nums` |
| Wordmark footer | `text-[clamp(64px,16.5vw,224px)] font-extrabold tracking-[-0.048em]` |
| Judul kartu auth | `text-[28px] font-normal tracking-[-0.03em] text-[#041319]` |

**Prinsip yang terlihat:** heading publik memakai bobot **normal** dengan tracking negatif rapat (gaya editorial), sedangkan heading portal memakai **semibold** ukuran kecil (gaya produk).

#### Aturan Angka

- `tabular-nums` wajib pada semua angka finansial, kuota, persen, dan isi tabel.
- Rupiah via `formatRp()` → `Rp542.000` (tanpa spasi, pemisah titik `id-ID`), negatif `-Rp12.000`.
- Selisih via `formatSignedRp()` → `+Rp112.000`.
- Persen via `formatPct()` → `3,95%` (koma desimal, maksimal 2 digit).
- Kuantitas via `formatQty()` → otomatis `ml → L` dan `g → kg` di atas 1000.

### 3.4 Spacing & Grid

| Konteks | Nilai |
|---|---|
| Kontainer portal | `max-w-[1200px] px-5 sm:px-8 py-7 lg:py-8` |
| Kontainer landing & footer | `max-w-[1312px] px-5 sm:px-8 lg:px-12` |
| Kontainer storefront | `max-w-7xl px-4 sm:px-6 lg:px-8` |
| Kartu auth | `max-w-[440px]` (login) / `max-w-[460px]` (register) |
| Jarak antarblok halaman | `space-y-6` (portal), `space-y-5` (HITL) |
| Gap grid kartu | `gap-5` (portal), `gap-4` sampai `gap-6` (HITL, storefront) |
| Padding kartu | `p-5` standar, `p-6` profil/empty state, `p-7 sm:p-9` auth, `p-7 sm:p-10 lg:p-12` kartu fitur landing |
| Padding sel KPI | `px-5 py-3.5` sampai `py-4` |
| Ritme section landing | `py-20 sm:py-24` |

**Grid 12 kolom** dipakai untuk semua tata letak dua kolom di desktop (`lg:grid-cols-12`):

| Halaman | Rasio kiri / kanan |
|---|---|
| Ringkasan (Tanya AI / Perlu Ditindaklanjuti) | 5 / 7 |
| Ringkasan (Radar Stok / Matriks Menu) | 5 / 7 |
| Strategi AI (detail / panel keputusan) | 7 / 5 |
| Katalog (tabel / form) | 8 / 4 |
| Operasional (kontrol / hasil) | 5 / 7 |
| Storefront (menu / keranjang) | 8 / 4 |
| Landing kartu fitur | 6 / 6 |

### 3.5 Radius

| Tingkat | Kelas | Dipakai untuk |
|---|---|---|
| XS | `rounded` / `rounded-md` (4 sampai 6 px) | Badge, chip kecil, sub-tab segmented |
| S | `rounded-lg` (8 px) | Tombol portal `h-9`, input pencarian, item sidebar, ikon kotak |
| M | `rounded-[10px]` / `rounded-[11px]` | Tombol form & CTA `h-10`/`h-11`, input form |
| L | `rounded-xl` (12 px) | Kartu KPI, kartu dalam, panel tint, toast badge, stepper |
| XL | `rounded-[16px]` / `rounded-2xl` | Kartu section portal, disclosure, kartu menu storefront, toast |
| 2XL | `rounded-[18px]` sampai `rounded-[26px]` | Kartu auth (22), bento landing (22), kartu fitur (24), CTA banner (26) |
| Full | `rounded-full` | Pill nav publik, chip riwayat run, progress bar, titik status |
| Sheet | `rounded-t-3xl` | Bottom sheet mobile (modal tolak, keranjang) |

Kode memakai 20 variasi radius berbeda. `rounded-xl` (99×) dan `rounded-lg` (83×) adalah yang dominan.

### 3.6 Elevasi

| Level | Nilai | Elemen |
|---|---|---|
| 0 (default) | tanpa shadow, hanya border | Hampir semua kartu portal |
| 1 | `shadow-sm` | Kartu proyeksi lama di HITL, cart sidebar storefront, `BrandMark` |
| 2 | `shadow-[0_4px_14px_rgba(4,63,165,0.03)]` sampai `shadow-[0_6px_24px_rgba(4,63,165,0.03)]` | Kartu mini di landing |
| 3 | `shadow-[0_14px_34px_-10px_rgba(4,63,165,0.28)]` | Toast |
| 4 | `shadow-[0_20px_60px_-24px_rgba(4,19,25,0.12)]` | Kartu login/register |
| 5 | `shadow-[0_24px_70px_-24px_rgba(4,63,165,0.16)]` | Preview dashboard di hero landing |
| Overlay | `shadow-xl` / `shadow-2xl` | Drawer mobile, modal, bottom sheet |

Ciri khas: bayangan **diwarnai biru brand** (`rgba(4,63,165,…)`) dengan spread negatif, sehingga terasa lembut dan "melayang".

### 3.7 Ikonografi

- Satu keluarga: **`lucide-react`** (stroke default 2). Tidak ada emoji atau ikon 3D. Tidak ada ikon `Sparkles`.
- Ukuran baku: `h-3.5 w-3.5` di tombol kecil dan teks meta, `h-4 w-4` di navigasi dan tombol standar, `h-5 w-5` di header alert/toast, `h-8` sampai `h-10` untuk ilustrasi empty state (`text-slate-300`).
- Warna ikon: abu `text-slate-400` saat tidak aktif, `#043FA5` saat aktif atau menjadi aksen.
- Kotak ikon: `flex h-8 w-8 items-center justify-center rounded-lg bg-[#E4EEFF] text-[#043FA5]` (landing) atau `h-10 w-10 rounded-xl bg-white` (panel info).
- Pengecualian: guardrail di HITL memakai karakter teks `✓` dan `↻`, bukan ikon lucide.

### 3.8 Motion

Semua kurva memakai easing **`cubic-bezier(0.22, 1, 0.36, 1)`** (ease-out-quint), kecuali backdrop dan reveal opacity.

| Kelas | Keyframe | Durasi | Dipakai pada |
|---|---|---|---|
| `.animate-page` | fade + naik 6 px | 260 ms | `<main>` portal (di-*key* per pathname), storefront |
| `.animate-pop` | fade + turun 4 px + scale 0.98 | 160 ms | Isi disclosure, panel webhook, kartu upsell |
| `.animate-toast` | geser dari kanan 24 px + scale 0.97 | 300 ms | Toast |
| `.animate-sheet` | naik dari 100% | 240 ms | Bottom sheet & modal |
| `.animate-backdrop` | fade | 180 ms | Overlay gelap |
| `.animate-hero-text` | fade + naik 14 px, delay via `--enter-delay` | 600 ms | Hero landing (0, 90, 170 ms) |
| `.animate-check` | pop scale 0.4 → 1.15 → 1 | 400 ms | Ikon centang toast sukses |
| `.reveal-box` (`<Reveal>`) | fade + naik 18 px (atau geser kiri/kanan 16 px di ≥ 768 px), dipicu IntersectionObserver threshold 0.12 | 550 ms | Section landing, tab Katalog/Operasional, kartu evaluasi |
| `.stagger-grid > *` | fade + naik 8 px, delay bertingkat 35 ms (maks 200 ms) | 300 ms | Grid menu storefront, metrik evaluasi |
| `.card-lift:hover` | naik 2 px | 200 ms | Kartu menu storefront |
| `.app-skeleton` | shimmer gradien `#E8EFFA ↔ #F6F9FF` | 1,45 s loop | Semua skeleton |
| `button:active` | `scale(0.985)` | instan | Semua tombol (global) |
| Navbar publik | morph lebar/tinggi/radius/warna | 500 ms | Header landing saat scroll > 24 px |
| Footer wordmark | badge menjauh dari kursor (radius 26%) | 300 ms | Footer landing |

`prefers-reduced-motion: reduce` mematikan semua animasi di atas, termasuk `scroll-behavior`, hover lift, dan efek tekan tombol.

---

## 4. Pustaka Komponen & Pola UI

Komponen yang benar-benar diekstrak ke `components/ui` hanya empat: `BrandMark`/`BrandWordmark`, `Reveal`, `Skeleton`, dan `ToastProvider`/`useToast`. Sisanya adalah **pola kelas Tailwind yang diulang** di setiap halaman. Bagian ini mendokumentasikan pola tersebut sebagai komponen de facto.

### 4.1 Tombol

| Varian | Kelas inti | Contoh |
|---|---|---|
| **Primary** | `bg-[#043FA5] text-white hover:bg-[#033285] disabled:opacity-60` | "Jalankan", "Setujui & Terapkan", "Sign in", "Place Order" |
| **Secondary (outline netral)** | `border border-slate-200 bg-white text-slate-700 hover:border-[#043FA5] hover:text-[#043FA5]` | "Audit Toko", "Investigasi Baru", "Refresh" |
| **Soft / Tint** | `border border-[#C7DCFA] bg-[#EEF5FF] text-[#043FA5] hover:bg-[#043FA5] hover:text-white` | "Investigasi", "Copy", "Download CSV Template" |
| **Outline brand** | `border border-[#043FA5] bg-[#EEF5FF] text-[#043FA5]` | "Ubah Kuota & Setujui" |
| **Danger outline** | `border border-rose-200 bg-white text-rose-600 hover:bg-rose-50` | "Tolak" |
| **Danger solid** | `bg-red-700 text-white hover:bg-red-800 font-bold` | "Tolak & Susun Ulang" (hanya di modal) |
| **Warning toggle** | `border border-amber-300 bg-amber-50 text-amber-800` | "Pause" pada aturan promo aktif |
| **Text link** | `text-[#043FA5] font-medium hover:underline` | "Lihat semua", chip prompt cepat |
| **Icon button** | `h-9 w-9 rounded-lg border border-slate-200` | Muat ulang, buka menu mobile |
| **Ghost danger (ikon)** | `p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600` | Hapus bahan/menu |
| **Pill (publik)** | `h-9 rounded-full px-4 text-[13.5px]` | CTA navbar landing |
| **Uppercase CTA (footer)** | `h-11 rounded-[8px] bg-white text-[12px] font-bold uppercase tracking-[0.06em] text-[#043FA5]` | "Get Started" di footer |

**Skala tinggi tombol:** `h-8` (aksi baris), `h-9` (header & toolbar), `h-10` (form portal, CTA kartu), `h-11` (CTA utama, auth, keputusan HITL, stepper), `min-h-[52px]` (bar keranjang mobile).

**State:** loading mengganti ikon dengan `Loader2 animate-spin`; disabled memakai `opacity-45` sampai `opacity-60` (tidak ada perubahan warna lain).

### 4.2 Input & Form

| Varian | Kelas inti | Konteks |
|---|---|---|
| Input auth | `h-11 rounded-[11px] border-slate-200 bg-white px-3.5 text-[14px] focus:border-[#043FA5] focus:ring-2 focus:ring-[#043FA5]/10` | Login, register |
| Input portal | `h-10 rounded-[10px] border-slate-200 bg-[#F8FAFC] px-3 text-xs focus:border-[#043FA5] focus:bg-white` | Katalog, profil, R&D, what-if |
| Input compact | `h-9 rounded-lg bg-[#F8FAFC] text-[13px]` | Tanya Strategi AI |
| Search | Input compact + ikon `Search` absolut di kiri (`pl-8`) | Daftar bahan & menu |
| Stepper angka | Tombol `h-11 w-11 rounded-xl` `−` / `+` mengapit input `h-11 text-center text-base font-semibold tabular-nums` | Cek stok fisik & kuota HITL |
| Stepper keranjang | Tombol `h-8 w-8 rounded-lg` | Storefront |
| Select | Sama dengan input portal | Unit, kategori, alasan waste |
| Range slider | `type="range"` bawaan browser, nilai ditampilkan di kanan label dengan warna brand | What-If |
| Textarea | `rounded-xl bg-[#F8FAFC] p-3 text-sm` | Alasan penolakan |
| Inline edit | Teks harga menjadi tombol, klik → input `w-20 border-[#043FA5]` + tombol centang | Harga bahan di tabel |
| Email capture | Input tanpa border di dalam wadah `rounded-[18px] border p-1.5` + tombol primer menempel | Hero & CTA landing |
| Password | Input + tombol `Eye`/`EyeOff` absolut di kanan | Auth |
| Chip pilihan tunggal | `h-9 rounded-lg border px-3`; aktif `border-[#043FA5] bg-[#EEF5FF] text-[#043FA5]` | Format toko (register), kanal (what-if, landing) |

**Label:** di atas field, `text-[11px]` sampai `text-[12px] font-medium`, warna `#45474D`/`#797C86` (auth, HITL) atau `text-slate-500/600` (portal). Label yang hanya untuk pembaca layar memakai `sr-only`.

**Validasi:** pesan error di bawah field `text-xs text-rose-600`, atau kotak di atas form `rounded-xl border-rose-200 bg-rose-50 text-rose-700`. Validasi dilakukan saat submit, tidak *inline* per ketikan.

### 4.3 Badge & Status

| Pola | Kelas | Contoh |
|---|---|---|
| Badge status | `rounded-md border px-2.5 py-0.5 text-[11px] font-medium` + kelas dari `*_STATUS_META` | "Menunggu Persetujuan", "Aktif di Toko" |
| Badge kategori | `rounded-md border px-2 py-0.5 text-[10px] font-medium` + `CATEGORY_META.badgeClass` | "Main Drinks" |
| Badge tanpa border | `rounded-md px-2 py-0.5 text-[10.5px] font-medium bg-{c}-50 text-{c}-700` | "Promo · Active" |
| Label status teks | `text-[11px] font-medium text-{c}-600/700` tanpa latar | "Kritis", "Aman", "Above Target" |
| Pill hitungan | `rounded-full bg-white/20 px-1.5` di dalam tombol aktif | Chip evaluasi |
| Badge diskon pada gambar | `absolute left-1.5 top-1.5 rounded-md bg-[#043FA5] text-[10px] text-white` | Kartu menu storefront |
| Dot indikator | `h-1.5 w-1.5 rounded-full bg-[#043FA5]` | HITL menunggu di sidebar |

### 4.4 Kartu & Panel

| Pola | Kelas | Fungsi |
|---|---|---|
| **Kartu section** | `rounded-[16px]` atau `rounded-xl border border-slate-200/80 bg-white p-5` | Wadah utama tiap blok konten portal |
| **Header kartu ber-divider** | `flex justify-between border-b border-slate-100 pb-3` | Radar Stok, Matriks Menu |
| **Kartu dalam (inner)** | `rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5` | Item aturan promo, kartu menu katalog, langkah trace |
| **Panel tint info** | `rounded-xl border border-[#C7DCFA] bg-[#EEF5FF]/70 p-3.5` | Penawaran upsell, perlindungan stok bersama |
| **Panel semantik** | `rounded-xl border-{c}-200 bg-{c}-50/50..70 p-3.5` | Audit keamanan (emerald), penyebab waste (amber), kandidat ditolak (red) |
| **Bento (landing)** | `rounded-[22px] border-slate-200/70 bg-[#F4F7FC] p-7 sm:p-8` | Fitur platform |
| **Kartu fitur (landing)** | `rounded-[24px] border-slate-200/70 bg-white p-7 sm:p-10 lg:p-12` + panel ilustrasi `rounded-[18px] bg-[#F4F7FC]` | Capabilities |
| **Hero impact (mobile HITL)** | `rounded-2xl bg-gradient-to-br from-[#6C9BE3] via-[#0E3F9E] to-[#062F86] p-4 text-white` | Dampak laba di atas halaman |
| **Kartu menu storefront** | `card-lift rounded-[16px] border p-3.5`, horizontal di mobile, vertikal di ≥ 640 px | Katalog pembeli |

### 4.5 KPI Bar Tersegmentasi

Pola khas NALARIS (gaya Mercury/Stripe): satu kartu dibagi sel dengan divider, **tanpa sparkline palsu**.

```html
<section class="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 rounded-xl border border-slate-200/80 bg-white">
  <div class="px-5 py-4">
    <p class="text-[12px] text-slate-500">Label</p>
    <p class="mt-1.5 text-[24px] font-semibold tracking-tight tabular-nums text-slate-900">Nilai</p>
    <p class="mt-1 text-[11.5px] text-slate-400">Konteks</p>
  </div>
</section>
```

Dipakai di Ringkasan (4 sel), Katalog (3), Operasional (3), Evaluasi (4), dan mockup hero landing. Nilai berubah warna sesuai kondisi (rose bila ada bahan kritis, amber bila ada peringatan, brand untuk metrik positif).

### 4.6 Navigasi Tab

| Pola | Tampilan | Dipakai di |
|---|---|---|
| **Sidebar item** | `rounded-lg px-2.5 py-2 text-[13.5px]`; aktif `bg-[#EEF4FD] text-[#043FA5] font-medium` | `OwnerLayout` |
| **Segmented sub-tab** | Wadah `inline-flex rounded-lg border bg-white p-1`; item aktif `bg-[#043FA5] text-white rounded-md` | Sub-tab Katalog/R&D, Operasional/Evaluasi |
| **Underline tab** | `gap-6 border-b text-[13px] font-medium`; aktif `text-[#043FA5]` + garis `h-0.5 bg-[#043FA5]` absolut di bawah | Tab dalam Katalog (sticky) dan Operasional |
| **Nested pill (publik)** | Wadah `rounded-full bg-[#F4F7FC] p-1`; aktif `bg-white text-[#043FA5]` | Navbar landing |
| **Chip filter** | `h-8 rounded-lg border px-3 text-[12px]`; aktif solid brand | Kategori storefront |
| **Chip riwayat** | `min-h-[34px] rounded-full border px-3 text-[11px] font-semibold`; aktif solid brand | Riwayat run HITL, pilihan evaluasi |
| **Tab kuadran mobile** | `rounded-md px-2.5 py-1 text-xs`; aktif solid brand, scroll horizontal | Matriks menu < 768 px |

### 4.7 Disclosure (Accordion)

Komponen lokal `DisclosureSection` di `AgentHitlPage`:

- Header tombol penuh `min-h-[44px] px-5 py-4`, judul `text-[14px] font-semibold` + subjudul `text-[12px] text-slate-500`, ikon `ChevronDown` berputar 180° (200 ms).
- `aria-expanded` dan `aria-controls` lengkap.
- Isi muncul dengan `.animate-pop`, **tertutup secara default**.
- Varian ringan (tanpa kartu) dipakai untuk "Notifikasi webhook (opsional)".

### 4.8 Tabel

- `w-full text-xs tabular-nums`, dibungkus `overflow-x-auto` dengan `min-w-[520px]` sampai `min-w-[640px]` agar bisa digeser di mobile.
- Header `text-[11px] font-medium text-slate-500`, latar opsional `bg-slate-50` / `bg-[#FAFBFD]`, `border-b border-slate-200`.
- Baris `divide-y divide-slate-100`, sel `py-2.5` sampai `py-3`.
- Kolom angka rata kanan. Sel pertama dua baris: nama tebal + kode abu `text-[11px] text-slate-400`.

### 4.9 Progress Bar

- Track `h-1.5 rounded-full bg-slate-100` (Radar Stok) atau `h-2`/`h-2.5` (landing).
- Isi berwarna status: brand (aman), `rose-500` (kritis), `slate-400` (diblokir). Lebar minimum 6% agar selalu terlihat.
- Varian landing memakai gradien `from-[#043FA5] to-[#60A5FA]`.

### 4.10 Timeline (Jejak Analisis)

- `<ol>` dengan garis kiri `border-l-2 border-[#C7DCFA] pl-4`.
- Nomor langkah: lingkaran `h-5 w-5 bg-[#043FA5] text-[10px] font-bold text-white border-2 border-white`.
- Tiap langkah adalah kartu dalam `bg-[#F8FAFC]`: judul `text-xs font-semibold`, daftar fakta dengan bullet titik `#73A6E9`, alasan dipisah garis atas `text-[11px] text-slate-500`.
- Teks dari backend dibersihkan dari karakter em-dash lewat `sanitizeDisplayText()` (diganti koma).

### 4.11 Toast

- Posisi `fixed bottom-5 right-5`, lebar `max-w-sm`, maksimal 4 toast (yang lama terbuang), durasi default 5,2 detik, `aria-live="polite"`.
- Kartu `rounded-2xl border bg-white p-4` + shadow biru.
- Varian: `success` (ikon `CheckCircle2` brand dengan animasi pop), `info` (ikon `Info` brand), `warning` (ikon amber), `error` (ikon merah). Border mengikuti varian.
- Judul selalu `text-sm font-semibold text-[#043FA5]` apa pun variannya. Deskripsi `text-xs text-slate-600`. Aksi opsional berupa link teks.

### 4.12 Modal, Bottom Sheet & Drawer

| Pola | Detail |
|---|---|
| **Modal/Sheet adaptif** | Overlay `bg-slate-950/55 backdrop-blur-[2px]`. Mobile: menempel di bawah `rounded-t-3xl`. ≥ 640 px: di tengah `rounded-2xl max-w-md`. Header dengan divider dan tombol `X`. Dipakai untuk "Tolak Rekomendasi". |
| **Bottom sheet keranjang** | `max-h-[85vh] overflow-y-auto rounded-t-3xl`, *grab handle* `h-1 w-10 bg-slate-300`, overlay `bg-slate-950/60`. |
| **Drawer navigasi** | Panel kiri `w-60 bg-white shadow-xl`, overlay `bg-slate-950/40`, ditutup dengan klik overlay atau tombol `X`. |
| **Sticky bottom bar** | HITL: `fixed bottom-0 border-t bg-white/95 backdrop-blur-sm p-3` berisi `Tolak` + `Setujui & Terapkan`. Storefront: tombol mengambang `fixed inset-x-4 bottom-4 rounded-2xl bg-[#043FA5] shadow-lg` berisi jumlah item dan total. |

### 4.13 Skeleton, Empty State, Error State

| State | Pola |
|---|---|
| **Loading** | `<Skeleton>` (`.app-skeleton` shimmer biru) yang meniru bentuk konten akhir: kotak header, grid kartu dengan rasio kolom yang sama. Spinner `Loader2` hanya di dalam tombol. |
| **Empty (kartu besar)** | Kartu putih `p-8`/`p-10 text-center`, ikon lucide `h-10 w-10 text-slate-300`, judul `text-base`/`text-lg font-semibold`, deskripsi `text-xs text-slate-500`, satu CTA primer menuju halaman sumber. |
| **Empty (dalam kartu)** | `rounded-xl border border-dashed border-slate-200 bg-[#F8FAFC] p-5..6 text-center text-xs text-slate-500` |
| **Empty positif** | Teks biasa yang menenangkan, misalnya "Belum ada stok kritis atau kebocoran margin. Toko dalam kondisi aman." |
| **Onboarding (toko kosong)** | Ringkasan mengganti seluruh konten dengan 2 kartu jalur awal: "R&D Menu Baru" (CTA primer) dan "Katalog & Spreadsheet" (CTA sekunder). |
| **Error halaman** | Kartu `border-rose-200`, ikon `AlertTriangle`/`AlertCircle` rose, judul singkat, tombol "Coba Lagi" primer. |

### 4.14 Grafik (Recharts)

| Grafik | Halaman | Konfigurasi khas |
|---|---|---|
| Scatter 4 kuadran | Ringkasan | Tinggi 360 px, dua `ReferenceLine` putus-putus sebagai batas kuadran, warna titik per kuadran, stroke tebal untuk Traffic Driver, tooltip kartu kustom, `isAnimationActive={false}` |
| Bar sebelum vs sesudah | Strategi AI | Tinggi 176 px, sudut atas `radius 6`, gridline horizontal saja, sumbu tanpa garis, tick `Rp` disingkat `k` |
| Area sensitivitas | Operasional (What-If) | Stroke `#043FA5` 2 px, isi `#9EC1EB` |
| Bar CSS (mockup) | Landing | Div dengan tinggi persentase dan gradien, bukan Recharts |

Semua tooltip kustom memakai kartu putih `rounded-xl border` + `shadow-md`/`shadow-lg` dengan angka `tabular-nums`.

### 4.15 Identitas Merek

- **`BrandMark`**: kotak gradien biru `rounded-xl` berisi ikon garis tren naik dengan titik di ujung (SVG inline, stroke 2.2). Ukuran 24 sampai 36 px.
- **`BrandWordmark`**: `BrandMark` + teks "NALARIS" `font-extrabold text-[#043FA5]` + subjudul `text-[11px]`. Dipakai di header storefront.
- **Wordmark huruf kecil** "nalaris" `font-semibold tracking-[-0.03em]` dipakai di navbar publik, auth, dan sidebar.
- **Footer**: wordmark raksasa `NALARIS` warna `#F4F7FC` di atas biru brand, dengan 3 badge mengambang miring (`FEFO Sync`, `MARGIN +18%`, `QR Storefront`) yang menghindari kursor, dan tepi atas bergelombang (*scalloped*) dari SVG.

---

## 5. Kerangka Layout

### 5.1 `PublicLayout` (Landing)

```
┌───────────────────────────────────────────────┐
│ Navbar: [logo nalaris] [pill nav 4] [Sign in][Get started] │  ← h-68, putih, full width
└───────────────────────────────────────────────┘
        ↓ scroll > 24 px
   ╭──────────────────────────────────────╮
   │ Navbar pill mengambang biru 95% + blur │  ← h-60, lebar 92% → 68%, radius 32
   ╰──────────────────────────────────────╯
│ <Outlet /> (pt-68)                              │
│ Footer biru: 3 kolom link + form email          │
│              wordmark raksasa interaktif        │
│              bar legal                          │
```

Di mobile, nav berubah menjadi tombol `Menu` bulat yang membuka dropdown kartu putih `rounded-2xl`.

### 5.2 Auth (Login & Register)

Layar penuh putih dengan radial gradien biru lembut di atas. Top bar: logo kiri, tombol "Back to home" kanan. Kartu tengah `rounded-[22px]` berisi judul tengah, form, dan (khusus login) blok **"1-Click Store Access"** berisi dua kartu toko contoh (Kopi Ruang Rasa, Roti Wangi Bakery). Footer hak cipta di bawah.

### 5.3 `OwnerLayout` (Portal)

```
Desktop ≥ 1024 px                          Mobile < 1024 px
┌──────────┬────────────────────────┐      ┌──────────────────────────┐
│ Sidebar  │ [sub-tab segmented]    │      │ [≡] Nama Toko  Halaman Toko│ ← topbar h-14
│ w-56     │ <Outlet/>              │      ├──────────────────────────┤
│ fixed    │ max-w-1200             │      │ <Outlet/>                 │
│          │                        │      │                           │
│ logo     │                        │      └──────────────────────────┘
│ toko     │                        │      Drawer kiri w-60 saat ≡ diklik
│ 4 menu   │                        │
│ ──────── │                        │
│ Halaman  │                        │
│ Toko ↗   │                        │
│ ──────── │                        │
│ user     │                        │
│ Keluar   │                        │
└──────────┴────────────────────────┘
```

Kanvas `#F8FAFC`. Setiap pergantian rute memicu `.animate-page` karena `<main>` di-*key* dengan pathname.

### 5.4 Storefront

Header sticky `h-16` (wordmark + nama toko & kota, badge jenis usaha). Banner promo aktif tint biru di atas grid. Desktop 8/4: grid menu kiri, cart sidebar sticky `top-24` kanan. Mobile: tombol keranjang mengambang + bottom sheet.

---

## 6. Inventaris Layar

### 6.1 Landing (`/`)

| # | Section | Isi & pola |
|---|---|---|
| 1 | Hero | H1 editorial, lead, form email, catatan kecil. Di bawahnya **mockup dashboard dalam bingkai browser macOS** yang interaktif: KPI bar, bar chart CSS 8 hari, dan simulator margin mini (pilih kanal, toggle "lonjakan harga susu", margin dihitung langsung). |
| 2 | Strip format bisnis | 5 ikon + label jenis usaha, hover berubah brand. |
| 3 | Platform (`#platform`) | Bento 2×2 berlatar `#F4F7FC`, tiap kartu punya ilustrasi UI mini (daftar batch, bar margin, kartu ML, alur storefront). |
| 4 | Capabilities (`#capabilities`) | 3 kartu fitur putih bergantian kiri/kanan: visibilitas real-time, kontrol HITL, Strategi AI & R&D. Daftar poin dengan ikon `Check`. |
| 5 | Metrik | 4 angka besar biru (`<5ms`, `7`, `5`, `100%`). |
| 6 | Channels (`#ecosystem`) | Teks kiri 5/12 + grid 16 tile integrasi kanan dengan tile tengah "NALARIS" solid biru. |
| 7 | How it works (`#how-it-works`) | 3 kartu bernomor dengan visual mini. |
| 8 | CTA akhir | Banner gradien biru muda `rounded-[26px]` + form email. |

Bahasa: **Inggris penuh**.

### 6.2 Login & Register

- **Login:** email, password (toggle lihat), tombol "Sign in", lalu "1-Click Store Access" ke dua toko bawaan. Error ditampilkan di kotak rose di atas form. Sukses → toast + redirect ke `/dashboard`.
- **Register:** nama toko, email (dapat diisi dari query `?email=` hasil form landing), password, dan chip "Store format" (5 pilihan). Bahasa: Inggris.

### 6.3 Ringkasan (`/dashboard`)

**Tujuan:** kondisi toko hari ini dalam satu pandangan + satu jalur cepat ke analisis AI.

1. **Header:** "Ringkasan" + nama toko + jam WIB (diperbarui tiap 30 detik). Aksi kanan: "Tinjau Persetujuan" (primer, muncul hanya bila ada HITL menunggu), "Audit Toko" (sekunder), muat ulang (ikon).
2. **KPI bar 4 sel:** Menu Aktif, Bahan Kritis, Peringatan Aktif, **Nilai Stok Berisiko Waste**.
3. **Baris 5/7:** kartu "Tanya Strategi AI" (input + "Jalankan" + 2 prompt cepat sebagai link) | kartu "Perlu Ditindaklanjuti" (default 2 anomali, tombol soft "Investigasi" per baris, "Lihat semua").
4. **Baris 5/7:** "Radar Stok" (default 5 bahan paling kritis, diurutkan Kritis → Diblokir → Aman lalu nilai risiko; kalimat awam seperti "Cukup 19 hari, kedaluwarsa dalam 4 hari") | "Matriks Menu (Kasavana-Smith)" scatter + legenda (desktop) atau tab kuadran + daftar (mobile).
5. **Peluang Pasar:** 3 tren R&D (hanya dimuat bila toko belum punya menu).
6. **Onboarding:** bila menu dan stok kosong, baris 3 sampai 5 diganti 2 kartu jalur awal.

Bahasa: **Indonesia**.

### 6.4 Strategi AI / HITL (`/agent/:runId`)

**Tujuan:** pemilik memahami rekomendasi lalu memutuskan dalam waktu singkat.

- **Header:** "Strategi AI" + badge status + badge "Hasil Susun Ulang" (bila hasil replan), teks pemicu dalam tanda kutip, tombol "Investigasi Baru". Di bawahnya chip 5 run terakhir ("Stok Berlebih · a1b2c", "Harga Naik · …", "Cek Cepat · …").
- **Mode Baca Saja:** panel tint biru "Mode Baca Saja • Halaman Toko Tidak Berubah" + ringkasan jawaban + jejak tool.
- **Mode rekomendasi (grid 7/5):**
  - *Mobile saja:* kartu hero gradien biru "Asumsi Simulasi" dengan angka `+Rp…` besar.
  - **Kolom kiri:** kartu utama (eyebrow mode, headline biru `font-extrabold`, chip jam aktif, ringkasan bisnis, panel penawaran upsell, panel **keamanan margin 4 kanal** berwarna emerald/amber/rose, panel **audit keamanan** "Skor x/100 · n/n lolos" dengan chip tiap guardrail). Lalu info "Bukan menu penarik pelanggan" (kondisional). Lalu 3 disclosure tertutup: **Jejak Analisis**, **Kandidat Ditolak**, **Draf PO Restok**.
  - **Kolom kanan (sticky `top-6`):** kartu **Proyeksi Sebelum vs Sesudah** (badge amber "Skenario Simulasi", bar chart, tabel skenario) → kartu **Cek Stok Fisik 1 Menit & Kuota** (panel perlindungan stok bersama 3 kolom, stepper stok fisik dengan peringatan rose yang mengunci tombol setujui, stepper kuota ±5 dengan "Saran: n") → kartu **Keputusan Pemilik** (3 tombol bertingkat + disclosure webhook) atau kartu hasil keputusan (ikon status, alasan/kuota akhir, "Buka Halaman Toko" + "Evaluasi Hari+3").
- **Mobile:** sticky bottom bar `Tolak` | `Setujui & Terapkan`; konten diberi `pb-24` agar tidak tertutup.
- **Modal Tolak:** textarea alasan wajib (min 3 karakter), chip "Kecualikan menu saat menyusun ulang", tombol "Tolak Saja" (outline) dan "Tolak & Susun Ulang" (merah solid).
- **Polling:** saat status `RUNNING`, data di-refetch tiap 800 ms.

Bahasa: **Indonesia**.

### 6.5 Katalog & Stok (`/catalog`)

- **Header** "Catalog & Stock" + KPI bar 3 sel (Tracked Ingredients, Active Menu SKUs, Avg Contribution Margin).
- **Underline tab sticky** (`top-14` di mobile, `top-0` di desktop, latar blur): `Ingredients & Stock (n)`, `Menus & Recipes (n)`, `Store Profile`.
- **Tab Ingredients:** kartu impor massal (unggah Excel/CSV, tempel URL Google Sheets, unduh templat, tabel pratinjau yang dapat diedit) → grid 8/4: tabel bahan dengan pencarian, edit harga *inline*, hapus; sub-bagian **Expired Stock & Waste Analysis** (badge total kerugian, kartu amber "Top cause" + tips, dropdown alasan per batch dengan 5 kategori) | form "Add Raw Ingredient" dan "Restock New Batch".
- **Tab Menus:** grid kartu menu 2 kolom (badge kategori, mini grid Price/HPP/Margin) | form "Add New Menu" **sticky** `top-16` dengan scroll internal dan penyusun resep (BOM).
- **Tab Profile:** form profil toko, kartu storefront publik (URL + Copy + QR 112 px + "Open Storefront" + "Download QR PNG"), kartu impor POS CSV.

Bahasa: **Inggris**.

### 6.6 R&D Menu Baru (`/rnd`)

- **Header** "R&D Lab" + tombol kembali ke Katalog.
- **Brief form** (grid 6/2/2/2): Concept goal, Target Price, Target Margin, tombol "Generate".
- **Market Trends:** grid 3 kolom ber-divider; klik tren mengisi brief (state terpilih: `bg-[#EEF5FF]/70 ring-1 ring-inset`). Label momentum berwarna (Fast Rising emerald, High Demand brand, Emerging amber).
- **Hasil:** "3 Ready-to-Test Concepts", banner amber peluang stok berlebih, 3 kartu konsep: nama & harga dapat diedit, grid ekonomi (Price/HPP/Margin), daftar BOM dengan badge "In Stock"/"New Item", tombol "Apply to Store Catalog" yang berubah menjadi status emerald "Published to Catalog".

Bahasa: **Inggris**.

### 6.7 Operasional (`/operations`)

- **Header** "Operations" + tombol "Refresh".
- **Underline tab:** `Live Rules & Receipts`, `What-If Simulator`, `Local ML Models`.
- **Live:** KPI bar 3 sel → grid 5/7: daftar aturan promo/upsell dengan badge status dan tombol Pause (amber) / Resume (primer) | tabel 25 struk terakhir (ID mono biru, item, badge kanal, total).
- **What-If (5/7):** pilih menu, 4 kartu kanal (label + fee), slider kenaikan biaya bahan, slider penyesuaian harga, input voucher | header hasil dengan badge "Optimal Price", 4 sel metrik, kurva area sensitivitas. Perhitungan instan di klien (`whatIfEngine.ts`).
- **ML:** banner tint biru (`engineLabel` + "n ms · Rp0 LLM") → grid 7/5: tabel prakiraan Holt-Winters 7 hari | daftar lift *market basket* + detektor anomali Z-Score & MAD.

Bahasa: **Inggris**.

### 6.8 Evaluasi (`/evaluations`)

- **Header** "Evaluations" + tombol primer "Export PDF".
- KPI bar 4 sel telemetri langsung.
- Catatan kecil berikon amber: "Day+3 Post-Execution Evaluation (Simulated Benchmark)…".
- Chip pemilih evaluasi (headline + badge Overstock/Cost-Spike).
- Grid 2×2 kartu metrik (`stagger-grid`): label, status (Above Target / Watch / On Track), kolom "Projected" vs "Day+3 Benchmark".
- Kartu status anti-kanibalisasi (hijau/amber) + tombol "Open Storefront".

Bahasa: **Inggris**.

### 6.9 Storefront Pembeli (`/toko/:slug`)

- Header sticky dengan wordmark + nama toko & kota, badge jenis usaha.
- Banner "Active store promos" berisi chip promo (judul, potongan, jam).
- Judul "{Toko} Menu" + "n of m items" + chip filter kategori.
- Grid kartu menu 1/2/3 kolom: tile ikon kategori berwarna (bukan foto), badge diskon, harga brand + harga coret, tombol `+` yang berubah menjadi stepper tint biru.
- **Keranjang:** daftar item dengan stepper, **kartu "Bundle Offer"** (sisa kuota "n / m left", harga tambahan, tombol "Add Offer" / "Added (Remove)") yang muncul hanya bila item jangkar ada di keranjang dan kuota masih tersedia, total, "Place Order".
- **Konflik kuota:** respons `409` → toast warning "Kuota promo habis", upsell dilepas otomatis, data disegarkan.

Bahasa: **campuran** (mayoritas Inggris, tombol mobile "Lihat Keranjang" dan toast dalam Indonesia).

---

## 7. Alur UX & Pola Interaksi

### 7.1 Siklus Inti

```
Ringkasan ──(Investigasi / Tanya AI / Audit Toko)──▶ Strategi AI (RUNNING, polling 800 ms)
                                                        │
                       ┌────────────────────────────────┼──────────────────────────────┐
                       ▼                                ▼                              ▼
             Setujui & Terapkan              Ubah Kuota & Setujui                    Tolak
                       │                                │                    ┌─────────┴──────────┐
                       └───────────────┬────────────────┘              Tolak Saja        Tolak & Susun Ulang
                                       ▼                                    │                    │
                       Toast sukses + aturan aktif di Storefront      Toast warning     Toast info + pindah
                                       │                                               ke run baru (replan)
                                       ▼
                     Storefront: upsell muncul, kuota berkurang tiap checkout
                                       │
                                       ▼
                         Evaluasi Hari+3 (proyeksi vs benchmark)
```

### 7.2 Pola yang Konsisten

| Pola | Implementasi |
|---|---|
| **Human-in-the-loop** | Tidak ada perubahan ke toko publik tanpa klik pemilik. Panel keputusan dipisah jelas dari analisis. |
| **Progressive disclosure** | Jejak analisis, kandidat ditolak, draf PO, dan webhook tertutup secara default. Radar stok dan anomali menampilkan sebagian dengan "Lihat semua". |
| **Guardrail di UI** | Tombol setujui terkunci (`disabled`) bila stok fisik tidak cukup, disertai alasan berwarna rose. Alasan penolakan wajib diisi. |
| **Satu aksi primer per konteks** | Tiap kartu biasanya punya tepat satu tombol solid biru. Aksi lain berupa outline, soft, atau link. |
| **Umpan balik instan** | Setiap mutasi berakhir dengan toast. Query terkait di-invalidate agar angka di halaman lain langsung benar. |
| **Konteks simulasi selalu dilabeli** | "Skenario Simulasi" (badge amber), "Asumsi Simulasi" (hero mobile), "Simulated Benchmark" (evaluasi). |
| **Bahasa awam untuk stok** | `describeStockRunway()` mengubah DOI/DTE menjadi kalimat. Kode alasan backend dipetakan lewat `REJECTION_REASON_LABELS`. Kode teknis disimpan di atribut `title` (tooltip). |
| **Kesinambungan antarhalaman** | Toast dapat membawa link aksi. Hasil keputusan menautkan ke Storefront dan Evaluasi. Empty state selalu menunjuk ke halaman sumber data. |
| **Data cache** | React Query `staleTime` 60 detik, `refetchOnWindowFocus: false`, retry 1. Tombol muat ulang manual tersedia di Ringkasan dan Operasional. |

### 7.3 Aturan Workspace yang Sudah Dipatuhi

- Tidak ada label/tombol "Demo" atau "Mode Demo" di UI.
- Tidak ada banner status fallback/engine internal.
- Tidak ada ikon sparkle atau estetika neon.
- Tombol primer seluruhnya biru `#043FA5` (tidak ada tombol primer hitam).
- Teks dari backend disaring dari em-dash sebelum ditampilkan di HITL.

---

## 8. Microcopy, Bahasa & Format Data

### 8.1 Peta Bahasa per Layar

| Layar | Bahasa dominan | Contoh |
|---|---|---|
| Sidebar & sub-tab | Indonesia | "Ringkasan", "Katalog & Stok", "Keluar" |
| Ringkasan | Indonesia | "Perlu Ditindaklanjuti", "Radar Stok" |
| Strategi AI | Indonesia | "Setujui & Terapkan", "Cek Stok Fisik 1 Menit & Kuota" |
| Katalog | **Inggris** | "Catalog & Stock", "Add Raw Ingredient", "Save Changes" |
| R&D | **Inggris** | "R&D Lab", "Generate", "Apply to Store Catalog" |
| Operasional | **Inggris** | "Operations", "Pause/Resume", "What-If Simulator" |
| Evaluasi | **Inggris** | "Evaluations", "Above Target", "Export PDF" |
| Storefront | Campuran | "Place Order" berdampingan dengan "Lihat Keranjang" |
| Landing & Auth | Inggris | "Get started", "Sign in" |
| Label di `formatters.ts` | Campuran | `RUN_STATUS_META` Indonesia, `RULE_STATUS_LABELS` & `INVENTORY_STATUS_LABELS` Inggris |

### 8.2 Gaya Penulisan yang Terlihat

- Kalimat pendek, kata kerja di depan untuk tombol ("Jalankan", "Investigasi", "Buka Halaman Toko").
- Pemisah informasi memakai titik tengah `·` ("12 bahan · 3 kritis").
- Placeholder memberi contoh konkret dengan awalan "mis." atau "e.g." ("mis. \"Harga susu naik 20%, cari bundel aman\"").
- Empty state menjelaskan langkah berikutnya, bukan hanya "tidak ada data".

### 8.3 Format

| Data | Format | Contoh |
|---|---|---|
| Rupiah portal | `formatRp` | `Rp542.000` |
| Rupiah landing | `formatIdr` lokal / string statis | `Rp 24.000`, `Rp 14.82M` (dengan spasi dan singkatan Inggris) |
| Persen | `formatPct` | `3,95%` |
| Jam aktif | `formatHourRange` | `14:00–17:00 WIB` atau `All day (08:00–22:00)` |
| Jam dinding | `formatWibClock` | `Fri, 26 Dec 2026 · 10:15 WIB` (nama hari & bulan Inggris) |
| Tick grafik | `k` | `24k` |

---

## 9. Perilaku Responsif

| Breakpoint Tailwind | Perubahan utama |
|---|---|
| default (< 640 px) | Satu kolom; KPI bar 2 kolom; kartu menu storefront horizontal (ikon 64 px kiri); modal menjadi bottom sheet; tabel digeser horizontal |
| `sm` (≥ 640 px) | KPI bar 3 sampai 4 kolom sejajar; kartu menu storefront vertikal; modal di tengah layar; form email landing sebaris |
| `md` (≥ 768 px) | Navbar publik penuh (pill nav + CTA); scatter matriks menu tampil (tab kuadran disembunyikan); `Reveal` dapat bergeser dari kiri/kanan |
| `lg` (≥ 1024 px) | Sidebar tetap `w-56` menggantikan topbar + drawer; grid 12 kolom aktif; panel keputusan HITL desktop tampil dan sticky bottom bar hilang; cart sidebar storefront tampil; form tambah menu menjadi sticky |
| `xl` (≥ 1280 px) | Grid menu storefront 3 kolom; konsep R&D 3 kolom; navbar pill publik menyempit hingga 68% |

**Komponen yang berganti bentuk** (bukan hanya berpindah posisi):

| Desktop | Mobile |
|---|---|
| Sidebar tetap | Topbar `h-14` + drawer kiri |
| Scatter chart 4 kuadran | Tab kuadran + daftar |
| Panel "Keputusan Pemilik" | Sticky bottom bar 2 tombol (tanpa "Ubah Kuota" dan webhook) |
| Headline di kartu utama HITL | Kartu hero gradien dengan angka dampak |
| Cart sidebar | Tombol keranjang mengambang + bottom sheet |
| Pill nav landing | Tombol menu + dropdown kartu |

---

## 10. Aksesibilitas

### 10.1 Yang Sudah Baik

- `aria-current="page"` pada item sidebar dan sub-tab.
- `aria-expanded` + `aria-controls` pada disclosure dan panel webhook.
- `aria-label` pada tombol ikon di layout, HITL, dan Katalog ("Buka navigasi", "Kurangi stok", "Hapus {nama}").
- Label `sr-only` untuk input tanpa label visual (form email, prompt AI).
- `aria-live="polite"` pada wadah toast; `aria-hidden` pada elemen dekoratif.
- Target sentuh 44 px pada stepper dan tombol keputusan HITL, disclosure `min-h-[44px]`.
- `prefers-reduced-motion` dihormati secara menyeluruh.
- Warna status selalu didampingi teks ("Kritis", "Aman", "Risiko Rugi · Hindari"), bukan warna saja.

### 10.2 Celah yang Ditemukan

| # | Celah | Lokasi |
|---|---|---|
| A-1 | Tidak ada `focus-visible` ring pada tombol dan link. Hanya input auth yang punya `focus:ring`. Navigasi keyboard sulit dilihat. | Seluruh portal & storefront |
| A-2 | Stepper keranjang `h-8 w-8` (32 px) di bawah target sentuh 44 px dan tanpa `aria-label`. Tombol tutup bottom sheet keranjang juga tanpa `aria-label`. | `StorefrontPage` |
| A-3 | Teks meta `text-[10px]`/`text-[11px] text-slate-400` (`#94A3B8` di atas putih, rasio kontras sekitar 2,6:1) di bawah WCAG AA 4,5:1. | Sub-teks KPI, kode bahan, caption |
| A-4 | Drawer dan modal tidak mengunci fokus (*focus trap*), tidak menutup dengan `Esc`, dan tidak memakai `role="dialog"`. | `OwnerLayout`, modal Tolak, sheet keranjang |
| A-5 | `<html lang="en">` padahal portal berbahasa Indonesia. | `index.html` |
| A-6 | Kode teknis hanya tersedia lewat atribut `title`, yang tidak terjangkau di layar sentuh. | Tooltip upsell, Traffic Driver, guardrail |

---

## 11. Temuan Inkonsistensi & Rekomendasi

### 11.1 Status Blueprint vs Implementasi

| Rencana di `ui-ux-blueprint.md` | Status |
|---|---|
| Sidebar dirampingkan menjadi 4 menu alur kerja | ✅ Selesai |
| KPI token diganti "Nilai Stok Berisiko Waste" | ✅ Selesai |
| Radar Stok default 5 bahan + "Lihat semua" + bahasa awam | ✅ Selesai |
| Progressive disclosure 2 lapis di HITL | ✅ Selesai |
| Sticky bottom decision bar mobile | ✅ Selesai |
| Matriks menu menjadi tab kuadran di mobile | ✅ Selesai |
| Bahasa Indonesia penuh di seluruh UI | ⚠️ Baru Ringkasan, Strategi AI, dan navigasi |
| Banner kuning permanen "DATA SIMULASI HARI+3" di Evaluasi | ⚠️ Hanya baris teks kecil berikon amber |
| Bar simulasi jam operasional bergaris putus-putus di Storefront | ❌ Belum ada |
| Tab ML diberi label "Statistik Lanjutan" | ❌ Masih "Local ML Models" |
| Gaya bar hierarki 1 tugas utama di atas lipatan (kartu prioritas Watchdog) | ⚠️ Diwujudkan sebagai kartu "Perlu Ditindaklanjuti" sejajar dengan "Tanya Strategi AI", belum satu kartu prioritas tunggal |

### 11.2 Inkonsistensi Visual & Teknis

| Kode | Temuan | Dampak | Rekomendasi |
|---|---|---|---|
| **R-01** | Bahasa campur: 4 halaman portal + storefront masih Inggris, sementara navigasi Indonesia. Contoh: sidebar "Katalog & Stok" membuka halaman berjudul "Catalog & Stock". | Terasa setengah diterjemahkan, membingungkan pengguna pertama | Terjemahkan judul, tab, tombol, dan label di Katalog, R&D, Operasional, Evaluasi, Storefront, serta `RULE_STATUS_LABELS`, `INVENTORY_STATUS_LABELS`, `EVALUATION_STATUS_LABELS`, `CATEGORY_META`, `QUADRANT_META.shortLabel` |
| **R-02** | Mockup sidebar di hero landing masih 7 menu lama ("Catalog & FEFO", "R&D Lab", "Live Operations", "Evaluations"). | Tidak sesuai produk nyata saat juri membandingkan | Samakan dengan 4 menu `OwnerLayout` |
| **R-03** | Landing menyebut "5 Finance & risk guardrails", sedangkan HITL menampilkan 6 guardrail (termasuk perlindungan stok bersama). | Klaim tidak konsisten | Ubah menjadi 6 |
| **R-04** | Token Tailwind `primary`, `canvas`, `secondary`, `accent` didefinisikan tetapi hampir tidak dipakai. Hex ditulis langsung 282 kali untuk `#043FA5`. | Perubahan warna brand harus menyentuh puluhan file | Tambahkan token `primary-hover`, `primary-tint`, `primary-border`, `ink`, `ink-muted`, lalu ganti hex bertahap ke `bg-primary`, `hover:bg-primary-hover`, dst. |
| **R-05** | Plus Jakarta Sans dimuat dan dijadikan `font-sans`, tetapi `body` dan `PublicLayout` memaksa Inter. | Muatan font terbuang, identitas tipografi tidak sesuai blueprint | Pilih satu: jadikan Plus Jakarta Sans font utama di `body`, atau hapus dari `<link>` Google Fonts |
| **R-06** | Dua sistem warna teks (`slate-900/500/400` vs `#041319/#45474D/#797C86`) bercampur, bahkan dalam satu halaman (HITL). | Abu-abu tampak sedikit berbeda antarkartu | Standarkan ke satu set token `ink` (lihat R-04) |
| **R-07** | Tiga warna kanvas (`#F8FAFC` portal, `#F4F7FC` loading/token, `#FAFBFD` body/storefront). Kilatan warna terlihat saat transisi skeleton ke konten. | Inkonsistensi halus | Pakai satu kanvas portal dan satu kanvas publik |
| **R-08** | 20 variasi radius, termasuk `rounded-[10px]`, `[11px]`, `[12px]`, `[13px]` untuk elemen serupa. Kartu section memakai `rounded-xl` dan `rounded-[16px]` bergantian. | Tepi kartu berbeda tipis antarhalaman | Tetapkan skala 6 tingkat: `sm 6`, `md 10`, `lg 12`, `xl 16`, `2xl 22`, `full` |
| **R-09** | Kelas `shadow-xs` (10×) dan `bg-white/12` (1×) tidak ada di Tailwind 3.4 sehingga tidak menghasilkan CSS. | Bayangan/latar yang diniatkan tidak muncul | Tambahkan `boxShadow.xs` di config, dan ganti `bg-white/12` menjadi `bg-white/10` atau `bg-white/[.12]` |
| **R-10** | Kartu lama di HITL masih memakai `rounded-2xl border-slate-200 shadow-sm` dan judul `text-sm font-bold text-[#043FA5]`, berbeda dari kartu baru `rounded-[16px] border-slate-200/80` tanpa shadow. | Dua generasi gaya dalam satu layar | Samakan ke gaya kartu section baru |
| **R-11** | Warna merah bercampur `red-*` dan `rose-*`, serta hijau bercampur `green-*` dan `emerald-*` (kartu anti-kanibalisasi). | Nuansa sedikit berbeda | Kunci ke `rose` dan `emerald` |
| **R-12** | Toast selalu berjudul biru, termasuk varian error dan warning. | Sinyal bahaya melemah | Warnai judul sesuai varian (rose untuk error, amber untuk warning) |
| **R-13** | Panel "Mode Baca Saja • …" memakai `•`, sementara pemisah lain memakai `·`. Jam memakai en-dash `–` di `formatHourRange`, dan `formatWibClock` memakai nama hari/bulan Inggris. | Detail tipografi tidak seragam | Pakai `·` di semua pemisah, tanda hubung biasa untuk rentang jam, dan `id-ID` untuk tanggal |
| **R-14** | Format Rupiah landing (`Rp 24.000`, `Rp 14.82M`) berbeda dengan portal (`Rp24.000`). | Inkonsistensi antara pemasaran dan produk | Gunakan `formatRp` di landing, singkatan "jt" bila perlu |
| **R-15** | Pola tombol, input, kartu, badge, tab, dan KPI bar disalin ulang di tiap halaman (tidak ada komponen `Button`, `Card`, `Badge`, `Tabs`, `StatBar`). Komponen `DisclosureSection` terkunci di dalam `AgentHitlPage`. | Mudah melenceng seperti R-08 sampai R-11 | Ekstrak ke `components/ui/` dengan varian, mulai dari `Button`, `Card`, `Badge`, `StatBar`, `UnderlineTabs`, `Disclosure`, `EmptyState` |
| **R-16** | Kartu menu storefront memakai tile ikon kategori, bukan foto. | Fungsional tetapi kurang menggugah selera untuk pembeli | Siapkan foto seragam rasio 1:1 atau 4:3 dengan tile ikon sebagai fallback |
| **R-17** | Celah aksesibilitas A-1 sampai A-6. | Pengguna keyboard dan pembaca layar terhambat | Tambahkan `focus-visible:ring-2 focus-visible:ring-[#043FA5]/30` pada resep tombol, perbaiki stepper storefront, tambahkan focus trap + `Esc`, ubah `lang="id"` |

### 11.3 Urutan Prioritas yang Disarankan

| Prioritas | Item | Alasan |
|---|---|---|
| **P0** | R-01, R-02, R-03 | Langsung terlihat saat presentasi dan rekaman video |
| **P1** | R-09, R-12, R-17 (A-1, A-2, A-5) | Perbaikan kecil dengan efek nyata |
| **P1** | Banner simulasi Evaluasi & bar jam operasional Storefront (11.1) | Melengkapi blueprint |
| **P2** | R-04, R-05, R-06, R-07, R-08, R-15 | Fondasi jangka panjang agar konsistensi terjaga otomatis |
| **P3** | R-10, R-11, R-13, R-14, R-16 | Penghalusan |

---

## 12. Lampiran: Resep Kelas Siap Pakai

Resep berikut adalah bentuk paling dominan di kode saat ini. Gunakan sebagai acuan sampai komponen diekstrak (R-15).

```text
Judul halaman      text-[22px] font-semibold tracking-[-0.02em] text-slate-900
Subjudul halaman   mt-0.5 text-[12.5px] text-slate-500
Kartu section      rounded-[16px] border border-slate-200/80 bg-white p-5
Judul kartu        text-[14px] font-semibold text-slate-900
Kartu dalam        rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5
Panel info         rounded-xl border border-[#C7DCFA] bg-[#EEF5FF]/70 p-3.5
Eyebrow            text-[11px] font-semibold uppercase tracking-wide text-[#043FA5]

Tombol primer      inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-[#043FA5] px-4
                   text-xs font-medium text-white transition hover:bg-[#033285] disabled:opacity-60
Tombol sekunder    inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5
                   text-[12.5px] font-medium text-slate-700 transition hover:border-[#043FA5] hover:text-[#043FA5]
Tombol soft        inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#C7DCFA] bg-[#EEF5FF] px-3.5
                   text-xs font-medium text-[#043FA5] hover:bg-[#043FA5] hover:text-white
Tombol bahaya      inline-flex h-10 items-center justify-center gap-2 rounded-[11px] border border-rose-200 bg-white
                   px-4 text-[12.5px] font-medium text-rose-600 transition hover:bg-rose-50

Input portal       h-10 w-full rounded-[10px] border border-slate-200 bg-[#F8FAFC] px-3 text-xs text-slate-900
                   placeholder:text-slate-400 focus:border-[#043FA5] focus:bg-white focus:outline-none
Label field        mb-1 block text-[11px] font-medium text-slate-500

Badge status       rounded-md border px-2.5 py-0.5 text-[11px] font-medium  + {bg-x-50 text-x-700 border-x-200}
Sel KPI            px-5 py-4 › label text-[12px] text-slate-500
                              › nilai mt-1.5 text-[24px] font-semibold tracking-tight tabular-nums
                              › konteks mt-1 text-[11.5px] text-slate-400
Underline tab      relative inline-flex items-center gap-1.5 pb-3 text-[13px] font-medium
                   aktif: text-[#043FA5] + <span class="absolute inset-x-0 -bottom-px h-0.5 bg-[#043FA5]">
Empty dalam kartu  rounded-xl border border-dashed border-slate-200 bg-[#F8FAFC] p-6 text-center text-xs text-slate-500
```
