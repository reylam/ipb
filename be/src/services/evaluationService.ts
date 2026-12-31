import {
  calibrateConversionRate,
  round2,
  type EvaluationMetricComparison,
  type EvaluationReport,
  type OutcomeCalibrationMetadata,
} from '../shared/index.js';
import type {
  ApprovalRecord,
  IngredientRecord,
  MenuRecord,
  OrderRecord,
  UpsellRuleRecord,
} from '../repositories/types.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Horizon evaluasi pasca-keputusan. */
export const EVALUATION_HORIZON_DAYS = 3;
/** Pembanding: rata-rata harian 7 hari sebelum keputusan. */
const BASELINE_DAYS = 7;
/** Toleransi penurunan penjualan menu reguler sebelum dianggap kanibalisasi. */
const CANNIBALIZATION_TOLERANCE_PCT = -5;

export interface EvaluationContext {
  menus: MenuRecord[];
  ingredients: IngredientRecord[];
  orders: OrderRecord[];
  upsellRules: UpsellRuleRecord[];
  now?: Date;
}

const fmtNum = (n: number, digits = 1) =>
  n.toLocaleString('id-ID', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const fmtPct = (n: number) => `${fmtNum(n)}%`;
const fmtSignedPct = (n: number) => `${n > 0 ? '+' : ''}${fmtNum(n)}%`;
const fmtRp = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`;
const round1 = (n: number) => Math.round(n * 10) / 10;

function formatWibShort(date: Date): string {
  const d = new Date(date.getTime() + 7 * HOUR_MS);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${hh}.${mm}`;
}

function describeElapsed(ms: number): string {
  if (ms < HOUR_MS) return `${Math.max(1, Math.round(ms / 60_000))} menit`;
  if (ms < DAY_MS) return `${Math.round(ms / HOUR_MS)} jam`;
  return `${fmtNum(ms / DAY_MS)} hari`;
}

/** Laba kontribusi & omzet bersih dari baris pesanan (harga - diskon - HPP saat transaksi). */
function marginOf(orders: OrderRecord[]): { netRp: number; marginRp: number } {
  let netRp = 0;
  let marginRp = 0;
  for (const o of orders) {
    for (const it of o.items) {
      const unitNet = Math.max(0, it.unitPriceRp - it.unitDiscountRp);
      netRp += unitNet * it.qty;
      marginRp += (unitNet - it.unitHppSnapshotRp) * it.qty;
    }
  }
  return { netRp, marginRp };
}

/**
 * Evaluasi pasca-keputusan berbasis transaksi nyata.
 * Jendela: sejak keputusan disetujui sampai Hari+3 (atau sekarang bila belum genap 3 hari),
 * dibandingkan dengan rata-rata harian 7 hari sebelum keputusan. Tidak ada angka karangan:
 * bila datanya belum cukup, metrik berstatus NO_DATA.
 */
export function buildPostApprovalEvaluation(
  approval: ApprovalRecord,
  ctx: EvaluationContext
): EvaluationReport {
  const now = ctx.now ?? new Date();
  const proj = approval.projection;
  const payload = approval.proposedPayload;
  const menuByCode = new Map(ctx.menus.map((m) => [m.code, m]));
  const nameOf = (code: string) => menuByCode.get(code)?.name ?? code;

  const start = approval.decidedAt ?? now;
  const horizonEnd = new Date(start.getTime() + EVALUATION_HORIZON_DAYS * DAY_MS);
  const end = now.getTime() < horizonEnd.getTime() ? now : horizonEnd;
  const elapsedMs = Math.max(0, end.getTime() - start.getTime());
  const isFinal = now.getTime() >= horizonEnd.getTime();
  const windowDays = Math.max(elapsedMs / DAY_MS, 1 / 24);
  const baselineStart = new Date(start.getTime() - BASELINE_DAYS * DAY_MS);

  const inWindow = (o: OrderRecord) =>
    o.orderedAt.getTime() >= start.getTime() && o.orderedAt.getTime() <= end.getTime();
  const inBaseline = (o: OrderRecord) =>
    o.orderedAt.getTime() >= baselineStart.getTime() && o.orderedAt.getTime() < start.getTime();
  const afterOrders = ctx.orders.filter(inWindow);
  const baselineOrders = ctx.orders.filter(inBaseline);

  const upsellActions = payload.upsellActions ?? [];
  const anchorCodes = new Set(upsellActions.map((u) => u.anchorMenuCode));
  const upsellCodes = new Set(upsellActions.map((u) => u.upsellMenuCode));
  const promoTarget = payload.promoAction?.targetMenuCode ?? null;
  const touchedCodes = new Set<string>([...anchorCodes, ...upsellCodes]);
  if (promoTarget) touchedCodes.add(promoTarget);

  const approvalRules = ctx.upsellRules.filter((r) => r.approvalId === approval.id);
  const promoPriceByMenu = new Map(approvalRules.map((r) => [r.upsellMenuCode, r.promoPriceRp]));

  const metrics: EvaluationMetricComparison[] = [];

  // 1. Konversi upsell: porsi upsell berharga promo / pesanan yang memuat menu jangkar.
  const projectedScenario = proj.scenarios[1] ?? proj.scenarios[0];
  const projectedConversionPct = projectedScenario?.conversionRatePct ?? 0;
  let actualConversionPct: number | null = null;
  let upsellTaken = 0;
  if (upsellActions.length > 0) {
    const anchorOrders = afterOrders.filter((o) => o.items.some((it) => anchorCodes.has(it.menuCode)));
    for (const o of afterOrders) {
      for (const it of o.items) {
        const promoPrice = promoPriceByMenu.get(it.menuCode);
        if (upsellCodes.has(it.menuCode) && promoPrice !== undefined && it.unitPriceRp === promoPrice) {
          upsellTaken += it.qty;
        }
      }
    }
    if (anchorOrders.length > 0) {
      actualConversionPct = round1((upsellTaken / anchorOrders.length) * 100);
    }
    metrics.push({
      label: `Konversi upsell (${Array.from(upsellCodes).map(nameOf).join(' / ')})`,
      projected: fmtPct(projectedConversionPct),
      actual:
        actualConversionPct === null
          ? 'Belum ada pesanan menu pasangan'
          : `${fmtPct(actualConversionPct)} · ${upsellTaken} dari ${anchorOrders.length} pesanan`,
      status:
        actualConversionPct === null
          ? 'NO_DATA'
          : actualConversionPct >= projectedConversionPct
            ? 'ABOVE_TARGET'
            : actualConversionPct >= projectedConversionPct * 0.75
              ? 'ON_TRACK'
              : 'WATCH',
    });
  }

  // 2. Stok bahan terselamatkan lewat porsi upsell yang benar-benar terjual.
  let wasteSavedDisplay = 0;
  let wasteSavedRp = 0;
  const targetIng = approval.targetIngredientCode
    ? ctx.ingredients.find((i) => i.code === approval.targetIngredientCode)
    : undefined;
  if (proj.mode === 'MODE_2_OVERSTOCK' && targetIng && upsellActions.length > 0) {
    const unit = targetIng.unit;
    const divisor = unit === 'ml' || unit === 'g' ? 1000 : 1;
    const displayUnit = unit === 'ml' ? 'L' : unit === 'g' ? 'kg' : unit;
    let savedRaw = 0;
    for (const o of afterOrders) {
      for (const it of o.items) {
        const promoPrice = promoPriceByMenu.get(it.menuCode);
        if (!upsellCodes.has(it.menuCode) || promoPrice === undefined || it.unitPriceRp !== promoPrice) continue;
        const perServing =
          menuByCode.get(it.menuCode)?.recipes.find((r) => r.ingredientCode === targetIng.code)?.qtyPerServing ?? 0;
        savedRaw += perServing * it.qty;
      }
    }
    wasteSavedDisplay = Math.round((savedRaw / divisor) * 100) / 100;
    wasteSavedRp = Math.round(savedRaw * targetIng.currentUnitCostRp);
    const projectedSaved = projectedScenario && 'ingredientSavedMl' in projectedScenario
      ? projectedScenario.ingredientSavedMl / divisor
      : 0;
    metrics.push({
      label: `${targetIng.name} terselamatkan`,
      projected: `${fmtNum(projectedSaved, 2)} ${displayUnit}`,
      actual: `${fmtNum(wasteSavedDisplay, 2)} ${displayUnit} (${fmtRp(wasteSavedRp)})`,
      status:
        upsellTaken === 0
          ? afterOrders.length === 0
            ? 'NO_DATA'
            : 'WATCH'
          : isFinal && savedRaw / divisor < projectedSaved * 0.75
            ? 'WATCH'
            : 'ON_TRACK',
    });
  }

  // 3. Margin gabungan: laba kontribusi / omzet bersih, dibanding 7 hari sebelum keputusan.
  const after = marginOf(afterOrders);
  const before = marginOf(baselineOrders);
  const blendedMarginPct = after.netRp > 0 ? round1((after.marginRp / after.netRp) * 100) : null;
  const baselineMarginPct = before.netRp > 0 ? round1((before.marginRp / before.netRp) * 100) : null;
  metrics.push({
    label: 'Margin gabungan',
    projected: baselineMarginPct === null ? 'Belum ada pembanding' : `${fmtPct(baselineMarginPct)} (7 hari sebelum)`,
    actual: blendedMarginPct === null ? 'Belum ada transaksi' : fmtPct(blendedMarginPct),
    status:
      blendedMarginPct === null || baselineMarginPct === null
        ? 'NO_DATA'
        : blendedMarginPct >= baselineMarginPct + 1
          ? 'ABOVE_TARGET'
          : blendedMarginPct >= baselineMarginPct - 1
            ? 'ON_TRACK'
            : 'WATCH',
  });

  // 4. Anti-kanibalisasi: rata-rata porsi harian menu reguler (di luar menu promo) sesudah vs sebelum.
  const regularQty = (orders: OrderRecord[]) =>
    orders.reduce(
      (sum, o) => sum + o.items.filter((it) => !touchedCodes.has(it.menuCode)).reduce((s, it) => s + it.qty, 0),
      0
    );
  const regularPerDayAfter = regularQty(afterOrders) / windowDays;
  const regularPerDayBefore = regularQty(baselineOrders) / BASELINE_DAYS;
  const regularChangePct =
    regularPerDayBefore > 0 && afterOrders.length > 0
      ? round1(((regularPerDayAfter - regularPerDayBefore) / regularPerDayBefore) * 100)
      : null;
  const antiCannibalizationStatus: EvaluationReport['antiCannibalizationStatus'] =
    regularChangePct === null
      ? 'BELUM_CUKUP_DATA'
      : regularChangePct >= CANNIBALIZATION_TOLERANCE_PCT
        ? 'AMAN'
        : 'WASPADA';
  metrics.push({
    label: 'Penjualan menu reguler',
    projected: `Turun maks ${Math.abs(CANNIBALIZATION_TOLERANCE_PCT)}%`,
    actual:
      regularChangePct === null
        ? 'Belum cukup data'
        : `${fmtSignedPct(regularChangePct)} · ${fmtNum(regularPerDayAfter)} porsi/hari`,
    status:
      regularChangePct === null
        ? 'NO_DATA'
        : regularChangePct >= 0
          ? 'ABOVE_TARGET'
          : regularChangePct >= CANNIBALIZATION_TOLERANCE_PCT
            ? 'ON_TRACK'
            : 'WATCH',
  });

  const promoLabel =
    upsellActions.length > 0
      ? `pasangan ${Array.from(upsellCodes).map(nameOf).join(' / ')}`
      : promoTarget
        ? `promo ${nameOf(promoTarget)}`
        : 'rekomendasi ini';
  const antiCannibalizationNote =
    regularChangePct === null
      ? `Belum cukup transaksi untuk membandingkan penjualan menu reguler sebelum dan sesudah ${promoLabel}.`
      : `Penjualan menu reguler di luar ${promoLabel} ${regularChangePct >= 0 ? 'naik' : 'turun'} ${fmtNum(Math.abs(regularChangePct))}% dibanding rata-rata 7 hari sebelum keputusan (${fmtNum(regularPerDayBefore)} menjadi ${fmtNum(regularPerDayAfter)} porsi/hari).`;

  const windowLabel = `${formatWibShort(start)} sampai ${formatWibShort(end)} WIB`;

  return {
    approvalId: approval.id,
    isSimulation: false,
    bannerLabel: `Data transaksi nyata ${windowLabel} · ${afterOrders.length} pesanan`,
    mode: proj.mode,
    horizonLabel: isFinal
      ? `Hari+${EVALUATION_HORIZON_DAYS} selesai`
      : `Berjalan ${describeElapsed(elapsedMs)} dari ${EVALUATION_HORIZON_DAYS} hari`,
    isFinal,
    windowStart: start.toISOString(),
    windowEnd: end.toISOString(),
    ordersInWindow: afterOrders.length,
    revenueInWindowRp: after.netRp,
    upsellConversionProjectedPct: projectedConversionPct,
    upsellConversionActualPct: actualConversionPct,
    upsellTakenCount: upsellTaken,
    wasteSavedLiters: wasteSavedDisplay,
    wasteSavedRp,
    blendedMarginPct,
    baselineMarginPct,
    regularSalesChangePct: regularChangePct,
    antiCannibalizationStatus,
    antiCannibalizationNote,
    metrics,
  };
}

/** Ambang minimum pesanan menu jangkar sebelum kalibrasi konversi aktif. */
export const MIN_CALIBRATION_ANCHOR_ORDERS = 5;

/**
 * Mengkalibrasi asumsi konversi Mode 2 dari hasil evaluasi transaksi nyata sebelumnya.
 * Bobot bertahap w = min(0.6, totalAnchorOrders / 20) agar sampel kecil tidak memicu lonjakan ekstrem.
 */
export function computeOutcomeCalibrationForMode2(
  approvals: ApprovalRecord[],
  ctx: EvaluationContext
): { conversionRates?: number[]; calibration: OutcomeCalibrationMetadata } {
  const now = ctx.now ?? new Date();
  const mode2Approved = approvals.filter(
    (a) =>
      a.projection.mode === 'MODE_2_OVERSTOCK' &&
      (a.status === 'APPROVED' || a.status === 'MODIFIED_APPROVED') &&
      (a.proposedPayload.upsellActions?.length ?? 0) > 0
  );

  const actualRates: number[] = [];
  let totalAnchorOrders = 0;

  for (const apr of mode2Approved) {
    const start = apr.decidedAt ?? now;
    const horizonEnd = new Date(start.getTime() + EVALUATION_HORIZON_DAYS * DAY_MS);
    const end = now.getTime() < horizonEnd.getTime() ? now : horizonEnd;
    const anchorCodes = new Set(
      apr.proposedPayload.upsellActions.map((u) => u.anchorMenuCode)
    );
    const anchorOrdersCount = ctx.orders.filter(
      (o) =>
        o.orderedAt.getTime() >= start.getTime() &&
        o.orderedAt.getTime() <= end.getTime() &&
        o.items.some((it) => anchorCodes.has(it.menuCode))
    ).length;

    if (anchorOrdersCount <= 0) continue;
    const report = buildPostApprovalEvaluation(apr, { ...ctx, now });
    if (report.upsellConversionActualPct === null) continue;
    actualRates.push(report.upsellConversionActualPct);
    totalAnchorOrders += anchorOrdersCount;
  }

  if (totalAnchorOrders < MIN_CALIBRATION_ANCHOR_ORDERS || actualRates.length === 0) {
    return {
      conversionRates: undefined,
      calibration: {
        applied: false,
        sampleEvaluations: actualRates.length,
        sampleAnchorOrders: totalAnchorOrders,
        priorModeratePct: 20,
        calibratedModeratePct: 20,
        weightUsed: 0,
        note: 'Sampel historis belum mencapai minimum 5 pesanan; memakai asumsi awal 10%/20%/40%.',
      },
    };
  }

  const weightUsed = round2(Math.min(0.6, totalAnchorOrders / 20));
  const cal = calibrateConversionRate({
    priorRatePct: 20,
    historicalActualRatesPct: actualRates,
    weight: weightUsed,
  });
  const moderatePct = cal.calibratedRatePct;
  const conservativePct = round2(Math.max(5, moderatePct * 0.5));
  const optimisticPct = round2(Math.min(80, moderatePct * 2));

  return {
    conversionRates: [conservativePct / 100, moderatePct / 100, optimisticPct / 100],
    calibration: {
      applied: true,
      sampleEvaluations: actualRates.length,
      sampleAnchorOrders: totalAnchorOrders,
      priorModeratePct: 20,
      calibratedModeratePct: moderatePct,
      weightUsed,
      note: `Dikalibrasi dari ${actualRates.length} promo sebelumnya (${totalAnchorOrders} pesanan menu utama, bobot ${Math.round(weightUsed * 100)}%).`,
    },
  };
}
