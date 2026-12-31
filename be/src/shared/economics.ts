import type {
  AgentMode,
  ChannelMarginStatus,
  ChannelPromoSafetyItem,
  ConversionCalibrationResult,
  FefoDeductionResult,
  FefoDeductionStep,
  FoodSafetyCutoffResult,
  IngredientBatchSnapshot,
  InventoryVarianceResult,
  InventoryVarianceStatus,
  MenuEconomicsInput,
  MenuEconomicsOutput,
  MenuQuadrant,
  MenuRoleClassified,
  MenuRoleStatInput,
  Mode1ProjectionResult,
  Mode2ProjectionResult,
  PricingFloorResult,
  ProductionMode,
  ProjectionResult,
  SalesChannel,
  ScenarioRow,
} from './types.js';

export const SALES_CHANNEL_COMMISSIONS: Record<SalesChannel, number> = {
  DIRECT_WEB: 0,
  GOFOOD: 0.2,
  GRABFOOD: 0.2,
  SHOPEEFOOD: 0.15,
};

export const TRAFFIC_DRIVER_NEW_CUST_THRESHOLD = 0.5;
export const TRAFFIC_DRIVER_CO_PURCHASE_THRESHOLD = 0.5;
export const TRAFFIC_DRIVER_PENETRATION_THRESHOLD = 0.25;
export const MAX_BASELINE_ATTACH_RATE_PCT = 25;
export const OFFPEAK_START_HOUR = 14;
export const OFFPEAK_END_HOUR = 17;
export const MAX_TOOL_OUTPUT_TOKENS_PER_RUN = 2500;

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function estimateTokens(payload: unknown): number {
  const serialized =
    typeof payload === 'string' ? payload : JSON.stringify(payload);
  return Math.ceil(serialized.length / 4);
}

/**
 * Computes menu HPP without double-counting packaging cost when it is already
 * embedded inside otherCostRp / HPP resep.
 */
export function computeMenuHppRp(params: {
  recipes: { ingredientCode: string; qtyPerServing: number }[];
  ingredientUnitCosts: Record<string, number>;
  otherCostRp: number;
  packagingCostRp: number;
  packagingIncludedInHpp: boolean;
}): { ingredientCostRp: number; hppRp: number } {
  const ingredientCostRaw = params.recipes.reduce((acc, item) => {
    const unitCost = params.ingredientUnitCosts[item.ingredientCode] ?? 0;
    return acc + item.qtyPerServing * unitCost;
  }, 0);

  const ingredientCostRp = Math.round(ingredientCostRaw);
  const packagingAddition = params.packagingIncludedInHpp
    ? 0
    : params.packagingCostRp;
  const hppRp = ingredientCostRp + params.otherCostRp + packagingAddition;

  return { ingredientCostRp, hppRp };
}

export function computeMenuEconomics(
  input: MenuEconomicsInput
): MenuEconomicsOutput {
  const channel = input.channel ?? 'DIRECT_WEB';
  const commissionRate =
    input.commissionRateOverride ?? SALES_CHANNEL_COMMISSIONS[channel];
  const voucherRp = input.activeVoucherRp ?? 0;
  const commissionRp = Math.round(input.basePriceRp * commissionRate);
  const netPriceRp = Math.max(0, input.basePriceRp - voucherRp - commissionRp);

  const { ingredientCostRp, hppRp } = computeMenuHppRp({
    recipes: input.recipes,
    ingredientUnitCosts: input.ingredientUnitCosts,
    otherCostRp: input.otherCostRp,
    packagingCostRp: input.packagingCostRp,
    packagingIncludedInHpp: input.packagingIncludedInHpp,
  });

  const cmRp = netPriceRp - hppRp;
  const cmPct = netPriceRp > 0 ? round2((cmRp / netPriceRp) * 100) : 0;

  return {
    ingredientCostRp,
    hppRp,
    commissionRp,
    netPriceRp,
    cmRp,
    cmPct,
  };
}

/**
 * Kasavana-Smith 70% popularity rule + weighted average CM margin threshold
 * + dual-condition Traffic Driver guard against low-volume false positives.
 */
export function classifyMenusKasavanaSmith(items: MenuRoleStatInput[]): {
  popThresholdPct: number;
  weightedAvgCmRp: number;
  items: MenuRoleClassified[];
} {
  const activeMenuCount = items.length;
  const popThresholdPct =
    activeMenuCount > 0 ? round2(0.7 * (100 / activeMenuCount)) : 0;

  const totalQty = items.reduce((acc, m) => acc + m.qtySold, 0);
  const totalCm = items.reduce((acc, m) => acc + m.cmRp * m.qtySold, 0);
  const weightedAvgCmRp = totalQty > 0 ? Math.round(totalCm / totalQty) : 0;

  const classified: MenuRoleClassified[] = items.map((m) => {
    const mixPct = totalQty > 0 ? round2((m.qtySold / totalQty) * 100) : 0;
    const orderPenetrationRate =
      m.totalOrders > 0 ? m.ordersWithMenu / m.totalOrders : 0;
    const newCustBasketShare =
      m.totalNewCustOrders > 0
        ? m.newCustOrdersWithMenu / m.totalNewCustOrders
        : 0;
    const coPurchaseRate =
      m.ordersWithMenu > 0
        ? m.coPurchaseOrdersWithMenu / m.ordersWithMenu
        : 0;

    const isPopular = mixPct >= popThresholdPct;
    const isHighMargin = m.cmRp >= weightedAvgCmRp;

    let quadrant: MenuQuadrant;
    if (isPopular && isHighMargin) quadrant = 'STAR';
    else if (isPopular && !isHighMargin) quadrant = 'PLOWHORSE';
    else if (!isPopular && isHighMargin) quadrant = 'PUZZLE';
    else quadrant = 'DOG';

    const isTrafficDriver =
      newCustBasketShare >= TRAFFIC_DRIVER_NEW_CUST_THRESHOLD ||
      (coPurchaseRate >= TRAFFIC_DRIVER_CO_PURCHASE_THRESHOLD &&
        orderPenetrationRate >= TRAFFIC_DRIVER_PENETRATION_THRESHOLD);

    return {
      ...m,
      mixPct,
      orderPenetrationRate: round2(orderPenetrationRate * 100) / 100,
      newCustBasketShare: round2(newCustBasketShare * 100) / 100,
      coPurchaseRate: round2(coPurchaseRate * 100) / 100,
      quadrant,
      isTrafficDriver,
    };
  });

  return { popThresholdPct, weightedAvgCmRp, items: classified };
}

export function evaluatePricingFloor(params: {
  dteDays: number;
  fullHppRp: number;
  incrementalNewCostRp: number;
  promoPriceRp: number;
}): PricingFloorResult {
  if (params.dteDays <= 0) {
    return {
      allowed: false,
      mode: 'EXPIRED_BLOCKED',
      floorRp: params.fullHppRp,
      reason: 'EXPIRED_BLOCKED',
    };
  }

  if (params.dteDays <= 2) {
    const allowed = params.promoPriceRp > params.incrementalNewCostRp;
    return {
      allowed,
      mode: 'EMERGENCY_DTE_LE_2',
      floorRp: params.incrementalNewCostRp,
      reason: allowed ? undefined : 'BELOW_EMERGENCY_FLOOR',
    };
  }

  const allowed = params.promoPriceRp > params.fullHppRp;
  return {
    allowed,
    mode: 'NORMAL_DTE_GT_2',
    floorRp: params.fullHppRp,
    reason: allowed ? undefined : 'BELOW_NORMAL_FLOOR',
  };
}

/**
 * Exact deterministic Overstock Clearance simulator (Mode 2).
 * Supports both isolated Golden Benchmark fixture (2 milk menus, 14 L/day, 20 L stock)
 * and full 12-menu live dataset (16 L/day, 22 L stock), both yield 6 L surplus,
 * max_quota 40, and identical net profit deltas (+Rp28k / +Rp56k / +Rp112k).
 */
export function computeSafeMode2MaxQuota(params: {
  surplusQty: number;
  qtyPerServing: number;
  anchorQtyPerDay: number;
  productionMode: ProductionMode;
  maxConversionRate?: number;
}): {
  surplusQuota: number;
  demandCap: number;
  maxQuota: number;
  cappedByDemand: boolean;
} {
  const surplusQuota =
    params.qtyPerServing > 0 && params.surplusQty > 0
      ? Math.floor(params.surplusQty / params.qtyPerServing)
      : 0;
  const rate = params.maxConversionRate ?? 0.4;
  const demandCap = Math.max(
    1,
    Math.round(Math.max(0, params.anchorQtyPerDay) * rate)
  );
  if (params.productionMode === 'PRE_BATCHED' && surplusQuota > 0) {
    const maxQuota = Math.min(surplusQuota, demandCap);
    return {
      surplusQuota,
      demandCap,
      maxQuota,
      cappedByDemand: maxQuota < surplusQuota,
    };
  }
  return {
    surplusQuota,
    demandCap,
    maxQuota: surplusQuota,
    cappedByDemand: false,
  };
}

export function simulateMode2Overstock(params: {
  anchorQtyPerDay: number;
  baselineCmTotalRp: number;
  surplusMl: number;
  unitCostRpPerMl: number;
  upsellMlPerServing: number;
  upsellIncrementalNewCostRp: number;
  upsellPromoPriceRp: number;
  dteDays: number;
  productionMode: ProductionMode;
  maxQuotaOverride?: number;
  conversionRates?: number[];
}): Mode2ProjectionResult {
  const fullHppRp =
    Math.round(params.upsellMlPerServing * params.unitCostRpPerMl) +
    params.upsellIncrementalNewCostRp;
  const computedMaxQuota = Math.floor(
    params.surplusMl / params.upsellMlPerServing
  );
  const maxQuota = params.maxQuotaOverride ?? computedMaxQuota;

  const wasteBeforeRp = Math.round(params.surplusMl * params.unitCostRpPerMl);
  const beforeNetProfitRp = params.baselineCmTotalRp - wasteBeforeRp;

  const marginAboveFullHppPerServing = params.upsellPromoPriceRp - fullHppRp;
  const rates = params.conversionRates ?? [0.1, 0.2, 0.4];
  const isDefaultRates = !params.conversionRates;
  const labels: ScenarioRow['key'][] = ['CONSERVATIVE', 'MODERATE', 'OPTIMISTIC'];
  const stageNames = ['Konservatif', 'Moderat', 'Optimis'];
  const displayLabels = isDefaultRates
    ? ['Konservatif (10%)', 'Moderat (20%)', 'Optimis / Benchmark (40%)']
    : rates.map((r, i) => `${stageNames[i] ?? 'Skenario'} (${round2(r * 100)}%)`);

  const scenarios: ScenarioRow[] = rates.map((rate, idx) => {
    const rawPortions = Math.round(params.anchorQtyPerDay * rate);
    const soldPortions = Math.min(rawPortions, maxQuota);
    const ingredientSavedMl = Math.min(
      soldPortions * params.upsellMlPerServing,
      params.surplusMl
    );
    const remainingWasteMl = Math.max(0, params.surplusMl - ingredientSavedMl);
    const remainingWasteRp = Math.round(
      remainingWasteMl * params.unitCostRpPerMl
    );
    const upsellMarginAboveFullHppRp =
      soldPortions * marginAboveFullHppPerServing;

    const unusedPreBatchPenaltyRp =
      params.productionMode === 'PRE_BATCHED'
        ? Math.max(0, maxQuota - soldPortions) *
          params.upsellIncrementalNewCostRp
        : 0;

    const totalNetProfitRp =
      params.baselineCmTotalRp +
      upsellMarginAboveFullHppRp -
      remainingWasteRp -
      unusedPreBatchPenaltyRp;

    const deltaVsBeforeRp = totalNetProfitRp - beforeNetProfitRp;
    const deltaVsBeforePct =
      beforeNetProfitRp !== 0
        ? round2((deltaVsBeforeRp / beforeNetProfitRp) * 100)
        : 0;
    const wasteReductionPct =
      params.surplusMl > 0
        ? round2((ingredientSavedMl / params.surplusMl) * 100)
        : 0;

    return {
      key: labels[idx] ?? 'MODERATE',
      label: displayLabels[idx] ?? `Skenario ${Math.round(rate * 100)}%`,
      conversionRatePct: round2(rate * 100),
      soldPortions,
      ingredientSavedMl,
      remainingWasteMl,
      remainingWasteRp,
      upsellMarginAboveFullHppRp,
      unusedPreBatchPenaltyRp,
      totalNetProfitRp,
      deltaVsBeforeRp,
      deltaVsBeforePct,
      wasteReductionPct,
    };
  });

  return {
    mode: 'MODE_2_OVERSTOCK',
    horizonLabel: `Sampai DTE (${params.dteDays} hari)`,
    isConversionAssumption: true,
    anchorQtyPerDay: params.anchorQtyPerDay,
    baselineCmTotalRp: params.baselineCmTotalRp,
    surplusMl: params.surplusMl,
    wasteBeforeRp,
    beforeNetProfitRp,
    maxQuota,
    promoPriceRp: params.upsellPromoPriceRp,
    fullHppRp,
    incrementalNewCostRp: params.upsellIncrementalNewCostRp,
    productionMode: params.productionMode,
    scenarios,
  };
}

/**
 * Deterministic 14-day projection for Mode 1 (Cost-Spike & Margin Leak).
 */
export function simulateMode1CostSpike(params: {
  isTrafficDriver: boolean;
  anchorQtyPerDay: number;
  offpeakAnchorQtyPerDay: number;
  currentCmRp: number;
  activeVoucherRp: number;
  bestUpsellCmRp: number;
  horizonDays?: number;
  suggestedPriceIncreaseRp?: number;
}): Mode1ProjectionResult {
  const horizonDays = params.horizonDays ?? 14;
  const beforeDailyCmRp = params.anchorQtyPerDay * params.currentCmRp;
  const beforeHorizonProfitRp = beforeDailyCmRp * horizonDays;

  if (!params.isTrafficDriver) {
    // Non-Traffic Driver: stop voucher or raise price directly without upsell.
    const priceLift = params.suggestedPriceIncreaseRp ?? params.activeVoucherRp;
    const retentionScenarios = [
      { key: 'CONSERVATIVE' as const, label: 'Konservatif (retensi 80%)', pct: 80, retention: 0.8 },
      { key: 'MODERATE' as const, label: 'Moderat (retensi 90%)', pct: 90, retention: 0.9 },
      { key: 'OPTIMISTIC' as const, label: 'Optimis (retensi 95%)', pct: 95, retention: 0.95 },
    ];
    const newCm = params.currentCmRp + priceLift;
    return {
      mode: 'MODE_1_COST_SPIKE',
      horizonDays,
      isConversionAssumption: true,
      isTrafficDriver: false,
      recommendedAction:
        params.activeVoucherRp > 0
          ? `Hentikan voucher Rp${params.activeVoucherRp.toLocaleString('id-ID')} atau naikkan harga jual`
          : `Naikkan harga jual Rp${priceLift.toLocaleString('id-ID')}/porsi`,
      beforeDailyCmRp,
      beforeHorizonProfitRp,
      anchorQtyPerDay: params.anchorQtyPerDay,
      offpeakAnchorQtyPerDay: params.offpeakAnchorQtyPerDay,
      scenarios: retentionScenarios.map((s) => {
        const projectedDaily = Math.round(
          params.anchorQtyPerDay * s.retention * newCm
        );
        const projectedNetProfitRp = projectedDaily * horizonDays;
        const deltaVsBeforeRp = projectedNetProfitRp - beforeHorizonProfitRp;
        const deltaVsBeforePct =
          beforeHorizonProfitRp !== 0
            ? round2((deltaVsBeforeRp / beforeHorizonProfitRp) * 100)
            : 0;
        return {
          key: s.key,
          label: s.label,
          conversionRatePct: s.pct,
          horizonDays,
          projectedNetProfitRp,
          deltaVsBeforeRp,
          deltaVsBeforePct,
        };
      }),
    };
  }

  // Traffic Driver: restrict voucher to off-peak hours (14:00-17:00) + add complementary upsell.
  const peakQtyPerDay = Math.max(
    0,
    params.anchorQtyPerDay - params.offpeakAnchorQtyPerDay
  );
  const fullPriceCmRp = params.currentCmRp + params.activeVoucherRp;
  const baseWithOffpeakRestrictionDaily =
    peakQtyPerDay * fullPriceCmRp +
    params.offpeakAnchorQtyPerDay * params.currentCmRp;

  const upsellScenarios = [
    { key: 'CONSERVATIVE' as const, label: 'Konservatif (konversi 10%)', rate: 0.1 },
    { key: 'MODERATE' as const, label: 'Moderat (konversi 20%)', rate: 0.2 },
    { key: 'OPTIMISTIC' as const, label: 'Optimis (konversi 30%)', rate: 0.3 },
  ];

  return {
    mode: 'MODE_1_COST_SPIKE',
    horizonDays,
    isConversionAssumption: true,
    isTrafficDriver: true,
    recommendedAction:
      'Batasi diskon anchor ke jam sepi (14.00-17.00 WIB) + tawarkan upsell komplementer tanpa bahan naik harga',
    beforeDailyCmRp,
    beforeHorizonProfitRp,
    anchorQtyPerDay: params.anchorQtyPerDay,
    offpeakAnchorQtyPerDay: params.offpeakAnchorQtyPerDay,
    scenarios: upsellScenarios.map((s) => {
      const upsellQtyPerDay = Math.round(params.anchorQtyPerDay * s.rate);
      const projectedDaily =
        baseWithOffpeakRestrictionDaily +
        upsellQtyPerDay * params.bestUpsellCmRp;
      const projectedNetProfitRp = projectedDaily * horizonDays;
      const deltaVsBeforeRp = projectedNetProfitRp - beforeHorizonProfitRp;
      const deltaVsBeforePct =
        beforeHorizonProfitRp !== 0
          ? round2((deltaVsBeforeRp / beforeHorizonProfitRp) * 100)
          : 0;
      return {
        key: s.key,
        label: s.label,
        conversionRatePct: round2(s.rate * 100),
        horizonDays,
        projectedNetProfitRp,
        deltaVsBeforeRp,
        deltaVsBeforePct,
      };
    }),
  };
}

/**
 * Pure FEFO (First-Expired, First-Out) deduction planner.
 * Strictly ignores EXPIRED_BLOCKED, DEPLETED, and batches with expiresAt <= now.
 */
export function computeFefoDeductionPlan(
  batches: IngredientBatchSnapshot[],
  requiredQty: number,
  now: Date = new Date()
): FefoDeductionResult {
  const eligible = batches
    .filter(
      (b) =>
        b.status === 'AVAILABLE' &&
        b.remainingQty > 0 &&
        b.expiresAt.getTime() > now.getTime()
    )
    .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());

  let remainingToDeduct = requiredQty;
  const steps: FefoDeductionStep[] = [];

  for (const batch of eligible) {
    if (remainingToDeduct <= 0) break;
    const deduct = Math.min(batch.remainingQty, remainingToDeduct);
    const newRemainingQty = Math.max(
      0,
      Math.round((batch.remainingQty - deduct) * 1000) / 1000
    );
    steps.push({
      batchId: batch.id,
      batchCode: batch.batchCode,
      deductedQty: deduct,
      newRemainingQty,
      newStatus: newRemainingQty <= 0 ? 'DEPLETED' : 'AVAILABLE',
    });
    remainingToDeduct -= deduct;
  }

  return {
    steps,
    totalDeducted: Math.max(0, Math.round((requiredQty - remainingToDeduct) * 1000) / 1000),
    shortfall: Math.max(0, Math.round(remainingToDeduct * 1000) / 1000),
  };
}

const CHANNEL_SAFETY_ORDER: SalesChannel[] = [
  'DIRECT_WEB',
  'SHOPEEFOOD',
  'GOFOOD',
  'GRABFOOD',
];

/**
 * Evaluates whether a clearance/upsell promo price remains profitable or
 * creates a loss after each sales channel's commission deduction.
 */
export function evaluateChannelPromoSafety(params: {
  promoPriceRp: number;
  fullHppRp: number;
  incrementalNewCostRp: number;
}): ChannelPromoSafetyItem[] {
  return CHANNEL_SAFETY_ORDER.map((channel) => {
    const rate = SALES_CHANNEL_COMMISSIONS[channel] ?? 0;
    const netPriceRp = Math.round(params.promoPriceRp * (1 - rate));
    const netMarginFullHppRp = netPriceRp - params.fullHppRp;
    const netMarginIncrementalRp = netPriceRp - params.incrementalNewCostRp;
    const status: ChannelMarginStatus =
      netPriceRp > params.fullHppRp
        ? 'SAFE'
        : netPriceRp > params.incrementalNewCostRp
          ? 'CLEARANCE_ONLY'
          : 'LOSS_RISK';
    return {
      channel,
      commissionRatePct: round2(rate * 100),
      netPriceRp,
      netMarginFullHppRp,
      netMarginIncrementalRp,
      status,
    };
  });
}

/**
 * Adjusts theoretical recipe consumption for real-world kitchen yield loss
 * (spillage, trimming, pouring residue). Clamps loss rate safely to [0, 0.5].
 */
export function computeEffectiveUsageWithYield(
  theoreticalQty: number,
  yieldLossRate = 0
): number {
  if (theoreticalQty <= 0) return 0;
  const safeLossRate = Math.min(0.5, Math.max(0, yieldLossRate));
  return round2(theoreticalQty / (1 - safeLossRate));
}

/**
 * Compares system theoretical stock against physical count to surface
 * variance and inventory accuracy rate.
 */
export function computeInventoryVariance(params: {
  theoreticalStockQty: number;
  physicalStockQty: number;
}): InventoryVarianceResult {
  const varianceQty = round2(params.physicalStockQty - params.theoreticalStockQty);
  const variancePct =
    params.theoreticalStockQty > 0
      ? round2((Math.abs(varianceQty) / params.theoreticalStockQty) * 100)
      : params.physicalStockQty > 0
        ? 100
        : 0;
  const accuracyRatePct = round2(Math.max(0, 100 - variancePct));
  const status: InventoryVarianceStatus =
    variancePct <= 3 ? 'ACCURATE' : variancePct <= 8 ? 'WATCH' : 'LEAKAGE_ALERT';

  return {
    theoreticalStockQty: params.theoreticalStockQty,
    physicalStockQty: params.physicalStockQty,
    varianceQty,
    variancePct,
    accuracyRatePct,
    status,
  };
}

/**
 * Sub-day food safety gate accounting for preparation lead time and safety buffer
 * before a batch reaches expiry.
 */
export function computeFoodSafetyCutoff(params: {
  expiresAt: Date;
  prepTimeMinutes?: number;
  safetyMarginMinutes?: number;
  now?: Date;
}): FoodSafetyCutoffResult {
  const now = params.now ?? new Date();
  const prep = Math.max(0, params.prepTimeMinutes ?? 0);
  const buffer = Math.max(0, params.safetyMarginMinutes ?? 120);
  const cutoffMs = params.expiresAt.getTime() - (prep + buffer) * 60_000;
  const safeCutoffAt = new Date(cutoffMs);
  const remainingSafeMinutes = Math.round((cutoffMs - now.getTime()) / 60_000);

  if (params.expiresAt.getTime() <= now.getTime()) {
    return {
      allowed: false,
      safeCutoffAt,
      remainingSafeMinutes,
      reason: 'EXPIRED',
    };
  }
  if (cutoffMs <= now.getTime()) {
    return {
      allowed: false,
      safeCutoffAt,
      remainingSafeMinutes,
      reason: 'PAST_CUTOFF',
    };
  }
  return {
    allowed: true,
    safeCutoffAt,
    remainingSafeMinutes,
    reason: 'SAFE',
  };
}

/**
 * Closed-loop conversion rate calibrator blending prior assumption with
 * realized post-promo conversion percentages (bounded to [5%, 80%]).
 */
export function calibrateConversionRate(params: {
  priorRatePct: number;
  historicalActualRatesPct: number[];
  weight?: number;
}): ConversionCalibrationResult {
  const valid = params.historicalActualRatesPct.filter((v) => Number.isFinite(v) && v >= 0);
  if (valid.length === 0) {
    return {
      priorRatePct: params.priorRatePct,
      calibratedRatePct: params.priorRatePct,
      sampleCount: 0,
      avgActualRatePct: null,
      forecastErrorMapePct: null,
    };
  }

  const w = Math.min(1, Math.max(0, params.weight ?? 0.6));
  const avgActual = valid.reduce((sum, v) => sum + v, 0) / valid.length;
  const rawBlended = (1 - w) * params.priorRatePct + w * avgActual;
  const calibratedRatePct = round2(Math.min(80, Math.max(5, rawBlended)));
  const mape =
    valid.reduce((sum, actual) => sum + Math.abs(actual - params.priorRatePct) / Math.max(1, actual), 0) /
    valid.length;

  return {
    priorRatePct: params.priorRatePct,
    calibratedRatePct,
    sampleCount: valid.length,
    avgActualRatePct: round2(avgActual),
    forecastErrorMapePct: round2(mape * 100),
  };
}

export interface BatchOverstockInput {
  id?: string;
  batchCode: string;
  remainingQty: number;
  expiresAt: Date;
  status: string;
}

export interface BatchOverstockBreakdown {
  id?: string;
  batchCode: string;
  remainingQty: number;
  expiresAt: Date;
  dteDays: number;
  cumulativeQty: number;
  expectedUsedByExpiry: number;
  atRiskQty: number;
  isAtRisk: boolean;
}

export interface BatchOverstockFefoResult {
  usableStock: number;
  doiDays: number;
  earliestDteDays: number;
  urgentDteDays: number;
  totalSurplusQty: number;
  isOverstock: boolean;
  perBatch: BatchOverstockBreakdown[];
}

const MS_PER_DAY = 86_400_000;

/**
 * Evaluates overstock risk cumulatively per batch in FEFO order so a small
 * near-expiry batch never causes a false alarm against distant-expiry stock.
 */
export function computeBatchOverstockFefo(params: {
  batches: BatchOverstockInput[];
  avgDailyUsage: number;
  now?: Date;
}): BatchOverstockFefoResult {
  const refNow = params.now ?? new Date();
  const safeUsage =
    Number.isFinite(params.avgDailyUsage) && params.avgDailyUsage > 0
      ? params.avgDailyUsage
      : 0;

  const usable = params.batches
    .filter(
      (b) =>
        b.status === 'AVAILABLE' &&
        b.remainingQty > 0 &&
        b.expiresAt.getTime() > refNow.getTime()
    )
    .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());

  const usableStock = usable.reduce((acc, b) => acc + b.remainingQty, 0);
  const doiDays = safeUsage > 0 ? round2(usableStock / safeUsage) : 0;
  const earliestDteDays =
    usable.length > 0
      ? Math.max(
          0,
          Math.round((usable[0]!.expiresAt.getTime() - refNow.getTime()) / MS_PER_DAY)
        )
      : 0;

  let cumulativeQty = 0;
  let cumulativeAtRisk = 0;
  let urgentDteDays: number | null = null;
  const perBatch: BatchOverstockBreakdown[] = [];

  for (const b of usable) {
    cumulativeQty += b.remainingQty;
    const dteDays = Math.max(
      0,
      Math.round((b.expiresAt.getTime() - refNow.getTime()) / MS_PER_DAY)
    );
    const expectedUsedByExpiry = safeUsage * dteDays;
    const atRiskQty = Math.max(
      0,
      Math.round(cumulativeQty - expectedUsedByExpiry - cumulativeAtRisk)
    );
    const isAtRisk = atRiskQty > 0;
    if (isAtRisk) {
      cumulativeAtRisk += atRiskQty;
      if (urgentDteDays === null) {
        urgentDteDays = dteDays;
      }
    }
    perBatch.push({
      id: b.id,
      batchCode: b.batchCode,
      remainingQty: b.remainingQty,
      expiresAt: b.expiresAt,
      dteDays,
      cumulativeQty,
      expectedUsedByExpiry: Math.round(expectedUsedByExpiry),
      atRiskQty,
      isAtRisk,
    });
  }

  return {
    usableStock,
    doiDays,
    earliestDteDays,
    urgentDteDays: urgentDteDays ?? earliestDteDays,
    totalSurplusQty: cumulativeAtRisk,
    isOverstock: cumulativeAtRisk > 0,
    perBatch,
  };
}

export interface HitlValidationInput {
  mode: AgentMode;
  decision: 'APPROVE' | 'MODIFY_APPROVE';
  hasPromoAction: boolean;
  hasUpsellActions: boolean;
  modifiedMaxQuota?: number;
  targetBatches?: BatchOverstockInput[];
  avgDailyUsage?: number;
  upsellQtyPerServing?: number;
  now?: Date;
}

export type HitlValidationResult =
  | { ok: true; fefo?: BatchOverstockFefoResult; safeMaxQuota?: number }
  | {
      ok: false;
      code:
        | 'NO_ACTIONABLE_PLAN'
        | 'STALE_PLAN_STOCK_EXPIRED'
        | 'STALE_PLAN_NO_SURPLUS'
        | 'QUOTA_EXCEEDS_SAFE_SURPLUS';
      message: string;
    };

/**
 * Server-side fail-closed guard run before activating any staged promo or upsell.
 * Blocks empty plans, expired/depleted target stock, disappeared surplus, and quota edits above safe surplus.
 */
export function validateHitlApprovalExecution(
  params: HitlValidationInput
): HitlValidationResult {
  if (
    (params.mode === 'MODE_2_OVERSTOCK' && !params.hasUpsellActions) ||
    (!params.hasPromoAction && !params.hasUpsellActions)
  ) {
    return {
      ok: false,
      code: 'NO_ACTIONABLE_PLAN',
      message:
        'Rekomendasi ini tidak memiliki aksi promo atau upsell yang dapat diaktifkan.',
    };
  }

  if (params.mode === 'MODE_2_OVERSTOCK' && params.targetBatches) {
    const fefo = computeBatchOverstockFefo({
      batches: params.targetBatches,
      avgDailyUsage: params.avgDailyUsage ?? 0,
      now: params.now,
    });
    if (fefo.usableStock <= 0) {
      return {
        ok: false,
        code: 'STALE_PLAN_STOCK_EXPIRED',
        message:
          'Seluruh stok bahan target sudah habis atau kedaluwarsa sejak rencana disusun. Jalankan investigasi ulang.',
      };
    }
    if ((params.avgDailyUsage ?? 0) > 0 && !fefo.isOverstock) {
      return {
        ok: false,
        code: 'STALE_PLAN_NO_SURPLUS',
        message:
          'Stok bahan target sudah berubah dan tidak lagi berlebih. Susun ulang rencana sebelum mengaktifkan promo.',
      };
    }

    const safeMaxQuota =
      params.upsellQtyPerServing && params.upsellQtyPerServing > 0
        ? Math.floor(fefo.totalSurplusQty / params.upsellQtyPerServing)
        : undefined;

    if (
      params.decision === 'MODIFY_APPROVE' &&
      params.modifiedMaxQuota !== undefined &&
      safeMaxQuota !== undefined &&
      safeMaxQuota > 0 &&
      params.modifiedMaxQuota > safeMaxQuota
    ) {
      return {
        ok: false,
        code: 'QUOTA_EXCEEDS_SAFE_SURPLUS',
        message: `Kuota ${params.modifiedMaxQuota} porsi melebihi batas surplus aman saat ini (${safeMaxQuota} porsi). Turunkan kuota agar cadangan bahan menu prioritas tetap terlindungi.`,
      };
    }

    return { ok: true, fefo, safeMaxQuota };
  }

  return { ok: true };
}

/**
 * Recomputes a Mode 2 projection when the owner modifies maxQuota during HITL approval
 * so stored scenarios never drift out of sync with the activated rule quota.
 */
export function recalculateMode2ProjectionForQuota(
  projection: ProjectionResult,
  newMaxQuota: number,
  upsellQtyPerServing?: number
): ProjectionResult {
  if (projection.mode !== 'MODE_2_OVERSTOCK') return projection;

  const unitCostRpPerMl =
    projection.surplusMl > 0
      ? projection.wasteBeforeRp / projection.surplusMl
      : 0;
  const qtyPerServing =
    upsellQtyPerServing && upsellQtyPerServing > 0
      ? upsellQtyPerServing
      : unitCostRpPerMl > 0
        ? Math.max(
            1,
            Math.round(
              (projection.fullHppRp - projection.incrementalNewCostRp) /
                unitCostRpPerMl
            )
          )
        : 150;

  const dteDays = Math.max(
    1,
    parseInt(projection.horizonLabel.match(/\d+/)?.[0] ?? '1', 10) || 1
  );
  const conversionRates = projection.scenarios.map(
    (s) => s.conversionRatePct / 100
  );

  const recalculated = simulateMode2Overstock({
    anchorQtyPerDay: projection.anchorQtyPerDay,
    baselineCmTotalRp: projection.baselineCmTotalRp,
    surplusMl: projection.surplusMl,
    unitCostRpPerMl,
    upsellMlPerServing: qtyPerServing,
    upsellIncrementalNewCostRp: projection.incrementalNewCostRp,
    upsellPromoPriceRp: projection.promoPriceRp,
    dteDays,
    productionMode: projection.productionMode,
    maxQuotaOverride: newMaxQuota,
    conversionRates: conversionRates.length > 0 ? conversionRates : undefined,
  });

  return {
    ...recalculated,
    horizonLabel: projection.horizonLabel,
    stockProtection: projection.stockProtection,
    channelSafety: projection.channelSafety,
  };
}
