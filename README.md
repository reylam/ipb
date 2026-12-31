# NALARIS

**Agentic Profit Optimization System untuk UMKM F&B**

> **Tech League 2026 | GDG on Campus IPB University** (Cabang *Software Development*)  
> Tema: *"Agentic Era: Human-AI Collaboration in the Digital Economy"*

**NALARIS** membantu pemilik usaha F&B independen (kedai kopi, bakery, resto kasual, beverage bar, maupun usaha kustom) mencegah *silent profit leakage* akibat kenaikan biaya bahan, salah promo pada menu penarik pelanggan, dan bahan cepat basi. Seluruh alur berjalan dalam 4 kapabilitas utama (**Investigasi -> Strategi -> Eksekusi -> Evaluasi**) dengan pemisahan tegas: LLM mengorkestrasi investigasi secara adaptif, mesin deterministik TypeScript menghitung seluruh angka, dan pemilik memegang persetujuan akhir (*Human-in-the-Loop*) melalui web maupun Telegram sebelum aturan aktif di `/toko/:slug`.

---

## Key Features (4 Main Features)

1. **Investigasi Proaktif & Adaptif**: Watchdog anomali, radar stok **FEFO kumulatif multi-batch** (`computeBatchOverstockFefo`, mencegah *false alarm* dari batch kecil dekat kedaluwarsa), pengecekan terjadwal (`POST /api/agent/sweep` & Vercel Cron `/api/cron/agent-sweep`), serta **Audit Toko Terbatas (`FULL_STORE_AUDIT`)** yang memprioritaskan kebocoran margin sebelum surplus stok dan mengembalikan status baca-saja (`NO_ACTION`) saat toko sehat.
2. **Perencanaan & Optimasi Strategi**: 7 deterministic tools via Gemini `ai.models.generateContent` (`resolveGeminiModel()` default `gemini-4-hydrogen`, rotasi fallback + cooldown 429), ranking kandidat upsell berdasarkan **estimasi laba bersih tertinggi**, pembatasan kuota otomatis menu `PRE_BATCHED` terhadap permintaan harian, **Local Finance & Risk Critic Agent** (6 guardrail keras termasuk `SHARED_INGREDIENT_PROTECTION`), draf PO restok berbasis **Auto-Tuned Holt 7 Hari**, **What-If Simulator** multikanal, serta modul **R&D Menu Baru (`/rnd`)**.
3. **Eksekusi Terkendali Manusia (HITL Web & Telegram)**: Persetujuan, perubahan kuota (`MODIFY_APPROVE` sekaligus menghitung ulang proyeksi), atau penolakan dengan *re-plan* di web maupun bot Telegram. Dilengkapi guard server-side fail-closed (`NO_ACTIONABLE_PLAN`, `STALE_PLAN_STOCK_EXPIRED`, `STALE_PLAN_NO_SURPLUS`, `QUOTA_EXCEEDS_SAFE_SURPLUS`), klaim atomik anti-keputusan ganda, checkout FEFO atomik di `/toko/:slug`, QR Code toko, serta webhook HTTPS dengan proteksi SSRF.
4. **Evaluasi Transaksi Nyata & Umpan Balik**: Evaluasi pasca-persetujuan hingga Hari+3 dibanding baseline 7 hari sebelumnya langsung dari struk nyata (status jujur `NO_DATA` bila belum ada transaksi), memori penolakan pemilik lintas siklus, **kalibrasi konversi bertahap** (`calibrateConversionRate`, aktif saat sampel historis mencapai `>= 5` pesanan menu jangkar dengan bobot `min(0.6, n/20)`), serta ekspor laporan PDF eksekutif.

### Infrastruktur Operasional Pendukung

- **Multi-Tenant UMKM F&B & Onboarding dari Nol**: Pendaftaran usaha baru mulai dari 0 menu/bahan dengan isolasi data per `storeId`, serta 2 akun toko contoh siap pakai di `/login` (data sintetis).
- **Impor Bahan & Transaksi POS Indonesia**: Unggah `.xlsx`/`.csv` bahan baku atau tautan Google Sheets publik, serta preset auto-mapping CSV kasir (**Moka, Majoo, Qasir, Olsera, Standar Nalaris**) lewat web maupun chat Telegram.
- **Expired Stock & Waste Root-Cause**: Rincian per batch expandable terurut FEFO di `/catalog` dengan pencatatan penyebab waste (`OVER_ORDERING`, `LOW_TRAFFIC`, `STORAGE_ISSUE`, `SUPPLIER_DEFECT`, `OVER_PREP`).

---

## Tech Stack

| Lapisan | Teknologi |
| --- | --- |
| **Frontend (`fe`)** | React 18, TypeScript, Vite 6, Tailwind CSS 3.4, TanStack React Query 5, React Router 6, Recharts, SheetJS (`xlsx`), `qrcode`, Lucide React |
| **Backend (`be`)** | Node.js (ESM), Express 5, TypeScript, Zod |
| **Database & ORM** | PostgreSQL (Supabase, isolasi schema `?schema=labaloop`), Prisma 6 |
| **Local Quantitative ML (`be/src/shared`)** | Holt-Winters 7-Day Forecaster, Z-Score + MAD Anomaly Detector, Apriori Basket Lift, Log-Linear Elasticity Optimizer, Local Finance Critic Agent |
| **AI & Orchestration** | Google Gemini (`@google/genai` `generateContent` multi-turn function calling) + 7 Deterministic Analytics Tools + R&D Ideation Agent |
| **Testing** | Vitest, Supertest |
| **Deployment** | Terpisah: `fe/` (Static SPA Vite) & `be/` (Express 5 / Vercel Serverless `be/api/index.mjs`) |

### Struktur Folder

```text
.
├── fe/                      # Standalone Frontend (React + Vite + Tailwind + vercel.json)
│   └── src/                 # Landing, Auth, Dashboard, Katalog, Agen/HITL, Evaluasi, Storefront
├── be/                      # Standalone Backend (Express 5, Prisma, Gemini orchestrator, Vitest)
│   ├── api/index.mjs        # Entrypoint Vercel Serverless (opsional jika deploy BE ke Vercel)
│   ├── prisma/              # Prisma schema & seed
│   └── src/
│       └── shared/          # Tipe TypeScript, skema Zod, ekonomi & model ML lokal
└── docs/                    # Spesifikasi proyek (requirements.md, design.md, test-plan.md)
```

---

## System Prerequisites

- **Node.js** `>= 20.0.0`
- **npm** `>= 10.0.0`
- **PostgreSQL** atau **Supabase** (untuk mode database persisten; pengujian unit berjalan in-memory tanpa DB)
- **Google Gemini API Key** *(opsional, jika kosong, agen tetap berjalan penuh dengan mode aman deterministik)*

---

## Environment Variables

Salin `be/.env.example` menjadi `be/.env` (dan `fe/.env.example` menjadi `fe/.env` jika perlu set `VITE_API_BASE_URL` untuk deploy terpisah). **Jangan pernah commit file `.env`.**

| Variabel | Wajib | Keterangan | Contoh |
| --- | --- | --- | --- |
| `DATABASE_URL` | Ya (prod) | Koneksi PostgreSQL / Supabase pooler (tambahkan `?schema=labaloop` untuk isolasi tabel) | `postgresql://user:pass@host:6543/postgres?pgbouncer=true&schema=labaloop` |
| `DIRECT_URL` | Ya (migrasi) | Koneksi langsung PostgreSQL untuk `prisma db push` / migrasi | `postgresql://user:pass@host:5432/postgres?schema=labaloop` |
| `AUTH_SECRET` | Ya (prod) | Kunci acak HMAC-SHA256 minimal 32 karakter untuk signing token JWT | `ganti-dengan-string-acak-minimal-32-karakter` |
| `GEMINI_API_KEY` | Opsional | API key Google Gemini (server-side only). Kosongkan untuk mode fallback deterministik | `""` |
| `GEMINI_MODEL` | Opsional | Nama model Gemini untuk orkestrasi tool (alias lama 1.5/2.0/2.5 otomatis diarahkan ke `gemini-4-hydrogen`) | `gemini-4-hydrogen` |
| `PORT` | Opsional | Port server API lokal | `4000` |
| `CORS_ORIGIN` | Opsional | Daftar origin yang diizinkan (pisahkan dengan koma) | `http://localhost:5173` |

---

## Getting Started

### 1. Instalasi & Konfigurasi Lokal

```bash
git clone https://github.com/reylam/ipb.git
cd ipb

# Install Backend
cd be
npm install

# Install Frontend (di terminal lain atau kembali ke root)
cd ../fe
npm install
```

Salin `be/.env.example` menjadi `be/.env`, lalu isi `DATABASE_URL`, `DIRECT_URL`, dan `AUTH_SECRET`.

### 2. Sinkronisasi Schema & Seed Data Awal

```bash
cd be
npm run prisma:generate
npm run prisma:push
npm run seed
```

### 3. Menjalankan Server Pengembangan

Buka 2 terminal terpisah:

```bash
# Terminal 1 · Backend API (http://localhost:4000)
cd be
npm run dev

# Terminal 2 · Frontend Web (http://localhost:5173)
cd fe
npm run dev
```

### 4. Build, Typecheck & Automated Tests

```bash
# Backend
cd be
npm run typecheck
npm run build
npm test

# Frontend
cd fe
npm run typecheck
npm run build
```

### 5. Deploy Terpisah (FE & BE)

Masing-masing folder sudah mandiri dan dilengkapi `vercel.json`:

1. **Backend (`be/`):** Deploy dengan Root Directory `be`, isi env `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `CORS_ORIGIN` (isi URL domain frontend), serta opsional `GEMINI_API_KEY` dan `GEMINI_MODEL`.
2. **Frontend (`fe/`):** Deploy dengan Root Directory `fe`, isi env `VITE_API_BASE_URL` mengarah ke URL backend yang sudah dideploy (tanpa trailing slash).

---

## Usage Example

### Alur Pengguna di Web

1. Buka `/login` lalu klik salah satu kartu **Masuk Cepat 1-Klik** (atau daftar usaha baru melalui `/register`).
2. Di **Ringkasan** (`/dashboard`), periksa KPI **Nilai Stok Berisiko Waste**, daftar **Perlu Ditindaklanjuti** (Anomaly Watchdog), **Radar Stok** (5 bahan paling kritis), dan **Matriks 4 Kuadran Kasavana-Smith**.
3. Di **Katalog & Stok** (`/catalog`), ubah harga bahan baku (mis. naikkan harga susu) atau tambah batch stok baru untuk memicu kondisi nyata. Sub-tab **R&D Menu Baru** (`/rnd`) ada di menu yang sama.
4. Buka **Strategi AI** (`/agent`) lewat tombol **Investigasi** atau kalimat natural (mis. *"Harga susu naik jadi Rp24.000/L"*), periksa ringkasan rekomendasi, keamanan margin per kanal, dan proyeksi 3 skenario. Panel **Jejak Analisis**, **Kandidat Ditolak**, dan **Draf PO Restok** bisa dibuka bila perlu.
5. Lakukan **Cek Stok Fisik 1 Menit**, sesuaikan kuota harian jika perlu, lalu klik **Setujui & Terapkan** (atau **Tolak** dengan alasan untuk memicu *re-plan* otomatis).
6. Klik **Buka Halaman Toko** (`/toko/<slug>`) dari sidebar, tambahkan menu utama ke keranjang, terima penawaran **Smart Upsell**, lalu selesaikan checkout, kuota langsung berkurang secara atomik dan stok bahan baku terpotong mengikuti urutan FEFO.
7. Tinjau evaluasi berbasis transaksi nyata (dibanding baseline 7 hari sebelumnya, dengan status jujur `NO_DATA` bila belum ada transaksi) di **Operasional & Evaluasi**, sub-tab **Evaluasi Promo** (`/evaluations`).

### Known Limits & Scope Boundaries

- **Draf PO Restok bersifat *draft-only*:** Sistem menyusun estimasi jumlah dan modal belanja di bawah umur simpan, tidak mengirim pesanan otomatis ke supplier.
- **Revisi harga & promo aplikasi ojol bersifat *manual*:** Sistem menyediakan analisis keamanan margin 4 kanal (`Direct`, `ShopeeFood`, `GoFood`, `GrabFood`), namun perubahan harga di POS eksternal/ojol tetap dilakukan pemilik.
- **Penjadwal proaktif:** Konfigurasi `be/vercel.json` menjadwalkan `/api/cron/agent-sweep` 1 kali per hari (`0 0 * * *`).
- **Operasi multi-outlet:** Skema database bersifat multi-tenant (isolasi per `storeId`), tetapi satu sesi login saat ini mengikat satu toko aktif (belum dasbor konsolidasi lintas cabang).
- **Optimasi strategi:** Rekomendasi memakai *constrained filtering*, perankingan laba bersih, dan 3 skenario konversi (bukan formal *multi-objective mathematical solver*).

### Contoh Panggilan API Publik

```bash
# Cek kesehatan API & koneksi database
curl http://localhost:4000/api/health

# Ambil konfigurasi katalog, promo & smart upsell aktif toko publik
curl http://localhost:4000/api/toko/kopi-ruang-rasa/config
```

---

## Demo Credentials

Kedua akun berikut sudah tersedia di database seed dan juga dapat diakses langsung lewat tombol **Masuk Cepat 1-Klik** di halaman `/login`:

| Usaha | Jenis Bisnis | Email | Kata Sandi | Halaman Toko Publik |
| --- | --- | --- | --- | --- |
| **Kopi Ruang Rasa** | Coffee Shop (Bogor) | `kopi@nalaris.id` | `nalaris123` | `/toko/kopi-ruang-rasa` |
| **Roti Wangi Bakery** | Bakery & Pastry (Bandung) | `bakery@nalaris.id` | `nalaris123` | `/toko/roti-wangi-bakery` |

---

## License & Acknowledgments

- **Lisensi:** Proyek ini dirilis di bawah lisensi **MIT** untuk keperluan kompetisi dan pengembangan terbuka.
- **Dokumentasi Teknis:** Spesifikasi lengkap arsitektur, kebutuhan sistem, dan rencana pengujian tersedia di [`docs/requirements.md`](./docs/requirements.md), [`docs/design.md`](./docs/design.md), dan [`docs/test-plan.md`](./docs/test-plan.md).
- **Apresiasi:** Disusun untuk **Tech League 2026 · GDG on Campus IPB University** dengan dukungan ekosistem open-source React, Express, Prisma, Supabase, dan Google Gemini.
