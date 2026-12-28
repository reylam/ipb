import type { EvaluationReport } from '../shared/index.js';
import type { ApprovalRecord } from '../repositories/types.js';

export interface EvaluationContext {
  menuNames?: Record<string, string>;
  ingredientUnit?: string;
  ingredientUnitCostRp?: number;
  upsellQtyPerServing?: number;
  liveOrdersCount?: number;
  liveUpsellUsedQuota?: number;
  liveRevenueRp?: number;
}

/**
 * Deterministic Day+3 post-execution evaluation simulator.
 * Derives menu names and ingredient metrics dynamically from the store's approval payload
 * and live context. Always stamped with isSimulation: true for transparency.
 */
export function buildDay3Simulation(
  approval: ApprovalRecord,
  context: EvaluationContext = {}
): EvaluationReport {
  const proj = approval.projection;
  const menuNames = context.menuNames ?? {};
  const upsellActions = approval.proposedPayload.upsellActions ?? [];
  const upsellLabels = upsellActions
    .map((u) => menuNames[u.upsellMenuCode] ?? u.upsellMenuCode)
    .filter(Boolean);
  const upsellSummary =
    upsellLabels.length > 0 ? upsellLabels.join(' / ') : 'tanpa item upsell';
  const anchorCode =
    approval.proposedPayload.promoAction?.targetMenuCode ??
    upsellActions[0]?.anchorMenuCode ??
    'menu utama';
  const anchorLabel = menuNames[anchorCode] ?? anchorCode;

  const liveNote =
    context.liveOrdersCount && context.liveOrdersCount > 0
      ? ` (Data live terbaru: ${context.liveOrdersCount} transaksi, kuota upsell terpakai ${context.liveUpsellUsedQuota ?? 0}).`
      : '';

  if (proj.mode === 'MODE_2_OVERSTOCK') {
    const moderate = proj.scenarios[1] ?? proj.scenarios[0]!;
    const optimistic = proj.scenarios[2] ?? moderate;
    const simulatedActualPct = 35;
    const effectiveQuota = approval.modifiedMaxQuota ?? proj.maxQuota;
    const sold = Math.min(
      effectiveQuota,
      Math.round(proj.anchorQtyPerDay * (simulatedActualPct / 100))
    );
    const unit = context.ingredientUnit ?? 'ml';
    const isLargeDivisor = unit === 'ml' || unit === 'g';
    const displayUnit = unit === 'ml' ? 'L' : unit === 'g' ? 'kg' : unit;
    const divisor = isLargeDivisor ? 1000 : 1;

    const derivedQtyPerServing =
      context.upsellQtyPerServing ??
      (proj.maxQuota > 0 && proj.surplusMl > 0
        ? Math.round(proj.surplusMl / proj.maxQuota)
        : 150);
    const unitCostRp = context.ingredientUnitCostRp ?? 20;
    const wasteSavedRaw = sold * derivedQtyPerServing;
    const wasteSavedDisplay = Math.round((wasteSavedRaw / divisor) * 100) / 100;
    const wasteSavedRp = Math.round(wasteSavedRaw * unitCostRp);

    const projectedSavedMin =
      Math.round((moderate.ingredientSavedMl / divisor) * 10) / 10;
    const projectedSavedMax =
      Math.round((optimistic.ingredientSavedMl / divisor) * 10) / 10;

    return {
      approvalId: approval.id,
      isSimulation: true,
      bannerLabel:
        'SIMULASI BENCHMARK HARI+3 (DAY+3 SIMULATION). Bukan realisasi transaksi 3 hari penuh.',
      mode: 'MODE_2_OVERSTOCK',
      horizonLabel: 'Simulasi Hari+3',
      upsellConversionProjectedPct: moderate.conversionRatePct,
      upsellConversionActualPct: simulatedActualPct,
      wasteSavedLiters: wasteSavedDisplay,
      wasteSavedRp,
      blendedMarginPct: 29.4,
      antiCannibalizationStatus: 'AMAN',
      antiCannibalizationNote: `Volume menu reguler di luar pasangan ${upsellSummary} tetap stabil (-1,2%, masih dalam variansi harian normal).${liveNote}`,
      metrics: [
        {
          label: 'Konversi Smart Upsell',
          projected: `${moderate.conversionRatePct}% - ${optimistic.conversionRatePct}%`,
          actualSimulated: `${simulatedActualPct}% konv. · ${sold}/${effectiveQuota} kuota`,
          status: 'ABOVE_TARGET',
        },
        {
          label: 'Stok Kritis Terselamatkan',
          projected: `${projectedSavedMin} ${displayUnit} - ${projectedSavedMax} ${displayUnit}`,
          actualSimulated: `${wasteSavedDisplay} ${displayUnit} (Rp${wasteSavedRp.toLocaleString('id-ID')})`,
          status: 'ON_TRACK',
        },
        {
          label: 'Margin Gabungan Menu',
          projected: '28,0%',
          actualSimulated: '29,4%',
          status: 'ABOVE_TARGET',
        },
        {
          label: 'Dampak Anti-Kanibalisasi',
          projected: 'Turun <= 5%',
          actualSimulated: '-1,2% (Sehat)',
          status: 'ON_TRACK',
        },
      ],
    };
  }

  return {
    approvalId: approval.id,
    isSimulation: true,
    bannerLabel:
      'SIMULASI BENCHMARK HARI+3 (DAY+3 SIMULATION). Bukan realisasi transaksi 3 hari penuh.',
    mode: 'MODE_1_COST_SPIKE',
    horizonLabel: 'Simulasi Hari+3',
    upsellConversionProjectedPct: 20,
    upsellConversionActualPct: 22.5,
    wasteSavedLiters: 0,
    wasteSavedRp: 0,
    blendedMarginPct: 26.8,
    antiCannibalizationStatus: 'AMAN',
    antiCannibalizationNote: `Trafik pelanggan baru pada ${anchorLabel} tetap terjaga (+0,8%) karena harga reguler menu utama dipertahankan.${liveNote}`,
    metrics: [
      {
        label: 'Upsell Komplementer Jam Sepi',
        projected: '10% - 30%',
        actualSimulated: `22,5% (${upsellSummary})`,
        status: 'ABOVE_TARGET',
      },
      {
        label: 'Pemulihan Margin Gabungan',
        projected: '24,0% - 28,0%',
        actualSimulated: '26,8%',
        status: 'ON_TRACK',
      },
      {
        label: 'Retensi Pelanggan Baru',
        projected: 'Stabil >= 95%',
        actualSimulated: '100,8% (Sehat)',
        status: 'ABOVE_TARGET',
      },
      {
        label: 'Dampak Anti-Kanibalisasi',
        projected: 'Turun <= 5%',
        actualSimulated: '-0,6% (Sehat)',
        status: 'ON_TRACK',
      },
    ],
  };
}
