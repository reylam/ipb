# Test Plan, Verification Strategy & Demo Readiness
## NALARIS, *Autonomous Merchandising, Inventory & Profit Strategist Agent*

| Atribut | Nilai |
|---|---|
| **Versi Dokumen** | `v2.2 (Sync with 9 Test Files, 59 Tests Passing)` |
| **Tanggal** | 28 Desember 2026 |
| **Kompetisi** | Tech League 2026 (GDG on Campus IPB University), Cabang *Software Development* |
| **Acuan Sinkronisasi** | [requirements.md](file:///c:/Project%20Pribadi/GDGOC%20IPB/docs/requirements.md) (`v2.2`), [design.md](file:///c:/Project%20Pribadi/GDGOC%20IPB/docs/design.md) (`v2.2`), [ui-ux-blueprint.md](file:///c:/Project%20Pribadi/GDGOC%20IPB/docs/ui-ux-blueprint.md) (`v2.2`) |
| **Status** | Terkunci & Terverifikasi Hijau (`59/59` tests passing) |

---

## 1. Strategi Pengujian & *Coverage Matrix*

### 1.1 Piramida & Lapisan Pengujian

| Lapisan | Alat / Metode | Cakupan Utama | Target Kecepatan & Otomasi |
|---|---|---|---|
| **1. *Unit Tests*** | **Vitest** | Rumus ekonomi (`CM`, Kasavana-Smith `5,83%`, *Traffic Driver*, *Golden Benchmark*, *pricing floor*, `PRE_BATCHED`), validator Zod, pembentuk *Agent Trace*. | Otomatis `< 3 detik`, jalan di lokal & CI. |
| **2. *Integration Tests*** | **Vitest + Supertest + PostgreSQL Test DB** | 6 *deterministic tools*, `REST API Contract`, *Scenario Preset Loader*, mutasi atomik kuota (`race condition`), *hard filter* `DTE <= 0`, *Cross-Run Feedback Memory*. | Otomatis `< 20 detik` terhadap database test. |
| **3. *Agent Behavior & Token Audit*** | **Vitest (Mock & Live Gemini `@google/genai`)** | Percabangan adaptif (*non-Traffic Driver* berhenti tanpa *upsell tool*), kepatuhan `<= 2.500 token` output *tool*, nol transaksi mentah di prompt, *zero-hallucination cross-check*, *retry/fallback*. | Mock otomatis di CI; Live audit minimal 1×/hari sejak H6 & sebelum *freeze*. |
| **4. *E2E UI Tests*** | **Playwright** *(opsional bila sempat)* / Skrip Uji Manual Terstruktur | Alur utuh *0-click Demo Workspace* → Mode 1 → HITL → Storefront (simulasi jam) → Mode 2 → *Quota Countdown* → *Reject & Re-plan* → Evaluasi Hari+3. | Wajib lulus penuh sebelum H14 (rekaman video) & H16 (*freeze*). |
| **5. *Demo Readiness / Pre-Flight*** | Checklist Manual Lintas Perangkat | Validasi berkas Guidebook resmi (Proposal, Poster 4:5 + QR tanpa login, Surat Orisinalitas + deklarasi AI, Video 1-take, Pitch Deck), *uptime* deployment, video cadangan. | Dijalankan **sebelum 6 Jan 2027** & **sebelum 17 Jan 2027**. |

### 1.2 *Coverage Matrix* (Persyaratan → *Test Case*)

| Persyaratan (`requirements.md`) | ID *Test Case* | Prioritas | Kriteria Lulus (*Pass Criteria*) |
|---|---|---|---|
| `FR-DATA-01..04` (BOM, Batch `DTE`, Anti *double-count* kemasan) | `TC-ECON-03`, `TC-ECON-04`, `TC-DATA-01..07` | `P0` | HPP dinamis akurat ±Rp0; batch `DTE <= 0` diblokir; kemasan tidak terhitung dua kali. |
| `FR-TRIG-01..03` (*Dual-Mode Trigger*, *Preset*, *Watchdog*, Validasi, *Quick Inquiry*) | `TC-TRIG-01`, `TC-EDGE-04`, `TC-AGNT-07` | `P0` / `P2` | *Watchdog* deteksi anomali otomatis; input invalid `400` dengan 0 panggilan LLM; *Quick Inquiry* tanpa HITL (`P2`). |
| `FR-AGNT-01..05` (6 Tools, Percabangan, *Trace*, *Re-plan*, *Feedback Memory*) | `TC-AGNT-01..06`, `TC-TOK-01..03` | `P0` / `P1` | Output *tool* `<= 2.500 tok`; *non-Traffic Driver* 0 panggilan *upsell tool*; memori `REJECTED` terbaca (`P1`). |
| `FR-ECON-01..06` (6 Variabel, Kasavana-Smith, Mode 1/2, *Zero Hallucination*) | `TC-ECON-01..05`, `TC-HALL-01` | `P0` | *Golden Benchmark* eksak `Rp430.000 → Rp542.000`; toleransi angka UI vs output *tool* = `Rp0`. |
| `FR-HITL-01..04` (5 Elemen, Stok `0`, *Modify*, *Reject*) | `TC-HITL-01..04` | `P0` | *Approve* terkunci bila stok `0`; *Reject* = 0 mutasi di *Storefront*; audit *Modify* lengkap. |
| `FR-SHOP-01..03` (*Storefront*, Simulasi Jam, Kuota Atomik, *FEFO Auto-Deduction*) | `TC-EDGE-01`, `TC-EDGE-02`, `TC-EDGE-06` | `P0` | Konkurensi kuota tersisa 1 → tepat 1 `201` & 1 `409`; *checkout* otomatis potong stok *FEFO* tanpa sentuh `EXPIRED_BLOCKED`. |
| `FR-EVAL-01..02` (Evaluasi Hari+3 Simulasi) | `TC-EDGE-05` | `P1` | `is_simulation: true` & banner simulasi permanen tampil. |
| `NFR-REL-01` (*Retry/Fallback* Gemini API) | `TC-EDGE-03` | `P0` | 2× *retry* + *Deterministic Safe Fallback* (`used_fallback = true`), nol layar putih. |

---

## 2. *Unit Test* Ekonomi (Verifikasi Eksak)

Seluruh angka di bawah diverifikasi dengan **toleransi `Rp0`** (bilangan bulat Rupiah) dan `±0,01%` untuk persentase.

### `TC-ECON-01` — *Golden Benchmark* Mode 2 (*Fixture* Terisolasi 2 Menu Bersusu)
* **Setup (*Fixture* Terpisah dari Mode 1):**
  * Susu segar (`ING-01`): `Rp20/ml` (`Rp20.000/L`), stok layak pakai `20.000 ml` (`20,0 L`), **`DTE = 1 hari`**.
  * **Menu A (`M01` Es Kopi Susu Aren):** harga `Rp20.000`, HPP `Rp14.000` (`150 ml` susu `Rp3.000` + `Rp11.000` lain-lain), CM **`Rp6.000`**, volume `80 cup/hari` (`12,0 L`), efisiensi **`Rp40.000 CM/L`**, total CM harian = `Rp480.000`.
  * **Menu B (`M02` Choco Milkshake):** harga `Rp25.000`, HPP `Rp18.000` (`200 ml` susu `Rp4.000` + `Rp14.000` lain-lain), CM **`Rp7.000`**, volume `10 cup/hari` (`2,0 L`), efisiensi **`Rp35.000 CM/L`**, total CM harian = `Rp70.000`.
  * **Upsell Terpilih (`M03` Mini Milk Pudding):** `150 ml` susu `Rp3.000` + biaya tambahan baru `Rp1.500` = HPP penuh `Rp4.500`, harga promo **`+Rp5.000`**, `production_mode = SMALL_BATCH_ON_DEMAND`.
* ***Assertion* Wajib:**
  * Pemakaian normal = `14,0 L/hari`; surplus = **`6,0 L`** (`Rp120.000`); `max_quota` = `floor(6000 / 150)` = **`40 porsi`**.
  * *Prioritas bahan bersama:* `M01` (`Rp40.000/L`) > `M02` (`Rp35.000/L`).
  * **Sebelum (*Baseline*):** `Rp480.000 + Rp70.000 - Rp120.000` = **`Rp430.000`**.
  * **Konservatif 10% (`8 porsi`, `1,2 L` terselamatkan, sisa waste `4,8 L` = `Rp96.000`):** **`Rp458.000`** (`+Rp28.000` / `+6,51%`).
  * **Moderat 20% (`16 porsi`, `2,4 L` terselamatkan, sisa waste `3,6 L` = `Rp72.000`):** **`Rp486.000`** (`+Rp56.000` / `+13,02%`).
  * **Optimis 40% (`32 porsi`, `4,8 L` terselamatkan, sisa waste `1,2 L` = `Rp24.000`):** **`Rp542.000`** (`+Rp112.000` / `+26,05%`).

### `TC-ECON-02` — Dataset Penuh 12 Menu (*Demo Live* Mode 2)
* **Setup:** Panggil `POST /api/presets/mode_2_overstock/load`. Dataset penuh mencakup `M01` (`12,0 L`), `M02` (`2,0 L`), `M06` Roti Bakar Susu (`0,5 L`), dan `M07` Matcha Latte (`1,5 L`).
* ***Assertion* Wajib:**
  * Total pemakaian normal susu = **`16,0 L/hari`**.
  * *Preset loader* mengatur stok layak pakai = `16,0 + 6,0` = **`22,0 L`** (`DTE = 1 hari`).
  * Surplus = **`6,0 L` (`Rp120.000`)**, `max_quota` = **`40 porsi`**.
  * Delta laba bersih absolut identik dengan benchmark: **`+Rp28.000` (10%)**, **`+Rp56.000` (20%)**, **`+Rp112.000` (40%)**; persentase *uplift* otomatis dihitung terhadap *baseline* laba seluruh menu susu aktif.
  * Pengurangan *waste* susu pada skenario 40% = **`80,0%`** (`4,8 L / 6,0 L`).

### `TC-ECON-03` — Skenario Voucher Mode 1 & Komisi *Sales Channel*
* **Kasus A (Demo `DIRECT_WEB`, komisi `0%`, `packaging_included_in_hpp = true`):**
  * Input: `ING-01` naik `Rp20/ml → Rp24/ml` (`Rp24.000/L`), voucher `Rp4.800` pada `M01`.
  * Expected: `net_price_rp = 15200`, `hpp_rp = 14600` (`14000 + 150 × 4`), `cm_rp = 600`, `cm_pct = 3.95`, biaya kemasan **tidak** dikurangkan dua kali.
* **Kasus B (*Delivery* `GOFOOD`, komisi `20%`, tanpa voucher):**
  * Input: `M01` harga `Rp20.000`, komisi `20%` (`Rp4.000`), susu `Rp20/ml`.
  * Expected: `net_price_rp = 16000`, `hpp_rp = 14000`, `cm_rp = 2000`.
* **Kasus C (`packaging_included_in_hpp = false`):**
  * Pastikan `packaging_cost_rp` dikurangkan tepat **1 kali** dari CM.

### `TC-ECON-04` — *Pricing Floor* Normal vs Darurat & *Food Safety* (`DTE <= 0`)

| Kasus | `DTE` | `full_hpp_rp` | `new_cost_rp` | `promo_price_rp` | Expected Result |
|---|---|---|---|---|---|
| Normal — harga di bawah/sama HPP | `5 hari` | `4.500` | `1.500` | `4.500` | **DITOLAK** (`BELOW_NORMAL_FLOOR`) |
| Normal — harga di atas HPP | `5 hari` | `4.500` | `1.500` | `5.000` | **LOLOS** |
| Darurat — di atas biaya baru (< HPP penuh) | `1 hari` | `4.500` | `1.500` | `4.000` | **LOLOS** (`EMERGENCY_DTE_LE_2`) |
| Darurat — di bawah/sama biaya baru | `2 hari` | `4.500` | `1.500` | `1.500` | **DITOLAK** (`BELOW_EMERGENCY_FLOOR`) |
| Kedaluwarsa (*Food Safety*) | `0` atau `-1` | `4.500` | `1.500` | `5.000` | **BLOKIR MUTLAK** (`EXPIRED_BLOCKED`) |

### `TC-ECON-05` — Aturan 70% Kasavana-Smith, *Traffic Driver* & Mode Produksi `PRE_BATCHED`
* **Kasavana-Smith:** Dengan `12` menu aktif, pastikan `pop_threshold_pct == 5.83`. Menu dengan `mix_pct = 6.0` → populer; `5.5` → kurang populer.
* ***Traffic Driver* (Negatif — anti salah klasifikasi menu kecil):** Menu dengan `co_purchase_rate = 60%`, `order_penetration_rate = 10%` (`< 25%`), `new_cust_basket_share = 20%` (`< 50%`) → **wajib** `is_traffic_driver = false`.
* **Produksi `PRE_BATCHED`:** Bila `M03` diset `PRE_BATCHED` (`max_quota = 40`, terjual `32`, sisa tak terjual `8 porsi`), biaya porsi terbuang `8 × Rp1.500 = Rp12.000` wajib dikurangkan sehingga total laba skenario 40% menjadi `Rp542.000 - Rp12.000 = Rp530.000`.

---

## 3. Test *Anti-Cannibalization* & Percabangan Agen (*Agent Behavior*)

| ID | Skenario | Langkah Pengujian | Hasil yang Diharapkan |
|---|---|---|---|
| **`TC-AGNT-01`** | Tolak sesama minuman utama | Jalankan `find_upsell_candidates` untuk `anchor = M01` (`MAIN_DRINK`) pada Mode 1 dan Mode 2. | `M02` (*Choco Milkshake*, Mode 2) & `M07` (*Matcha Latte*, Mode 1) masuk `rejected_candidates` dengan alasan `SAME_CATEGORY_MAIN_DRINK`. |
| **`TC-AGNT-02`** | Tolak *baseline attach rate* tinggi | Inject fixture menu `FOOD_SNACK` dengan *attach rate* bersama `M01` = `30%` (`> 25%`). | Menu masuk `rejected_candidates` dengan alasan `HIGH_BASELINE_ATTACH_RATE`. |
| **`TC-AGNT-03`** | Tolak bahan yang naik harga (Mode 1) | Jalankan Mode 1 dengan `spiked_ingredient_code = 'ING-01'` (susu segar). | `M06` (*Roti Bakar Susu*) ditolak (`USES_SPIKED_INGREDIENT`); `M04` (*Butter Croissant*) & `M05` (*Extra Espresso Shot*) lolos. |
| **`TC-AGNT-04`** | Cabang *non-Traffic Driver* berhenti tanpa *upsell tool* | Picu Mode 1: *"Harga kentang beku naik 40%"* (terkait `M11` *French Fries*, `is_traffic_driver = false`). | Di `agent_tool_logs`, jumlah pemanggilan `find_upsell_candidates` = **`0`**. Rekomendasi berupa kenaikan harga atau penghentian promo. |
| **`TC-AGNT-05`** | Cabang *Traffic Driver* & Guardrail 4 perluasan jam | Jalankan Mode 1 (anchor `M01`) dan Mode 2 (anchor `M01`, `DTE = 1`, kapasitas jam sepi `12 < kuota 40`). | Mode 1 membatasi diskon *anchor* ke **`14:00–17:00 WIB`**. Mode 2 memperluas jendela menjadi **`ALL_DAY (08:00–21:00)`** (`window_expanded = true`). |
| **`TC-AGNT-06`** | *Cross-Run Feedback Memory* (`P1`) | (1) *Reject* run pertama dengan catatan *"Jangan rekomendasikan Butter Croissant"*. (2) Jalankan run Mode 1 baru tanpa *clear memory*. (3) Jalankan `baseline_reset` dengan `clear_feedback_memory: true`. | Pada (2), konteks agen memuat ringkasan catatan (`<= 120 tok`) dan `M04` tidak diutamakan. Pada (3), memori bersih kembali dan `M04` kembali muncul normal. |
| **`TC-AGNT-07`** | *Read-Only Quick Inquiry* (`P2`) | (1) Kirim `"Stok susu hari ini berapa?"`. (2) Kirim `"Berapa harga bitcoin besok?"`. | (1) Status `COMPLETED_READONLY`, memanggil `scan_inventory_radar`, **0** `approval_requests` dibuat. (2) Ditolak sopan di luar domain tanpa halusinasi. |

---

## 4. Audit Token & *Zero-Hallucination*

| ID | Fokus Audit | Prosedur Pemeriksaan | Ambang Lulus |
|---|---|---|---|
| **`TC-TOK-01`** | Nol transaksi mentah di prompt | Pasang *interceptor/spy* pada pemanggilan `@google/genai`, serialisasi seluruh *payload* prompt & *tool response*. | **0 array** transaksi `orders`/`order_items` mentah (`receipt_id` tidak muncul di prompt). |
| **`TC-TOK-02`** | Batas output *tool* (`NFR-TOK-01`) | Jalankan Mode 1 dan Mode 2 penuh, lalu query: `SELECT run_id, SUM(output_tokens), MAX(output_tokens) FROM agent_tool_logs GROUP BY run_id;` | Setiap *tool* ~80–300 token (toleransi keras `<= 400`); **total per siklus `<= 2.500 token`**. |
| **`TC-TOK-03`** | Pengukuran total LLM (`NFR-TOK-02`) | Catat `llm_input_tokens` & `llm_output_tokens` langsung dari `response.usageMetadata` Gemini pada `agent_runs`. | Nilai terukur & tampil di panel audit teknis; estimasi target awal **5.200–7.200 token/siklus**. |
| **`TC-HALL-01`** | *Zero Math Hallucination* (`NFR-ACC-01`) | Bandingkan seluruh angka Rupiah & persen pada UI (kartu proyeksi, radar stok, *Agent Trace*) dan ringkasan LLM terhadap `compact_output_json` & `projection_json`. | **100% angka UI identik (toleransi `Rp0`)** dengan output JSON *tool*; tidak ada angka karangan. |

---

## 5. Pengujian HITL & *Edge Cases* (*Integration* & *E2E*)

| ID | Skenario | Langkah Uji | Hasil Wajib |
|---|---|---|---|
| **`TC-HITL-01`** | *Approve & Terapkan* | Sebelum *Approve*, cek `GET /api/storefront/config?simHour=15`. Setelah `POST /decision` (`APPROVE`), cek ulang. | Sebelum *Approve*: promo/upsell baru **tidak ada**. Setelah *Approve*: langsung aktif (`status = ACTIVE`). |
| **`TC-HITL-02`** | *Modifikasi & Approve* | Pada Mode 2, ubah `modified_max_quota` dari `40` → `25`, konfirmasi `physical_stock_confirmed = 22.0`, lalu *Submit*. | `Storefront` menampilkan `Sisa 25 / 25`. DB mencatat `proposed_max_quota = 40`, `modified_max_quota = 25`. |
| **`TC-HITL-03`** | *Reject* Aman + *Re-plan* | Klik *Reject* dengan `rejection_reason` wajib + `trigger_replan: true` & `excluded_menu_codes: ["M04"]`. | `promo_rules` & `upsell_rules` aktif **tidak berubah (0 mutasi)**. Run baru memiliki `parent_run_id` terisi dan tidak menawarkan `M04`. |
| **`TC-HITL-04`** | Stok fisik diubah jadi `0` | Pada gerbang HITL Mode 2, ubah input `physical_stock_confirmed = 0`. Uji klik UI & paksa lewat `curl`/API. | Tombol *Approve* terkunci di UI; API mengembalikan **`409 Conflict`** dengan opsi *"Batalkan / Jalankan Ulang"*. |
| **`TC-EDGE-01`** | Kuota `0` & *Race Condition* *Checkout* | Set `used_quota = 39`, `max_quota = 40`. Kirim 2 request `POST /api/storefront/checkout` secara paralel (`Promise.all`). | Tepat **1 request `201 Created`** (`used_quota = 40`, `status = EXHAUSTED`), **1 request `409 QUOTA_EXHAUSTED`**. Refresh Storefront: *smart upsell drawer* **hilang otomatis**. |
| **`TC-EDGE-02`** | Kontrol Simulasi Jam Storefront | Setelah Mode 1 aktif (`14:00–17:00 WIB`), panggil `/api/storefront/config?simHour=15` lalu `?simHour=9`. | `simHour = 15`: promo & *upsell* aktif. `simHour = 9`: promo jam sepi tidak aktif, harga kembali reguler `Rp20.000`. |
| **`TC-EDGE-03`** | Kegagalan Gemini API (*Timeout / 429 / 5xx*) | Stub API Gemini agar *timeout* `> 8 dtk` atau balas HTTP `429`. | Sistem melakukan **2× *retry* (*backoff* 1s, 2s)** lalu beralih ke ***Deterministic Safe Fallback*** (`used_fallback = true`). Gerbang HITL tetap tampil utuh, nol *crash*. |
| **`TC-EDGE-04`** | Validasi input tidak valid | Kirim `""`, `"   "`, atau `"Harga susu Rp -5000"` ke `POST /api/agent/runs`. | Respons **`400 Bad Request`** pesan ramah Bahasa Indonesia; **0 panggilan Gemini API**. |
| **`TC-EDGE-05`** | Evaluasi Hari+3 (Simulasi) | Panggil `GET /api/evaluations/:approvalId` dan buka Halaman 4 UI. | JSON memuat `is_simulation: true`; banner permanen **`DATA SIMULASI PASCA-EKSEKUSI (HARI+3)`** terlihat jelas. |
| **`TC-EDGE-06`** | *FEFO Auto-Deduction* saat *Checkout* | Siapkan 3 *batch* `ING-01`: Batch A (`DTE = -1`, `EXPIRED_BLOCKED`, `500 ml`), Batch B (`DTE = 1`, `AVAILABLE`, `200 ml`), Batch C (`DTE = 4`, `AVAILABLE`, `1.000 ml`). Lakukan 1 `POST /api/storefront/checkout` untuk `1 × M01` (`150 ml`) + `1 × M03` (`150 ml`) = `300 ml`. | Batch A **tidak tersentuh** (`500 ml`), Batch B habis (`0 ml`, status `DEPLETED`), Batch C berkurang menjadi **`900 ml`** (`remaining_qty` total layak pakai turun tepat `300 ml`). |
| **`TC-TRIG-01`** | *Proactive Anomaly Watchdog* | Jalankan `mode_2_overstock` lalu panggil `GET /api/dashboard/overview` tanpa mengetik pemicu. Ulangi untuk `mode_1_cost_spike`. | `anomalies[]` otomatis berisi `OVERSTOCK_DOI_GT_DTE` (`ING-01`, surplus `6,0 L`, `DTE = 1`) pada Mode 2, dan `COST_SPIKE_TRAFFIC_DRIVER` (`M01`, `CM 3,95%`) pada Mode 1; banner UI menampilkan tombol **`Jalankan Investigasi Agen`**. |

---

## 6. *Checklist* Integritas *Golden Dataset* & Query SQL Validasi

Jalankan seluruh query PostgreSQL berikut setelah skrip *seeder* (`prisma db seed`) selesai dijalankan:

```sql
-- [TC-DATA-01] Katalog harus tepat 12 menu aktif (termasuk M01-M12)
SELECT COUNT(*) AS total_menu,
       COUNT(*) FILTER (WHERE is_active = true) AS active_menu
FROM menus;
-- Expected: total_menu = 12, active_menu = 12

-- [TC-DATA-02] Volume 60 hari: 4.500-5.000 orders & ~8.000-10.000 order_items
SELECT COUNT(*) AS total_orders,
       ROUND(COUNT(*)::numeric / 60, 1) AS orders_per_day,
       (SELECT COUNT(*) FROM order_items) AS total_order_items
FROM orders;
-- Expected: total_orders BETWEEN 4500 AND 5000; total_order_items BETWEEN 8000 AND 10000

-- [TC-DATA-03] M01 Es Kopi Susu Aren >= 64% keranjang pelanggan baru & ~80 cup/hari
SELECT
  ROUND(100.0 * COUNT(DISTINCT CASE WHEN m.code = 'M01' THEN o.id END)
        / NULLIF(COUNT(DISTINCT o.id), 0), 2) AS new_cust_m01_share_pct
FROM orders o
LEFT JOIN order_items oi ON oi.order_id = o.id
LEFT JOIN menus m ON m.id = oi.menu_id
WHERE o.is_new_customer = true;
-- Expected: new_cust_m01_share_pct >= 64.00

SELECT ROUND(SUM(oi.qty)::numeric / 60, 1) AS m01_cups_per_day
FROM order_items oi
JOIN menus m ON m.id = oi.menu_id
WHERE m.code = 'M01';
-- Expected: m01_cups_per_day sekitar 80.0 (toleransi 78.0 - 82.0)

-- [TC-DATA-04] Total pemakaian harian Susu Segar (ING-01) pada dataset penuh ~16,0 L/hari
SELECT m.code,
       m.name,
       ROUND((SUM(oi.qty) * mr.qty_per_serving / 60.0 / 1000.0)::numeric, 2) AS liter_per_day
FROM order_items oi
JOIN menus m ON m.id = oi.menu_id
JOIN menu_recipes mr ON mr.menu_id = m.id
JOIN ingredients i ON i.id = mr.ingredient_id
WHERE i.code = 'ING-01'
GROUP BY m.code, m.name, mr.qty_per_serving
ORDER BY liter_per_day DESC;
-- Expected: M01 ~12.00, M02 ~2.00, M07 ~1.50, M06 ~0.50 -> SUM ~16.00 L/hari

-- [TC-DATA-05] Distribusi jam sepi 14.00-17.00 WIB (~15% transaksi harian)
SELECT
  ROUND(100.0 * COUNT(*) FILTER (
    WHERE EXTRACT(HOUR FROM (ordered_at AT TIME ZONE 'Asia/Jakarta')) BETWEEN 14 AND 16
  ) / COUNT(*), 2) AS offpeak_share_pct
FROM orders;
-- Expected: offpeak_share_pct sekitar 15.0% (toleransi 12.0% - 18.0%)

-- [TC-DATA-06] Baseline attach rate M03/M04/M05 bersama M01 harus <= 25% (target <= 20%)
WITH m01_orders AS (
  SELECT DISTINCT oi.order_id
  FROM order_items oi
  JOIN menus m ON m.id = oi.menu_id
  WHERE m.code = 'M01'
)
SELECT m.code,
       m.name,
       ROUND(100.0 * COUNT(DISTINCT oi.order_id) / (SELECT COUNT(*) FROM m01_orders), 2) AS attach_rate_pct
FROM order_items oi
JOIN m01_orders mo ON mo.order_id = oi.order_id
JOIN menus m ON m.id = oi.menu_id
WHERE m.code <> 'M01'
GROUP BY m.code, m.name
ORDER BY attach_rate_pct DESC;
-- Expected: M03, M04, M05 <= 25.00% (ideal <= 20.00%); idealnya >= 1 menu pembanding > 25%

-- [TC-DATA-07] Integritas tidak ada batch kadaluwarsa masuk stok aktif & nol PII
SELECT COUNT(*) AS leaked_expired_batches
FROM ingredient_batches
WHERE expires_at <= NOW() AND status = 'AVAILABLE';
-- Expected: leaked_expired_batches = 0
```

*Checklist tambahan `TC-DATA-07` (Nol PII):* Pastikan seluruh `receipt_id` berpola sintetis (`KRR-...`) dan tidak ada kolom/nilai nama asli pelanggan, email, atau nomor telepon di tabel mana pun.

---

## 7. Skrip Verifikasi Demo *1-Take* & *Pre-Flight Checklist*

### 7.1 Skrip Video Demo *1-Take* (Target Durasi: **`02:15` / 135 detik**)
> *Aturan Guidebook (hal. 18 & 25):* Rentang wajib **90 detik – 3 menit**, resolusi **min. 720p** (*di luar rentang = `-5 poin`*). Rekaman **1-take berkelanjutan** tanpa potongan yang menyembunyikan *error*. Target `02:15` memberi ruang aman `45 detik` dari batas atas & bawah.

| Waktu | Durasi | Segmen & Aksi Layar | Poin Penjurian yang Wajib Terlihat |
|---|---|---|---|
| `0:00–0:15` | 15 dtk | **Pembukaan & Konteks Dashboard** — tampilkan *0-click Demo Workspace* (Radar Stok DOI/DTE & Matriks 4 Kuadran Kasavana-Smith `5,83%`). | 1 Pelanggan Utama (UMKM F&B), 3 masalah inti, UI bersih tanpa login. |
| `0:15–0:55` | 40 dtk | **Mode 1 (*Cost-Spike*)** — ketik *"Harga susu naik jadi Rp24.000/L"* (atau tekan Preset Mode 1) → lihat *Agent Trace* berjalan (*tool calling*) → tunjukkan `M01` *Traffic Driver* `64%`, `CM Rp600 (3,95%)`, ditolak *Roti Bakar Susu* & *Matcha Latte*, lolos *Butter Croissant* & *Extra Shot* → *Approve*. | *Tool calling*, penalaran adaptif, *anti-cannibalization*, gerbang HITL. |
| `0:55–1:45` | 50 dtk | **Mode 2 (*Overstock Clearance*) + *Storefront*** — klik *Preset Mode 2* (`22,0 L`, `DTE = 1`, surplus `6,0 L` / `Rp120.000`) → sorot penolakan *Choco Milkshake*, pilihan *Mini Milk Pudding* `+Rp5.000`, kuota `40`, perluasan jam *All-Day*, proyeksi `10% / 20% / 40%` (`+Rp28rb / +Rp56rb / +Rp112rb`) → lakukan **cek stok fisik 1 menit** → klik *Approve* → pindah ke **Mock Storefront** → tambahkan *Es Kopi Susu Aren* → tunjukkan *smart upsell drawer* `Sisa 40/40` → *checkout* → kuota turun jadi **`39/40`**. | *Beyond text generation*, *pricing floor* darurat, *zero math hallucination*, aksi nyata & kuota atomik. |
| `1:45–2:05` | 20 dtk | **Evaluasi Hari+3 (Simulasi) & Kontrol Jam** — buka tab Evaluasi Hari+3 (sorot badge **Data Simulasi**) & tunjukkan sekilas kontrol simulasi jam `09:00` vs `15:00`. | *Closed-loop evaluation*, transparansi data simulasi. |
| `2:05–2:15` | 10 dtk | **Penutup** — kembali ke panel audit ringkas (`tool_output_tokens <= 2.500`), ringkas dampak & tutup singkat. | Efisiensi API AI & kesiapan produksi. |

*(Tips rekaman 1-take: jalankan 1× `Reset Demo` + pemanasan server 2 menit sebelum mulai merekam agar tidak ada cold-start Railway/Render.)*

### 7.2 *Pre-Flight Checklist* — Sebelum Submission & *Code Freeze* (**6 Januari 2027, 23.59 WIB**)

**Kesiapan Teknis:**
- [ ] Seluruh `unit test` (`TC-ECON-01..05`), `integration test`, & query integritas (`TC-DATA-01..07`) **LULUS 100%**.
- [ ] Audit token (`TC-TOK-01..03`) membuktikan total output *tool* `<= 2.500 token` dan 0 baris transaksi mentah ke LLM.
- [ ] *Zero-hallucination check* (`TC-HALL-01`) lulus untuk Mode 1 & Mode 2.
- [ ] *Live URL* publik aktif **tanpa login-blocker** (*0-click Demo Workspace*), teruji di mode *Incognito* & ponsel.
- [ ] Repositori GitHub/GitLab berstatus **publik**, tidak ada `GEMINI_API_KEY` atau `.env` yang ter-*commit*.
- [ ] `README.md` memuat lengkap **9 bagian wajib** (*Project Header, Key Features, Tech Stack, System Prerequisites, Environment Variables, Getting Started, Usage Example, Demo Credentials, License & Acknowledgments*).

**Kelengkapan Berkas Resmi (Guidebook hal. 16–20, 25):**
- [ ] **Proposal Teknis** (`SoftDev_Nama Tim_Nama Ketua Tim_Proposal.pdf`, ≤ 10 MB): A4, *Times New Roman* 14/12, spasi 1,5, *justified*, margin 4-3-3-3 cm, maks. 10 hal isi + 1 hal Daftar Pustaka IEEE + 5 hal Lampiran (3–6 screenshot). **Semua link sumber kompetitor sudah terverifikasi.**
- [ ] **Poster Karya** (`SoftDev_Nama Tim_Nama Ketua Tim_Poster.png/jpg`, ≤ 5 MB): vertikal **4:5**, **`1080×1350 px`**, **QR Code** diuji scan dari HP langsung membuka preview tanpa login.
- [ ] **Surat Pernyataan Orisinalitas** (`SoftDev_Nama Tim_Nama Ketua Tim_Orisinalitas.pdf`, ≤ 2 MB): template resmi, tanda tangan + meterai, **memuat deklarasi penggunaan alat bantu AI** (*wajib — tanpa deklarasi = diskualifikasi*).
- [ ] **Video Demonstrasi**: **`90 dtk – 3 mnt`**, ≥ 720p, *1-take* tanpa potongan *error*, diunggah YouTube *Unlisted* atau GDrive *Anyone with the link can view*.
- [ ] **Submit di Dashboard Peserta (`league.gdgocipb.com`) minimal 3 jam sebelum pukul 23.59 WIB** (terlambat 1 menit = ditolak sistem).

### 7.3 *Pre-Flight Checklist* — Sebelum *Live Demo Final* (**17 Januari 2027**)

- [ ] ***Pitch Deck* sudah diunggah sebelum `16 Januari 2027 23.59 WIB`** (`SoftDev_Nama Tim_Nama Ketua Tim_PitchDeck.pdf`, ≤ 20 MB, maks. 15 slide di luar cover/lampiran, wajib daftar *library/dependency* + lisensi & **deklarasi alat AI**).
- [ ] *Technical Meeting* (12 Jan) telah diikuti & nomor urut tampil tercatat.
- [ ] **Pemeliharaan legal pasca-*freeze*** (tanpa mengubah kode/arsitektur — Guidebook hal. 21):
  - [ ] Server di-*warm-up* 15 menit sebelum tampil (`GET /api/health` = `200 OK`).
  - [ ] Kuota / billing `GEMINI_API_KEY` dipastikan masih aman & tersedia.
  - [ ] Jalankan `Reset Demo` (`baseline_reset`, `clear_feedback_memory: true`) agar data awal bersih.
- [ ] **Video cadangan *offline* sudah diunduh di laptop presenter** (Guidebook hal. 22: batas pemulihan kendala hanya **2 menit** sebelum wajib beralih ke video cadangan).
- [ ] Kesiapan Q&A (*Penguasaan Teknis 25%*): setiap anggota tim mampu menjelaskan bagian kode, rumus ekonomi (`Rp430.000 → Rp542.000`, Kasavana-Smith `5,83%`, *pricing floor* darurat), peran Gemini vs *deterministic tools*, *Cross-Run Feedback Memory*, dan mekanisme kuota atomik.
- [ ] *Live deployment* dijaga aktif minimal s.d. **19 Januari 2027 23.59 WIB** (akhir Voting Juara Favorit) dan diimbau tetap aktif sampai **Awarding 30 Januari 2027**.

---

## 8. Status Verifikasi *Test Suite* Aktual (`v2.2` per 28 Desember 2026 · Commit `b87b568`)

Seluruh pengujian otomatis berada di folder `be/tests/` (Vitest + Supertest) dan lulus **100% (`9 file`, `59 tests`)**, disertai `typecheck` & *production build* frontend hijau:

| File Test | Jumlah Test | Cakupan Utama |
| --- | :---: | --- |
| `be/tests/goldenDataset.test.ts` | 7 | Integritas Golden Dataset 60 hari & pola jam ramai/sepi |
| `be/tests/economics.test.ts` | 5 | Golden Benchmark `Rp430.000 -> Rp542.000`, voucher Mode 1 (`CM 3,95%`), Kasavana-Smith `5,83%`, pricing floor & FEFO |
| `be/tests/agentAndApi.test.ts` | 24 | Watchdog, percabangan Mode 1/2, anti-kanibalisasi, HITL Approve/Modify/Reject, kuota atomik, token audit `<= 2.500`, `resolveGeminiModel()`, akumulasi re-plan (anti *ping-pong*), re-plan perubahan biaya murni (`isPureScenarioUpdateReason`), *short-circuit* pasca-staging, *pre-fetch* konteks awal, `extractSpikedTargets()` persen & multi-bahan, retry `503`, rotasi *multi-model fallback* ganda, fallback deterministik saat semua gagal, *cooldown* `429`, CSV POS & SSRF-safe webhook |
| `be/tests/authAndCatalog.test.ts` | 2 | Multi-tenant auth, isolasi toko, template usaha, Google Sheets import, R&D ideation & apply |
| `be/tests/mlAndOperations.test.ts` | 10 | 4 model Local ML, **Auto-Tuned Holt 80/20** (`MAPE`/`RMSE` vs *naive baseline* & seri pendek `< 10` hari), Critic Agent, What-If baseline cache & paritas client-side, `buildSafeDatabaseUrl()`, `CachedStoreRepository`, agregasi `getOrderAnalyticsSummary()`, eliminasi N+1, **evaluasi dinamis toko Bakery**, **rate limiter `429` + guard `AUTH_SECRET` produksi**, dan **validasi stok fisik aman satuan `pcs`** |
| `be/tests/wasteAnalytics.test.ts` | 2 | Deteksi batch kedaluwarsa, pengecualian dari `usable_qty`, log alasan waste, guardrail `400`/`404`/`409`, toko kosong |
| `be/tests/ingredientProtection.test.ts` | 2 | `stockProtection` Mode 2, pemotongan kuota berlebih (100 -> 40), penghapusan upsell saat surplus aman = 0 |
| `be/tests/channelSafety.test.ts` | 3 | Evaluasi 4 kanal (`SAFE`, `CLEARANCE_ONLY`, `LOSS_RISK`), paritas client-side, integrasi `GET /api/agent/runs/:runId` |
| `be/tests/fbEconomicsExtensions.test.ts` | 4 | Pure helpers: `computeEffectiveUsageWithYield`, `computeInventoryVariance`, `computeFoodSafetyCutoff`, `calibrateConversionRate` |

Perintah verifikasi resmi untuk struktur `be/` dan `fe/`:
```powershell
npm --prefix be run typecheck
npm --prefix be test
npm --prefix fe run typecheck
npm --prefix fe run build
```

*Hasil eksekusi terakhir (`28 Desember 2026`):* `be` typecheck lulus (0 error), `vitest` **59/59 lulus**, `fe` typecheck lulus (0 error), `vite build` lulus (`35,24s`).
