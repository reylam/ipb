import { round2, SALES_CHANNEL_COMMISSIONS } from './economics.js';
import type { SalesChannel } from './types.js';

export interface DailySeriesPoint {
  dayIndex: number;
  qty: number;
  isWeekend: boolean;
}

export interface DemandForecastResult {
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  currentUsableQty: number;
  historicalAvgDaily: number;
  holtLevel: number;
  holtTrendPerDay: number;
  weekendMultiplier: number;
  forecastNext7DaysTotal: number;
  forecastAvgDaily: number;
  forecastedDoiDays: number;
  trendDirection: 'NAIK' | 'TURUN' | 'STABIL';
  trendSlopePct: number;
  tunedAlpha: number;
  tunedBeta: number;
  isAutoTuned: boolean;
  validationMapePct: number | null;
  validationRmse: number | null;
  naiveBaselineMapePct: number | null;
  validationSampleDays: number;
  trainingDays: number;
}

const HOLT_ALPHA_GRID = [0.15, 0.25, 0.35, 0.5, 0.65] as const;
const HOLT_BETA_GRID = [0.05, 0.15, 0.25, 0.35] as const;

function computeWeekendMultiplier(series: DailySeriesPoint[]): number {
  const totalQty = series.reduce((s, p) => s + p.qty, 0);
  const avg = series.length > 0 ? totalQty / series.length : 0;
  const weekdayPts = series.filter((p) => !p.isWeekend);
  const weekendPts = series.filter((p) => p.isWeekend);
  const weekdayAvg =
    weekdayPts.length > 0
      ? weekdayPts.reduce((s, p) => s + p.qty, 0) / weekdayPts.length
      : avg;
  const weekendAvg =
    weekendPts.length > 0
      ? weekendPts.reduce((s, p) => s + p.qty, 0) / weekendPts.length
      : avg;
  const raw = weekdayAvg > 0 ? weekendAvg / weekdayAvg : 1;
  return Math.max(0.7, Math.min(1.6, raw));
}

function fitHoltAndEvaluate(
  train: DailySeriesPoint[],
  test: DailySeriesPoint[],
  alpha: number,
  beta: number,
  weekendMult: number
): { rmse: number; mapePct: number | null } {
  let level = train[0]!.qty / (train[0]!.isWeekend ? weekendMult : 1);
  let trend =
    train.length > 1
      ? train[1]!.qty / (train[1]!.isWeekend ? weekendMult : 1) - level
      : 0;

  for (let i = 1; i < train.length; i += 1) {
    const pt = train[i]!;
    const obs = pt.qty / (pt.isWeekend ? weekendMult : 1);
    const prevLevel = level;
    level = alpha * obs + (1 - alpha) * (prevLevel + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }

  let sqErrSum = 0;
  let apeSum = 0;
  let apeCount = 0;

  for (const pt of test) {
    const season = pt.isWeekend ? weekendMult : 1;
    const pred = Math.max(0, (level + trend) * season);
    const err = pt.qty - pred;
    sqErrSum += err * err;
    if (pt.qty > 0) {
      apeSum += Math.abs(err) / pt.qty;
      apeCount += 1;
    }
    const obs = pt.qty / season;
    const prevLevel = level;
    level = alpha * obs + (1 - alpha) * (prevLevel + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }

  const rmse = Math.sqrt(sqErrSum / Math.max(1, test.length));
  const mapePct = apeCount > 0 ? (apeSum / apeCount) * 100 : null;
  return { rmse, mapePct };
}

/**
 * Local ML Model #1: Auto-Tuned Holt Double Exponential Smoothing + Weekday/Weekend Seasonality.
 * Performs chronological 80/20 train/test grid search over (alpha, beta) to minimize out-of-sample
 * RMSE/MAPE and benchmarks against a naive weekday/weekend average baseline (<5ms, Rp0 LLM cost).
 */
export function forecastIngredientDemand(params: {
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  currentUsableQty: number;
  dailySeries: DailySeriesPoint[];
  alpha?: number;
  beta?: number;
}): DemandForecastResult {
  const series = params.dailySeries;

  if (series.length === 0) {
    return {
      ingredientCode: params.ingredientCode,
      ingredientName: params.ingredientName,
      unit: params.unit,
      currentUsableQty: round2(params.currentUsableQty),
      historicalAvgDaily: 0,
      holtLevel: 0,
      holtTrendPerDay: 0,
      weekendMultiplier: 1,
      forecastNext7DaysTotal: 0,
      forecastAvgDaily: 0,
      forecastedDoiDays: 99,
      trendDirection: 'STABIL',
      trendSlopePct: 0,
      tunedAlpha: params.alpha ?? 0.35,
      tunedBeta: params.beta ?? 0.15,
      isAutoTuned: false,
      validationMapePct: null,
      validationRmse: null,
      naiveBaselineMapePct: null,
      validationSampleDays: 0,
      trainingDays: 0,
    };
  }

  const totalQty = series.reduce((s, p) => s + p.qty, 0);
  const historicalAvgDaily = totalQty / series.length;
  const weekendMultiplier = computeWeekendMultiplier(series);

  let alpha = params.alpha ?? 0.35;
  let beta = params.beta ?? 0.15;
  let isAutoTuned = false;
  let validationMapePct: number | null = null;
  let validationRmse: number | null = null;
  let naiveBaselineMapePct: number | null = null;
  let validationSampleDays = 0;

  if (
    params.alpha === undefined &&
    params.beta === undefined &&
    series.length >= 10
  ) {
    const testSize = Math.min(14, Math.max(3, Math.floor(series.length * 0.2)));
    const splitIdx = series.length - testSize;
    const train = series.slice(0, splitIdx);
    const test = series.slice(splitIdx);
    const trainSeasonMult = computeWeekendMultiplier(train);

    let bestRmse = Infinity;
    let bestMape = Infinity;

    for (const candAlpha of HOLT_ALPHA_GRID) {
      for (const candBeta of HOLT_BETA_GRID) {
        const res = fitHoltAndEvaluate(train, test, candAlpha, candBeta, trainSeasonMult);
        const candMape = res.mapePct ?? Infinity;
        if (
          res.rmse < bestRmse - 1e-6 ||
          (Math.abs(res.rmse - bestRmse) <= 1e-6 && candMape < bestMape)
        ) {
          bestRmse = res.rmse;
          bestMape = candMape;
          alpha = candAlpha;
          beta = candBeta;
          validationRmse = round2(res.rmse);
          validationMapePct = res.mapePct !== null ? round2(res.mapePct) : null;
        }
      }
    }

    // Naive baseline: mean weekday / mean weekend from training split
    const trainWd = train.filter((p) => !p.isWeekend);
    const trainWe = train.filter((p) => p.isWeekend);
    const trainAvg = train.reduce((s, p) => s + p.qty, 0) / Math.max(1, train.length);
    const wdMean =
      trainWd.length > 0 ? trainWd.reduce((s, p) => s + p.qty, 0) / trainWd.length : trainAvg;
    const weMean =
      trainWe.length > 0 ? trainWe.reduce((s, p) => s + p.qty, 0) / trainWe.length : trainAvg;

    let naiveApeSum = 0;
    let naiveApeCount = 0;
    for (const pt of test) {
      if (pt.qty <= 0) continue;
      const pred = pt.isWeekend ? weMean : wdMean;
      naiveApeSum += Math.abs(pt.qty - pred) / pt.qty;
      naiveApeCount += 1;
    }
    naiveBaselineMapePct = naiveApeCount > 0 ? round2((naiveApeSum / naiveApeCount) * 100) : null;
    validationSampleDays = test.length;
    isAutoTuned = true;
  }

  // Final deseasonalized Holt fit on 100% of available series using selected (alpha, beta)
  let level = series[0]!.qty / (series[0]!.isWeekend ? weekendMultiplier : 1);
  let trend =
    series.length > 1
      ? series[1]!.qty / (series[1]!.isWeekend ? weekendMultiplier : 1) - level
      : 0;

  for (let i = 1; i < series.length; i += 1) {
    const pt = series[i]!;
    const obs = pt.qty / (pt.isWeekend ? weekendMultiplier : 1);
    const prevLevel = level;
    level = alpha * obs + (1 - alpha) * (prevLevel + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }

  // Clamp trend gently so sparse data never explodes negatively or exponentially
  const maxTrend = Math.max(historicalAvgDaily * 0.08, 1);
  trend = Math.max(-maxTrend, Math.min(maxTrend, trend));

  let forecastNext7DaysTotal = 0;
  for (let h = 1; h <= 7; h += 1) {
    const isWeekend = h === 6 || h === 7;
    const base = Math.max(0, level + h * trend);
    forecastNext7DaysTotal += base * (isWeekend ? weekendMultiplier : 1);
  }
  const forecastAvgDaily = forecastNext7DaysTotal / 7;
  const forecastedDoiDays =
    forecastAvgDaily > 0 ? params.currentUsableQty / forecastAvgDaily : 99;
  const trendSlopePct =
    historicalAvgDaily > 0 ? round2((trend / historicalAvgDaily) * 100) : 0;
  const trendDirection: DemandForecastResult['trendDirection'] =
    trendSlopePct >= 2 ? 'NAIK' : trendSlopePct <= -2 ? 'TURUN' : 'STABIL';

  return {
    ingredientCode: params.ingredientCode,
    ingredientName: params.ingredientName,
    unit: params.unit,
    currentUsableQty: round2(params.currentUsableQty),
    historicalAvgDaily: round2(historicalAvgDaily),
    holtLevel: round2(level),
    holtTrendPerDay: round2(trend),
    weekendMultiplier: round2(weekendMultiplier),
    forecastNext7DaysTotal: round2(forecastNext7DaysTotal),
    forecastAvgDaily: round2(forecastAvgDaily),
    forecastedDoiDays: round2(forecastedDoiDays),
    trendDirection,
    trendSlopePct,
    tunedAlpha: alpha,
    tunedBeta: beta,
    isAutoTuned,
    validationMapePct,
    validationRmse,
    naiveBaselineMapePct,
    validationSampleDays,
    trainingDays: series.length,
  };
}

export interface StatisticalAnomalyResult {
  metric: string;
  latestValue: number;
  mean: number;
  stdDev: number;
  zScore: number;
  madScore: number;
  severity: 'NORMAL' | 'WATCH' | 'ANOMALY';
  anomalyScore: number;
}

/**
 * Local ML Model #2: Hybrid Z-Score + Robust MAD Anomaly Detector.
 */
export function detectMetricAnomaly(
  metric: string,
  values: number[]
): StatisticalAnomalyResult {
  if (values.length < 3) {
    const latest = values[values.length - 1] ?? 0;
    return {
      metric,
      latestValue: round2(latest),
      mean: round2(latest),
      stdDev: 0,
      zScore: 0,
      madScore: 0,
      severity: 'NORMAL',
      anomalyScore: 0,
    };
  }

  const latest = values[values.length - 1]!;
  const baseline = values.slice(0, -1);
  const mean = baseline.reduce((s, v) => s + v, 0) / baseline.length;
  const variance =
    baseline.reduce((s, v) => s + (v - mean) * (v - mean), 0) / baseline.length;
  const stdDev = Math.sqrt(variance);
  const zScore = stdDev > 1e-6 ? (latest - mean) / stdDev : 0;

  const sorted = [...baseline].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const absDevs = sorted.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = absDevs[Math.floor(absDevs.length / 2)]!;
  const madScore = mad > 1e-6 ? (0.6745 * (latest - median)) / mad : zScore;

  const magnitude = Math.max(Math.abs(zScore), Math.abs(madScore));
  const anomalyScore = Math.min(100, Math.round(magnitude * 28));
  const severity: StatisticalAnomalyResult['severity'] =
    magnitude >= 2.2 ? 'ANOMALY' : magnitude >= 1.4 ? 'WATCH' : 'NORMAL';

  return {
    metric,
    latestValue: round2(latest),
    mean: round2(mean),
    stdDev: round2(stdDev),
    zScore: round2(zScore),
    madScore: round2(madScore),
    severity,
    anomalyScore,
  };
}

export interface BasketAssociationRule {
  anchorCode: string;
  anchorName: string;
  consequentCode: string;
  consequentName: string;
  supportPct: number;
  confidencePct: number;
  lift: number;
  coOrders: number;
  opportunityTag: 'ORGANIC_STRONG' | 'UPSELL_OPPORTUNITY' | 'NEUTRAL';
}

/**
 * Local ML Model #3: Market Basket Association Mining (Support / Confidence / Lift).
 */
export function mineBasketAssociations(params: {
  orders: { items: { menuCode: string }[] }[];
  menuNames: Record<string, string>;
  minCoOrders?: number;
  limit?: number;
}): BasketAssociationRule[] {
  const totalOrders = params.orders.length;
  if (totalOrders === 0) return [];

  const minCo = params.minCoOrders ?? 2;
  const countByMenu = new Map<string, number>();
  const pairCount = new Map<string, number>();

  for (const order of params.orders) {
    const unique = Array.from(new Set(order.items.map((i) => i.menuCode))).sort();
    for (const code of unique) {
      countByMenu.set(code, (countByMenu.get(code) ?? 0) + 1);
    }
    for (let i = 0; i < unique.length; i += 1) {
      for (let j = i + 1; j < unique.length; j += 1) {
        const key = `${unique[i]}|${unique[j]}`;
        pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
      }
    }
  }

  const rules: BasketAssociationRule[] = [];
  for (const [key, coOrders] of pairCount.entries()) {
    if (coOrders < minCo) continue;
    const [a, b] = key.split('|') as [string, string];
    const countA = countByMenu.get(a) ?? 1;
    const countB = countByMenu.get(b) ?? 1;
    const support = coOrders / totalOrders;
    const probA = countA / totalOrders;
    const probB = countB / totalOrders;
    const lift = probA * probB > 0 ? support / (probA * probB) : 1;

    // Direction A -> B where A has higher volume (anchor)
    const [anchorCode, consequentCode, anchorCount] =
      countA >= countB ? [a, b, countA] : [b, a, countB];
    const confidence = coOrders / anchorCount;
    const confidencePct = round2(confidence * 100);
    const opportunityTag: BasketAssociationRule['opportunityTag'] =
      confidencePct > 25
        ? 'ORGANIC_STRONG'
        : lift >= 1.05
          ? 'UPSELL_OPPORTUNITY'
          : 'NEUTRAL';

    rules.push({
      anchorCode,
      anchorName: params.menuNames[anchorCode] ?? anchorCode,
      consequentCode,
      consequentName: params.menuNames[consequentCode] ?? consequentCode,
      supportPct: round2(support * 100),
      confidencePct,
      lift: round2(lift),
      coOrders,
      opportunityTag,
    });
  }

  return rules
    .sort((x, y) => y.lift - x.lift || y.coOrders - x.coOrders)
    .slice(0, params.limit ?? 10);
}

export interface WhatIfSimulationInput {
  menuName: string;
  basePriceRp: number;
  baseHppRp: number;
  avgDailyQty: number;
  isTrafficDriver: boolean;
  costShockPct: number;
  priceChangePct: number;
  channel: SalesChannel;
  voucherRp?: number;
}

export interface WhatIfPoint {
  priceRp: number;
  priceDeltaPct: number;
  projectedDailyQty: number;
  unitCmRp: number;
  unitCmPct: number;
  projectedDailyProfitRp: number;
}

export interface WhatIfSimulationResult {
  menuName: string;
  channel: SalesChannel;
  commissionRatePct: number;
  elasticityUsed: number;
  baseline: {
    netPriceRp: number;
    hppRp: number;
    unitCmRp: number;
    unitCmPct: number;
    dailyQty: number;
    dailyProfitRp: number;
  };
  simulated: {
    grossPriceRp: number;
    netPriceRp: number;
    hppRp: number;
    unitCmRp: number;
    unitCmPct: number;
    dailyQty: number;
    dailyProfitRp: number;
    deltaDailyProfitRp: number;
    breakevenPriceRp: number;
  };
  optimalPoint: WhatIfPoint;
  sensitivityCurve: WhatIfPoint[];
}

/**
 * Local ML Model #4: Log-Linear Price Elasticity & Multi-Channel Margin Optimizer.
 */
export function simulateWhatIfMargin(input: WhatIfSimulationInput): WhatIfSimulationResult {
  const commissionRate = SALES_CHANNEL_COMMISSIONS[input.channel] ?? 0;
  const voucher = Math.max(0, input.voucherRp ?? 0);
  // Traffic Drivers have more elastic demand when prices rise sharply; specialty items less elastic
  const elasticity = input.isTrafficDriver ? -1.25 : -0.75;

  const evalPoint = (priceDeltaPct: number, costShockPct: number): WhatIfPoint & { netPriceRp: number; hppRp: number } => {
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
  const breakevenPriceRp = Math.ceil((sim.hppRp + voucher) / Math.max(0.1, 1 - commissionRate) / 500) * 500;

  const steps = [-15, -10, -5, 0, 5, 10, 15, 20, 25];
  const curve: WhatIfPoint[] = steps.map((pct) => {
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
