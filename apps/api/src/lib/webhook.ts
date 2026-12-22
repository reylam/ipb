import type { ApprovalRecord, StoreRecord } from '../repositories/types.js';

export interface WebhookDispatchResult {
  attempted: boolean;
  sent: boolean;
  statusCode: number | null;
  targetHost: string | null;
  error: string | null;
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

export function validateWebhookUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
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

  const { approval, store } = params;
  const storeName = store?.name ?? 'NALARIS Store';
  const po = approval.proposedPayload.purchaseOrderDraft;
  const lines = [
    `**[NALARIS]** Keputusan HITL Disetujui — **${storeName}**`,
    `Rencana: ${approval.proposedPayload.headline}`,
    `Status: ${approval.status} | Kuota aktif: ${approval.modifiedMaxQuota ?? approval.proposedMaxQuota ?? '-'}`,
    po
      ? `Draf PO Restok: ${po.ingredientName} ${po.recommendedOrderQty} ${po.unit} (est. Rp${po.estimatedCostRp.toLocaleString('id-ID')})`
      : null,
  ].filter(Boolean);

  const body = {
    // Discord & Slack compatible text fields + structured payload for n8n/Make/custom webhooks
    content: lines.join('\n'),
    text: lines.join('\n'),
    nalaris_event: 'HITL_APPROVED',
    timestamp: new Date().toISOString(),
    store: store
      ? { id: store.id, name: store.name, slug: store.slug, business_type: store.businessType }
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
