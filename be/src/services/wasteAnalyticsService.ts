import type { WasteReasonCode } from '../shared/index.js';
import type {
  BatchRecord,
  BatchWasteLogRecord,
  IngredientRecord,
} from '../repositories/types.js';

export type WasteReasonLogEntry = BatchWasteLogRecord;

export interface WasteItemSummary {
  batch_id: string;
  batch_code: string;
  ingredient_id: string;
  ingredient_code: string;
  ingredient_name: string;
  unit: string;
  qty: number;
  waste_value_rp: number;
  expires_at: string;
  reason: WasteReasonCode;
  reason_label: string;
  note: string | null;
  confirmed_by_owner: boolean;
}

export interface WasteReasonBreakdown {
  reason: WasteReasonCode;
  label: string;
  batch_count: number;
  total_waste_rp: number;
  share_pct: number;
}

export interface WasteAnalyticsSummary {
  total_waste_rp: number;
  expired_batch_count: number;
  top_reason: WasteReasonCode | null;
  top_reason_label: string | null;
  prevention_tip: string;
  by_reason: WasteReasonBreakdown[];
  items: WasteItemSummary[];
}

export const WASTE_REASON_LABELS: Record<WasteReasonCode, string> = {
  OVER_ORDERING: 'Over-Ordering',
  LOW_TRAFFIC: 'Low Traffic / Weather',
  STORAGE_ISSUE: 'Storage / Chiller Issue',
  SUPPLIER_DEFECT: 'Supplier Quality Defect',
  OVER_PREP: 'Over-Prep',
};

const PREVENTION_TIPS: Record<WasteReasonCode, string> = {
  OVER_ORDERING:
    'Lower the next purchase order size by 15% to 20% or split deliveries into smaller, more frequent batches.',
  LOW_TRAFFIC:
    'Trigger off-peak clearance bundles earlier (1 to 2 days before expiry) when daily foot traffic drops.',
  STORAGE_ISSUE:
    'Verify chiller temperature logs (2 to 4 C) and enforce strict FEFO rotation labels at the front shelf.',
  SUPPLIER_DEFECT:
    'Inspect shelf life upon receiving and raise a quality review or replacement request with the supplier.',
  OVER_PREP:
    'Switch slow-moving pre-batched items to smaller batches or made-to-order preparation during quiet hours.',
};

// Penyimpanan cadangan per proses. Dipakai repository in-memory, dan oleh repository Prisma
// hanya bila kolom waste_* belum ada di database (lihat prisma/sql/20261229_batch_waste_reason.sql).
const wasteReasonStore = new Map<string, WasteReasonLogEntry>();

function keyFor(storeId: string, batchId: string): string {
  return `${storeId}:${batchId}`;
}

export function getWasteReasonLabel(reason: WasteReasonCode): string {
  return WASTE_REASON_LABELS[reason];
}

export function setBatchWasteReason(
  storeId: string,
  batchId: string,
  reason: WasteReasonCode,
  note?: string
): WasteReasonLogEntry {
  const entry: WasteReasonLogEntry = {
    batchId,
    reason,
    note: note?.trim() ? note.trim() : null,
    loggedAt: new Date().toISOString(),
  };
  wasteReasonStore.set(keyFor(storeId, batchId), entry);
  return entry;
}

export function getBatchWasteReason(
  storeId: string,
  batchId: string
): WasteReasonLogEntry | null {
  return wasteReasonStore.get(keyFor(storeId, batchId)) ?? null;
}

export function listBatchWasteReasons(storeId: string): WasteReasonLogEntry[] {
  const prefix = `${storeId}:`;
  const out: WasteReasonLogEntry[] = [];
  for (const [k, v] of wasteReasonStore.entries()) {
    if (k.startsWith(prefix)) out.push(v);
  }
  return out;
}

export function clearBatchWasteReasons(storeId?: string): void {
  if (!storeId) {
    wasteReasonStore.clear();
    return;
  }
  const prefix = `${storeId}:`;
  for (const k of wasteReasonStore.keys()) {
    if (k.startsWith(prefix)) wasteReasonStore.delete(k);
  }
}

export function buildWasteAnalyticsSummary(params: {
  storeId: string;
  ingredients: IngredientRecord[];
  batches: BatchRecord[];
  wasteLogs: WasteReasonLogEntry[];
  now?: Date;
}): WasteAnalyticsSummary {
  const now = params.now ?? new Date();
  const ingByCode = new Map(params.ingredients.map((i) => [i.code, i]));
  const logsByBatch = new Map(params.wasteLogs.map((l) => [l.batchId, l]));

  const items: WasteItemSummary[] = [];
  const totalsByReason = new Map<WasteReasonCode, { count: number; rp: number }>();

  for (const batch of params.batches) {
    const isExpired =
      batch.status === 'EXPIRED_BLOCKED' || batch.expiresAt.getTime() <= now.getTime();
    if (!isExpired || batch.remainingQty <= 0) continue;

    const ing = ingByCode.get(batch.ingredientCode);
    const unitCost = ing?.currentUnitCostRp ?? 0;
    const wasteValueRp = Math.round(batch.remainingQty * unitCost);
    const saved = logsByBatch.get(batch.id) ?? null;
    const reason: WasteReasonCode = saved?.reason ?? 'OVER_ORDERING';

    items.push({
      batch_id: batch.id,
      batch_code: batch.batchCode,
      ingredient_id: batch.ingredientId,
      ingredient_code: batch.ingredientCode,
      ingredient_name: ing?.name ?? batch.ingredientCode,
      unit: ing?.unit ?? 'unit',
      qty: Math.round(batch.remainingQty * 100) / 100,
      waste_value_rp: wasteValueRp,
      expires_at: batch.expiresAt.toISOString(),
      reason,
      reason_label: getWasteReasonLabel(reason),
      note: saved?.note ?? null,
      confirmed_by_owner: Boolean(saved),
    });

    const acc = totalsByReason.get(reason) ?? { count: 0, rp: 0 };
    acc.count += 1;
    acc.rp += wasteValueRp;
    totalsByReason.set(reason, acc);
  }

  items.sort((a, b) => b.waste_value_rp - a.waste_value_rp);
  const totalWasteRp = items.reduce((sum, item) => sum + item.waste_value_rp, 0);

  const byReason: WasteReasonBreakdown[] = Array.from(totalsByReason.entries())
    .map(([reason, stat]) => ({
      reason,
      label: getWasteReasonLabel(reason),
      batch_count: stat.count,
      total_waste_rp: stat.rp,
      share_pct:
        totalWasteRp > 0
          ? Math.round((stat.rp / totalWasteRp) * 10000) / 100
          : 0,
    }))
    .sort((a, b) => b.total_waste_rp - a.total_waste_rp || b.batch_count - a.batch_count);

  const topReason = byReason[0]?.reason ?? null;

  return {
    total_waste_rp: totalWasteRp,
    expired_batch_count: items.length,
    top_reason: topReason,
    top_reason_label: topReason ? getWasteReasonLabel(topReason) : null,
    prevention_tip: topReason
      ? PREVENTION_TIPS[topReason]
      : 'No expired waste detected. Continue daily FEFO rotation to keep stock fresh.',
    by_reason: byReason,
    items,
  };
}
