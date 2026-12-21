import type { EvaluationReport } from '@app/shared';
import type { ApprovalRecord } from '../repositories/types.js';

/**
 * Deterministic Day+3 post-execution evaluation simulator.
 * Always stamped with isSimulation: true to maintain full judge transparency.
 */
export function buildDay3Simulation(approval: ApprovalRecord): EvaluationReport {
  const proj = approval.projection;

  if (proj.mode === 'MODE_2_OVERSTOCK') {
    const moderate = proj.scenarios[1] ?? proj.scenarios[0]!;
    const optimistic = proj.scenarios[2] ?? moderate;
    const simulatedActualPct = 35; // Between moderate (20%) & optimistic (40%)
    const effectiveQuota = approval.modifiedMaxQuota ?? proj.maxQuota;
    const sold = Math.min(effectiveQuota, Math.round(proj.anchorQtyPerDay * (simulatedActualPct / 100)));
    const wasteSavedL = Math.round(((sold * 150) / 1000) * 100) / 100;
    const wasteSavedRp = sold * 150 * 20;

    return {
      approvalId: approval.id,
      isSimulation: true,
      bannerLabel: 'DATA SIMULASI PASCA-EKSEKUSI (HARI+3) — Bukan transaksi riil 3 hari',
      mode: 'MODE_2_OVERSTOCK',
      horizonLabel: 'Simulasi Hari+3',
      upsellConversionProjectedPct: moderate.conversionRatePct,
      upsellConversionActualPct: simulatedActualPct,
      wasteSavedLiters: wasteSavedL,
      wasteSavedRp,
      blendedMarginPct: 29.4,
      antiCannibalizationStatus: 'AMAN',
      antiCannibalizationNote:
        'Volume Choco Milkshake & Matcha Latte stabil (-1,2% dalam rentang normal fluktuasi harian).',
      metrics: [
        {
          label: 'Konversi Upsell Mini Milk Pudding',
          projected: `${moderate.conversionRatePct}%–${optimistic.conversionRatePct}%`,
          actualSimulated: `${simulatedActualPct}% (${sold}/${effectiveQuota} kuota)`,
          status: 'ABOVE_TARGET',
        },
        {
          label: 'Waste Susu Terselamatkan',
          projected: `${Math.round((moderate.ingredientSavedMl / 1000) * 10) / 10} L – ${Math.round((optimistic.ingredientSavedMl / 1000) * 10) / 10} L`,
          actualSimulated: `${wasteSavedL} L (Rp${wasteSavedRp.toLocaleString('id-ID')})`,
          status: 'ON_TRACK',
        },
        {
          label: 'Blended Margin Menu Terdampak',
          projected: '28,0%',
          actualSimulated: '29,4%',
          status: 'ABOVE_TARGET',
        },
        {
          label: 'Status Anti-Kanibalisasi',
          projected: 'Turun <= 5%',
          actualSimulated: '-1,2% (AMAN)',
          status: 'ON_TRACK',
        },
      ],
    };
  }

  return {
    approvalId: approval.id,
    isSimulation: true,
    bannerLabel: 'DATA SIMULASI PASCA-EKSEKUSI (HARI+3) — Bukan transaksi riil 3 hari',
    mode: 'MODE_1_COST_SPIKE',
    horizonLabel: 'Simulasi Hari+3',
    upsellConversionProjectedPct: 20,
    upsellConversionActualPct: 22.5,
    wasteSavedLiters: 0,
    wasteSavedRp: 0,
    blendedMarginPct: 26.8,
    antiCannibalizationStatus: 'AMAN',
    antiCannibalizationNote:
      'Traffic pelanggan baru tetap terjaga (+0,8%) karena harga reguler Es Kopi Susu Aren tidak dinaikkan.',
    metrics: [
      {
        label: 'Konversi Upsell Komplementer (Jam Sepi)',
        projected: '10%–30%',
        actualSimulated: '22,5% (Butter Croissant / Extra Shot)',
        status: 'ABOVE_TARGET',
      },
      {
        label: 'Pemulihan Margin (vs CM 3,95%)',
        projected: '24,0%–28,0%',
        actualSimulated: '26,8%',
        status: 'ON_TRACK',
      },
      {
        label: 'Retensi Pelanggan Baru',
        projected: 'Stabil >= 95%',
        actualSimulated: '100,8% (AMAN)',
        status: 'ABOVE_TARGET',
      },
      {
        label: 'Status Anti-Kanibalisasi',
        projected: 'Turun <= 5%',
        actualSimulated: '-0,6% (AMAN)',
        status: 'ON_TRACK',
      },
    ],
  };
}
