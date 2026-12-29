import type { ApprovalRecord, MenuRecord, StoreRecord } from '../repositories/types.js';

export interface WebhookDispatchResult {
  attempted: boolean;
  sent: boolean;
  statusCode: number | null;
  targetHost: string | null;
  error: string | null;
}

export interface SampleWebhookPreview {
  inbound_pos_sync: {
    endpoint: string;
    method: 'POST';
    auth_header: string;
    sample_payload: {
      source_pos: 'MOKA';
      dry_run: false;
      orders: {
        receipt_id: string;
        ordered_at: string;
        sales_channel: 'DIRECT_WEB';
        is_new_customer: boolean;
        items: { menu_code: string; qty: number }[];
      }[];
    };
  };
  outbound_hitl_webhook: {
    event: 'HITL_APPROVED';
    transport: string;
    sample_payload: Record<string, unknown>;
  };
}

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\./,
  /^\[?::1\]?$/,
  /^\[?fc/i,
  /^\[?fd/i,
  /^\[?fe80:/i,
  /\.local$/i,
  /\.internal$/i,
];

export function validateWebhookUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Format URL webhook tidak valid.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Webhook hanya mengizinkan protokol HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URL webhook tidak boleh mengandung kredensial.' };
  }
  if (PRIVATE_HOST_PATTERNS.some((rx) => rx.test(parsed.hostname))) {
    return { ok: false, reason: 'Target host internal/lokal diblokir demi keamanan.' };
  }
  return { ok: true, url: parsed };
}

export function buildApprovalWebhookPayload(params: {
  store: StoreRecord | null;
  approval: ApprovalRecord;
}): Record<string, unknown> {
  const { approval, store } = params;
  const storeName = store?.name ?? 'NALARIS Store';
  const po = approval.proposedPayload.purchaseOrderDraft;
  const lines = [
    `**[NALARIS]** Keputusan HITL Disetujui, **${storeName}**`,
    `Rencana: ${approval.proposedPayload.headline}`,
    `Status: ${approval.status} | Kuota aktif: ${approval.modifiedMaxQuota ?? approval.proposedMaxQuota ?? '-'}`,
    po
      ? `Draf PO Restok: ${po.ingredientName} ${po.recommendedOrderQty} ${po.unit} (est. Rp${po.estimatedCostRp.toLocaleString('id-ID')})`
      : null,
  ].filter(Boolean);

  return {
    content: lines.join('\n'),
    text: lines.join('\n'),
    nalaris_event: 'HITL_APPROVED',
    timestamp: new Date().toISOString(),
    store: store
      ? {
          id: store.id,
          name: store.name,
          slug: store.slug,
          business_type: store.businessType,
        }
      : null,
    approval: {
      id: approval.id,
      status: approval.status,
      headline: approval.proposedPayload.headline,
      promo_action: approval.proposedPayload.promoAction ?? null,
      upsell_actions: approval.proposedPayload.upsellActions,
      purchase_order_draft: po ?? null,
    },
  };
}

export function buildSampleWebhookPreview(params: {
  store: StoreRecord | null;
  menus: MenuRecord[];
  latestApproval: ApprovalRecord | null;
}): SampleWebhookPreview {
  const { store, menus, latestApproval } = params;
  const nowIso = new Date().toISOString();
  const primaryMenu = menus[0];
  const secondaryMenu = menus[1];

  const sampleItems = primaryMenu
    ? [
        { menu_code: primaryMenu.code, qty: 2 },
        ...(secondaryMenu ? [{ menu_code: secondaryMenu.code, qty: 1 }] : []),
      ]
    : [{ menu_code: 'M01', qty: 1 }];

  const storeName = store?.name ?? 'NALARIS Store';
  const anchorCode = primaryMenu?.code ?? 'M01';
  const upsellCode = secondaryMenu?.code ?? anchorCode;
  const sampleOutboundPayload = latestApproval
    ? buildApprovalWebhookPayload({ store, approval: latestApproval })
    : {
        content: [
          `**[NALARIS]** Keputusan HITL Disetujui, **${storeName}**`,
          `Rencana: Optimasi jam sepi dan upsell untuk ${primaryMenu?.name ?? 'menu prioritas'}`,
          'Status: APPROVED | Kuota aktif: 30',
        ].join('\n'),
        text: [
          `**[NALARIS]** Keputusan HITL Disetujui, **${storeName}**`,
          `Rencana: Optimasi jam sepi dan upsell untuk ${primaryMenu?.name ?? 'menu prioritas'}`,
          'Status: APPROVED | Kuota aktif: 30',
        ].join('\n'),
        nalaris_event: 'HITL_APPROVED',
        timestamp: nowIso,
        store: store
          ? {
              id: store.id,
              name: store.name,
              slug: store.slug,
              business_type: store.businessType,
            }
          : null,
        approval: {
          id: 'appr_contoh_001',
          status: 'APPROVED',
          headline: `Optimasi jam sepi dan upsell untuk ${primaryMenu?.name ?? 'menu prioritas'}`,
          promo_action: {
            ruleType: 'OFFPEAK_DISCOUNT',
            targetMenuCode: anchorCode,
            title: `Promo Jam Sepi ${primaryMenu?.name ?? 'Menu Utama'}`,
            discountAmountRp: 3000,
            activeStartHour: 14,
            activeEndHour: 17,
          },
          upsell_actions: [
            {
              anchorMenuCode: anchorCode,
              upsellMenuCode: upsellCode,
              title: `Tawarkan ${secondaryMenu?.name ?? primaryMenu?.name ?? 'Menu Tambahan'}`,
              promoPriceRp: Math.max(5000, Math.round((secondaryMenu?.basePriceRp ?? 18000) * 0.9)),
              maxQuota: 30,
              activeStartHour: 14,
              activeEndHour: 17,
            },
          ],
          purchase_order_draft: null,
        },
      };

  return {
    inbound_pos_sync: {
      endpoint: '/api/integrations/pos/sync',
      method: 'POST',
      auth_header: 'Authorization: Bearer <TOKEN_TOKO>',
      sample_payload: {
        source_pos: 'MOKA',
        dry_run: false,
        orders: [
          {
            receipt_id: `POS-SYNC-${Date.now().toString(36).toUpperCase()}`,
            ordered_at: nowIso,
            sales_channel: 'DIRECT_WEB',
            is_new_customer: true,
            items: sampleItems,
          },
        ],
      },
    },
    outbound_hitl_webhook: {
      event: 'HITL_APPROVED',
      transport: 'HTTPS POST (tervalidasi anti-SSRF)',
      sample_payload: sampleOutboundPayload,
    },
  };
}

export async function dispatchApprovalWebhook(params: {
  webhookUrl: string;
  store: StoreRecord | null;
  approval: ApprovalRecord;
  fetchImpl?: typeof fetch;
}): Promise<WebhookDispatchResult> {
  const checked = validateWebhookUrl(params.webhookUrl);
  if (!checked.ok) {
    return {
      attempted: false,
      sent: false,
      statusCode: null,
      targetHost: null,
      error: checked.reason,
    };
  }

  const body = buildApprovalWebhookPayload({
    store: params.store,
    approval: params.approval,
  });

  const fetcher = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetcher(checked.url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'NALARIS-Agent-Webhook/1.0',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return {
      attempted: true,
      sent: res.ok,
      statusCode: res.status,
      targetHost: checked.url.hostname,
      error: res.ok ? null : `Webhook mengembalikan HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      statusCode: null,
      targetHost: checked.url.hostname,
      error: err instanceof Error ? err.message : 'Gagal menghubungi endpoint webhook.',
    };
  } finally {
    clearTimeout(timer);
  }
}
