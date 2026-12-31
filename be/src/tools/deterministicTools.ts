import { humanizeCodes } from '../lib/displayText.js';
import {
  classifyMenusKasavanaSmith,
  computeBatchOverstockFefo,
  computeMenuEconomics,
  computeSafeMode2MaxQuota,
  estimateTokens,
  evaluateChannelPromoSafety,
  evaluatePricingFloor,
  MAX_BASELINE_ATTACH_RATE_PCT,
  OFFPEAK_END_HOUR,
  OFFPEAK_START_HOUR,
  round2,
  simulateMode1CostSpike,
  simulateMode2Overstock,
  type ApprovedUpsellCandidate,
  type MenuRoleClassified,
  type Mode1ProjectionResult,
  type Mode2ProjectionResult,
  type ProjectionResult,
  type RejectedCandidate,
  type SalesChannel,
} from '../shared/index.js';
import { runCriticAuditAndRevise } from '../agent/criticAgent.js';
import { computeOutcomeCalibrationForMode2 } from '../services/evaluationService.js';
import type {
  PurchaseOrderDraft,
  StagedProposedPayload,
  StoreRepository,
} from '../repositories/types.js';

function fmtRp(amount: number): string {
  const abs = Math.abs(Math.round(amount)).toLocaleString('id-ID');
  return amount < 0 ? `-Rp${abs}` : `Rp${abs}`;
}

function fmtSignedRp(amount: number): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded).toLocaleString('id-ID');
  if (rounded > 0) return `+Rp${abs}`;
  if (rounded < 0) return `-Rp${abs}`;
  return 'Rp0';
}

function fmtStockQty(qty: number, unit: string): string {
  const u = unit.toLowerCase();
  if (u === 'ml' && Math.abs(qty) >= 1000) return `${round2(qty / 1000)} L`;
  if (u === 'g' && Math.abs(qty) >= 1000) return `${round2(qty / 1000)} kg`;
  return `${round2(qty)} ${unit}`;
}

export interface ToolExecutionResult {
  toolName: string;
  traceTitle: string;
  traceFacts: string[];
  traceRationale: string;
  compactOutput: Record<string, unknown>;
  outputTokens: number;
  durationMs: number;
}

export interface AgentContextCache {
  lastRoleAnalysis?: {
    popThresholdPct: number;
    weightedAvgCmRp: number;
    items: MenuRoleClassified[];
  };
  lastRadar?: {
    ingredientCode: string;
    ingredientName: string;
    unitCostRpPerMl: number;
    usableStockMl: number;
    avgDailyUsageMl: number;
    doiDays: number;
    dteDays: number;
    isOverstock: boolean;
    surplusMl: number;
    surplusValueRp: number;
    blockedExpiredBatches: number;
    priorityMenus: { code: string; usageLDay: number; cmPerLRp: number; trafficDriver: boolean }[];
  };
  lastHourly?: {
    anchorMenuCode: string;
    avgDailyAnchorQty: number;
    offpeakAnchorQtyDay: number;
    windows: { label: string; hours: string; sharePct: number; anchorQtyDay: number }[];
  };
  lastUpsell?: {
    approved: ApprovedUpsellCandidate[];
    rejected: RejectedCandidate[];
    pricingFloorMode: string;
  };
  lastProjection?: ProjectionResult;
  lastPurchaseOrderDraft?: PurchaseOrderDraft;
  lastApprovalId?: string;
}

function getWibHour(date: Date): number {
  const utcHour = date.getUTCHours();
  return (utcHour + 7) % 24;
}

export async function runAnalyzeMenuRoles(
  repo: StoreRepository,
  args: {
    target_menu_codes?: string[];
    price_overrides?: { ingredient_code: string; new_unit_cost_rp: number }[];
    channel?: SalesChannel;
    lookback_days?: number;
  },
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  const start = Date.now();
  const [ingredients, menus, orders, activePromos] = await Promise.all([
    repo.getIngredients(),
    repo.getMenus(),
    repo.getOrders(),
    repo.getPromoRules(['ACTIVE']),
  ]);

  const unitCosts = Object.fromEntries(
    ingredients.map((i) => [i.code, i.currentUnitCostRp])
  );
  for (const ov of args.price_overrides ?? []) {
    // Accept either Rp/L (>= 1000 for ml ingredients) or direct Rp/unit
    const ing = ingredients.find((i) => i.code === ov.ingredient_code);
    if (ing && ing.unit === 'ml' && ov.new_unit_cost_rp >= 1000) {
      unitCosts[ov.ingredient_code] = Math.round(ov.new_unit_cost_rp / 1000);
    } else {
      unitCosts[ov.ingredient_code] = ov.new_unit_cost_rp;
    }
  }

  const totalOrders = orders.length;
  const totalNewCustOrders = orders.filter((o) => o.isNewCustomer).length;

  const qtyByMenu = new Map<string, number>();
  const ordersByMenu = new Map<string, number>();
  const newCustByMenu = new Map<string, number>();
  const coPurchaseByMenu = new Map<string, number>();

  for (const o of orders) {
    const distinctCodes = new Set(o.items.map((it) => it.menuCode));
    const hasCoPurchase = distinctCodes.size > 1;
    for (const it of o.items) {
      qtyByMenu.set(it.menuCode, (qtyByMenu.get(it.menuCode) ?? 0) + it.qty);
    }
    for (const code of distinctCodes) {
      ordersByMenu.set(code, (ordersByMenu.get(code) ?? 0) + 1);
      if (o.isNewCustomer) {
        newCustByMenu.set(code, (newCustByMenu.get(code) ?? 0) + 1);
      }
      if (hasCoPurchase) {
        coPurchaseByMenu.set(code, (coPurchaseByMenu.get(code) ?? 0) + 1);
      }
    }
  }

  const channel = args.channel ?? 'DIRECT_WEB';
  const statInputs = menus
    .filter((m) => m.isActive)
    .map((m) => {
      const voucherRule = activePromos.find(
        (p) => p.targetMenuCode === m.code && p.ruleType === 'VOUCHER_FLAT'
      );
      const activeVoucherRp = voucherRule?.discountAmountRp ?? 0;
      const econ = computeMenuEconomics({
        basePriceRp: m.basePriceRp,
        activeVoucherRp,
        channel,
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
        totalNewCustOrders,
        netPriceRp: econ.netPriceRp,
        hppRp: econ.hppRp,
        cmRp: econ.cmRp,
        cmPct: econ.cmPct,
        activeVoucherRp,
      };
    });

  const classified = classifyMenusKasavanaSmith(statInputs);
  cache.lastRoleAnalysis = classified;

  const targetCodes = args.target_menu_codes?.length
    ? new Set(args.target_menu_codes)
    : null;
  const focused = classified.items
    .filter((it) => (targetCodes ? targetCodes.has(it.code) : it.isTrafficDriver || it.cmPct < 20))
    .slice(0, 3)
    .map((it) => ({
      code: it.code,
      name: it.name,
      cat: it.category,
      quadrant: it.quadrant,
      is_traffic_driver: it.isTrafficDriver,
      mix_pct: it.mixPct,
      new_cust_share_pct: round2(it.newCustBasketShare * 100),
      net_price_rp: it.netPriceRp,
      hpp_rp: it.hppRp,
      cm_rp: it.cmRp,
      cm_pct: it.cmPct,
      active_voucher_rp: it.activeVoucherRp,
    }));

  const primary = focused[0];
  const compactOutput = {
    pop_threshold_pct: classified.popThresholdPct,
    weighted_avg_cm_rp: classified.weightedAvgCmRp,
    items: focused,
  };

  const traceFacts = primary
    ? [
        `${primary.name} (${primary.quadrant}): mix ${primary.mix_pct}% vs ambang ${classified.popThresholdPct}%`,
        `Hadir di ${primary.new_cust_share_pct}% keranjang pelanggan baru → Traffic Driver: ${primary.is_traffic_driver ? 'YA' : 'TIDAK'}`,
        `Harga bersih Rp${primary.net_price_rp.toLocaleString('id-ID')}, HPP Rp${primary.hpp_rp.toLocaleString('id-ID')}, CM Rp${primary.cm_rp.toLocaleString('id-ID')} (${primary.cm_pct}%)`,
      ]
    : [`Ambang Kasavana-Smith 70%: ${classified.popThresholdPct}%`, `Rata-rata tertimbang CM: Rp${classified.weightedAvgCmRp.toLocaleString('id-ID')}`];

  return {
    toolName: 'analyze_menu_roles',
    traceTitle: 'Memeriksa Peran Menu & Status Traffic Driver',
    traceFacts,
    traceRationale: primary?.is_traffic_driver
      ? 'Karena berstatus Traffic Driver, kenaikan harga reguler berisiko menurunkan kunjungan pelanggan baru. Strategi dialihkan ke pembatasan diskon jam sepi dan upsell komplementer.'
      : 'Menu tidak berstatus Traffic Driver, sehingga penyesuaian harga atau penghentian voucher aman dipertimbangkan tanpa tool upsell.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: Date.now() - start,
  };
}

export async function runScanInventoryRadar(
  repo: StoreRepository,
  args: { ingredient_code?: string; only_overstock?: boolean },
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  const start = Date.now();
  const now = new Date();
  const [ingredients, batches, menus, orders] = await Promise.all([
    repo.getIngredients(),
    repo.getBatches(),
    repo.getMenus(),
    repo.getOrders(),
  ]);

  if (ingredients.length === 0) {
    const empty = { error: 'BELUM_ADA_BAHAN', message: 'Tambahkan bahan baku terlebih dahulu di Katalog & Stok.' };
    return {
      toolName: 'scan_inventory_radar',
      traceTitle: 'Memindai Radar Stok DOI vs DTE & Keamanan Pangan',
      traceFacts: ['Belum ada bahan baku terdaftar pada toko ini.'],
      traceRationale: 'Tambahkan minimal 1 bahan baku dan stok batch agar radar dapat menganalisis risiko kedaluwarsa.',
      compactOutput: empty,
      outputTokens: estimateTokens(empty),
      durationMs: Date.now() - start,
    };
  }

  const usageDays = 60;
  const qtyByMenu = new Map<string, number>();
  for (const o of orders) {
    for (const it of o.items) {
      qtyByMenu.set(it.menuCode, (qtyByMenu.get(it.menuCode) ?? 0) + it.qty);
    }
  }

  const computeIngStats = (candidate: (typeof ingredients)[number]) => {
    const ingBatches = batches.filter((b) => b.ingredientCode === candidate.code);
    const blocked = ingBatches.filter(
      (b) => b.status === 'EXPIRED_BLOCKED' || b.expiresAt.getTime() <= now.getTime()
    );
    let totalDailyUsage = 0;
    for (const m of menus) {
      const rec = m.recipes.find((r) => r.ingredientCode === candidate.code);
      if (rec) totalDailyUsage += ((qtyByMenu.get(m.code) ?? 0) / usageDays) * rec.qtyPerServing;
    }
    const avgDailyUsageRounded = Math.round(totalDailyUsage);
    const fefo = computeBatchOverstockFefo({
      batches: ingBatches,
      avgDailyUsage: avgDailyUsageRounded,
      now,
    });
    const usableStock = fefo.usableStock;
    const doiDays = fefo.doiDays;
    const isOverstock = fefo.isOverstock;
    const surplusQty = fefo.totalSurplusQty;
    const dteDays = fefo.isOverstock ? fefo.urgentDteDays : fefo.earliestDteDays;
    const surplusValueRp = Math.round(surplusQty * candidate.currentUnitCostRp);
    return { ing: candidate, usableStock, blocked, dteDays, avgDailyUsageRounded, doiDays, isOverstock, surplusQty, surplusValueRp };
  };

  let pickedStats = args.ingredient_code
    ? computeIngStats(ingredients.find((i) => i.code === args.ingredient_code) ?? ingredients[0]!)
    : ingredients
        .map(computeIngStats)
        .sort((a, b) => {
          if (a.isOverstock !== b.isOverstock) return a.isOverstock ? -1 : 1;
          return b.surplusValueRp - a.surplusValueRp;
        })[0]!;

  const { ing, usableStock, blocked: blockedExpiredBatches, dteDays, avgDailyUsageRounded, doiDays, isOverstock, surplusQty, surplusValueRp } = pickedStats;

  const unitCosts = Object.fromEntries(
    ingredients.map((i) => [i.code, i.currentUnitCostRp])
  );
  const priorityMenus: { code: string; usageLDay: number; cmPerLRp: number; trafficDriver: boolean }[] = [];

  for (const m of menus) {
    const rec = m.recipes.find((r) => r.ingredientCode === ing.code);
    if (!rec) continue;
    const dailyQty = (qtyByMenu.get(m.code) ?? 0) / usageDays;
    const dailyIng = dailyQty * rec.qtyPerServing;

    if (m.category === 'MAIN_DRINK' && m.code !== 'M07') {
      const econ = computeMenuEconomics({
        basePriceRp: m.basePriceRp,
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
      const cmPerL =
        ing.unit === 'ml'
          ? Math.round((econ.cmRp / rec.qtyPerServing) * 1000)
          : Math.round(econ.cmRp / rec.qtyPerServing);
      priorityMenus.push({
        code: m.code,
        usageLDay: round2(dailyIng / (ing.unit === 'ml' ? 1000 : 1)),
        cmPerLRp: cmPerL,
        trafficDriver: m.code === 'M01',
      });
    }
  }

  priorityMenus.sort((a, b) => b.cmPerLRp - a.cmPerLRp);

  cache.lastRadar = {
    ingredientCode: ing.code,
    ingredientName: ing.name,
    unitCostRpPerMl: ing.currentUnitCostRp,
    usableStockMl: usableStock,
    avgDailyUsageMl: avgDailyUsageRounded,
    doiDays,
    dteDays,
    isOverstock,
    surplusMl: surplusQty,
    surplusValueRp,
    blockedExpiredBatches: blockedExpiredBatches.length,
    priorityMenus,
  };

  const compactOutput = {
    ingredient: ing.code,
    name: ing.name,
    unit_cost_rp: ing.currentUnitCostRp,
    usable_stock: usableStock,
    avg_daily_usage: avgDailyUsageRounded,
    doi_days: doiDays,
    dte_days: dteDays,
    is_overstock: isOverstock,
    surplus_qty: surplusQty,
    surplus_value_rp: surplusValueRp,
    blocked_expired_batches: blockedExpiredBatches.length,
    priority_menus: priorityMenus.slice(0, 2).map((p) => ({
      code: p.code,
      usage_l_day: p.usageLDay,
      cm_per_l_rp: p.cmPerLRp,
      traffic_driver: p.trafficDriver,
    })),
  };

  return {
    toolName: 'scan_inventory_radar',
    traceTitle: 'Memindai Radar Stok DOI vs DTE & Keamanan Pangan',
    traceFacts: [
      `${ing.name}: stok layak pakai ${fmtStockQty(usableStock, ing.unit)}, pemakaian ${fmtStockQty(avgDailyUsageRounded, ing.unit)}/hari (DOI ${doiDays} vs DTE ${dteDays} hari)`,
      isOverstock
        ? `Surplus aman untuk promo: ${fmtStockQty(surplusQty, ing.unit)} (dikunci untuk menu prioritas: ${fmtStockQty(Math.max(0, usableStock - surplusQty), ing.unit)})`
        : 'Stok dalam batas aman; seluruh stok dikunci untuk kebutuhan reguler menu prioritas',
      `${blockedExpiredBatches.length} batch yang sudah kedaluwarsa otomatis dikunci agar tidak dipakai atau dijual`,
    ],
    traceRationale: isOverstock
      ? 'DOI melebihi DTE sehingga diperlukan strategi clearance cepat berbasis efisiensi CM per liter bahan dan perlindungan kategori.'
      : 'Stok dalam batas aman; tidak perlu promo clearance darurat.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: Date.now() - start,
  };
}

export async function runAnalyzeHourlyTraffic(
  repo: StoreRepository,
  args: { anchor_menu_code: string; lookback_days?: number },
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  const start = Date.now();
  const orders = await repo.getOrders();
  const days = args.lookback_days ?? 60;

  let morning = 0;
  let lunch = 0;
  let offpeak = 0;
  let evening = 0;
  let anchorMorning = 0;
  let anchorLunch = 0;
  let anchorOffpeak = 0;
  let anchorEvening = 0;

  for (const o of orders) {
    const h = getWibHour(o.orderedAt);
    const anchorQty = o.items
      .filter((it) => it.menuCode === args.anchor_menu_code)
      .reduce((acc, it) => acc + it.qty, 0);

    if (h >= 8 && h < 11) {
      morning += 1;
      anchorMorning += anchorQty;
    } else if (h >= 11 && h < 14) {
      lunch += 1;
      anchorLunch += anchorQty;
    } else if (h >= OFFPEAK_START_HOUR && h < OFFPEAK_END_HOUR) {
      offpeak += 1;
      anchorOffpeak += anchorQty;
    } else {
      evening += 1;
      anchorEvening += anchorQty;
    }
  }

  const totalOrders = Math.max(1, orders.length);
  const windows = [
    { label: 'PEAK_MORNING', hours: '08-11', sharePct: round2((morning / totalOrders) * 100), anchorQtyDay: Math.round(anchorMorning / days) },
    { label: 'PEAK_LUNCH', hours: '11-14', sharePct: round2((lunch / totalOrders) * 100), anchorQtyDay: Math.round(anchorLunch / days) },
    { label: 'OFF_PEAK', hours: '14-17', sharePct: round2((offpeak / totalOrders) * 100), anchorQtyDay: Math.round(anchorOffpeak / days) },
    { label: 'PEAK_EVENING', hours: '17-21', sharePct: round2((evening / totalOrders) * 100), anchorQtyDay: Math.round(anchorEvening / days) },
  ];

  const avgDailyAnchorQty = Math.round(
    (anchorMorning + anchorLunch + anchorOffpeak + anchorEvening) / days
  );
  const offpeakAnchorQtyDay = Math.round(anchorOffpeak / days);

  cache.lastHourly = {
    anchorMenuCode: args.anchor_menu_code,
    avgDailyAnchorQty,
    offpeakAnchorQtyDay,
    windows,
  };

  const compactOutput = {
    anchor: args.anchor_menu_code,
    avg_daily_anchor_qty: avgDailyAnchorQty,
    windows: windows.map((w) => ({
      label: w.label,
      hours: w.hours,
      share_pct: w.sharePct,
      anchor_qty_day: w.anchorQtyDay,
    })),
    recommended_offpeak_window: '14:00-17:00',
  };

  return {
    toolName: 'analyze_hourly_traffic',
    traceTitle: 'Menganalisis Pola Jam Ramai vs Jam Sepi (60 Hari)',
    traceFacts: [
      `Rata-rata volume ${args.anchor_menu_code}: ${avgDailyAnchorQty} porsi/hari`,
      `Jam sepi 14.00-17.00 WIB menyumbang ${windows[2]!.sharePct}% transaksi (${offpeakAnchorQtyDay} porsi ${args.anchor_menu_code}/hari)`,
    ],
    traceRationale:
      'Diskon anchor diprioritaskan pada jam sepi 14.00-17.00 WIB agar tidak memakan margin jam ramai, kecuali stok akan kedaluwarsa sebelum habis.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: Date.now() - start,
  };
}

export async function runFindUpsellCandidates(
  repo: StoreRepository,
  args: {
    mode: 'MODE_1_COST_SPIKE' | 'MODE_2_OVERSTOCK';
    anchor_menu_code: string;
    spiked_ingredient_code?: string;
    overstock_ingredient_code?: string;
    surplus_qty?: number;
    dte_days?: number;
    excluded_menu_codes?: string[];
  },
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  const start = Date.now();
  const [ingredients, menus, orders] = await Promise.all([
    repo.getIngredients(),
    repo.getMenus(),
    repo.getOrders(),
  ]);

  const anchor = menus.find((m) => m.code === args.anchor_menu_code);
  if (!anchor) {
    throw new Error(`Anchor menu ${args.anchor_menu_code} tidak ditemukan.`);
  }

  const unitCosts = Object.fromEntries(
    ingredients.map((i) => [i.code, i.currentUnitCostRp])
  );
  const excluded = new Set(args.excluded_menu_codes ?? []);

  // Compute historical attach rate relative to orders containing anchor
  const anchorOrderIds = new Set<string>();
  const attachedCount = new Map<string, number>();
  for (const o of orders) {
    const codes = new Set(o.items.map((it) => it.menuCode));
    if (codes.has(anchor.code)) {
      anchorOrderIds.add(o.id);
      for (const c of codes) {
        if (c !== anchor.code) {
          attachedCount.set(c, (attachedCount.get(c) ?? 0) + 1);
        }
      }
    }
  }
  const anchorOrderTotal = Math.max(1, anchorOrderIds.size);

  const approved: ApprovedUpsellCandidate[] = [];
  const rejected: RejectedCandidate[] = [];
  const mode2ScoreByCode = new Map<
    string,
    {
      optimisticDeltaRp: number;
      moderateDeltaRp: number;
      surplusQuota: number;
      cappedByDemand: boolean;
    }
  >();
  const dteDays = args.dte_days ?? 1;
  const surplusQty = args.surplus_qty ?? 6000;
  const offpeakAnchorPerDay = cache.lastHourly?.offpeakAnchorQtyDay ?? 12;
  let totalAnchorQty = 0;
  for (const o of orders) {
    for (const it of o.items) {
      if (it.menuCode === anchor.code) {
        totalAnchorQty += it.qty;
      }
    }
  }
  const anchorQtyPerDay =
    totalAnchorQty > 0
      ? Math.round(totalAnchorQty / 60)
      : (cache.lastHourly?.avgDailyAnchorQty ?? 0);

  for (const cand of menus) {
    if (cand.code === anchor.code || !cand.isActive) continue;

    const usesSpiked =
      args.spiked_ingredient_code &&
      cand.recipes.some((r) => r.ingredientCode === args.spiked_ingredient_code);
    const overstockRec = args.overstock_ingredient_code
      ? cand.recipes.find((r) => r.ingredientCode === args.overstock_ingredient_code)
      : undefined;

    if (args.mode === 'MODE_2_OVERSTOCK' && !overstockRec) {
      // Only consider menus consuming the overstock ingredient in Mode 2
      continue;
    }

    if (excluded.has(cand.code)) {
      rejected.push({
        code: cand.code,
        name: cand.name,
        category: cand.category,
        reason: 'EXCLUDED_BY_OWNER',
        explanation: 'Dikecualikan berdasarkan catatan / penolakan pemilik.',
      });
      continue;
    }

    if (cand.category === anchor.category) {
      rejected.push({
        code: cand.code,
        name: cand.name,
        category: cand.category,
        reason: 'SAME_CATEGORY_MAIN_DRINK',
        explanation: 'Sesama kategori minuman utama, berisiko mengkanibalisasi anchor.',
      });
      continue;
    }

    if (args.mode === 'MODE_1_COST_SPIKE' && usesSpiked) {
      rejected.push({
        code: cand.code,
        name: cand.name,
        category: cand.category,
        reason: 'USES_SPIKED_INGREDIENT',
        explanation: `Mengandung bahan ${args.spiked_ingredient_code} yang sedang naik harga.`,
      });
      continue;
    }

    const attachRatePct = round2(
      ((attachedCount.get(cand.code) ?? 0) / anchorOrderTotal) * 100
    );
    if (attachRatePct > MAX_BASELINE_ATTACH_RATE_PCT) {
      rejected.push({
        code: cand.code,
        name: cand.name,
        category: cand.category,
        reason: 'HIGH_BASELINE_ATTACH_RATE',
        explanation: `Sudah dibeli bersama anchor di ${attachRatePct}% transaksi (> 25%).`,
      });
      continue;
    }

    const econ = computeMenuEconomics({
      basePriceRp: cand.basePriceRp,
      channel: 'DIRECT_WEB',
      recipes: cand.recipes.map((r) => ({
        ingredientCode: r.ingredientCode,
        qtyPerServing: r.qtyPerServing,
      })),
      ingredientUnitCosts: unitCosts,
      otherCostRp: cand.otherCostRp,
      packagingCostRp: cand.packagingCostRp,
      packagingIncludedInHpp: cand.packagingIncludedInHpp,
    });

    if (args.mode === 'MODE_2_OVERSTOCK' && overstockRec) {
      const incrementalNewCostRp = cand.otherCostRp;
      const promoPriceRp =
        cand.code === 'M03'
          ? 5000
          : Math.max(incrementalNewCostRp + 2000, Math.round(cand.basePriceRp * 0.5));
      const floor = evaluatePricingFloor({
        dteDays,
        fullHppRp: econ.hppRp,
        incrementalNewCostRp,
        promoPriceRp,
      });
      if (!floor.allowed) {
        rejected.push({
          code: cand.code,
          name: cand.name,
          category: cand.category,
          reason: floor.reason ?? 'BELOW_EMERGENCY_FLOOR',
          explanation: `Harga promo Rp${promoPriceRp.toLocaleString('id-ID')} di bawah pricing floor Rp${floor.floorRp.toLocaleString('id-ID')}.`,
        });
        continue;
      }

      const quotaInfo = computeSafeMode2MaxQuota({
        surplusQty,
        qtyPerServing: overstockRec.qtyPerServing,
        anchorQtyPerDay,
        productionMode: cand.productionMode,
      });
      const maxQuota = Math.max(1, quotaInfo.maxQuota);
      const windowExpanded = offpeakAnchorPerDay * dteDays < maxQuota;

      const sim = simulateMode2Overstock({
        anchorQtyPerDay: Math.max(1, anchorQtyPerDay),
        baselineCmTotalRp: 0,
        surplusMl: surplusQty,
        unitCostRpPerMl: args.overstock_ingredient_code
          ? (unitCosts[args.overstock_ingredient_code] ?? 0)
          : 0,
        upsellMlPerServing: overstockRec.qtyPerServing,
        upsellIncrementalNewCostRp: incrementalNewCostRp,
        upsellPromoPriceRp: promoPriceRp,
        dteDays,
        productionMode: cand.productionMode,
        maxQuotaOverride: maxQuota,
      });
      const optimisticDeltaRp =
        sim.scenarios[sim.scenarios.length - 1]?.deltaVsBeforeRp ?? 0;
      const moderateDeltaRp = sim.scenarios[1]?.deltaVsBeforeRp ?? 0;
      mode2ScoreByCode.set(cand.code, {
        optimisticDeltaRp,
        moderateDeltaRp,
        surplusQuota: quotaInfo.surplusQuota,
        cappedByDemand: quotaInfo.cappedByDemand,
      });

      approved.push({
        code: cand.code,
        name: cand.name,
        category: cand.category,
        attachRatePct,
        fullHppRp: econ.hppRp,
        incrementalNewCostRp,
        promoPriceRp,
        pricingFloorMode:
          floor.mode === 'EXPIRED_BLOCKED' ? 'EMERGENCY_DTE_LE_2' : floor.mode,
        maxQuota,
        recommendedWindow: windowExpanded ? 'ALL_DAY_08_21' : 'OFF_PEAK_14_17',
        activeStartHour: windowExpanded ? 8 : OFFPEAK_START_HOUR,
        activeEndHour: windowExpanded ? 21 : OFFPEAK_END_HOUR,
        windowExpanded,
        productionMode: cand.productionMode,
      });
    } else {
      // Mode 1 complementary upsell without spiked ingredient
      const floor = evaluatePricingFloor({
        dteDays: 5,
        fullHppRp: econ.hppRp,
        incrementalNewCostRp: cand.otherCostRp,
        promoPriceRp: cand.basePriceRp,
      });
      if (!floor.allowed) continue;

      approved.push({
        code: cand.code,
        name: cand.name,
        category: cand.category,
        attachRatePct,
        fullHppRp: econ.hppRp,
        incrementalNewCostRp: cand.otherCostRp,
        promoPriceRp: cand.basePriceRp,
        pricingFloorMode: 'NORMAL_DTE_GT_2',
        maxQuota: 30,
        recommendedWindow: 'OFF_PEAK_14_17',
        activeStartHour: OFFPEAK_START_HOUR,
        activeEndHour: OFFPEAK_END_HOUR,
        windowExpanded: false,
        productionMode: cand.productionMode,
      });
    }
  }

  // Mode 2: rank by highest projected net profit delta, then moderate delta, then stable code tie-breaker.
  // Mode 1: keep M04 -> M05 preference for preset coffee store, then net contribution margin per serving.
  const pref = (c: string) => (c === 'M03' ? 0 : c === 'M04' ? 1 : c === 'M05' ? 2 : 9);
  approved.sort((a, b) => {
    if (args.mode === 'MODE_2_OVERSTOCK') {
      const sa = mode2ScoreByCode.get(a.code);
      const sb = mode2ScoreByCode.get(b.code);
      const optDiff = (sb?.optimisticDeltaRp ?? 0) - (sa?.optimisticDeltaRp ?? 0);
      if (optDiff !== 0) return optDiff;
      const modDiff = (sb?.moderateDeltaRp ?? 0) - (sa?.moderateDeltaRp ?? 0);
      if (modDiff !== 0) return modDiff;
      return pref(a.code) - pref(b.code);
    }
    const prefDiff = pref(a.code) - pref(b.code);
    if (prefDiff !== 0) return prefDiff;
    const cmA = a.promoPriceRp - a.fullHppRp;
    const cmB = b.promoPriceRp - b.fullHppRp;
    return cmB - cmA;
  });
  const topApproved = approved.slice(0, 2);
  const topMode2Meta =
    args.mode === 'MODE_2_OVERSTOCK' && topApproved[0]
      ? mode2ScoreByCode.get(topApproved[0].code)
      : undefined;

  const pricingFloorMode =
    args.mode === 'MODE_2_OVERSTOCK' && dteDays <= 2
      ? 'EMERGENCY_DTE_LE_2'
      : 'NORMAL_DTE_GT_2';

  cache.lastUpsell = {
    approved: topApproved,
    rejected,
    pricingFloorMode,
  };

  const compactOutput = {
    mode: args.mode,
    pricing_floor_mode: pricingFloorMode,
    approved_candidates: topApproved.map((a) => ({
      code: a.code,
      name: a.name,
      cat: a.category,
      attach_pct: a.attachRatePct,
      full_hpp_rp: a.fullHppRp,
      new_cost_rp: a.incrementalNewCostRp,
      promo_price_rp: a.promoPriceRp,
      max_quota: a.maxQuota,
      recommended_window: a.recommendedWindow,
      window_expanded: a.windowExpanded,
    })),
    rejected_candidates: rejected.slice(0, 4).map((r) => ({
      code: r.code,
      name: r.name,
      reason: r.reason,
    })),
  };

  const formatRejectReason = (reason: string): string => {
    switch (reason) {
      case 'SAME_CATEGORY_MAIN_DRINK':
        return 'satu kategori minuman utama (berisiko saling memakan penjualan)';
      case 'USES_SPIKED_INGREDIENT':
        return 'menggunakan bahan baku yang sedang naik harga';
      case 'HIGH_BASELINE_ATTACH_RATE':
        return 'sudah sering dibeli bersamaan tanpa promo';
      case 'BELOW_NORMAL_FLOOR':
        return 'harga promo berada di bawah HPP penuh';
      case 'BELOW_EMERGENCY_FLOOR':
        return 'harga promo berada di bawah biaya bahan tambahan';
      case 'EXCLUDED_BY_OWNER':
        return 'dikecualikan oleh pemilik';
      default:
        return reason.replace(/[_-]+/g, ' ').toLowerCase();
    }
  };

  return {
    toolName: 'find_upsell_candidates',
    traceTitle: 'Menyaring Kandidat Upsell & Pencegahan Kanibalisasi',
    traceFacts: [
      `Lolos: ${topApproved.map((a) => `${a.name} (+Rp${a.promoPriceRp.toLocaleString('id-ID')})`).join(', ') || 'Tidak ada'}`,
      `Ditolak: ${rejected.map((r) => `${r.name} (${formatRejectReason(r.reason)})`).join(', ') || 'Tidak ada'}`,
      ...(args.mode === 'MODE_2_OVERSTOCK' &&
      topApproved[0] &&
      topMode2Meta?.cappedByDemand
        ? [
            `Kuota ${topApproved[0].name} (PRE_BATCHED) dibatasi dari ${topMode2Meta.surplusQuota} menjadi ${topApproved[0].maxQuota} porsi agar selaras dengan penjualan harian (${anchorQtyPerDay} porsi/hari) dan mencegah penalti sisa produksi.`,
          ]
        : []),
      topApproved[0]?.windowExpanded
        ? `Jam promo diperluas sepanjang hari (08.00-21.00 WIB) karena trafik jam sepi belum cukup menghabiskan kuota ${topApproved[0].maxQuota} porsi`
        : 'Jendela jam promo difokuskan pada jam sepi (14.00-17.00 WIB)',
    ],
    traceRationale:
      'Semua kandidat wajib lolos 3 penyaringan utama (produk pendamping berbeda kategori, belum sering dibeli bareng, dan harga aman di atas biaya modal) serta penyesuaian kuota harian.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: Date.now() - start,
  };
}

export async function runSimulateProfitScenarios(
  repo: StoreRepository,
  args: {
    mode: 'MODE_1_COST_SPIKE' | 'MODE_2_OVERSTOCK';
    anchor_menu_code: string;
    upsell_menu_codes?: string[];
    promo_price_rp?: number;
    max_quota?: number;
    surplus_qty?: number;
    dte_days?: number;
    horizon_days?: number;
  },
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  const start = Date.now();
  const [ingredients, menus, orders] = await Promise.all([
    repo.getIngredients(),
    repo.getMenus(),
    repo.getOrders(),
  ]);
  const unitCosts = Object.fromEntries(
    ingredients.map((i) => [i.code, i.currentUnitCostRp])
  );

  if (args.mode === 'MODE_2_OVERSTOCK') {
    const targetIngCode = cache.lastRadar?.ingredientCode ?? 'ING-01';
    const milk =
      ingredients.find((i) => i.code === targetIngCode) ?? ingredients[0]!;
    const surplusMl = args.surplus_qty ?? cache.lastRadar?.surplusMl ?? 6000;
    const dteDays = args.dte_days ?? cache.lastRadar?.dteDays ?? 1;
    const upsellCode =
      args.upsell_menu_codes?.[0] ?? cache.lastUpsell?.approved[0]?.code ?? menus[0]?.code ?? 'M03';
    const upsellMenu = menus.find((m) => m.code === upsellCode) ?? menus[0]!;
    const milkRec =
      upsellMenu.recipes.find((r) => r.ingredientCode === milk.code) ??
      upsellMenu.recipes[0] ?? { qtyPerServing: 150 };
    const promoPriceRp =
      args.promo_price_rp ?? cache.lastUpsell?.approved[0]?.promoPriceRp ?? 5000;

    // Baseline daily CM of all active menus using the target overstock ingredient
    const qtyByMenu = new Map<string, number>();
    for (const o of orders) {
      for (const it of o.items) {
        qtyByMenu.set(it.menuCode, (qtyByMenu.get(it.menuCode) ?? 0) + it.qty);
      }
    }
    const milkMenus = menus.filter(
      (m) =>
        m.code !== upsellCode &&
        m.recipes.some((r) => r.ingredientCode === milk.code)
    );
    const baselineCmTotalRp = milkMenus.reduce((acc, m) => {
      const econ = computeMenuEconomics({
        basePriceRp: m.basePriceRp,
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
      const dailyQty = Math.round((qtyByMenu.get(m.code) ?? 0) / 60);
      return acc + econ.cmRp * dailyQty;
    }, 0);

    const anchorQtyPerDay = Math.round((qtyByMenu.get(args.anchor_menu_code) ?? 4800) / 60);
    const [approvedApprovals, historicalUpsells] = await Promise.all([
      repo.getApprovedApprovals(10),
      repo.getUpsellRules(['ACTIVE', 'PAUSED', 'EXHAUSTED']),
    ]);
    const outcomeCal = computeOutcomeCalibrationForMode2(approvedApprovals, {
      menus,
      ingredients,
      orders,
      upsellRules: historicalUpsells,
    });
    const matchedUpsell = cache.lastUpsell?.approved.find(
      (a) => a.code === upsellCode
    );
    const safeQuota = computeSafeMode2MaxQuota({
      surplusQty: surplusMl,
      qtyPerServing: milkRec.qtyPerServing,
      anchorQtyPerDay,
      productionMode: upsellMenu.productionMode,
    });
    const effectiveMaxQuota =
      args.max_quota ??
      matchedUpsell?.maxQuota ??
      (safeQuota.cappedByDemand ? safeQuota.maxQuota : undefined);

    const proj: Mode2ProjectionResult = simulateMode2Overstock({
      anchorQtyPerDay,
      baselineCmTotalRp,
      surplusMl,
      unitCostRpPerMl: milk.currentUnitCostRp,
      upsellMlPerServing: milkRec.qtyPerServing,
      upsellIncrementalNewCostRp: upsellMenu.otherCostRp,
      upsellPromoPriceRp: promoPriceRp,
      dteDays,
      productionMode: upsellMenu.productionMode,
      maxQuotaOverride: effectiveMaxQuota,
      conversionRates: outcomeCal.conversionRates,
    });
    proj.calibration = outcomeCal.calibration;

    const totalUsableQty = Math.round(cache.lastRadar?.usableStockMl ?? surplusMl);
    const safeClearanceSurplusQty = Math.max(0, Math.round(surplusMl));
    const reservedForPriorityMenusQty = Math.max(
      0,
      Math.round(totalUsableQty - safeClearanceSurplusQty)
    );
    const protectedMenuNames = [...milkMenus]
      .sort((a, b) => (qtyByMenu.get(b.code) ?? 0) - (qtyByMenu.get(a.code) ?? 0))
      .slice(0, 4)
      .map((m) => m.name);

    proj.stockProtection = {
      ingredientCode: milk.code,
      ingredientName: milk.name,
      unit: milk.unit,
      totalUsableQty,
      reservedForPriorityMenusQty,
      safeClearanceSurplusQty,
      protectedMenuNames,
    };

    proj.channelSafety = evaluateChannelPromoSafety({
      promoPriceRp: proj.promoPriceRp,
      fullHppRp: proj.fullHppRp,
      incrementalNewCostRp: proj.incrementalNewCostRp,
    });

    cache.lastProjection = proj;

    const compactOutput = {
      mode: proj.mode,
      horizon: proj.horizonLabel,
      is_assumption: true,
      before_net_rp: proj.beforeNetProfitRp,
      waste_before_rp: proj.wasteBeforeRp,
      max_quota: proj.maxQuota,
      scenarios: proj.scenarios.map((s) => ({
        key: s.key,
        conv_pct: s.conversionRatePct,
        qty: s.soldPortions,
        net_rp: s.totalNetProfitRp,
        delta_rp: s.deltaVsBeforeRp,
        waste_saved_pct: s.wasteReductionPct,
      })),
    };

    return {
      toolName: 'simulate_profit_scenarios',
      traceTitle: 'Menghitung Proyeksi Laba 3 Skenario (Deterministik)',
      traceFacts: [
        `Sebelum promo: net ${fmtRp(proj.beforeNetProfitRp)} (waste ${fmtRp(proj.wasteBeforeRp)})`,
        ...proj.scenarios.map(
          (s) =>
            `${s.label}: ${s.soldPortions} porsi → net ${fmtRp(s.totalNetProfitRp)} (${fmtSignedRp(s.deltaVsBeforeRp)}, waste turun ${s.wasteReductionPct}%)`
        ),
        ...(outcomeCal.calibration.applied ? [outcomeCal.calibration.note] : []),
      ],
      traceRationale:
        'Konversi 10%, 20%, dan 40% adalah asumsi simulasi (bukan jaminan realisasi). Semua angka berasal langsung dari rumus deterministik backend.',
      compactOutput,
      outputTokens: estimateTokens(compactOutput),
      durationMs: Date.now() - start,
    };
  }

  // Mode 1: Cost-Spike (14-day horizon)
  const roleItem = cache.lastRoleAnalysis?.items.find(
    (i) => i.code === args.anchor_menu_code
  );
  const anchorMenu = menus.find((m) => m.code === args.anchor_menu_code)!;
  const isTrafficDriver = roleItem?.isTrafficDriver ?? false;
  const anchorQtyPerDay = cache.lastHourly?.avgDailyAnchorQty ?? 80;
  const offpeakAnchorQtyPerDay = cache.lastHourly?.offpeakAnchorQtyDay ?? 12;
  const currentCmRp = roleItem?.cmRp ?? 600;
  const activeVoucherRp = roleItem?.activeVoucherRp ?? 0;

  let bestUpsellCmRp = 0;
  const upsellCode =
    args.upsell_menu_codes?.[0] ?? cache.lastUpsell?.approved[0]?.code;
  if (upsellCode) {
    const um = menus.find((m) => m.code === upsellCode);
    if (um) {
      bestUpsellCmRp = computeMenuEconomics({
        basePriceRp: um.basePriceRp,
        channel: 'DIRECT_WEB',
        recipes: um.recipes.map((r) => ({
          ingredientCode: r.ingredientCode,
          qtyPerServing: r.qtyPerServing,
        })),
        ingredientUnitCosts: unitCosts,
        otherCostRp: um.otherCostRp,
        packagingCostRp: um.packagingCostRp,
        packagingIncludedInHpp: um.packagingIncludedInHpp,
      }).cmRp;
    }
  }

  const proj: Mode1ProjectionResult = simulateMode1CostSpike({
    isTrafficDriver,
    anchorQtyPerDay,
    offpeakAnchorQtyPerDay,
    currentCmRp,
    activeVoucherRp,
    bestUpsellCmRp,
    horizonDays: args.horizon_days ?? 14,
    suggestedPriceIncreaseRp: Math.round(anchorMenu.basePriceRp * 0.1),
  });

  cache.lastProjection = proj;

  const compactOutput = {
    mode: proj.mode,
    horizon_days: proj.horizonDays,
    is_assumption: true,
    is_traffic_driver: proj.isTrafficDriver,
    before_14d_rp: proj.beforeHorizonProfitRp,
    scenarios: proj.scenarios.map((s) => ({
      key: s.key,
      pct: s.conversionRatePct,
      net_14d_rp: s.projectedNetProfitRp,
      delta_rp: s.deltaVsBeforeRp,
      delta_pct: s.deltaVsBeforePct,
    })),
  };

  return {
    toolName: 'simulate_profit_scenarios',
    traceTitle: 'Menghitung Proyeksi Pemulihan Margin 14 Hari',
    traceFacts: [
      `Baseline 14 hari tanpa aksi: ${fmtRp(proj.beforeHorizonProfitRp)}`,
      ...proj.scenarios.map(
        (s) =>
          `${s.label}: ${fmtRp(s.projectedNetProfitRp)} (${fmtSignedRp(s.deltaVsBeforeRp)} / ${s.deltaVsBeforePct}%)`
      ),
    ],
    traceRationale:
      'Proyeksi elastisitas menggunakan data sintetis dan dinyatakan secara eksplisit sebagai asumsi simulasi.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: Date.now() - start,
  };
}

export async function runDraftRestockOrder(
  repo: StoreRepository,
  args: {
    ingredient_code?: string;
    target_days?: number;
  },
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  const start = Date.now();
  const [ingredients, batches, menus, orders] = await Promise.all([
    repo.getIngredients(),
    repo.getBatches(),
    repo.getMenus(),
    repo.getOrders(),
  ]);

  const now = new Date();
  const usageByCode = new Map<string, number>();
  const menuByCode = new Map(menus.map((m) => [m.code, m]));
  for (const o of orders) {
    for (const it of o.items) {
      const m = menuByCode.get(it.menuCode);
      if (!m) continue;
      for (const r of m.recipes) {
        usageByCode.set(
          r.ingredientCode,
          (usageByCode.get(r.ingredientCode) ?? 0) + it.qty * r.qtyPerServing
        );
      }
    }
  }

  const stats = ingredients.map((ing) => {
    const usable = batches
      .filter(
        (b) =>
          b.ingredientCode === ing.code &&
          b.status === 'AVAILABLE' &&
          b.remainingQty > 0 &&
          b.expiresAt.getTime() > now.getTime()
      )
      .reduce((s, b) => s + b.remainingQty, 0);
    const avgDaily = (usageByCode.get(ing.code) ?? 0) / 60;
    const doi = avgDaily > 0 ? usable / avgDaily : 99;
    return { ing, usable, avgDaily, doi };
  });

  const target =
    (args.ingredient_code
      ? stats.find((s) => s.ing.code === args.ingredient_code)
      : null) ??
    stats
      .filter((s) => s.avgDaily > 0)
      .sort((a, b) => a.doi - b.doi)[0] ??
    stats[0];

  if (!target) {
    throw new Error('Tidak ada bahan baku untuk disusun draf PO restok.');
  }

  // Cap target coverage days safely below shelf life so restock never creates DOI > DTE waste
  const safeMaxDays = Math.max(1, Math.min(target.ing.defaultShelfLifeDay - 1, 7));
  const targetCoverageDays = Math.max(
    1,
    Math.min(args.target_days ?? safeMaxDays, safeMaxDays)
  );
  const effectiveDaily = target.avgDaily > 0 ? target.avgDaily : target.ing.unit === 'ml' || target.ing.unit === 'g' ? 1000 : 10;
  const neededQty = Math.max(0, effectiveDaily * targetCoverageDays - target.usable);
  const recommendedOrderQty =
    target.ing.unit === 'ml' || target.ing.unit === 'g'
      ? Math.max(500, Math.ceil(neededQty / 500) * 500)
      : Math.max(5, Math.ceil(neededQty));
  const estimatedCostRp = Math.round(recommendedOrderQty * target.ing.currentUnitCostRp);

  const draft: PurchaseOrderDraft = {
    ingredientCode: target.ing.code,
    ingredientName: target.ing.name,
    unit: target.ing.unit,
    currentUsableQty: round2(target.usable),
    avgDailyUsage: round2(effectiveDaily),
    recommendedOrderQty,
    targetCoverageDays,
    estimatedCostRp,
    supplierNote: `Batas aman umur simpan ${target.ing.defaultShelfLifeDay} hari; cakupan stok ditargetkan ${targetCoverageDays} hari agar terhindar dari overstock.`,
  };

  cache.lastPurchaseOrderDraft = draft;

  const compactOutput = {
    ingredient_code: draft.ingredientCode,
    ingredient_name: draft.ingredientName,
    usable_qty: draft.currentUsableQty,
    avg_daily_usage: draft.avgDailyUsage,
    recommended_order_qty: draft.recommendedOrderQty,
    unit: draft.unit,
    target_coverage_days: draft.targetCoverageDays,
    estimated_cost_rp: draft.estimatedCostRp,
  };

  return {
    toolName: 'draft_restock_order',
    traceTitle: `Menyusun Draf PO Restok ${draft.ingredientName}`,
    traceFacts: [
      `Stok layak pakai saat ini: ${draft.currentUsableQty.toLocaleString('id-ID')} ${draft.unit} (pemakaian ${draft.avgDailyUsage.toLocaleString('id-ID')} ${draft.unit}/hari)`,
      `Usulan pesan: ${draft.recommendedOrderQty.toLocaleString('id-ID')} ${draft.unit} (cakupan aman ${draft.targetCoverageDays} hari, est. Rp${draft.estimatedCostRp.toLocaleString('id-ID')})`,
    ],
    traceRationale:
      'Jumlah pesan dibatasi di bawah umur simpan bahan agar operasional aman tanpa memicu food waste baru.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: Date.now() - start,
  };
}

export async function runStageStoreActions(
  repo: StoreRepository,
  runId: string,
  payload: StagedProposedPayload,
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  const start = Date.now();
  const projection = cache.lastProjection;
  if (!projection) {
    throw new Error('simulate_profit_scenarios harus dijalankan sebelum stage_store_actions.');
  }

  // Judul promo/upsell & headline tampil ke pemilik dan pembeli: ganti kode internal dengan nama.
  const [menusForNames, ingredientsForNames] = await Promise.all([repo.getMenus(), repo.getIngredients()]);
  const namesByCode: Record<string, string> = Object.fromEntries([
    ...menusForNames.map((m) => [m.code, m.name] as const),
    ...ingredientsForNames.map((i) => [i.code, i.name] as const),
  ]);
  const basePayload: StagedProposedPayload = {
    ...payload,
    headline: humanizeCodes(payload.headline, namesByCode),
    promoAction: payload.promoAction
      ? { ...payload.promoAction, title: humanizeCodes(payload.promoAction.title, namesByCode) }
      : payload.promoAction,
    upsellActions: payload.upsellActions.map((u) => ({ ...u, title: humanizeCodes(u.title, namesByCode) })),
    purchaseOrderDraft: payload.purchaseOrderDraft ?? cache.lastPurchaseOrderDraft,
  };

  // Multi-Agent Self-Correction: run local Finance & Risk Critic before staging HITL
  const { revisedPayload, audit, traceResult } = await runCriticAuditAndRevise(
    repo,
    basePayload,
    cache
  );

  await repo.appendToolLog(runId, {
    toolName: traceResult.toolName,
    traceTitle: traceResult.traceTitle,
    traceFacts: traceResult.traceFacts,
    traceRationale: traceResult.traceRationale,
    compactOutput: traceResult.compactOutput,
    outputTokens: traceResult.outputTokens,
    durationMs: traceResult.durationMs,
    rawInput: { headline: basePayload.headline, upsell_count: basePayload.upsellActions.length },
  });

  const approval = await repo.createStagedApproval({
    runId,
    proposedPayload: revisedPayload,
    rejectedCandidates: cache.lastUpsell?.rejected ?? [],
    projection,
    targetIngredientCode:
      projection.mode === 'MODE_2_OVERSTOCK'
        ? cache.lastRadar?.ingredientCode ?? null
        : null,
    proposedMaxQuota:
      projection.mode === 'MODE_2_OVERSTOCK'
        ? projection.maxQuota
        : revisedPayload.upsellActions[0]?.maxQuota ?? null,
  });

  cache.lastApprovalId = approval.id;

  const compactOutput = {
    approval_id: approval.id,
    status: 'PENDING_APPROVAL',
    staged_promo_count: revisedPayload.promoAction ? 1 : 0,
    staged_upsell_count: revisedPayload.upsellActions.length,
    has_purchase_order_draft: Boolean(revisedPayload.purchaseOrderDraft),
    critic_score: audit.score,
    critic_verdict: audit.verdict,
    storefront_mutated: false,
  };

  const verdictLabel =
    audit.verdict === 'REVISED_AND_PASS'
      ? 'Terverifikasi Aman dengan Penyesuaian'
      : audit.verdict === 'PASS'
        ? 'Terverifikasi Aman'
        : 'Perlu Peninjauan';

  return {
    toolName: 'stage_store_actions',
    traceTitle: 'Menyiapkan Draf Aturan Toko & Menunggu Persetujuan Anda',
    traceFacts: [
      'Rencana siap ditinjau, status: Menunggu Persetujuan Pemilik',
      `Draf tersimpan: ${revisedPayload.promoAction ? '1 jadwal promo' : '0 promo'}, ${revisedPayload.upsellActions.length} saran pendamping${revisedPayload.purchaseOrderDraft ? `, 1 draf pembelian stok (${revisedPayload.purchaseOrderDraft.ingredientName})` : ''}`,
      `Pemeriksaan kualitas selesai: skor ${audit.score}/100 (${verdictLabel}), halaman toko belum berubah sebelum Anda menyetujui`,
    ],
    traceRationale:
      'Tidak ada perubahan harga atau promo yang diterapkan otomatis tanpa persetujuan Anda terlebih dahulu.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: Date.now() - start,
  };
}
