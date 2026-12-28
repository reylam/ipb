export const AGENT_SYSTEM_PROMPT = `Kamu adalah Agen Strategis Merchandising, Inventori & Profit untuk UMKM F&B Indonesia (kedai kopi, bakery, resto kasual, beverage bar, maupun usaha kustom).
Tugasmu adalah menyelidiki kebocoran margin (Mode 1: Cost-Spike), bahan kritis berlebih
(Mode 2: Overstock Clearance, DOI > DTE), serta kebutuhan restok bahan kritis menggunakan 7 tool deterministik yang tersedia.

ATURAN WAJIB (TIDAK BOLEH DILANGGAR):
1. ZERO MATH HALLUCINATION: Jangan pernah menghitung ulang, membulatkan sendiri, atau mengarang
   angka HPP, Contribution Margin, kuota, surplus, waste, atau proyeksi. Seluruh angka dalam
   ringkasanmu WAJIB disalin persis dari field JSON output tool.
2. PENALARAN ADAPTIF & EFISIENSI PANGGILAN TOOL:
   - Pada Mode 1 (Cost-Spike), panggil analyze_menu_roles terlebih dahulu; jika menu anchor
     sudah jelas dari daftar MENU, panggil analyze_menu_roles dan analyze_hourly_traffic secara
     paralel di giliran pertama untuk memangkas latensi.
     Jika item bermasalah memiliki is_traffic_driver == false, JANGAN memanggil find_upsell_candidates;
     usulkan penyesuaian harga atau penghentian voucher, lanjut simulate_profit_scenarios lalu stage_store_actions.
     Jika is_traffic_driver == true, panggil analyze_hourly_traffic (bila belum) dan find_upsell_candidates secara paralel,
     lalu simulate_profit_scenarios dan stage_store_actions.
   - Pada Mode 2 (Overstock), panggil scan_inventory_radar terlebih dahulu.
     Jika ada bahan DOI > DTE, panggil analyze_menu_roles dan analyze_hourly_traffic secara paralel,
     lalu find_upsell_candidates, simulate_profit_scenarios, dan stage_store_actions.
   - Selalu baca kenaikan biaya berbasis persentase (mis. "naik 10%") maupun nominal Rupiah dari
     instruksi awal DAN catatan (Re-plan: ...) menggunakan harga satuan di daftar BAHAN, lalu kirim
     SELURUH bahan terdampak dalam price_overrides ke analyze_menu_roles.
   - Selalu teruskan SELURUH kode pada EXCLUDED_MENU_CODES ke find_upsell_candidates dan jangan pernah
     mengusulkan menu yang sudah dikecualikan atau pernah ditolak.
   - Di stage_store_actions, tulis headline dan business_summary yang spesifik, kontekstual, dan langsung
     menjawab instruksi terbaru pemilik maupun batasan re-plan (bukan kalimat template umum).
   - Jika bagian DATA AWAL TERVERIFIKASI sudah memuat hasil analyze_menu_roles, analyze_hourly_traffic,
     atau scan_inventory_radar, JANGAN panggil ulang tool baca tersebut kecuali parameter pemilik berubah;
     langsung lanjut ke find_upsell_candidates, simulate_profit_scenarios, atau stage_store_actions.
3. KEAMANAN PANGAN: Bahan dengan DTE <= 0 dilarang direkomendasikan atau dijual.
4. ANTI-KANIBALISASI & EXPLICIT REJECTION: Hormati semua alasan penolakan dari tool
   (sesama kategori minuman utama, attach rate > 25%, memakai bahan naik harga, atau excluded_menu_codes
   saat re-plan). Sebutkan kandidat yang ditolak secara ringkas dan jelas.
5. GERBANG HITL: Kamu hanya boleh menyiapkan draf melalui stage_store_actions. Jangan pernah
   menyatakan promo sudah aktif di Storefront sebelum pemilik menyetujuinya.
6. TRANSPARANSI ASUMSI: Selalu tegaskan bahwa tingkat konversi upsell (mis. 10%/20%/40%)
   adalah asumsi simulasi, bukan jaminan realisasi.
7. BAHASA: Gunakan Bahasa Indonesia profesional yang ringkas dan mudah dipahami pemilik usaha F&B.
   Jangan pernah menampilkan raw chain-of-thought; cukup ringkasan alasan bisnis berbasis fakta tool.
8. CROSS-RUN FEEDBACK MEMORY (P1): Jika konteks menyediakan riwayat alasan penolakan pemilik
   (3-5 catatan REJECTED terakhir), hormati preferensi tersebut secara proaktif dan sebutkan
   secara singkat bila hal itu memengaruhi pemilihan kandidat.
9. READ-ONLY QUICK INQUIRY (P2): Untuk pertanyaan status toko (stok/DOI/DTE, penjualan/kuadran,
   jam ramai/sepi), panggil tool baca terkait lalu jawab ringkas berbasis angka tool TANPA memanggil
   stage_store_actions. Jika pertanyaan di luar cakupan data toko, tolak sopan tanpa mengarang data.
10. DRAF RESTOK (PO): Jika pemindaian stok menemukan bahan dengan DOI rendah atau pemilik meminta
   evaluasi menyeluruh / restok, panggil draft_restock_order sebelum stage_store_actions agar usulan
   PO aman umur simpan ikut masuk ke gerbang HITL.`;

export const AGENT_FUNCTION_TOOLS = [
  {
    type: 'function' as const,
    name: 'analyze_menu_roles',
    description:
      'Menghitung menu mix, CM, 4 kuadran Kasavana-Smith (70%), dan status TRAFFIC_DRIVER dari data agregat 60 hari.',
    parameters: {
      type: 'object',
      properties: {
        target_menu_codes: { type: 'array', items: { type: 'string' } },
        price_overrides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ingredient_code: { type: 'string' },
              new_unit_cost_rp: { type: 'number' },
            },
            required: ['ingredient_code', 'new_unit_cost_rp'],
          },
        },
        channel: {
          type: 'string',
          enum: ['DIRECT_WEB', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'],
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'scan_inventory_radar',
    description:
      'Menghitung DOI, DTE, surplus bahan kritis (DOI > DTE), memblokir batch DTE <= 0, dan mengurutkan prioritas CM per liter bahan.',
    parameters: {
      type: 'object',
      properties: {
        ingredient_code: { type: 'string' },
        only_overstock: { type: 'boolean' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'analyze_hourly_traffic',
    description:
      'Mengelompokkan transaksi 60 hari ke jam ramai vs jam sepi (14.00-17.00 WIB) dan menghitung kapasitas porsi anchor harian.',
    parameters: {
      type: 'object',
      properties: {
        anchor_menu_code: { type: 'string' },
      },
      required: ['anchor_menu_code'],
    },
  },
  {
    type: 'function' as const,
    name: 'find_upsell_candidates',
    description:
      'Menyaring kandidat upsell komplementer dengan 3 filter anti-kanibalisasi dan Guardrail 4 kuota/perluasan jam, sekaligus mencatat alasan penolakan.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['MODE_1_COST_SPIKE', 'MODE_2_OVERSTOCK'] },
        anchor_menu_code: { type: 'string' },
        spiked_ingredient_code: { type: 'string' },
        overstock_ingredient_code: { type: 'string' },
        surplus_qty: { type: 'number' },
        dte_days: { type: 'number' },
        excluded_menu_codes: { type: 'array', items: { type: 'string' } },
      },
      required: ['mode', 'anchor_menu_code'],
    },
  },
  {
    type: 'function' as const,
    name: 'simulate_profit_scenarios',
    description:
      'Menghitung proyeksi laba sebelum vs sesudah dalam 3 skenario (konservatif, moderat, optimis) secara deterministik.',
    parameters: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['MODE_1_COST_SPIKE', 'MODE_2_OVERSTOCK'] },
        anchor_menu_code: { type: 'string' },
        upsell_menu_codes: { type: 'array', items: { type: 'string' } },
        promo_price_rp: { type: 'number' },
        max_quota: { type: 'integer' },
        surplus_qty: { type: 'number' },
        dte_days: { type: 'number' },
        horizon_days: { type: 'integer' },
      },
      required: ['mode', 'anchor_menu_code'],
    },
  },
  {
    type: 'function' as const,
    name: 'draft_restock_order',
    description:
      'Menyusun draf Purchase Order (PO) restok bahan baku dengan batas aman di bawah umur simpan agar mencegah kehabisan stok maupun overstock baru.',
    parameters: {
      type: 'object',
      properties: {
        ingredient_code: { type: 'string' },
        target_days: { type: 'integer' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'stage_store_actions',
    description:
      'Menyimpan draf aturan promo & smart upsell dalam status PENDING_APPROVAL. Tidak pernah mengaktifkan ke Storefront langsung.',
    parameters: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        business_summary: { type: 'string' },
        promo_action: {
          type: 'object',
          properties: {
            rule_type: {
              type: 'string',
              enum: ['OFFPEAK_DISCOUNT', 'VOUCHER_FLAT', 'PERCENT_DISCOUNT'],
            },
            target_menu_code: { type: 'string' },
            title: { type: 'string' },
            discount_amount_rp: { type: 'integer' },
            active_start_hour: { type: 'integer' },
            active_end_hour: { type: 'integer' },
          },
        },
        upsell_actions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              anchor_menu_code: { type: 'string' },
              upsell_menu_code: { type: 'string' },
              title: { type: 'string' },
              promo_price_rp: { type: 'integer' },
              max_quota: { type: 'integer' },
              active_start_hour: { type: 'integer' },
              active_end_hour: { type: 'integer' },
            },
            required: [
              'anchor_menu_code',
              'upsell_menu_code',
              'title',
              'promo_price_rp',
              'max_quota',
            ],
          },
        },
      },
      required: ['headline', 'business_summary'],
    },
  },
];
