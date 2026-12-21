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
