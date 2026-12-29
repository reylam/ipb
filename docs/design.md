# Software Architecture & System Design Document
## NALARIS, *Autonomous Merchandising, Inventory & Profit Strategist Agent*

| Atribut | Nilai |
|---|---|
| **Versi Dokumen** | `v2.2 (Sync with Auto-Tuned Holt 80/20, Multi-Model Fallback & Production Hardening)` |
| **Tanggal** | 28 Desember 2026 |
| **Kompetisi** | Tech League 2026 (GDG on Campus IPB University), Cabang *Software Development* |
| **Acuan Sinkronisasi** | [requirements.md](file:///c:/Project%20Pribadi/GDGOC%20IPB/docs/requirements.md) (`v2.2`), [test-plan.md](file:///c:/Project%20Pribadi/GDGOC%20IPB/docs/test-plan.md) (`v2.2`), [ui-ux-blueprint.md](file:///c:/Project%20Pribadi/GDGOC%20IPB/docs/ui-ux-blueprint.md) (`v2.2`) |
| **Status** | Terkunci & Tersinkronisasi dengan Implementasi Aktual |

---

## Ringkasan Keputusan Arsitektur (Pragmatis untuk Tim 4 Orang)

Agar sistem **benar-benar selesai, stabil, dan teruji** dalam **~14 hari kerja efektif + 2 hari *buffer*** (1 BE, 1 FE, 1 Proposal, 1 Designer), desain ini mengunci 5 keputusan pragmatis:

1. **Monorepo Ringan (TypeScript *End-to-End*):** `apps/web` (React + Vite + Tailwind), `apps/api` (Express.js + Prisma), dan `packages/shared` (tipe TypeScript, skema Zod, & *constants* bersama) agar kontrak API antara FE dan BE tidak pernah *drift*.
2. **Database Tepat 12 Tabel Inti:** Menyederhanakan 15 tabel konseptual menjadi **12 tabel Prisma-ready** tanpa kehilangan satu pun fungsi bisnis maupun auditabilitas.
3. ***Zero-Login-Friction Demo Workspace*:** Selaras dengan Guidebook resmi (hal. 9, 17, 18, 21), aplikasi terbuka langsung tanpa layar login penghalang untuk *smoke test* juri dan QR Code Poster. Perpindahan peran (**Dashboard Pemilik** ↔ **Mock Storefront**) dilakukan melalui *role switcher* di *top bar*.
4. ***HTTP Polling* (`800 ms`) dibanding SSE:** Memilih *polling* ringan `GET /api/agent/runs/:runId` selama siklus agen berjalan (stop otomatis saat status terminal). Jauh lebih tahan *proxy timeout*, *reverse proxy buffering*, dan mudah di-*debug* saat *live demo* dibanding SSE.
5. ***Parallel Function Calling* + *Deterministic Safe Fallback*:** Agen Gemini (`@google/genai`, model dikonfigurasi via env `GEMINI_MODEL`, default `gemini-4-hydrogen`) mengeksekusi *tool* independen secara paralel sehingga 1 siklus hanya butuh **3–4 *turns*** (**< 8 detik**), menghemat token, dan tetap aman lewat *deterministic fallback* bila API *rate-limit* atau *timeout*.

---

## 1. Arsitektur Sistem

### 1.1 Diagram Arsitektur (*High-Level Architecture*)

```mermaid
flowchart LR
    subgraph Client["Frontend SPA (Vercel, React + Vite + Tailwind)"]
        DASH["Dashboard Admin (Radar, 4 Kuadran, HITL, Evaluasi)"]
        SHOP["Mock Storefront (Simulasi Jam & Smart Upsell Drawer)"]
    end

    subgraph API["Backend API (Railway / Render, Node.js + Express.js)"]
        CTRL["REST Controllers + Zod Validator"]
        PRESET["Scenario Preset Loader (Mode 1, Mode 2, Reset)"]
        ORCH["Agent Orchestrator (Retry, Fallback, Trace Builder)"]
        ENGINE["Analytics Engine (6 Deterministic SQL/TS Tools)"]
        EVAL["Hari+3 Simulation Evaluator"]
    end

    subgraph AI["External AI Layer"]
        GEMINI["Gemini API (@google/genai Function Calling)"]
    end

    subgraph DB["Data Layer (Supabase, PostgreSQL + Prisma ORM)"]
        PG[("PostgreSQL (12 Tabel Inti)")]
    end

    DASH -->|"HTTP JSON + Polling 800ms"| CTRL
    SHOP -->|"HTTP JSON (Atomic Checkout)"| CTRL
    CTRL --> PRESET
    CTRL --> ORCH
    CTRL --> EVAL
    PRESET --> PG
    EVAL --> PG
    ORCH <-->|"Tool Declarations & JSON Ringkas (<= 2500 tok)"| GEMINI
    ORCH -->|"Eksekusi Tool Terkontrol"| ENGINE
    ENGINE -->|"Agregasi SQL Terindeks"| PG
    ORCH -->|"Simpan agent_runs, agent_tool_logs, approval_requests"| PG
    CTRL -->|"Update Kuota Atomik"| PG
```

### 1.2 Batas Tanggung Jawab (*Separation of Concerns*)

| Lapisan | Tanggung Jawab | Hal yang **Dilarang** Dilakukan |
|---|---|---|
| **Frontend (`apps/web`)** | Merender angka **langsung** dari JSON backend/tool, mengelola *polling* *Agent Trace*, validasi UI dasar, kontrol simulasi jam demo. | Menghitung HPP/CM/proyeksi sendiri atau mem-*parsing* angka dari teks prosa LLM; menyimpan `GEMINI_API_KEY`. |
| **REST Controllers (`apps/api`)** | Validasi input (Zod), manajemen *preset state* (`Mode 1`, `Mode 2`, `Reset`), otorisasi *state transition* HITL, transaksi *checkout* atomik. | Memanggil Gemini API pada input tidak valid atau mengubah `upsell_rules` aktif tanpa melalui `approval_requests`. |
| **Analytics Engine (6 Tools)** | Semua agregasi SQL 60 hari, perhitungan Kasavana-Smith `5,83%`, `CM`, `DOI/DTE`, filter anti-kanibalisasi, dan proyeksi 3 skenario. | Mengembalikan daftar transaksi mentah (`orders` / `order_items`) ke LLM. |
| **Agent Orchestrator** | Menerjemahkan input teks bebas, mengatur urutan pemanggilan *tool* secara adaptif, menyusun *Agent Trace* terstruktur, menjalankan *retry/fallback*. | Mengubah angka output *tool*, mengeksekusi *approval* tanpa aksi manusia, atau mengirim *raw chain-of-thought* LLM ke UI. |
| **PostgreSQL / Supabase** | *Single source of truth* untuk BOM, batch `DTE`, histori transaksi, aturan promo/upsell aktif, kuota atomik, dan audit trail agen. | Menyimpan data pribadi asli (wajib 100% sintetis). |

---

## 2. Skema Database & ERD (*Prisma-Ready*, Tepat 12 Tabel Inti)

### 2.1 Peta Penyederhanaan (15 Tabel Konseptual → **12 Tabel Inti**)

| No. | Tabel Inti Final | Sumber / Penggabungan | Alasan Penyederhanaan |
|---|---|---|---|
| 1 | `ingredients` | `ingredients` | Tetap, master bahan kritis & harga aktif saat ini |
| 2 | `ingredient_price_history` | `ingredient_price_history` | Tetap, audit histori kenaikan harga bahan (Mode 1) |
| 3 | `ingredient_batches` | `ingredient_batches` | Tetap, pelacakan stok per *batch*, `DTE`, & *food safety* |
| 4 | `menus` | `menus` | Tetap, katalog 12 menu, kategori, harga reguler, *flag* kemasan |
| 5 | `menu_recipes` | `menu_recipes` | Tetap, relasi BOM (`menu_id` ↔ `ingredient_id`, takaran per porsi) |
| 6 | `orders` | `orders` + **`sales_channels`** | Disatukan via *enum* `SalesChannel` (`DIRECT_WEB`, `GOFOOD`, `GRABFOOD`, `SHOPEEFOOD`) + kolom `channel_commission_rate` |
| 7 | `order_items` | `order_items` | Tetap, detail item per `receipt_id` untuk agregasi *attach rate* & *menu mix* |
| 8 | `promo_rules` | `promo_rules` + **`vouchers`** | Disatukan via *enum* `PromoRuleType` (`VOUCHER_FLAT`, `OFFPEAK_DISCOUNT`, `PERCENT_DISCOUNT`) |
| 9 | `upsell_rules` | `upsell_rules` | Tetap, aturan *smart upsell* (`max_quota`, `used_quota`, `promo_price`, jam aktif) |
| 10 | `agent_runs` | `agent_runs` | Tetap, siklus investigasi, mode, `parent_run_id` (*re-plan*), metrik token |
| 11 | `agent_tool_logs` | `agent_tool_logs` | Tetap · *Agent Trace* terstruktur buatan sistem per langkah *tool* |
| 12 | `approval_requests` | `approval_requests` + **`promo_evaluations`** | Disatukan, keputusan HITL + cek stok fisik 1 menit + edit kuota + kolom `evaluation_snapshot_json` (snapshot evaluasi Hari+3 dari transaksi nyata, disimpan saat jendela 3 hari selesai) |

### 2.2 Diagram ERD (`erDiagram`)

```mermaid
erDiagram
    ingredients ||--o{ ingredient_price_history : "riwayat harga"
    ingredients ||--o{ ingredient_batches : "memiliki batch"
    ingredients ||--o{ menu_recipes : "dipakai resep"
    menus ||--o{ menu_recipes : "tersusun dari"
    menus ||--o{ order_items : "terjual di"
    orders ||--|{ order_items : "berisi item"
    menus ||--o{ promo_rules : "target promo"
    menus ||--o{ upsell_rules : "anchor menu"
    menus ||--o{ upsell_rules : "upsell menu"
    agent_runs ||--o{ agent_runs : "replan parent"
    agent_runs ||--o{ agent_tool_logs : "mencatat langkah"
    agent_runs ||--o| approval_requests : "menghasilkan gerbang"
    approval_requests ||--o{ promo_rules : "mengaktifkan"
    approval_requests ||--o{ upsell_rules : "mengaktifkan"

    ingredients {
        string id PK
        string code UK
        string name
        string unit
        int current_unit_cost_rp
        int default_shelf_life_days
        boolean is_critical
    }
    ingredient_price_history {
        string id PK
        string ingredient_id FK
        int unit_cost_rp
        string source_label
        datetime effective_at
    }
    ingredient_batches {
        string id PK
        string ingredient_id FK
        string batch_code UK
        float remaining_qty
        datetime expires_at
        string status
        datetime verified_at
    }
    menus {
        string id PK
        string code UK
        string name
        string category
        int base_price_rp
        int other_cost_rp
        int packaging_cost_rp
        boolean packaging_included_in_hpp
        string production_mode
        boolean is_active
    }
    menu_recipes {
        string menu_id PK,FK
        string ingredient_id PK,FK
        float qty_per_serving
    }
    orders {
        string id PK
        string receipt_id UK
        string sales_channel
        float channel_commission_rate
        boolean is_new_customer
        int total_net_rp
        int total_discount_rp
        datetime ordered_at
    }
    order_items {
        string id PK
        string order_id FK
        string menu_id FK
        int qty
        int unit_price_rp
        int unit_discount_rp
        int unit_hpp_snapshot_rp
    }
    promo_rules {
        string id PK
        string approval_id FK
        string rule_type
        string target_menu_id FK
        string title
        int discount_amount_rp
        int active_start_hour
        int active_end_hour
        string status
    }
    upsell_rules {
        string id PK
        string approval_id FK
        string anchor_menu_id FK
        string upsell_menu_id FK
        string title
        int promo_price_rp
        int max_quota
        int used_quota
        int active_start_hour
        int active_end_hour
        string status
    }
    agent_runs {
        string id PK
        string parent_run_id FK
        string mode
        string trigger_type
        string trigger_text
        string status
        boolean used_fallback
        int tool_output_tokens
        int llm_input_tokens
        int llm_output_tokens
        datetime started_at
        datetime finished_at
    }
    agent_tool_logs {
        string id PK
        string run_id FK
        int step_order
        string tool_name
        string trace_title
        json trace_facts_json
        string trace_rationale
        json raw_input_json
        json compact_output_json
        int output_tokens
        int duration_ms
    }
    approval_requests {
        string id PK
        string run_id UK,FK
        string status
        json proposed_payload_json
        json rejected_candidates_json
        json projection_json
        string target_ingredient_id FK
        float physical_stock_confirmed
        int proposed_max_quota
        int modified_max_quota
        string rejection_reason
        json evaluation_snapshot_json
        datetime decided_at
    }
```

### 2.3 Skema Prisma (`schema.prisma` · Kontrak Data)

> *Catatan:* Seluruh nominal uang disimpan sebagai **`Int` (Rupiah bulat)** untuk menghindari *floating-point rounding error*. Takaran bahan disimpan sebagai `Float` (satuan terkecil: `ml`, `g`, `pcs`, `lbr`).

```prisma
enum MenuCategory {
  MAIN_DRINK
  FOOD_SNACK
  DESSERT
  ADD_ON
}

enum ProductionMode {
  MADE_TO_ORDER
  SMALL_BATCH_ON_DEMAND
  PRE_BATCHED
}

enum BatchStatus {
  AVAILABLE
  EXPIRED_BLOCKED
  DEPLETED
}

enum SalesChannel {
  DIRECT_WEB
  GOFOOD
  GRABFOOD
  SHOPEEFOOD
}

enum PromoRuleType {
  VOUCHER_FLAT
  OFFPEAK_DISCOUNT
  PERCENT_DISCOUNT
}

enum RuleStatus {
  DRAFT_STAGED
  ACTIVE
  PAUSED
  EXHAUSTED
  REJECTED
}

enum AgentMode {
  MODE_1_COST_SPIKE
  MODE_2_OVERSTOCK
  MODE_3_READONLY_QUERY
}

enum AgentRunStatus {
  RUNNING
  PENDING_APPROVAL
  COMPLETED_APPROVED
  COMPLETED_REJECTED
  COMPLETED_READONLY
  FAILED
}

enum ApprovalStatus {
  PENDING_APPROVAL
  APPROVED
  MODIFIED_APPROVED
  REJECTED
}

model Ingredient {
  id                  String                   @id @default(cuid())
  code                String                   @unique
  name                String
  unit                String
  currentUnitCostRp   Int                      @map("current_unit_cost_rp")
  defaultShelfLifeDay Int                      @map("default_shelf_life_days")
  isCritical          Boolean                  @default(true) @map("is_critical")
  priceHistory        IngredientPriceHistory[]
  batches             IngredientBatch[]
  recipes             MenuRecipe[]
  approvalChecks      ApprovalRequest[]

  @@map("ingredients")
}

model IngredientPriceHistory {
  id           String     @id @default(cuid())
  ingredientId String     @map("ingredient_id")
  unitCostRp   Int        @map("unit_cost_rp")
  sourceLabel  String     @map("source_label")
  effectiveAt  DateTime   @default(now()) @map("effective_at")
  ingredient   Ingredient @relation(fields: [ingredientId], references: [id], onDelete: Cascade)

  @@index([ingredientId, effectiveAt(sort: Desc)])
  @@map("ingredient_price_history")
}

model IngredientBatch {
  id           String      @id @default(cuid())
  ingredientId String      @map("ingredient_id")
  batchCode    String      @unique @map("batch_code")
  remainingQty Float       @map("remaining_qty")
  expiresAt    DateTime    @map("expires_at")
  status       BatchStatus @default(AVAILABLE)
  verifiedAt   DateTime?   @map("verified_at")
  ingredient   Ingredient  @relation(fields: [ingredientId], references: [id], onDelete: Cascade)

  @@index([ingredientId, status, expiresAt])
  @@map("ingredient_batches")
}

model Menu {
  id                     String         @id @default(cuid())
  code                   String         @unique
  name                   String
  category               MenuCategory
  basePriceRp            Int            @map("base_price_rp")
  otherCostRp            Int            @default(0) @map("other_cost_rp")
  packagingCostRp        Int            @default(0) @map("packaging_cost_rp")
  packagingIncludedInHpp Boolean        @default(true) @map("packaging_included_in_hpp")
  productionMode         ProductionMode @default(MADE_TO_ORDER) @map("production_mode")
  prepTimeMinutes        Int            @default(3) @map("prep_time_minutes")
  isActive               Boolean        @default(true) @map("is_active")
  recipes                MenuRecipe[]
  orderItems             OrderItem[]
  promoRules             PromoRule[]
  anchorUpsellRules      UpsellRule[]   @relation("AnchorMenu")
  targetUpsellRules      UpsellRule[]   @relation("UpsellMenu")

  @@map("menus")
}

model MenuRecipe {
  menuId        String     @map("menu_id")
  ingredientId  String     @map("ingredient_id")
  qtyPerServing Float      @map("qty_per_serving")
  menu          Menu       @relation(fields: [menuId], references: [id], onDelete: Cascade)
  ingredient    Ingredient @relation(fields: [ingredientId], references: [id], onDelete: Restrict)

  @@id([menuId, ingredientId])
  @@index([ingredientId])
  @@map("menu_recipes")
}

model Order {
  id                    String       @id @default(cuid())
  receiptId             String       @unique @map("receipt_id")
  salesChannel          SalesChannel @default(DIRECT_WEB) @map("sales_channel")
  channelCommissionRate Float        @default(0) @map("channel_commission_rate")
  isNewCustomer         Boolean      @default(false) @map("is_new_customer")
  totalNetRp            Int          @map("total_net_rp")
  totalDiscountRp       Int          @default(0) @map("total_discount_rp")
  orderedAt             DateTime     @map("ordered_at")
  items                 OrderItem[]

  @@index([orderedAt, isNewCustomer])
  @@index([salesChannel, orderedAt])
  @@map("orders")
}

model OrderItem {
  id                 String @id @default(cuid())
  orderId            String @map("order_id")
  menuId             String @map("menu_id")
  qty                Int
  unitPriceRp        Int    @map("unit_price_rp")
  unitDiscountRp     Int    @default(0) @map("unit_discount_rp")
  unitHppSnapshotRp  Int    @map("unit_hpp_snapshot_rp")
  order              Order  @relation(fields: [orderId], references: [id], onDelete: Cascade)
  menu               Menu   @relation(fields: [menuId], references: [id], onDelete: Restrict)

  @@index([orderId, menuId])
  @@index([menuId])
  @@map("order_items")
}

model PromoRule {
  id               String           @id @default(cuid())
  approvalId       String?          @map("approval_id")
  ruleType         PromoRuleType    @map("rule_type")
  targetMenuId     String?          @map("target_menu_id")
  title            String
  discountAmountRp Int              @map("discount_amount_rp")
  activeStartHour  Int              @default(0) @map("active_start_hour")
  activeEndHour    Int              @default(24) @map("active_end_hour")
  status           RuleStatus       @default(DRAFT_STAGED)
  createdAt        DateTime         @default(now()) @map("created_at")
  targetMenu       Menu?            @relation(fields: [targetMenuId], references: [id])
  approval         ApprovalRequest? @relation(fields: [approvalId], references: [id])

  @@index([status, activeStartHour, activeEndHour])
  @@map("promo_rules")
}

model UpsellRule {
  id              String           @id @default(cuid())
  approvalId      String?          @map("approval_id")
  anchorMenuId    String           @map("anchor_menu_id")
  upsellMenuId    String           @map("upsell_menu_id")
  title           String
  promoPriceRp    Int              @map("promo_price_rp")
  maxQuota        Int              @map("max_quota")
  usedQuota       Int              @default(0) @map("used_quota")
  activeStartHour Int              @default(0) @map("active_start_hour")
  activeEndHour   Int              @default(24) @map("active_end_hour")
  status          RuleStatus       @default(DRAFT_STAGED)
  createdAt       DateTime         @default(now()) @map("created_at")
  anchorMenu      Menu             @relation("AnchorMenu", fields: [anchorMenuId], references: [id])
  upsellMenu      Menu             @relation("UpsellMenu", fields: [upsellMenuId], references: [id])
  approval        ApprovalRequest? @relation(fields: [approvalId], references: [id])

  @@index([status, anchorMenuId])
  @@map("upsell_rules")
}

model AgentRun {
  id               String           @id @default(cuid())
  parentRunId      String?          @map("parent_run_id")
  mode             AgentMode
  triggerType      String           @map("trigger_type")
  triggerText      String           @map("trigger_text")
  status           AgentRunStatus   @default(RUNNING)
  usedFallback     Boolean          @default(false) @map("used_fallback")
  toolOutputTokens Int              @default(0) @map("tool_output_tokens")
  llmInputTokens   Int              @default(0) @map("llm_input_tokens")
  llmOutputTokens  Int              @default(0) @map("llm_output_tokens")
  startedAt        DateTime         @default(now()) @map("started_at")
  finishedAt       DateTime?        @map("finished_at")
  parentRun        AgentRun?        @relation("ReplanTree", fields: [parentRunId], references: [id])
  childRuns        AgentRun[]       @relation("ReplanTree")
  toolLogs         AgentToolLog[]
  approval         ApprovalRequest?

  @@index([status, startedAt(sort: Desc)])
  @@map("agent_runs")
}

model AgentToolLog {
  id                String   @id @default(cuid())
  runId             String   @map("run_id")
  stepOrder         Int      @map("step_order")
  toolName          String   @map("tool_name")
  traceTitle        String   @map("trace_title")
  traceFactsJson    Json     @map("trace_facts_json")
  traceRationale    String   @map("trace_rationale")
  rawInputJson      Json     @map("raw_input_json")
  compactOutputJson Json     @map("compact_output_json")
  outputTokens      Int      @map("output_tokens")
  durationMs        Int      @map("duration_ms")
  createdAt         DateTime @default(now()) @map("created_at")
  run               AgentRun @relation(fields: [runId], references: [id], onDelete: Cascade)

  @@unique([runId, stepOrder])
  @@map("agent_tool_logs")
}

model ApprovalRequest {
  id                      String         @id @default(cuid())
  runId                   String         @unique @map("run_id")
  status                  ApprovalStatus @default(PENDING_APPROVAL)
  proposedPayloadJson     Json           @map("proposed_payload_json")
  rejectedCandidatesJson  Json           @map("rejected_candidates_json")
  projectionJson          Json           @map("projection_json")
  targetIngredientId      String?        @map("target_ingredient_id")
  physicalStockConfirmed  Float?         @map("physical_stock_confirmed")
  proposedMaxQuota        Int?           @map("proposed_max_quota")
  modifiedMaxQuota        Int?           @map("modified_max_quota")
  rejectionReason         String?        @map("rejection_reason")
  evaluationSnapshotJson  Json?          @map("evaluation_snapshot_json")
  decidedAt               DateTime?      @map("decided_at")
  run                     AgentRun       @relation(fields: [runId], references: [id], onDelete: Cascade)
  targetIngredient        Ingredient?    @relation(fields: [targetIngredientId], references: [id])
  promoRules              PromoRule[]
  upsellRules             UpsellRule[]

  @@index([status])
  @@index([status, decidedAt(sort: Desc)])
  @@map("approval_requests")
}
```

**Catatan *Constraint* Level Database (Migrasi SQL):**
* `CHECK (used_quota >= 0 AND used_quota <= max_quota)` pada `upsell_rules`.
* `CHECK (remaining_qty >= 0)` pada `ingredient_batches`.
* `CHECK (active_start_hour >= 0 AND active_end_hour <= 24 AND active_start_hour < active_end_hour)` pada `promo_rules` & `upsell_rules`.

---

## 3. *State Machine* Agen

### 3.1 Diagram State Adaptif (`stateDiagram-v2`)

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> TRIGGER_VALIDATED : Input valid / Preset Mode 1 atau 2
    IDLE --> REJECTED_INPUT : Input kosong atau harga <= 0

    TRIGGER_VALIDATED --> MODE_DETECTED : Muat Cross-Run Feedback Memory (3-5 reject terakhir, ~60-120 tok) + ekstrak mode

    state "Mode 1: Cost-Spike & Margin Leak" as M1 {
        M1_ANALYZE : Call analyze_menu_roles
        M1_BRANCH : Evaluasi status TRAFFIC_DRIVER
        M1_NON_TD : Rekomendasi naik harga / stop promo (TANPA upsell tool)
        M1_TD : Call paralel analyze_hourly_traffic + find_upsell_candidates
        M1_SIM : Call simulate_profit_scenarios (horizon 14 hari)
        M1_STAGE : Call stage_store_actions (DRAFT_STAGED)

        M1_ANALYZE --> M1_BRANCH
        M1_BRANCH --> M1_NON_TD : isTrafficDriver == false
        M1_NON_TD --> M1_SIM
        M1_BRANCH --> M1_TD : isTrafficDriver == true
        M1_TD --> M1_SIM
        M1_SIM --> M1_STAGE
    }

    state "Mode 2: Overstock Clearance (DOI > DTE)" as M2 {
        M2_RADAR : Call scan_inventory_radar (blokir DTE <= 0)
        M2_ROLES_HR : Call paralel analyze_menu_roles + analyze_hourly_traffic
        M2_UPSELL : Call find_upsell_candidates (3 filter + Guardrail 4)
        M2_SIM : Call simulate_profit_scenarios (sampai DTE, 10%/20%/40%)
        M2_STAGE : Call stage_store_actions (DRAFT_STAGED)

        M2_RADAR --> M2_ROLES_HR : Ada bahan DOI > DTE & layak pakai
        M2_ROLES_HR --> M2_UPSELL
        M2_UPSELL --> M2_SIM
        M2_SIM --> M2_STAGE
    }

    state "Mode 3: Read-Only Quick Inquiry (P2)" as M3 {
        M3_QUERY : Call tool baca (radar / menu roles / hourly)
        M3_REPLY : Rangkum jawaban fakta tool (TANPA stage_store_actions)
        M3_QUERY --> M3_REPLY
    }

    MODE_DETECTED --> M1 : Cost-Spike
    MODE_DETECTED --> M2 : Overstock (DOI > DTE)
    MODE_DETECTED --> M3 : Pertanyaan status (opsional P2)
    M3 --> COMPLETED_READONLY : Tidak memicu HITL

    M1_STAGE --> PENDING_APPROVAL : Berhenti di Gerbang HITL
    M2_STAGE --> PENDING_APPROVAL : Berhenti di Gerbang HITL

    M1 --> LLM_SAFE_FALLBACK : Timeout / 429 / 5xx setelah 2 retry
    M2 --> LLM_SAFE_FALLBACK : Timeout / 429 / 5xx setelah 2 retry
    LLM_SAFE_FALLBACK --> PENDING_APPROVAL : Deterministic engine selesaikan rencana (used_fallback=true)

    PENDING_APPROVAL --> COMPLETED_APPROVED : Approve atau Modify & Approve (stok fisik valid)
    PENDING_APPROVAL --> COMPLETED_REJECTED : Reject + alasan (Storefront tidak berubah)
    COMPLETED_REJECTED --> TRIGGER_VALIDATED : Re-plan (parent_run_id + exclusion_filter)

    COMPLETED_APPROVED --> [*]
    COMPLETED_READONLY --> [*]
    REJECTED_INPUT --> [*]
```

### 3.2 Matriks Transisi Penting

| State Asal | Kondisi Pemicu | State Tujuan | Efek Samping (*Side Effect*) |
|---|---|---|---|
| `M1_BRANCH` | `is_traffic_driver == false` (mis. *French Fries*) | `M1_NON_TD` | Agen **tidak memanggil** `find_upsell_candidates`; mengusulkan penyesuaian harga / penghentian voucher. |
| `M1_BRANCH` | `is_traffic_driver == true` (mis. *Es Kopi Susu Aren*, 64% pelanggan baru) | `M1_TD` | Cari *upsell* tanpa bahan yang naik harga, tolak sesama `MAIN_DRINK`, batasi diskon *anchor* ke `14.00–17.00 WIB`. |
| `M2_RADAR` | Batch memiliki `DTE <= 0` | *(Diabaikan / `EXPIRED_BLOCKED`)* | Ditandai terblokir keamanan pangan; tidak masuk perhitungan surplus layak jual. |
| `PENDING_APPROVAL` | Pemilik ubah `physical_stock_confirmed` jadi `0` (Mode 2) | Tetap `PENDING_APPROVAL` (tombol Approve terkunci) | Wajib pilih *"Batalkan"* atau *"Jalankan Ulang dengan Stok Aktual"*. |
| `PENDING_APPROVAL` | Klik *Reject* dengan `rejection_reason` | `COMPLETED_REJECTED` | `promo_rules` / `upsell_rules` aktif tidak berubah; draf ditandai `REJECTED`. |
| `COMPLETED_REJECTED` | Klik *Re-plan* | `TRIGGER_VALIDATED` | Buat `agent_runs` baru dengan `parent_run_id` dan `excluded_menu_ids` diekstrak dari alasan penolakan. |
| `MODE_DETECTED` | Pertanyaan status baca (*"stok susu hari ini?"*) | `MODE_3_READONLY_QUERY` *(P2)* | Panggil *tool* baca saja (`scan_inventory_radar` / `analyze_menu_roles` / `analyze_hourly_traffic`), **tanpa** `stage_store_actions` → `COMPLETED_READONLY`. |
| `TRIGGER_VALIDATED` | Awal setiap siklus investigasi | `MODE_DETECTED` | Muat ***Cross-Run Feedback Memory* (`P1`)**: ambil 3–5 `rejection_reason` terbaru dari `approval_requests` (~60–120 tok) tanpa menambah tabel DB baru. |

---

## 4. Kontrak 6 *Deterministic Tools* & Audit Anggaran Token

Seluruh 6 *tool* diimplementasikan sebagai fungsi TypeScript murni di atas Prisma/PostgreSQL. **Tidak ada baris transaksi mentah yang keluar dari lapisan ini ke LLM.**

### 4.1 Tool 1 · `analyze_menu_roles`
* **Fungsi:** Menghitung *menu mix*, CM (tanpa *double-counting* kemasan), 4 kuadran **Kasavana-Smith (70%)**, *co-purchase rate*, pangsa keranjang pelanggan baru, dan flag `is_traffic_driver`.
* **Input JSON Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "target_menu_ids": { "type": "array", "items": { "type": "string" } },
      "price_overrides": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "ingredient_code": { "type": "string" },
            "new_unit_cost_rp": { "type": "number" }
          },
          "required": ["ingredient_code", "new_unit_cost_rp"]
        }
      },
      "channel": { "type": "string", "enum": ["DIRECT_WEB", "GOFOOD", "GRABFOOD", "SHOPEEFOOD"], "default": "DIRECT_WEB" },
      "lookback_days": { "type": "integer", "default": 60 }
    }
  }
  ```
* **Rumus Deterministik:**
  * `hpp_menu = SUM(qty_per_serving × effective_unit_cost_rp) + other_cost_rp + (packaging_included_in_hpp ? 0 : packaging_cost_rp)`
  * `net_price = base_price_rp - active_voucher_rp - round(base_price_rp × commission_rate)`
  * `cm_rp = net_price - hpp_menu`; `cm_pct = round(cm_rp / net_price × 100, 2)`
  * `popularity_threshold_pct = 0.70 × (100 / active_menu_count)` → untuk **12 menu = `5,83%`**
  * `margin_threshold_rp = SUM(cm_rp × qty) / SUM(qty)` (*weighted average CM*)
  * `is_traffic_driver = (new_cust_basket_share >= 0.50) || (co_purchase_rate >= 0.50 && order_penetration_rate >= 0.25)`
* **Contoh Output JSON Ringkas (~220–280 token):**
  ```json
  {
    "pop_threshold_pct": 5.83,
    "weighted_avg_cm_rp": 6840,
    "items": [
      {
        "code": "M01",
        "name": "Es Kopi Susu Aren",
        "cat": "MAIN_DRINK",
        "quadrant": "PLOWHORSE",
        "is_traffic_driver": true,
        "mix_pct": 24.5,
        "new_cust_share_pct": 64.0,
        "net_price_rp": 15200,
        "hpp_rp": 14600,
        "cm_rp": 600,
        "cm_pct": 3.95,
        "active_voucher_rp": 4800
      }
    ]
  }
  ```
* **Estimasi Token Output:** ~240–300 token (dibatasi ringkasan menu relevan + 1 statistik agregat).

---

### 4.2 Tool 2 · `scan_inventory_radar`
* **Fungsi:** Menghitung `DOI`, `DTE`, status keamanan pangan (`EXPIRED_BLOCKED` untuk `DTE ≤ 0`), surplus stok (`DOI > DTE`), serta mengurutkan prioritas menu berbahan sama berdasarkan **`CM per liter/unit bahan kritis`**.
* **Input JSON Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "ingredient_code": { "type": "string" },
      "only_overstock": { "type": "boolean", "default": true }
    }
  }
  ```
* **Rumus Deterministik:**
  * Hanya menjumlah *batch* dengan `expires_at > NOW()` dan `status = 'AVAILABLE'`. Batch `DTE <= 0` otomatis dilaporkan terpisah di `blocked_expired_batches`.
  * `avg_daily_usage = SUM(order_items.qty × qty_per_serving) / 60`
  * `doi_days = usable_stock / avg_daily_usage`
  * `surplus_qty = max(0, usable_stock - (avg_daily_usage × dte_days))`
  * `cm_per_unit_ingredient = cm_rp / qty_per_serving` (mis. untuk `susu_segar`: dikalikan `1.000` → **`Rp40.000/L`** vs **`Rp35.000/L`**)
* **Contoh Output JSON Ringkas (Mode 2 Live 12 Menu, ~200 token):**
  ```json
  {
    "ingredient": "ING-01",
    "name": "Susu Segar",
    "unit_cost_rp_per_ml": 20,
    "usable_stock_ml": 22000,
    "avg_daily_usage_ml": 16000,
    "doi_days": 1.38,
    "dte_days": 1,
    "is_overstock": true,
    "surplus_ml": 6000,
    "surplus_value_rp": 120000,
    "blocked_expired_batches": 0,
    "priority_menus": [
      { "code": "M01", "usage_l_day": 12.0, "cm_per_l_rp": 40000, "traffic_driver": true },
      { "code": "M02", "usage_l_day": 2.0, "cm_per_l_rp": 35000, "traffic_driver": false }
    ]
  }
  ```
* **Estimasi Token Output:** ~160–240 token.

---

### 4.3 Tool 3 · `analyze_hourly_traffic`
* **Fungsi:** Mengelompokkan struk 60 hari ke jendela *peak* vs *off-peak* (**14.00–17.00 WIB**) dan menghitung rata-rata transaksi *anchor* per hari pada tiap jendela jam.
* **Input JSON Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "anchor_menu_code": { "type": "string" },
      "lookback_days": { "type": "integer", "default": 60 }
    },
    "required": ["anchor_menu_code"]
  }
  ```
* **Contoh Output JSON Ringkas (~130 token):**
  ```json
  {
    "anchor": "M01",
    "avg_daily_anchor_qty": 80,
    "windows": [
      { "label": "PEAK_MORNING", "hours": "08-11", "share_pct": 35.0, "anchor_qty_day": 28 },
      { "label": "PEAK_LUNCH", "hours": "11-14", "share_pct": 25.0, "anchor_qty_day": 20 },
      { "label": "OFF_PEAK", "hours": "14-17", "share_pct": 15.0, "anchor_qty_day": 12 },
      { "label": "PEAK_EVENING", "hours": "17-21", "share_pct": 25.0, "anchor_qty_day": 20 }
    ],
    "recommended_offpeak_window": "14:00-17:00"
  }
  ```
* **Estimasi Token Output:** ~110–150 token.

---

### 4.4 Tool 4 · `find_upsell_candidates`
* **Fungsi:** Menyaring kandidat *upsell* untuk *anchor* terpilih menggunakan **3 filter anti-kanibalisasi + 1 guardrail kuota & jendela jam**, sekaligus merekam kandidat yang **ditolak beserta alasan eksplisit**.
* **Input JSON Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "mode": { "type": "string", "enum": ["MODE_1_COST_SPIKE", "MODE_2_OVERSTOCK"] },
      "anchor_menu_code": { "type": "string" },
      "spiked_ingredient_code": { "type": "string" },
      "overstock_ingredient_code": { "type": "string" },
      "surplus_qty": { "type": "number" },
      "dte_days": { "type": "number" },
      "excluded_menu_codes": { "type": "array", "items": { "type": "string" }, "default": [] }
    },
    "required": ["mode", "anchor_menu_code"]
  }
  ```
* **Aturan Filter Deterministik:**
  * **Mode 1:** Tolak bila *(a)* `code IN excluded_menu_codes`, *(b)* kategori sama dengan *anchor* (`MAIN_DRINK`), *(c)* memakai `spiked_ingredient_code`, atau *(d)* *baseline attach rate* bersama *anchor* `> 25%`.
  * **Mode 2 (3 Filter + Guardrail 4):**
    1. *Kategori komplementer:* tolak bila `category == anchor.category` (tolak `M02 Choco Milkshake`).
    2. *Baseline attach rate rendah:* tolak bila `attach_rate_pct > 25`.
    3. *Pricing floor:* bila `DTE > 2` → wajib `promo_price_rp > full_hpp_rp`; bila `DTE <= 2` (darurat) → wajib `promo_price_rp > incremental_new_cost_rp` (pada *Mini Milk Pudding*: `Rp5.000 > Rp1.500`).
    4. *Guardrail kuota & perluasan jam:* `max_quota = floor(surplus_qty / qty_per_serving)` (`6000 / 150 = 40`). Jika `avg_offpeak_anchor_qty × dte_days < max_quota` (`12 < 40`), perluas `recommended_window` menjadi **`ALL_DAY (08:00-21:00)`**.
* **Contoh Output JSON Ringkas (~220–260 token):**
  ```json
  {
    "mode": "MODE_2_OVERSTOCK",
    "pricing_floor_mode": "EMERGENCY_DTE_LE_2",
    "approved_candidates": [
      {
        "code": "M03",
        "name": "Mini Milk Pudding",
        "cat": "DESSERT",
        "attach_pct": 6.5,
        "full_hpp_rp": 4500,
        "new_cost_rp": 1500,
        "promo_price_rp": 5000,
        "max_quota": 40,
        "recommended_window": "ALL_DAY_08_21",
        "window_expanded": true,
        "production_note": "SMALL_BATCH_ON_DEMAND"
      }
    ],
    "rejected_candidates": [
      { "code": "M02", "name": "Choco Milkshake", "reason": "SAME_CATEGORY_MAIN_DRINK" },
      { "code": "M07", "name": "Matcha Latte", "reason": "SAME_CATEGORY_MAIN_DRINK" }
    ]
  }
  ```
* **Estimasi Token Output:** ~200–280 token.

---

### 4.5 Tool 5 · `simulate_profit_scenarios`
* **Fungsi:** Menghitung proyeksi **sebelum vs sesudah** dalam 3 skenario (**konservatif, moderat, optimis**) secara 100% deterministik.
* **Input JSON Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "mode": { "type": "string", "enum": ["MODE_1_COST_SPIKE", "MODE_2_OVERSTOCK"] },
      "anchor_menu_code": { "type": "string" },
      "upsell_menu_codes": { "type": "array", "items": { "type": "string" } },
      "promo_price_rp": { "type": "number" },
      "max_quota": { "type": "integer" },
      "surplus_qty": { "type": "number" },
      "dte_days": { "type": "number" },
      "horizon_days": { "type": "integer", "default": 14 }
    },
    "required": ["mode", "anchor_menu_code", "upsell_menu_codes"]
  }
  ```
* **Rumus *Golden Benchmark Mode 2* (Terverifikasi Eksak):**
  * `delta_per_portion_above_full_hpp = promo_price_rp - full_hpp_rp` (`5.000 - 4.500 = +Rp500`)
  * `waste_saved_rp = sold_portions × qty_per_serving × unit_cost_rp`
  * `remaining_waste_rp = (surplus_qty - sold_portions × qty_per_serving) × unit_cost_rp`
  * **Fixture 2 menu (`baseline_cm = Rp480.000 + Rp70.000 = Rp550.000`; `waste_before = Rp120.000`; `before_net = Rp430.000`):**
    * Konservatif **10%** (`8 porsi`): `Rp458.000` (`+Rp28.000` / `+6,51%`)
    * Moderat **20%** (`16 porsi`): `Rp486.000` (`+Rp56.000` / `+13,02%`)
    * Optimis **40%** (`32 porsi`): `Rp542.000` (`+Rp112.000` / `+26,05%`)
  * **Live 12 menu:** `surplus_qty = 6.000 ml`, `max_quota = 40`, sehingga **delta absolut tetap eksak `+Rp28.000`, `+Rp56.000`, dan `+Rp112.000`**; `before_net` dan `% uplift` otomatis menghitung total CM seluruh menu susu aktif.
  * **Mode 1 (`horizon_days = 14`):** membandingkan `14 × anchor_qty_day × Rp600` (tanpa aksi) vs pembatasan voucher ke jam sepi + tambahan CM dari *upsell* (*Butter Croissant* / *Extra Espresso Shot*) pada asumsi konversi konservatif (10%), moderat (20%), optimis (30%).
* **Catatan Produksi *Non-On-Demand*:** Apabila `production_mode == 'PRE_BATCHED'`, rumus otomatis mengurangi `(max_quota - sold_portions) × incremental_new_cost_rp` sebagai biaya porsi terbuang.
* **Estimasi Token Output:** ~200–270 token.

---

### 4.6 Tool 6 · `stage_store_actions`
* **Fungsi:** Menyimpan draf aturan promo & *smart upsell* (`status = DRAFT_STAGED`) serta membuat record `approval_requests` (`status = PENDING_APPROVAL`). **Dilarang keras mengaktifkan aturan ke `ACTIVE` dari dalam *tool* ini.**
* **Input JSON Schema:**
  ```json
  {
    "type": "object",
    "properties": {
      "run_id": { "type": "string" },
      "headline": { "type": "string" },
      "business_summary": { "type": "string" },
      "promo_action": {
        "type": "object",
        "properties": {
          "rule_type": { "type": "string", "enum": ["OFFPEAK_DISCOUNT", "VOUCHER_FLAT", "PERCENT_DISCOUNT"] },
          "target_menu_code": { "type": "string" },
          "title": { "type": "string" },
          "discount_amount_rp": { "type": "integer" },
          "active_start_hour": { "type": "integer" },
          "active_end_hour": { "type": "integer" }
        }
      },
      "upsell_actions": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "anchor_menu_code": { "type": "string" },
            "upsell_menu_code": { "type": "string" },
            "title": { "type": "string" },
            "promo_price_rp": { "type": "integer" },
            "max_quota": { "type": "integer" },
            "active_start_hour": { "type": "integer" },
            "active_end_hour": { "type": "integer" }
          },
          "required": ["anchor_menu_code", "upsell_menu_code", "title", "promo_price_rp", "max_quota"]
        }
      }
    },
    "required": ["run_id", "headline", "business_summary"]
  }
  ```
* **Contoh Output JSON Ringkas (~90 token):**
  ```json
  {
    "approval_id": "apr_01J...",
    "status": "PENDING_APPROVAL",
    "staged_promo_count": 0,
    "staged_upsell_count": 1,
    "storefront_mutated": false
  }
  ```
* **Estimasi Token Output:** ~80–110 token.

---

### 4.7 Audit Anggaran Token per Siklus Investigasi

| Komponen | Estimasi Mode 1 (*Traffic Driver*) | Estimasi Mode 2 (*Overstock*) | Batas Wajib (`NFR-TOK-01`) |
|---|---|---|---|
| Tool 1 `analyze_menu_roles` | ~260 tok | ~220 tok | ~80–300 tok/tool |
| Tool 2 `scan_inventory_radar` | *(opsional ~160 tok)* | ~220 tok | ~80–300 tok/tool |
| Tool 3 `analyze_hourly_traffic` | ~130 tok | ~130 tok | ~80–300 tok/tool |
| Tool 4 `find_upsell_candidates` | ~250 tok | ~250 tok | ~80–300 tok/tool |
| Tool 5 `simulate_profit_scenarios` | ~240 tok | ~260 tok | ~80–300 tok/tool |
| Tool 6 `stage_store_actions` | ~95 tok | ~95 tok | ~80–300 tok/tool |
| **Total Output Semua *Tool*** | **~975–1.135 tok** | **~1.175 tok** | **≤ 2.500 tok** *(~53% headroom)* |
| **Total Input + Output LLM** *(terpisah, 3–4 turns paralel)* | **~5.200–6.600 tok** | **~5.600–7.200 tok** | Diukur aktual via `usageMetadata` |

---

## 5. *System Prompt* Agen & Format *Agent Trace*

### 5.1 *System Prompt* Agen (Konfigurasi `systemInstruction`)

```text
Kamu adalah Agen Strategis Merchandising, Inventori & Profit untuk kafe UMKM Indonesia.
Tugasmu adalah menyelidiki kebocoran margin (Mode 1: Cost-Spike) dan bahan kritis berlebih
(Mode 2: Overstock Clearance, DOI > DTE) menggunakan 6 tool deterministik yang tersedia.

ATURAN WAJIB (TIDAK BOLEH DILANGGAR):
1. ZERO MATH HALLUCINATION: Jangan pernah menghitung ulang, membulatkan sendiri, atau mengarang
   angka HPP, Contribution Margin, kuota, surplus, waste, atau proyeksi. Seluruh angka dalam
   ringkasanmu WAJIB disalin persis dari field JSON output tool.
2. PENALARAN ADAPTIF:
   - Pada Mode 1 (Cost-Spike), panggil analyze_menu_roles terlebih dahulu.
     Jika item bermasalah memiliki is_traffic_driver == false, JANGAN memanggil find_upsell_candidates;
     usulkan penyesuaian harga atau penghentian voucher, lanjut simulate_profit_scenarios lalu stage_store_actions.
     Jika is_traffic_driver == true, panggil analyze_hourly_traffic dan find_upsell_candidates secara paralel,
     lalu simulate_profit_scenarios dan stage_store_actions.
   - Pada Mode 2 (Overstock), panggil scan_inventory_radar terlebih dahulu.
     Jika ada bahan DOI > DTE, panggil analyze_menu_roles dan analyze_hourly_traffic secara paralel,
     lalu find_upsell_candidates, simulate_profit_scenarios, dan stage_store_actions.
3. KEAMANAN PANGAN: Bahan dengan DTE <= 0 dilarang direkomendasikan atau dijual.
4. ANTI-KANIBALISASI & EXPLICIT REJECTION: Hormati semua alasan penolakan dari tool
   (sesama kategori minuman utama, attach rate > 25%, memakai bahan naik harga, atau excluded_menu_codes
   saat re-plan). Sebutkan kandidat yang ditolak secara ringkas dan jelas.
5. GERBANG HITL: Kamu hanya boleh menyiapkan draf melalui stage_store_actions. Jangan pernah
   menyatakan promo sudah aktif di Storefront sebelum pemilik menyetujuinya.
6. TRANSPARANSI ASUMSI: Selalu tegaskan bahwa tingkat konversi upsell (mis. 10%/20%/40%)
   adalah asumsi simulasi, bukan jaminan realisasi.
7. BAHASA: Gunakan Bahasa Indonesia profesional yang ringkas dan mudah dipahami pemilik kafe.
   Jangan pernah menampilkan raw chain-of-thought; cukup ringkasan alasan bisnis berbasis fakta tool.
8. CROSS-RUN FEEDBACK MEMORY (P1): Jika konteks menyediakan riwayat alasan penolakan pemilik
   (3-5 catatan REJECTED terakhir), hormati preferensi tersebut secara proaktif dan sebutkan
   secara singkat bila hal itu memengaruhi pemilihan kandidat.
9. READ-ONLY QUICK INQUIRY (P2): Untuk pertanyaan status toko (stok/DOI/DTE, penjualan/kuadran,
   jam ramai/sepi), panggil tool baca terkait lalu jawab ringkas berbasis angka tool TANPA memanggil
   stage_store_actions. Jika pertanyaan di luar cakupan data toko, tolak sopan tanpa mengarang data.
```

### 5.2 Format *Agent Trace* Buatan Sistem (Bukan *Raw Internal Reasoning*)

Setiap kali `Agent Orchestrator` mengeksekusi sebuah *tool*, **backend TypeScript** membentuk objek `AgentToolLog` terstruktur yang aman dan ramah pemilik kafe:

```json
{
  "step_order": 2,
  "tool_name": "analyze_menu_roles",
  "trace_title": "Memeriksa Peran Menu & Status Traffic Driver",
  "trace_facts": [
    "Es Kopi Susu Aren hadir di 64,0% keranjang pelanggan baru (ambang >= 50%)",
    "CM turun menjadi Rp600 (3,95%) akibat susu Rp24.000/L + voucher Rp4.800"
  ],
  "trace_rationale": "Karena berstatus Traffic Driver, kenaikan harga reguler berisiko menggerus kunjungan pelanggan baru. Strategi dialihkan ke pembatasan diskon jam sepi dan upsell komplementer tanpa susu.",
  "duration_ms": 84,
  "output_tokens": 258
}
```

---

## 6. *REST API Contract*

Base URL produksi: `/api`. Format error standar: `{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [...] } }`.

| Method & Path | Fungsi | Status Sukses | Status Error Utama |
|---|---|---|---|
| `GET /api/health` | *Health check* server & koneksi DB | `200 OK` | `503` (DB putus) |
| `POST /api/presets/:mode/load` | **Hanya mode uji / lokal tanpa login (tidak didaftarkan di production).** *Scenario Preset Loader* (`mode_1_cost_spike`, `mode_2_overstock`, `baseline_reset`; body opsional `{ "clear_feedback_memory": true }`) | `200 OK` | `400` (mode invalid) |
| `GET /api/dashboard/overview` | Ringkasan Radar Stok DOI/DTE, **`anomalies[]` (*Proactive Anomaly Watchdog*)**, Matriks 4 Kuadran Kasavana-Smith, Katalog 12 Menu & BOM | `200 OK` | `500` |
| `POST /api/agent/runs` | Memulai siklus investigasi agen (teks bebas atau preset) | `202 Accepted` | `400` (input invalid/negatif) |
| `GET /api/agent/runs/:runId` | *Polling* (`800 ms`) status, *Agent Trace*, proposal HITL, & token metrics | `200 OK` | `404` |
| `POST /api/agent/runs/:runId/decision` | Keputusan HITL (`APPROVE`, `MODIFY_APPROVE`, `REJECT`) + opsional `trigger_replan`. Bila Telegram tertaut, chat diberi kabar keputusan dari web | `200 OK` | `400` / `409` (stok fisik 0 atau sudah diputuskan) |
| `POST /api/agent/sweep` | Agen proaktif untuk toko sendiri: watchdog, lalu agen menyusun saran (menunggu keputusan), lalu notifikasi Telegram. Status: `PROPOSED`, `PENDING_EXISTS`, `NO_ANOMALY`, `ALREADY_CHECKED`, `NO_PROPOSAL` | `200 OK` | `429` |
| `GET\|POST /api/cron/agent-sweep` | Pengecekan terjadwal semua toko. Wajib `Authorization: Bearer <CRON_SECRET>`; `404` bila `CRON_SECRET` kosong | `200 OK` | `401` / `404` |
| `GET /api/notifications/telegram` | Status bot dan tautan chat toko (`configured`, `linked`, `telegram_username`) | `200 OK` | `401` |
| `POST /api/notifications/telegram/link` | Membuat tautan `t.me/<bot>?start=<token>` sekali pakai (berlaku 15 menit, disimpan sebagai hash SHA-256) | `200 OK` | `503` (bot belum diatur) / `502` |
| `POST /api/notifications/telegram/test` · `DELETE /api/notifications/telegram` | Kirim pesan uji · lepas tautan | `200 OK` | `409` (belum tertaut) / `503` |
| `POST /api/telegram/webhook` | Update bot (perintah `/start`, `/status`, `/cek`, `/lepas` dan tombol Setujui/Tolak). Wajib header `X-Telegram-Bot-Api-Secret-Token` | `200 OK` | `401` / `404` / `503` |
| `GET /api/storefront/config?simHour=15` | **Hanya mode uji / lokal tanpa login.** Menu, banner promo aktif sesuai `simHour`, *upsell rules* dengan `remaining_quota > 0` | `200 OK` | `400` |
| `POST /api/storefront/checkout` | **Hanya mode uji / lokal tanpa login; production memakai `/api/toko/:slug/checkout` (jam & kanal ditentukan server).** *Checkout* atomik *Mock Storefront* + pengurangan `used_quota` aman *race condition* + **FEFO *auto-deduction* stok `ingredient_batches`** | `201 Created` | `409` (`QUOTA_EXHAUSTED`, `OUT_OF_STOCK` bila stok bahan kurang, `MENU_UNAVAILABLE` untuk menu nonaktif, `UPSELL_ANCHOR_MISSING` bila harga upsell diklaim tanpa menu jangkar) |
| `GET /api/evaluations/:approvalId` | Laporan Evaluasi Hari+3 dari transaksi nyata sejak keputusan (`is_simulation: false`, status `NO_DATA` bila belum ada pesanan) | `200 OK` | `404` |

### Contoh Payload Kritis

**1. `POST /api/agent/runs` (Request → `202 Accepted`):**
```json
// Request
{ "trigger_type": "FREE_TEXT", "trigger_text": "Harga susu naik jadi Rp24.000/L" }
// Response 202
{ "run_id": "run_01J...", "status": "RUNNING", "poll_after_ms": 800 }
```

**2. `POST /api/agent/runs/:runId/decision` (`MODIFY_APPROVE` & `REJECT`):**
```json
// Request (Modify & Approve)
{
  "decision": "MODIFY_APPROVE",
  "physical_stock_confirmed": 22.0,
  "modified_max_quota": 30
}
// Request (Reject + Re-plan)
{
  "decision": "REJECT",
  "rejection_reason": "Butter Croissant hampir habis, utamakan opsi non-roti",
  "trigger_replan": true,
  "excluded_menu_codes": ["M04"]
}
```

**3. `POST /api/storefront/checkout` (Atomik Kuota):**
```json
// Request
{
  "sim_hour": 15,
  "items": [{ "menu_code": "M01", "qty": 1 }],
  "accepted_upsell_rule_id": "ups_01J..."
}
// Response 201
{ "receipt_id": "KRR-DEMO-0042", "total_net_rp": 25000, "upsell_remaining_quota": 39 }
// Response 409 (saat kuota habis karena race condition)
{ "error": { "code": "QUOTA_EXHAUSTED", "message": "Kuota promo Mini Milk Pudding baru saja habis." } }
```

---

## 7. Blueprint UI/UX & *State Flow* Semua Halaman

### 7.1 Navigasi Global (*0-Click Demo Workspace*)
* **Top Bar:** `[Logo / Nama Produk]` | *Role Switcher:* **`Dashboard Pemilik`** / **`Mock Storefront`** | *Badge Preset Aktif* (`Baseline` / `Mode 1` / `Mode 2`) | Tombol **`Reset Demo`**.
* **Prinsip Visual:** Tema terang profesional (*high-contrast* agar tetap tajam saat direkam **720p/1080p** dan di Poster 4:5), warna aksen terukur (Hijau = aman/uplift, Amber = peringatan/jam sepi, Merah = kritis `DTE ≤ 2` / *margin leak* / ditolak).

### 7.2 *State Flow* Navigasi Antar Layar (`flowchart TD`)

```mermaid
flowchart TD
    HOME["Top Bar: Role Switcher (0-Click tanpa login)"] --> DASH["1. Dashboard Overview"]
    HOME --> SHOP["3. Mock Storefront"]

    DASH --> TRIG["Dual-Mode Trigger (Teks Bebas / 2 Tombol Preset)"]
    TRIG -->|"POST /api/agent/runs"| HITL["2. Investigasi & Gerbang HITL"]
    HITL -->|"Polling 800ms"| TRACE["Live Agent Trace + Kandidat Ditolak + Proyeksi 3 Skenario"]
    TRACE --> CHECK["Cek Stok Fisik 1 Menit & Edit Kuota"]
    CHECK -->|"Approve / Modify"| ACTIVE["Promo & Upsell Aktif di Storefront"]
    CHECK -->|"Reject + Alasan"| REPLAN["State Tidak Berubah -> Opsi Re-plan"]
    REPLAN --> HITL
    ACTIVE --> SHOP
    ACTIVE --> EVAL["4. Evaluasi Pasca-Promo (Transaksi Nyata Hari+3)"]
```

### 7.3 Blueprint Blok Layout 4 Halaman Utama

1. **Halaman 1 · *Dashboard Overview***
   * Baris KPI: Jumlah Menu Aktif (`12`), Bahan Kritis `DOI > DTE` (badge merah), *Margin Leak* Terdeteksi, Status Token Rata-rata (`≤ 2.500 tok`).
   * **Banner *Proactive Anomaly Watchdog*** (otomatis muncul jika `anomalies[].length > 0`): merangkum anomali aktif (mis. *"Susu Segar surplus 6,0 L (DTE 1 hari)"* atau *"CM Es Kopi Susu Aren turun ke 3,95%"*) dengan 1 tombol aksi **`Jalankan Investigasi Agen`**.
   * **Panel *Dual-Mode Trigger*** (menonjol di atas): *Input* teks bebas + tombol *Jalankan Investigasi* + 2 tombol cepat: **`Preset Mode 1: Susu Rp24.000/L`** & **`Preset Mode 2: Overstock Susu (DTE 1)`**.
   * **Grid 2 Kolom:** Kiri = **Radar Stok DOI vs DTE** (progress bar & badge `EXPIRED_BLOCKED` / `KRITIS` / `AMAN`); Kanan = **Matriks 4 Kuadran Kasavana-Smith** (*scatter chart*, garis vertikal **`5,83%`**, garis horizontal *weighted avg CM*, badge `TRAFFIC DRIVER`).
2. **Halaman 2 · *Investigasi Agen & Gerbang HITL* (5 Elemen Wajib)**
   * **Banner Fallback** (hanya muncul bila `used_fallback = true`): *"Mode Aman Deterministik aktif (API LLM sedang melambat)"*.
   * **Kolom Kiri:** **(1) *Agent Trace*** (stepper vertikal bernomor: ikon *tool*, fakta angka, alasan bisnis, durasi ms, badge token) + **(2) Kandidat Ditolak** (kartu merah muda dengan *chip* alasan eksplisit).
   * **Kolom Kanan:** **(3) Proyeksi Sebelum vs Sesudah** (bar chart + tabel 3 skenario `10% / 20% / 40%` lengkap label **"Asumsi Simulasi"**) + **(4) Cek Stok Fisik 1 Menit & Edit Kuota** (input angka aktual + slider/input `max_quota` + peringatan bila stok `0`) + **(5) 3 Tombol Keputusan** (*Approve & Terapkan*, *Modifikasi & Approve*, *Reject*).
3. **Halaman 3 · *Mock Storefront***
   * *Control Bar Demo:* **Simulasi Jam Operasional (`08:00` – `21:00 WIB`)** dengan tombol cepat `09:00 (Ramai)` vs `15:00 (Sepi)` agar aturan jam Mode 1 langsung terbukti.
   * **Katalog Grid Menu** (dengan badge diskon jam sepi / harga reguler) + **Cart Sidebar**.
   * ***Smart Upsell Drawer*** (muncul otomatis saat *anchor* masuk keranjang): menampilkan nama promo, harga spesial, **hitung mundur kuota (`Sisa 40 / 40`)**, tombol *Tambah ke Keranjang*, dan otomatis tersembunyi saat `remaining_quota = 0`.
4. **Halaman 4 · *Evaluasi Pasca-Promo (Transaksi Nyata Hari+3)***
   * **Banner Permanen (kuning/biru jelas):** **`DATA SIMULASI PASCA-EKSEKUSI (HARI+3) · Bukan transaksi riil 3 hari`**.
   * 4 Kartu Perbandingan Proyeksi vs Realisasi: Konversi *Upsell*, *Waste* Terselamatkan (L & Rp), *Blended Margin*, dan Status Anti-Kanibalisasi (`AMAN` / `WASPADA`).

### 7.4 Strategi *Low-Friction UMKM* (Anti-*Data-Entry-Fatigue*)
Agar pemilik kafe tidak merasa repot saat mencatat operasional sehari-hari:
1. ***Perpetual Inventory* (FEFO *Auto-Deduction*):** Stok keluar **100% otomatis**: setiap *checkout* memotong `ingredient_batches.remaining_qty` sesuai resep (`menu_recipes`) mulai dari *batch* paling cepat kedaluwarsa (`ORDER BY expires_at ASC`). Pemilik/staf hanya mencatat stok masuk saat belanja supplier (2–3×/minggu).
2. **Pareto Top 10–15 Bahan Kritis:** Tidak perlu mencatat garam, tisu, atau es batu, cukup bahan mahal dan cepat basi yang menggerakkan laba.
3. ***POS-Agnostic Sync* / Impor Ringan:** Data transaksi dibaca dari POS yang sudah dipakai pemilik (CSV export/sync di `P2` & *roadmap*), bukan ketik ulang struk manual.
4. **Pemicu 1 Kalimat Natural & *Proactive Watchdog*:** Radar proaktif menangkap anomali otomatis; bila perlu input manual, cukup ketik *"Harga susu naik jadi Rp24.000/L"* tanpa mengisi *form* panjang multi-kolom.
5. **Cek Stok Fisik 1 Menit Terarah:** Hanya diminta untuk **1 bahan kritis** yang terdeteksi radar (mengoreksi selisih dapur/*shrinkage*), bukan *stock opname* seluruh gudang.
6. ***Roadmap* Otomatisasi Pasca-Lomba:** OCR nota supplier (foto → otomatis update `ingredient_price_history`) dan *WhatsApp Bot Alert* (*approve* promo langsung dari chat).

---

## 8. *Error Handling*, *Concurrency* & *Guardrails*

| Skenario Kegagalan / Edge Case | Mekanisme Proteksi | Respons Sistem & UI |
|---|---|---|
| **1. Gemini API *timeout* (> 8 dtk), HTTP `429`, atau `5xx`** | *Retry* 2x dengan *exponential backoff* (`1 dtk`, `2 dtk`). Jika tetap gagal → ***Deterministic Safe Fallback*** menjalankan urutan *tool* deterministik yang sama tanpa LLM. | `agent_runs.used_fallback = true`. UI tetap berhenti di gerbang HITL dengan badge informatif; **nol *crash* / layar putih**. |
| **2. Output LLM bukan JSON valid / menyisipkan angka karangan** | Validasi Zod pada payload `stage_store_actions` + 1x *re-prompt* perbaikan. Seluruh angka UI **dipaksa** membaca `compact_output_json` / `projection_json` hasil *tool*, bukan teks prosa LLM. | Angka finansial di UI dijamin 100% bebas halusinasi. |
| **3. Input teks bebas kosong, harga negatif, atau di luar domain** | Validasi Zod + *regex/keyword gate* sebelum memanggil Gemini API. | `400 Bad Request` dengan pesan ramah Bahasa Indonesia; **0 token LLM terbuang**. |
| **4. Stok fisik diubah jadi `0` (atau `DOI ≤ DTE`) di HITL** | Validasi server & klien pada `POST /api/agent/runs/:runId/decision`. | Tombol *Approve* terkunci (`409 Conflict` bila dipaksa via API); muncul saran *"Batalkan / Jalankan Ulang Agen dengan Stok Aktual"*. |
| **5. *Race condition* kuota promo habis saat *checkout* konkuren** | Transaksi Prisma + *atomic conditional SQL update*: `UPDATE upsell_rules SET used_quota = used_quota + 1 WHERE id = $1 AND status = 'ACTIVE' AND used_quota < max_quota RETURNING used_quota, max_quota`. Jika 0 baris terpengaruh → lempar `QUOTA_EXHAUSTED`. Bila `used_quota == max_quota`, ubah `status = 'EXHAUSTED'`. | Transaksi pertama sukses (`201`); transaksi kedua menerima `409` dengan toast ramah `"Kuota promo baru saja habis"` & *drawer* me-*refresh* otomatis. |
| **6. Pemilik menekan *Reject* di gerbang HITL** | Mutasi terisolasi hanya ke `approval_requests` dan `agent_runs`. | Tabel `promo_rules` & `upsell_rules` aktif **tidak disentuh sama sekali**; alasan penolakan disimpan untuk *re-plan* dengan `excluded_menu_codes`. |
| **7. Bahan kedaluwarsa (`DTE ≤ 0`) di database** | *Hard filter* `expires_at > NOW() AND status = 'AVAILABLE'` pada SQL `scan_inventory_radar`, `find_upsell_candidates`, dan *FEFO auto-deduction*. | *Batch* ditandai `EXPIRED_BLOCKED` pada Radar Stok, tidak pernah dipotong sebagai stok jual, dan tidak pernah ditawarkan ke pelanggan. |
| **8. Stok keluar tidak sinkron saat transaksi (*FEFO Auto-Deduction*)** | Di dalam transaksi Prisma yang sama dengan `POST /api/storefront/checkout`, kurangi `remaining_qty` dari `ingredient_batches` berurutan `expires_at ASC` (`WHERE status = 'AVAILABLE' AND expires_at > NOW()`). Bila *batch* pertama habis, lanjut ke *batch* berikutnya dan ubah status menjadi `DEPLETED` bila `0`. | Saldo stok di Radar otomatis berkurang *real-time* pasca-*checkout* (contoh: 1 *Es Kopi Susu Aren* + 1 *Mini Milk Pudding* = `-300 ml` susu segar). |


---

## 9. Addendum Arsitektur v2.0 · NALARIS Hybrid Local ML, Multi-Agent Critic & Multi-Tenant SaaS

Pembaruan ini menyelaraskan dokumen desain dengan implementasi produksi **NALARIS** (Multi-Tenant UMKM F&B):

### 9.1 Hybrid Local-First Quantitative ML Engine (`packages/shared/src/mlModels.ts`)
Untuk menekan biaya dan latensi token LLM (serta menjamin determinisme 100%), seluruh komputasi kuantitatif dijalankan secara lokal di backend TypeScript (`< 5 ms`, Rp0 biaya API Gemini), sementara **Google Gemini (`@google/genai`, `ai.models.generateContent`, default `gemini-2.5-flash`)** difokuskan pada penalaran semantik, *multi-turn function calling*, dan sintesis rekomendasi:

| Model ML Lokal | Algoritma / Formula | Fungsi di NALARIS |
| --- | --- | --- |
| **1. Demand Forecaster** | *Holt's Double Exponential Smoothing* ($\alpha=0.35, \beta=0.15$) + pengali musiman akhir pekan | Memprediksi kebutuhan bahan baku 7 hari ke depan, tren (`NAIK`/`TURUN`/`STABIL`), dan `forecastedDoiDays`. |
| **2. Statistical Anomaly Detector** | *Hybrid Z-Score* + *Robust Median Absolute Deviation (MAD)* | Menilai skor anomali (`0–100`) pada omzet harian & volume struk secara statistik tanpa memanggil LLM. |
| **3. Market Basket Mining** | *Apriori Co-Occurrence* (*Support*, *Confidence*, *Lift*) | Mengukur kekuatan pasangan menu organik vs peluang *smart upsell* (`UPSELL_OPPORTUNITY`). |
| **4. Price Elasticity & What-If** | Elastisitas harga *log-linear* ($\varepsilon=-1.25$ untuk *Traffic Driver*, $-0.75$ untuk non-*Traffic Driver*) + komisi kanal (`0%–20%`) | Menggerakkan **Simulator What-If Multi-Channel** real-time (*Direct/GoFood/GrabFood/ShopeeFood*), menghitung titik impas & harga optimal. |

### 9.2 Multi-Agent Self-Correction Loop (Strategist + Finance & Risk Critic Agent)
Sebelum draf berhenti di gerbang HITL (`runStageStoreActions`), **Finance & Risk Critic Agent** (`apps/api/src/agent/criticAgent.ts`) mengaudit usulan Strategist terhadap **5 guardrail keras** secara lokal (hemat ~680 token LLM per siklus):
1. `FOOD_SAFETY_DTE`: nol ketergantungan pada batch `EXPIRED_BLOCKED`.
2. `ANTI_CANNIBALIZATION`: otomatis menghapus pasangan upsell sesama `MAIN_DRINK`.
3. `MARGIN_FLOOR`: otomatis menaikkan `promoPriceRp` jika melanggar batas margin aman.
4. `WINDOW_CAPACITY`: otomatis memperluas jendela upsell menjadi `08.00–21.00 WIB` bila kuota melampaui kapasitas jam sepi.
5. `PO_SHELF_LIFE`: memastikan cakupan hari pada draf PO restok (`draft_restock_order`, tool ke-7) selalu di bawah umur simpan bahan.

Hasil audit (`score 0–100`, `verdict: PASS | REVISED_AND_PASS`, daftar revisi) dicatat sebagai langkah `critic_risk_audit` di `AgentToolLog` dan ditampilkan langsung pada kartu HITL.

### 9.3 Ekspansi Aksi Sistem, Multi-Tenant & Deployment Vercel
- **Isolasi Multi-Tenant:** Tabel `users` & `stores` (`BusinessType`: `COFFEE_SHOP`, `BAKERY_PASTRY`, `FAST_CASUAL`, `BEVERAGE_BAR`, `CUSTOM`) terisolasi di PostgreSQL/Supabase schema `?schema=labaloop`. Akun baru hasil registrasi dimulai dari katalog kosong (0 bahan, 0 menu).
- **Ingestion Berkas Nyata:** Impor bahan baku massal via **Excel `.xlsx`/`.csv`** dan **tautan Google Sheets publik** (SSRF-locked khusus `docs.google.com`, dilengkapi tabel pratinjau edit) serta impor **CSV transaksi POS** (`POST /api/catalog/orders/import-csv`).
- **Agen R&D Produk & Tren Pasar:** `GET /api/rnd/trends`, `POST /api/rnd/ideate`, dan `POST /api/rnd/apply` (HITL 1-klik membuat bahan baru & resep menu langsung ke Supabase).
- **Live Operations & Outbound Webhook:** `GET /api/operations/live`, `PATCH /api/operations/rules/:kind/:id` (Pause/Resume aturan promo & upsell live), `POST /api/analytics/what-if`, serta pengiriman **Webhook HTTPS eksternal** (SSRF-guarded, kompatibel Discord/Slack/n8n) pasca-Approve.
- **Deployment Produksi:** 1-Project Monorepo Vercel ([vercel.json](../vercel.json) + [api/index.mjs](../api/index.mjs)) menyajikan SPA React (`apps/web/dist`) dan Serverless API (`/api/*`) pada satu origin.

---

## 10. Pembaruan Arsitektur v2.1 (Struktur `be/` + `fe/`, Performa & Guardrail Baru)

### 10.1 Pemisahan Standalone `be/` & `fe/` (Update Rey `5d1fa00`)
- **`be/` (`nalaris-be`):** Express 5, Prisma 6, Zod, PDFKit, Gemini `@google/genai`, Vitest, dan modul bersama di `be/src/shared/` (menggantikan `apps/api` dan `packages/shared`).
- **`fe/` (`nalaris-fe`):** React 18, Vite 6, Tailwind CSS 3.4, TanStack React Query (`staleTime: 60_000`, `gcTime: 10 menit`), *route-level code splitting* (`React.lazy` + `<Suspense>`), redesain UI bersih, serta sticky Catalog tabs & Add Menu form (menggantikan `apps/web`).

### 10.2 Arsitektur Pool, Caching & Optimasi Latensi Database
- **Safe Supabase Connection Pool (`be/src/repositories/index.ts`):** `buildSafeDatabaseUrl()` otomatis menyetel `connection_limit=5`, `pool_timeout=20`, dan `pgbouncer=true` pada port `6543` agar aman terhadap batas `pool_size: 15` Session Pooler. Dilengkapi *graceful shutdown* (`SIGINT`/`SIGTERM` memanggil `$disconnect()`).
- **Centralized Multi-Tenant Cache (`be/src/repositories/cachedRepository.ts`):** `CachedStoreRepository` membungkus `PrismaStoreRepository` dengan cache TTL 60 detik per `storeId`, *in-flight request deduplication*, dan invalidasi otomatis per-resource saat mutasi (katalog, order, checkout, run agen, log tool, keputusan HITL, preset).
- **SQL Aggregation untuk Cold-Start Dashboard (`getOrderAnalyticsSummary`):** Menggantikan penarikan ~14.400 baris mentah (`orders` + `order_items`) di `GET /api/dashboard/overview` dengan 2 query `$queryRaw` paralel (1 baris total + ~12 baris agregat per menu).
- **Eliminasi N+1 & Waterfall di `AI Strategist`:**
  - `getRecentAgentRuns()` tidak lagi menyertakan `toolLogs` berat.
  - `getApprovalsByRunIds()` memuat seluruh approval dalam 1 query batch.
  - `GET /api/agent/runs` mengembalikan `latest_run_detail` langsung dalam 1 ronde HTTP; `AgentHitlPage.tsx` memakainya sebagai `initialData`.
  - `GET /api/agent/runs/:runId` menjalankan `getAgentRun` dan `getApprovalByRunId` secara paralel.
- **Optimasi Penulisan Log `Full Audit`:** `appendToolLog()` menggunakan penghitung `stepOrder` dan akumulasi `pendingToolTokens` di memori per `runId`, lalu memperbarui `toolOutputTokens` sekaligus mengembalikan `toolLogs` pada 1 panggilan `updateAgentRun()` (memangkas ~15 sampai 16 query sekuensial ke DB).
- **Lean `getOrders()` & Client-Side What-If:** `getOrders()` memakai `select` ramping dengan peta `menuId -> menuCode` tanpa JOIN `Menu` di `order_items`. Simulator What-If dieksekusi instan (`< 1 ms`) di `fe/src/lib/whatIfEngine.ts` memakai `what_if_baselines` dari `GET /api/operations/live`.

### 10.3 Model Guardrail, Keamanan Kanal, & Analisis Waste
- **Normalisasi Model & Penanganan Error Tool (`be/src/agent/orchestrator.ts`):** `resolveGeminiModel()` otomatis memetakan alias deprecated (`gemini-1.5-*`, `gemini-2.0-*`, `gemini-2.5-*`) ke `gemini-4-hydrogen`; setiap eksekusi tool dibungkus `try/catch` terisolasi agar error teknis hanya tercatat di log server.
- **6 Guardrail Keras Critic Agent (`be/src/agent/criticAgent.ts`):** Menambahkan Check #6 **`SHARED_INGREDIENT_PROTECTION`** yang memotong kuota promo atau menghapus upsell agar cadangan bahan menu prioritas tidak pernah tergerus (`stockProtection` di `Mode2ProjectionResult`).
- **Keamanan Margin Lintas Kanal (`evaluateChannelPromoSafety`):** Mengevaluasi `DIRECT_WEB` (0%), `SHOPEEFOOD` (15%), `GOFOOD` (20%), dan `GRABFOOD` (20%) ke status `SAFE`, `CLEARANCE_ONLY`, atau `LOSS_RISK`, dengan mirror lokal identik `evaluateChannelPromoSafetyLocal()`.
- **Analisis Waste Kedaluwarsa (`be/src/services/wasteAnalyticsService.ts`):**
  - `GET /api/catalog` mengembalikan `waste_summary` (`total_waste_rp`, `expired_batch_count`, `top_reason`, `prevention_tip`, `by_reason`, `items`).
  - `PATCH /api/catalog/batches/:id/waste` mencatat penyebab waste (`400` invalid reason, `404` batch tidak ada, `409` batch aktif belum kedaluwarsa).
  - *Catatan:* log alasan waste disimpan di memori server per `storeId:batchId` agar tidak mengubah skema Supabase bersama sebelum migrasi DB.
- **Pure F&B Economics Helpers (`be/src/shared/economics.ts`):** `computeEffectiveUsageWithYield`, `computeInventoryVariance`, `computeFoodSafetyCutoff`, dan `calibrateConversionRate` (unit-tested, siap dihubungkan ke UI bila dibutuhkan).

---

## 11. Pembaruan Arsitektur v2.2 (28 Desember 2026 · Commit `b87b568`)

### 11.1 Auto-Tuned Holt Double Exponential Smoothing (80/20) & Dynamic Window (`be/src/shared/mlModels.ts`, `be/src/services/localMlService.ts`)
- **Grid Search Otomatis:** `forecastIngredientDemand()` menggantikan parameter tetap ($\alpha=0{,}35, \beta=0{,}15$) dengan pemisahan kronologis **80% latih / 20% uji** (`testSize` dijaga di `[3, 14]` hari) terhadap grid `HOLT_ALPHA_GRID = [0.15, 0.25, 0.35, 0.5, 0.65]` dan `HOLT_BETA_GRID = [0.05, 0.15, 0.25, 0.35]` (20 pasangan, `< 2 ms`). Pasangan optimal meminimalkan `RMSE` (tie-break `MAPE`), lalu model dilatih ulang pada 100% histori.
- **Metrik Validasi Tambahan (*Backward-Compatible*):** `tunedAlpha`, `tunedBeta`, `isAutoTuned`, `validationMapePct`, `validationRmse`, `naiveBaselineMapePct`, `validationSampleDays`, dan `trainingDays`. Untuk seri `< 10` hari, model kembali aman ke default tanpa error.
- **Jendela Historis Dinamis (`30..365` Hari):** `localMlService.ts` menghitung rentang hari langsung dari `MIN(ordered_at)` toko (bukan `dayCount = 30` tetap), sehingga *golden dataset* 60 hari dipakai penuh dan impor CSV panjang hingga 1 tahun langsung didukung.

### 11.2 Multi-Model Gemini Rotation, 429 Cooldown, Pre-Fetch & Short-Circuit (`be/src/agent/orchestrator.ts`, `be/src/agent/systemPrompt.ts`)
- **Rotasi Otomatis & Pinning:** `FALLBACK_GEMINI_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite']` (dapat diganti lewat env `GEMINI_FALLBACK_MODELS`). Error `429`/`RESOURCE_EXHAUSTED`/`503`/`UNAVAILABLE`/`404`/`TIMEOUT` memicu perpindahan cepat (`<= 200 ms`) ke model cadangan berikutnya dan langsung mengunci (*pin*) model berhasil untuk sisa giliran dalam siklus yang sama.
- **Cooldown 429 In-Memory:** Model yang terkena `429`/`RESOURCE_EXHAUSTED`/`quota` dicatat pada `modelCooldownUntil` selama **5 menit** (`clearModelCooldowns()`, `getActiveModelCooldowns()`), sehingga investigasi berikutnya langsung melompati model yang habis kuota.
- **Optimasi Latensi & Akurasi Prompt:**
  - `timeoutMs` dinaikkan ke `25000 ms`, `retryBaseDelayMs` dipercepat ke `600 ms`, `maxTurns = 8`.
  - **Pre-fetch lokal (`< 5 ms`):** sebelum giliran 1, backend mengeksekusi tool baca awal (`analyze_menu_roles` + `analyze_hourly_traffic` untuk Mode 1, `scan_inventory_radar` untuk Mode 2) dan menyisipkannya sebagai `DATA AWAL TERVERIFIKASI` (tanpa transaksi mentah).
  - **Short-circuit pasca-staging:** begitu `stage_store_actions` selesai dan `cache.lastApprovalId` terisi, loop langsung berhenti tanpa memanggil giliran LLM ekstra dan menjaga draf Gemini agar tidak tertimpa fallback.
  - **Parser Multi-Bahan & Persen:** `extractSpikedTargets()` membaca kenaikan persen (`10%`) dan nominal Rupiah lintas prompt awal maupun `(Re-plan: ...)`, mendukung sinonim bahan (seperti `chocolat` -> `cokelat`), serta menghapus *hardcode* `ING-10`/`M11` saat tidak ada di katalog.
  - `catalogContext` menyertakan harga satuan bahan (`Rp...`), dan `GET /api/health` kini melaporkan `resolveGeminiModel(process.env.GEMINI_MODEL)`.

### 11.3 Smart Re-plan Exclusion, Unit Safety & Dynamic Evaluation
- **Pencegahan *Ping-Pong* & False `Rp0` (`be/src/app.ts`):** Saat `REJECT` dengan `trigger_replan`, backend menelusuri rantai `parentRunId` (maks. 10 tingkat, dilindungi deteksi siklus) untuk mengakumulasi `excludedMenuCodes`, namun hanya memblokir *upsell* sebelumnya jika alasan bukan pembaruan skenario murni (`isPureScenarioUpdateReason()`).
- **Konversi Satuan Stok Fisik Aman:** `stockUnitDivisor = (unit === 'ml' || unit === 'g') ? 1000 : 1` diterapkan seragam di `AgentHitlPage.tsx`, `inMemoryRepository.ts`, dan `prismaRepository.ts` (sekaligus memakai rentang hari aktual histori transaksi, menggantikan pembagi tetap `30.0` vs `60`).
- **Evaluasi Hari+3 Dinamis (`be/src/services/evaluationService.ts`):** `buildDay3Simulation(approval, context)` mengambil nama menu, satuan bahan, harga satuan, serta telemetri live dari toko aktif (tanpa *hardcode* menu kopi) dan disambungkan pada `GET /api/evaluations/:approvalId` maupun `GET /api/evaluations/export/pdf`.

### 11.4 Production Hardening & Rate Limiting (`be/src/lib/rateLimiter.ts`, `be/src/lib/auth.ts`, `be/src/app.ts`)
- **Sliding-Window Rate Limiter** (aktif otomatis pada mode produksi / `enableRateLimit = requireAuth`): mengembalikan `429 RATE_LIMITED` + header `Retry-After`. Batas default: **`15 req / 60s`** untuk `POST /api/agent/runs` dan `POST /api/rnd/ideate`, **`10 req / 60s`** untuk `/api/auth/login` dan `/api/auth/register`, serta **`40 req / 60s`** untuk `/api/toko/:slug/checkout` dan `/api/integrations/pos/sync`. Catatan: penyimpanan hitungan bersifat in-memory per instance, sehingga pada serverless batasnya berlaku per instance.
- **Payload & Secret Guard:** `express.json({ limit: '1mb' })` diterapkan di seluruh API, dan `getSecret()` di `be/src/lib/auth.ts` melempar error startup apabila `AUTH_SECRET` kosong saat `NODE_ENV=production`.

## 12. Agen Proaktif + Human-in-the-Loop via Telegram (29 Desember 2026)

### 12.1 Alur
```
Jadwal (Vercel Cron 07.00 WIB) / tombol "Cek toko sekarang" / perintah /cek
  -> watchdog (detectStoreAnomalies) per toko
  -> prioritas: margin menu penarik tergerus, lalu surplus dengan DTE terdekat (maks. 2 percobaan)
  -> agen menyusun saran (ApprovalRequest PENDING_APPROVAL), promo masih DRAFT_STAGED
  -> notifikasi Telegram: ringkasan + tombol [Setujui] [Tolak] [Ubah kuota di web]
Tombol Telegram  --+
                   +--> storeRepo.applyHitlDecision (fungsi yang sama) --> promo ACTIVE di toko
Tombol web     ----+
```
- **Satu sumber kebenaran:** Telegram dan web memanggil `applyHitlDecision` yang sama. Klaim atomik `PENDING_APPROVAL` menjamin hanya satu keputusan diterima; kanal lain mendapat `ALREADY_DECIDED` dan pesan Telegram diperbarui ke status terkini.
- **Agen tidak pernah mengaktifkan promo sendiri.** Saran tanpa aksi (tanpa upsell, atau mode surplus tanpa pasangan) tidak dikirim; run-nya ditutup `COMPLETED_READONLY` sebagai laporan, bukan penolakan, agar memori umpan balik agen tidak tercemar.
- **Anti-spam:** anomali yang sama tidak diperiksa ulang dalam 20 jam; tidak ada saran baru selama masih ada saran layak yang menunggu keputusan.
- **Penolakan dari Telegram** memakai tiga alasan cepat yang tersimpan sebagai `rejection_reason`, sehingga ikut menjadi memori agen untuk saran berikutnya.

### 12.2 Keamanan
- Tautan chat memakai token acak 24 byte sekali pakai (15 menit), disimpan sebagai hash SHA-256, hanya dari chat pribadi. Satu chat hanya tertaut ke satu toko.
- Webhook menolak update tanpa header secret yang cocok (`TELEGRAM_WEBHOOK_SECRET`, dibandingkan *timing-safe*). Endpoint cron memakai `CRON_SECRET`.
- Keputusan dari Telegram dibatasi ke toko milik chat tersebut (`forStore(storeId)`), sehingga `run_id` toko lain menghasilkan `RUN_NOT_FOUND`.

### 12.3 Data & Konfigurasi
- Tabel baru `telegram_links` (`prisma/sql/20261229_telegram_links.sql`, aditif). Selama tabel belum dibuat, tautan disimpan sementara di memori proses.
- Env: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (opsional), `TELEGRAM_WEBHOOK_SECRET`, `APP_BASE_URL`, `CRON_SECRET`. Tanpa token, fitur Telegram nonaktif dan alur web tetap berjalan.
- Lokal tanpa URL publik: `npm run telegram:poll` (long polling, diteruskan ke webhook lokal). Produksi: `npm run telegram:webhook -- --url https://<api>`.
- Vercel Hobby membatasi cron sekali sehari; untuk pengecekan per jam gunakan penjadwal eksternal yang memanggil `/api/cron/agent-sweep` dengan header secret.
