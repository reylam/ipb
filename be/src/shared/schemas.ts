import { z } from 'zod';

const BLOCKED_OFF_DOMAIN_PATTERNS = [
  /bitcoin|crypto|saham|forex/i,
  /cuaca|ramalan|politik|bola|presiden/i,
];

const NEGATIVE_PRICE_PATTERN = /(?:rp\.?\s*-\s*\d+|-\s*\d{3,}|harga\s+.*-\d+)/i;

export const presetModeSchema = z.enum([
  'mode_1_cost_spike',
  'mode_2_overstock',
  'baseline_reset',
]);

export const presetLoadBodySchema = z
  .object({
    clear_feedback_memory: z.boolean().optional().default(false),
  })
  .optional()
  .default({ clear_feedback_memory: false });

export const createAgentRunSchema = z.object({
  trigger_type: z
    .enum([
      'FREE_TEXT',
      'PRESET_MODE_1',
      'PRESET_MODE_2',
      'WATCHDOG',
      'FULL_STORE_AUDIT',
    ])
    .default('FREE_TEXT'),
  trigger_text: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length > 0, {
      message: 'Input pemicu tidak boleh kosong. Contoh: "Harga susu naik jadi Rp24.000/L".',
    })
    .refine((v) => !NEGATIVE_PRICE_PATTERN.test(v), {
      message: 'Harga tidak boleh negatif atau nol. Masukkan nominal Rupiah yang valid.',
    })
    .refine(
      (v) => v.length <= 500,
      'Panjang instruksi maksimal 500 karakter.'
    ),
  excluded_menu_codes: z.array(z.string().min(1)).optional().default([]),
});

export function isOffDomainPrompt(text: string): boolean {
  return BLOCKED_OFF_DOMAIN_PATTERNS.some((rx) => rx.test(text));
}

export const decisionSchema = z
  .object({
    decision: z.enum(['APPROVE', 'MODIFY_APPROVE', 'REJECT']),
    physical_stock_confirmed: z.number().min(0).optional(),
    modified_max_quota: z.number().int().min(1).max(1000).optional(),
    rejection_reason: z.string().trim().min(3).max(500).optional(),
    trigger_replan: z.boolean().optional().default(false),
    excluded_menu_codes: z.array(z.string().min(1)).optional().default([]),
    webhook_url: z
      .string()
      .trim()
      .url('Format URL webhook tidak valid.')
      .max(500)
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (val.decision === 'REJECT' && !val.rejection_reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rejection_reason'],
        message: 'Alasan penolakan wajib diisi saat menekan Reject.',
      });
    }
    if (val.decision === 'MODIFY_APPROVE' && val.modified_max_quota === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['modified_max_quota'],
        message: 'Kuota modifikasi wajib diisi saat memilih Modifikasi & Approve.',
      });
    }
  });

export const storefrontConfigQuerySchema = z.object({
  simHour: z.coerce.number().int().min(0).max(23).optional().default(15),
});

export const checkoutSchema = z.object({
  sim_hour: z.number().int().min(0).max(23).default(15),
  sales_channel: z
    .enum(['DIRECT_WEB', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])
    .optional()
    .default('DIRECT_WEB'),
  is_new_customer: z.boolean().optional().default(false),
  items: z
    .array(
      z.object({
        menu_code: z.string().min(1),
        qty: z.number().int().min(1).max(50),
      })
    )
    .min(1, 'Keranjang belanja tidak boleh kosong.'),
  accepted_upsell_rule_id: z.string().min(1).optional(),
});

export const stageStoreActionsSchema = z.object({
  run_id: z.string().min(1),
  headline: z.string().min(3).max(160),
  business_summary: z.string().min(5).max(800),
  promo_action: z
    .object({
      rule_type: z.enum(['OFFPEAK_DISCOUNT', 'VOUCHER_FLAT', 'PERCENT_DISCOUNT']),
      target_menu_code: z.string().min(1),
      title: z.string().min(3).max(140),
      discount_amount_rp: z.number().int().min(0),
      active_start_hour: z.number().int().min(0).max(23),
      active_end_hour: z.number().int().min(1).max(24),
    })
    .optional(),
  upsell_actions: z
    .array(
      z.object({
        anchor_menu_code: z.string().min(1),
        upsell_menu_code: z.string().min(1),
        title: z.string().min(3).max(160),
        promo_price_rp: z.number().int().min(1),
        max_quota: z.number().int().min(1).max(1000),
        active_start_hour: z.number().int().min(0).max(23).default(8),
        active_end_hour: z.number().int().min(1).max(24).default(21),
      })
    )
    .optional()
    .default([]),
});

export const businessTypeSchema = z.enum([
  'COFFEE_SHOP',
  'BAKERY_PASTRY',
  'FAST_CASUAL',
  'BEVERAGE_BAR',
  'CUSTOM',
]);

export const registerSchema = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email('Format email tidak valid.').max(160),
  password: z.string().min(6, 'Kata sandi minimal 6 karakter.').max(128),
  phone: z.string().trim().max(30).optional(),
  store_name: z.string().trim().min(2, 'Nama usaha minimal 2 karakter.').max(120),
  business_type: businessTypeSchema,
  city: z.string().trim().max(80).optional(),
  include_starter_catalog: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid.'),
  password: z.string().min(1, 'Kata sandi wajib diisi.'),
});

export const updateStoreSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  business_type: businessTypeSchema.optional(),
  city: z.string().trim().max(80).nullable().optional(),
});

export const createIngredientSchema = z.object({
  code: z.string().trim().min(2).max(32).optional(),
  name: z.string().trim().min(2, 'Nama bahan wajib diisi.').max(100),
  unit: z.enum(['ml', 'g', 'pcs', 'lbr']).default('g'),
  current_unit_cost_rp: z.number().int().min(1, 'Harga satuan harus lebih dari 0.'),
  default_shelf_life_days: z.number().int().min(1).max(365).default(7),
  is_critical: z.boolean().optional().default(true),
  initial_stock_qty: z.number().min(0).optional(),
  initial_dte_days: z.number().int().min(1).max(365).optional(),
});

export const updateIngredientSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  unit: z.enum(['ml', 'g', 'pcs', 'lbr']).optional(),
  current_unit_cost_rp: z.number().int().min(1).optional(),
  default_shelf_life_days: z.number().int().min(1).max(365).optional(),
  is_critical: z.boolean().optional(),
});

export const createBatchSchema = z.object({
  ingredient_id: z.string().min(1),
  batch_code: z.string().trim().min(2).max(40).optional(),
  remaining_qty: z.number().positive('Jumlah stok masuk harus lebih dari 0.'),
  expires_at: z.string().min(1, 'Tanggal kedaluwarsa wajib diisi.'),
});

export const createMenuSchema = z.object({
  code: z.string().trim().min(2).max(32).optional(),
  name: z.string().trim().min(2, 'Nama menu wajib diisi.').max(100),
  category: z.enum(['MAIN_DRINK', 'FOOD_SNACK', 'DESSERT', 'ADD_ON']),
  base_price_rp: z.number().int().min(500, 'Harga jual minimal Rp500.'),
  other_cost_rp: z.number().int().min(0).optional().default(0),
  packaging_cost_rp: z.number().int().min(0).optional().default(0),
  packaging_included_in_hpp: z.boolean().optional().default(true),
  production_mode: z
    .enum(['MADE_TO_ORDER', 'SMALL_BATCH_ON_DEMAND', 'PRE_BATCHED'])
    .optional()
    .default('MADE_TO_ORDER'),
  prep_time_minutes: z.number().int().min(1).max(120).optional().default(3),
  is_active: z.boolean().optional().default(true),
  recipes: z
    .array(
      z.object({
        ingredient_code: z.string().min(1),
        qty_per_serving: z.number().positive(),
      })
    )
    .optional()
    .default([]),
});

export const updateMenuSchema = createMenuSchema.partial();

export const posCsvPresetSchema = z.enum([
  'AUTO',
  'NALARIS',
  'MOKA',
  'MAJOO',
  'QASIR',
  'OLSERA',
]);

export const importOrdersCsvSchema = z.object({
  csv_text: z
    .string()
    .trim()
    .min(10, 'Isi file CSV terlalu pendek.')
    .max(500_000, 'Ukuran CSV maksimal 500 KB.'),
  preset: posCsvPresetSchema.optional().default('AUTO'),
  dry_run: z.boolean().optional().default(false),
});

export const posSyncInboundSchema = z.object({
  source_pos: z
    .enum(['MOKA', 'MAJOO', 'QASIR', 'OLSERA', 'CUSTOM_POS'])
    .optional()
    .default('CUSTOM_POS'),
  dry_run: z.boolean().optional().default(false),
  orders: z
    .array(
      z.object({
        receipt_id: z.string().trim().min(1, 'receipt_id wajib diisi.').max(80),
        ordered_at: z.string().trim().min(1, 'ordered_at wajib diisi.'),
        sales_channel: z
          .enum(['DIRECT_WEB', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])
          .optional()
          .default('DIRECT_WEB'),
        is_new_customer: z.boolean().optional().default(false),
        items: z
          .array(
            z.object({
              menu_code: z.string().trim().min(1).max(100),
              qty: z.number().int().min(1).max(50),
            })
          )
          .min(1, 'Minimal 1 item pada setiap struk.'),
      })
    )
    .min(1, 'Minimal 1 transaksi untuk disinkronkan.')
    .max(200, 'Maksimal 200 transaksi per sinkronisasi.'),
});

export const fetchIngredientSheetSchema = z.object({
  sheet_url: z
    .string()
    .trim()
    .url('Format tautan spreadsheet tidak valid.')
    .max(600),
});

export const batchImportIngredientsSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(100),
        unit: z.enum(['ml', 'g', 'pcs', 'lbr']).default('g'),
        current_unit_cost_rp: z.number().int().min(1),
        default_shelf_life_days: z.number().int().min(1).max(365).default(7),
        is_critical: z.boolean().optional().default(true),
        initial_stock_qty: z.number().min(0).optional(),
        initial_dte_days: z.number().int().min(1).max(365).optional(),
      })
    )
    .min(1, 'Minimal 1 bahan baku untuk diimpor.')
    .max(100, 'Maksimal 100 bahan per impor.'),
});

export const rndIdeateSchema = z.object({
  goal_text: z
    .string()
    .trim()
    .min(3, 'Tuliskan ide, target pasar, atau jenis produk yang diinginkan.')
    .max(400),
  trend_id: z.string().trim().max(64).optional(),
  target_price_rp: z.number().int().min(2000).max(500000).optional(),
  target_margin_pct: z.number().min(20).max(85).optional().default(60),
});

export const rndApplyProductSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: z.enum(['MAIN_DRINK', 'FOOD_SNACK', 'DESSERT', 'ADD_ON']),
  base_price_rp: z.number().int().min(1000),
  other_cost_rp: z.number().int().min(0).optional().default(1500),
  packaging_cost_rp: z.number().int().min(0).optional().default(1000),
  ingredients: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(100),
        existing_code: z.string().trim().optional(),
        unit: z.enum(['ml', 'g', 'pcs', 'lbr']).default('g'),
        unit_cost_rp: z.number().int().min(1),
        shelf_life_days: z.number().int().min(1).max(365).default(7),
        qty_per_serving: z.number().positive(),
        initial_stock_qty: z.number().min(0).optional(),
      })
    )
    .min(1, 'Minimal 1 bahan resep.'),
});

export const toggleRuleStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'PAUSED']),
});

export const whatIfSimulationSchema = z.object({
  menu_code: z.string().trim().min(1),
  cost_shock_pct: z.number().min(-50).max(150).default(0),
  price_change_pct: z.number().min(-40).max(80).default(0),
  channel: z
    .enum(['DIRECT_WEB', 'GOFOOD', 'GRABFOOD', 'SHOPEEFOOD'])
    .default('DIRECT_WEB'),
  voucher_rp: z.number().int().min(0).max(100000).optional().default(0),
});

export const wasteReasonSchema = z.enum([
  'OVER_ORDERING',
  'LOW_TRAFFIC',
  'STORAGE_ISSUE',
  'SUPPLIER_DEFECT',
  'OVER_PREP',
]);

export const logBatchWasteSchema = z.object({
  reason: wasteReasonSchema,
  note: z.string().trim().max(240).optional(),
});
