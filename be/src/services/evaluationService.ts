import type { EvaluationReport } from '../shared/index.js';
import type { ApprovalRecord } from '../repositories/types.js';

/**
 * Deterministic Day+3 post-execution evaluation simulator.
 * Always stamped with isSimulation: true to maintain full transparency.
 */
export function buildDay3Simulation(approval: ApprovalRecord): EvaluationReport {
  const proj = approval.projection;

  if (proj.mode === 'MODE_2_OVERSTOCK') {
    const moderate = proj.scenarios[1] ?? proj.scenarios[0]!;
    const optimistic = proj.scenarios[2] ?? moderate;
    const simulatedActualPct = 35;
    const effectiveQuota = approval.modifiedMaxQuota ?? proj.maxQuota;
    const sold = Math.min(effectiveQuota, Math.round(proj.anchorQtyPerDay * (simulatedActualPct / 100)));
    const wasteSavedL = Math.round(((sold * 150) / 1000) * 100) / 100;
    const wasteSavedRp = sold * 150 * 20;

    return {
      approvalId: approval.id,
      isSimulation: true,
      bannerLabel: 'POST-EXECUTION BENCHMARK (DAY+3 SIMULATION). Not 3-day live orders.',
      mode: 'MODE_2_OVERSTOCK',
      horizonLabel: 'Day+3 Simulation',
      upsellConversionProjectedPct: moderate.conversionRatePct,
      upsellConversionActualPct: simulatedActualPct,
      wasteSavedLiters: wasteSavedL,
      wasteSavedRp,
      blendedMarginPct: 29.4,
      antiCannibalizationStatus: 'AMAN',
      antiCannibalizationNote:
        'Choco Milkshake and Matcha Latte volume remained stable (-1.2%, within normal daily variance).',
      metrics: [
        {
          label: 'Smart Upsell Conversion',
          projected: `${moderate.conversionRatePct}% - ${optimistic.conversionRatePct}%`,
          actualSimulated: `${simulatedActualPct}% conv. · ${sold}/${effectiveQuota} quota`,
          status: 'ABOVE_TARGET',
        },
        {
          label: 'Perishable Stock Saved',
          projected: `${Math.round((moderate.ingredientSavedMl / 1000) * 10) / 10} L - ${Math.round((optimistic.ingredientSavedMl / 1000) * 10) / 10} L`,
          actualSimulated: `${wasteSavedL} L (Rp${wasteSavedRp.toLocaleString('id-ID')})`,
          status: 'ON_TRACK',
        },
        {
          label: 'Blended Menu Margin',
          projected: '28.0%',
          actualSimulated: '29.4%',
          status: 'ABOVE_TARGET',
        },
        {
          label: 'Anti-Cannibalization Delta',
          projected: 'Drop <= 5%',
          actualSimulated: '-1.2% (Healthy)',
          status: 'ON_TRACK',
        },
      ],
    };
  }

  return {
    approvalId: approval.id,
    isSimulation: true,
    bannerLabel: 'POST-EXECUTION BENCHMARK (DAY+3 SIMULATION). Not 3-day live orders.',
    mode: 'MODE_1_COST_SPIKE',
    horizonLabel: 'Day+3 Simulation',
    upsellConversionProjectedPct: 20,
    upsellConversionActualPct: 22.5,
    wasteSavedLiters: 0,
    wasteSavedRp: 0,
    blendedMarginPct: 26.8,
    antiCannibalizationStatus: 'AMAN',
    antiCannibalizationNote:
      'New customer traffic remained steady (+0.8%) because the regular price of the anchor drink was preserved.',
    metrics: [
      {
        label: 'Off-Peak Complementary Upsell',
        projected: '10% - 30%',
        actualSimulated: '22.5% (Butter Croissant / Extra Shot)',
        status: 'ABOVE_TARGET',
      },
      {
        label: 'Margin Recovery (vs 3.95% baseline)',
        projected: '24.0% - 28.0%',
        actualSimulated: '26.8%',
        status: 'ON_TRACK',
      },
      {
        label: 'New Customer Retention',
        projected: 'Stable >= 95%',
        actualSimulated: '100.8% (Healthy)',
        status: 'ABOVE_TARGET',
      },
      {
        label: 'Anti-Cannibalization Delta',
        projected: 'Drop <= 5%',
        actualSimulated: '-0.6% (Healthy)',
        status: 'ON_TRACK',
      },
    ],
  };
}
