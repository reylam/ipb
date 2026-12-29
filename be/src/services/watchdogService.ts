import {
  classifyMenusKasavanaSmith,
  computeMenuEconomics,
  round2,
  type AnomalyItem,
} from '../shared/index.js';
import type {
  OrderAnalyticsSummary,
  StoreRepository,
} from '../repositories/types.js';

/**
 * Proactive Anomaly Watchdog: scans live inventory batches and menu CM margins
 * whenever the owner opens Dashboard Overview, without waiting for manual prompts.
 */
export async function detectStoreAnomalies(
  repo: StoreRepository,
  prefetched?: {
    ingredients: Awaited<ReturnType<StoreRepository['getIngredients']>>;
    batches: Awaited<ReturnType<StoreRepository['getBatches']>>;
    menus: Awaited<ReturnType<StoreRepository['getMenus']>>;
    orders?: Awaited<ReturnType<StoreRepository['getOrders']>>;
    orderSummary?: OrderAnalyticsSummary;
    activePromos: Awaited<ReturnType<StoreRepository['getPromoRules']>>;
  }
): Promise<AnomalyItem[]> {
  const anomalies: AnomalyItem[] = [];
  const now = new Date();
  const [ingredients, batches, menus, activePromos] = prefetched
    ? [
        prefetched.ingredients,
        prefetched.batches,
        prefetched.menus,
        prefetched.activePromos,
      ]
    : await Promise.all([
        repo.getIngredients(),
        repo.getBatches(),
        repo.getMenus(),
        repo.getPromoRules(['ACTIVE']),
      ]);

  const unitCosts = Object.fromEntries(
    ingredients.map((i) => [i.code, i.currentUnitCostRp])
  );
  const qtyByMenu = new Map<string, number>();
  const ordersByMenu = new Map<string, number>();
  const newCustByMenu = new Map<string, number>();
  const coPurchaseByMenu = new Map<string, number>();
  let totalOrders = 0;
  let totalNewCust = 0;
  let daySpan = 60;

  if (prefetched?.orderSummary) {
    totalOrders = prefetched.orderSummary.totalOrders;
    totalNewCust = prefetched.orderSummary.totalNewCustOrders;
    daySpan = prefetched.orderSummary.daySpan;
    for (const [code, stat] of Object.entries(prefetched.orderSummary.byMenu)) {
      qtyByMenu.set(code, stat.qtySold);
      ordersByMenu.set(code, stat.ordersWithMenu);
      newCustByMenu.set(code, stat.newCustOrdersWithMenu);
      coPurchaseByMenu.set(code, stat.coPurchaseOrdersWithMenu);
    }
  } else {
    const orders = prefetched?.orders ?? (await repo.getOrders());
    totalOrders = orders.length;
    totalNewCust = orders.filter((o) => o.isNewCustomer).length;
    for (const o of orders) {
      const distinct = new Set(o.items.map((it) => it.menuCode));
      for (const it of o.items) {
        qtyByMenu.set(it.menuCode, (qtyByMenu.get(it.menuCode) ?? 0) + it.qty);
      }
      for (const c of distinct) {
        ordersByMenu.set(c, (ordersByMenu.get(c) ?? 0) + 1);
        if (o.isNewCustomer) newCustByMenu.set(c, (newCustByMenu.get(c) ?? 0) + 1);
        if (distinct.size > 1) {
          coPurchaseByMenu.set(c, (coPurchaseByMenu.get(c) ?? 0) + 1);
        }
      }
    }
    daySpan =
      orders.length > 0
        ? Math.max(
            1,
            Math.min(
              60,
              Math.round(
                (Math.max(...orders.map((o) => o.orderedAt.getTime())) -
                  Math.min(...orders.map((o) => o.orderedAt.getTime()))) /
                  (24 * 60 * 60 * 1000)
              ) || 1
            )
          )
        : 60;
  }

  for (const ing of ingredients.filter((i) => i.isCritical)) {
    const ingBatches = batches.filter((b) => b.ingredientCode === ing.code);
    const usable = ingBatches.filter(
      (b) => b.status === 'AVAILABLE' && b.remainingQty > 0 && b.expiresAt.getTime() > now.getTime()
    );
    const usableQty = usable.reduce((acc, b) => acc + b.remainingQty, 0);
    const earliest = usable.sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())[0];
    const dteDays = earliest
      ? Math.max(0, Math.round((earliest.expiresAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)))
      : 0;

    let dailyUsage = 0;
    for (const m of menus) {
      const rec = m.recipes.find((r) => r.ingredientCode === ing.code);
      if (rec) {
        dailyUsage += ((qtyByMenu.get(m.code) ?? 0) / daySpan) * rec.qtyPerServing;
      }
    }
    const doiDays = dailyUsage > 0 ? round2(usableQty / dailyUsage) : 0;
    if (dteDays > 0 && doiDays > dteDays) {
      const surplusQty = Math.max(0, Math.round(usableQty - dailyUsage * dteDays));
      const surplusVal = ing.unit === 'ml' ? round2(surplusQty / 1000) : surplusQty;
      const unitLabel = ing.unit === 'ml' ? 'L' : ing.unit;
      const usableLabel = ing.unit === 'ml' ? `${round2(usableQty / 1000)} L` : `${Math.round(usableQty)} ${ing.unit}`;
      const dailyLabel = ing.unit === 'ml' ? `${round2(dailyUsage / 1000)} L` : `${Math.round(dailyUsage)} ${ing.unit}`;
      const surplusRp = Math.round(surplusQty * ing.currentUnitCostRp);
      anomalies.push({
        code: 'OVERSTOCK_DOI_GT_DTE',
        severity: 'CRITICAL',
        title: `Surplus ${ing.name} ${surplusVal} ${unitLabel}, kedaluwarsa dalam ${dteDays} hari`,
        summary: `Stok layak pakai ${usableLabel} melebihi pemakaian normal ${dailyLabel}/hari. Nilai berisiko terbuang: Rp${surplusRp.toLocaleString('id-ID')}.`,
        suggestedMode: 'MODE_2_OVERSTOCK',
        suggestedTriggerText: `${ing.name} has ${surplusVal} ${unitLabel} overstock expiring in ${dteDays} days`,
        presetMode: 'mode_2_overstock',
        metrics: {
          ingredientCode: ing.code,
          doiDays,
          dteDays,
          surplusL: surplusVal,
          surplusRp,
        },
      });
    }
  }

  // 2. Check Traffic Driver margin leaks (CM% < 15%)
  const classified = classifyMenusKasavanaSmith(
    menus.map((m) => {
      const voucher = activePromos.find(
        (p) => p.targetMenuCode === m.code && p.ruleType === 'VOUCHER_FLAT'
      );
      const econ = computeMenuEconomics({
        basePriceRp: m.basePriceRp,
        activeVoucherRp: voucher?.discountAmountRp ?? 0,
        channel: 'DIRECT_WEB',
        recipes: m.recipes.map((r) => ({
          ingredientCode: r.ingredientCode,
          qtyPerServing: r.qtyPerServing,
        })),
        ingredientUnitCosts: unitCosts,
        otherCostRp: m.otherCostRp,
        packagingCostRp: m.packagingCostRp,
        packagingIncludedInHpp: m.packagingIncludedInHpp,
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
        activeVoucherRp: voucher?.discountAmountRp ?? 0,
      };
    })
  );

  for (const item of classified.items) {
    if (item.isTrafficDriver && item.cmPct < 15) {
      anomalies.push({
        code: 'COST_SPIKE_TRAFFIC_DRIVER',
        severity: 'CRITICAL',
        title: `Margin ${item.name} tergerus, tinggal ${item.cmPct}%`,
        summary: `Menu penarik pelanggan (ada di ${round2(item.newCustBasketShare * 100)}% keranjang pelanggan baru) hanya menyisakan Rp${item.cmRp.toLocaleString('id-ID')}/porsi setelah kenaikan harga bahan dan voucher aktif.`,
        suggestedMode: 'MODE_1_COST_SPIKE',
        suggestedTriggerText: `Fresh milk cost rose to Rp${(unitCosts['ING-01'] ?? 24) * 1000}/L`,
        presetMode: 'mode_1_cost_spike',
        metrics: {
          cmRp: item.cmRp,
          cmPct: item.cmPct,
          hppRp: item.hppRp,
          voucherRp: item.activeVoucherRp,
        },
      });
    }
  }

  return anomalies;
}
