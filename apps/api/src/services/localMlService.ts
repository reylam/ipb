import {
  classifyMenusKasavanaSmith,
  computeMenuEconomics,
  detectMetricAnomaly,
  forecastIngredientDemand,
  mineBasketAssociations,
  simulateWhatIfMargin,
  type BasketAssociationRule,
  type DailySeriesPoint,
  type DemandForecastResult,
  type SalesChannel,
  type StatisticalAnomalyResult,
  type WhatIfSimulationResult,
} from '@app/shared';
import type { StoreRepository } from '../repositories/types.js';

export interface LocalMlTelemetrySummary {
  computeMs: number;
  engineLabel: string;
  forecasts: DemandForecastResult[];
  basketRules: BasketAssociationRule[];
  anomalies: StatisticalAnomalyResult[];
}

export async function runLocalMlTelemetry(
  repo: StoreRepository
): Promise<LocalMlTelemetrySummary> {
  const start = Date.now();
  const [ingredients, batches, menus, orders] = await Promise.all([
    repo.getIngredients(),
    repo.getBatches(),
    repo.getMenus(),
    repo.getOrders(),
  ]);

  const now = Date.now();
  const menuByCode = new Map(menus.map((m) => [m.code, m]));
  const menuNames = Object.fromEntries(menus.map((m) => [m.code, m.name]));

  // Build 30-day daily buckets for Holt-Winters & Z-Score/MAD anomaly detection
  const dayCount = 30;
  const dayStartMs = now - dayCount * 86_400_000;
  const revenueByDay = new Array<number>(dayCount).fill(0);
  const ordersByDay = new Array<number>(dayCount).fill(0);
  const usageByIngDay = new Map<string, number[]>();
  for (const ing of ingredients) {
    usageByIngDay.set(ing.code, new Array<number>(dayCount).fill(0));
  }

  for (const order of orders) {
    const idx = Math.floor((order.orderedAt.getTime() - dayStartMs) / 86_400_000);
    if (idx < 0 || idx >= dayCount) continue;
    revenueByDay[idx]! += order.totalNetRp;
    ordersByDay[idx]! += 1;
    for (const it of order.items) {
      const m = menuByCode.get(it.menuCode);
      if (!m) continue;
      for (const r of m.recipes) {
        const arr = usageByIngDay.get(r.ingredientCode);
        if (arr) arr[idx]! += it.qty * r.qtyPerServing;
      }
    }
  }

  const forecasts: DemandForecastResult[] = ingredients.map((ing) => {
    const usable = batches
      .filter(
        (b) =>
          b.ingredientCode === ing.code &&
          b.status === 'AVAILABLE' &&
          b.remainingQty > 0 &&
          b.expiresAt.getTime() > now
      )
      .reduce((s, b) => s + b.remainingQty, 0);

    const arr = usageByIngDay.get(ing.code) ?? [];
    const series: DailySeriesPoint[] = arr.map((qty, idx) => {
      const date = new Date(dayStartMs + idx * 86_400_000);
      const dow = date.getUTCDay();
      return { dayIndex: idx, qty, isWeekend: dow === 0 || dow === 6 };
    });

    return forecastIngredientDemand({
      ingredientCode: ing.code,
      ingredientName: ing.name,
      unit: ing.unit,
      currentUsableQty: usable,
      dailySeries: series,
    });
  });

  // Sort most urgent forecasted DOI first
  forecasts.sort((a, b) => a.forecastedDoiDays - b.forecastedDoiDays);

  const basketRules = mineBasketAssociations({
    orders,
    menuNames,
    minCoOrders: 2,
    limit: 8,
  });

  const activeRevDays = revenueByDay.filter((v) => v > 0);
  const activeOrderDays = ordersByDay.filter((v) => v > 0);
  const anomalies: StatisticalAnomalyResult[] = [
    detectMetricAnomaly('Omzet Harian (Rp)', activeRevDays),
    detectMetricAnomaly('Volume Struk Harian', activeOrderDays),
  ];

  return {
    computeMs: Math.max(1, Date.now() - start),
    engineLabel: 'NALARIS Local Quantitative ML (Holt-Winters + Z-Score/MAD + Apriori Lift)',
    forecasts: forecasts.slice(0, 10),
    basketRules,
    anomalies,
  };
}

export async function runWhatIfForMenu(
  repo: StoreRepository,
  params: {
    menuCode: string;
    costShockPct: number;
    priceChangePct: number;
    channel: SalesChannel;
    voucherRp?: number;
  }
): Promise<WhatIfSimulationResult | null> {
  const [ingredients, menus, orders, activePromos] = await Promise.all([
    repo.getIngredients(),
    repo.getMenus(),
    repo.getOrders(),
    repo.getPromoRules(['ACTIVE']),
  ]);

  const targetMenu = menus.find((m) => m.code === params.menuCode);
  if (!targetMenu) return null;

  const costByCode = Object.fromEntries(ingredients.map((i) => [i.code, i.currentUnitCostRp]));
  const totalOrders = orders.length;
  const totalNewCust = orders.filter((o) => o.isNewCustomer).length;
  const qtyByMenu = new Map<string, number>();
  const ordersByMenu = new Map<string, number>();
  const newCustByMenu = new Map<string, number>();
  const coPurchaseByMenu = new Map<string, number>();

  for (const o of orders) {
    const distinct = new Set(o.items.map((i) => i.menuCode));
    for (const it of o.items) {
      qtyByMenu.set(it.menuCode, (qtyByMenu.get(it.menuCode) ?? 0) + it.qty);
    }
    for (const code of distinct) {
      ordersByMenu.set(code, (ordersByMenu.get(code) ?? 0) + 1);
      if (o.isNewCustomer) newCustByMenu.set(code, (newCustByMenu.get(code) ?? 0) + 1);
      if (distinct.size > 1) coPurchaseByMenu.set(code, (coPurchaseByMenu.get(code) ?? 0) + 1);
    }
  }

  const rawItems = menus.map((m) => {
    const promo = activePromos.find((p) => p.targetMenuCode === m.code);
    const econ = computeMenuEconomics({
      basePriceRp: m.basePriceRp,
      otherCostRp: m.otherCostRp,
      packagingCostRp: m.packagingCostRp,
      packagingIncludedInHpp: m.packagingIncludedInHpp,
      recipes: m.recipes.map((r) => ({
        ingredientCode: r.ingredientCode,
        qtyPerServing: r.qtyPerServing,
      })),
      ingredientUnitCosts: costByCode,
      activeVoucherRp: promo?.discountAmountRp ?? 0,
      channel: 'DIRECT_WEB',
    });
    return {
      code: m.code,
      name: m.name,
      category: m.category,
      qtySold: qtyByMenu.get(m.code) ?? 0,
      ordersWithMenu: ordersByMenu.get(m.code) ?? 0,
      newCustOrdersWithMenu: newCustByMenu.get(m.code) ?? 0,
      coPurchaseOrdersWithMenu: coPurchaseByMenu.get(m.code) ?? 0,
      totalOrders,
      totalNewCustOrders: totalNewCust,
      netPriceRp: econ.netPriceRp,
      hppRp: econ.hppRp,
      cmRp: econ.cmRp,
      cmPct: econ.cmPct,
      activeVoucherRp: promo?.discountAmountRp ?? 0,
    };
  });

  const classified = classifyMenusKasavanaSmith(rawItems);
  const role = classified.items.find((i) => i.code === targetMenu.code);
  const baseHpp = role?.hppRp ?? targetMenu.otherCostRp + targetMenu.packagingCostRp;
  const avgDailyQty = Math.max(1, Math.round(((qtyByMenu.get(targetMenu.code) ?? 60) / 60) * 10) / 10);

  return simulateWhatIfMargin({
    menuName: targetMenu.name,
    basePriceRp: targetMenu.basePriceRp,
    baseHppRp: baseHpp,
    avgDailyQty,
    isTrafficDriver: role?.isTrafficDriver ?? false,
    costShockPct: params.costShockPct,
    priceChangePct: params.priceChangePct,
    channel: params.channel,
    voucherRp: params.voucherRp,
  });
}
