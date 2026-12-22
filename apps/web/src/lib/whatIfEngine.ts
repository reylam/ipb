import type { WhatIfSimulationResponse } from '@/services/api';

export type SalesChannelKey = 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';

/**
 * Mirrors SALES_CHANNEL_COMMISSIONS from packages/shared/src/economics.ts exactly.
 */
export const SALES_CHANNEL_COMMISSIONS: Record<SalesChannelKey, number> = {
  DIRECT_WEB: 0,
  GOFOOD: 0.2,
  GRABFOOD: 0.2,
  SHOPEEFOOD: 0.15,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface WhatIfClientInput {
  menuName: string;
  basePriceRp: number;
  baseHppRp: number;
  avgDailyQty: number;
  isTrafficDriver: boolean;
  costShockPct: number;
  priceChangePct: number;
  channel: SalesChannelKey;
  voucherRp?: number;
}

/**
 * Instant (<1ms) client-side mirror of simulateWhatIfMargin from @app/shared.
 * Uses the exact same rounding, elasticity, commission, and curve steps so
 * slider/voucher/channel changes render immediately without network latency.
 */
export function simulateWhatIfMarginLocal(
  input: WhatIfClientInput
): WhatIfSimulationResponse {
  const commissionRate = SALES_CHANNEL_COMMISSIONS[input.channel] ?? 0;
  const voucher = Math.max(0, input.voucherRp ?? 0);
  const elasticity = input.isTrafficDriver ? -1.25 : -0.75;

  const evalPoint = (priceDeltaPct: number, costShockPct: number) => {
    const grossPrice = Math.max(
      1000,
      Math.round((input.basePriceRp * (1 + priceDeltaPct / 100)) / 500) * 500
    );
    const netPrice = Math.max(0, Math.round(grossPrice * (1 - commissionRate) - voucher));
    const hpp = Math.max(1, Math.round(input.baseHppRp * (1 + costShockPct / 100)));
    const priceRatio = input.basePriceRp > 0 ? grossPrice / input.basePriceRp : 1;
    const qty = Math.max(
      0,
      round2(input.avgDailyQty * Math.pow(Math.max(0.4, priceRatio), elasticity))
    );
    const unitCm = netPrice - hpp;
    const unitCmPct = netPrice > 0 ? round2((unitCm / netPrice) * 100) : 0;
    const dailyProfit = Math.round(unitCm * qty);
    return {
      priceRp: grossPrice,
      netPriceRp: netPrice,
      hppRp: hpp,
      priceDeltaPct,
      projectedDailyQty: qty,
      unitCmRp: unitCm,
      unitCmPct,
      projectedDailyProfitRp: dailyProfit,
    };
  };

  const base = evalPoint(0, 0);
  const sim = evalPoint(input.priceChangePct, input.costShockPct);
  const breakevenPriceRp =
    Math.ceil((sim.hppRp + voucher) / Math.max(0.1, 1 - commissionRate) / 500) * 500;

  const steps = [-15, -10, -5, 0, 5, 10, 15, 20, 25];
  const curve = steps.map((pct) => {
    const pt = evalPoint(pct, input.costShockPct);
    return {
      priceRp: pt.priceRp,
      priceDeltaPct: pt.priceDeltaPct,
      projectedDailyQty: pt.projectedDailyQty,
      unitCmRp: pt.unitCmRp,
      unitCmPct: pt.unitCmPct,
      projectedDailyProfitRp: pt.projectedDailyProfitRp,
    };
  });

  const optimalPoint = [...curve].sort(
    (a, b) => b.projectedDailyProfitRp - a.projectedDailyProfitRp
  )[0]!;

  return {
    menuName: input.menuName,
    channel: input.channel,
    commissionRatePct: round2(commissionRate * 100),
    elasticityUsed: elasticity,
    baseline: {
      netPriceRp: base.netPriceRp,
      hppRp: base.hppRp,
      unitCmRp: base.unitCmRp,
      unitCmPct: base.unitCmPct,
      dailyQty: base.projectedDailyQty,
      dailyProfitRp: base.projectedDailyProfitRp,
    },
    simulated: {
      grossPriceRp: sim.priceRp,
      netPriceRp: sim.netPriceRp,
      hppRp: sim.hppRp,
      unitCmRp: sim.unitCmRp,
      unitCmPct: sim.unitCmPct,
      dailyQty: sim.projectedDailyQty,
      dailyProfitRp: sim.projectedDailyProfitRp,
      deltaDailyProfitRp: sim.projectedDailyProfitRp - base.projectedDailyProfitRp,
      breakevenPriceRp,
    },
    optimalPoint,
    sensitivityCurve: curve,
  };
}
