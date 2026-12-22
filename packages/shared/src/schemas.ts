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
    .enum(['FREE_TEXT', 'PRESET_MODE_1', 'PRESET_MODE_2', 'WATCHDOG'])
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
  include_starter_catalog: z.boolean().optional().default(true),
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
