import { describe, expect, it } from 'vitest';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';
import { detectStoreAnomalies } from '../src/services/watchdogService.js';
import {
  classifyMenusKasavanaSmith,
  computeBatchOverstockFefo,
  computeFefoDeductionPlan,
  computeMenuEconomics,
  computeSafeMode2MaxQuota,
  evaluatePricingFloor,
  simulateMode2Overstock,
} from '../src/shared/index.js';
import {
  runFindUpsellCandidates,
  runScanInventoryRadar,
  type AgentContextCache,
} from '../src/tools/deterministicTools.js';

describe('Unit Test Ekonomi Deterministik (docs/test-plan.md Bagian 2)', () => {
  it('TC-ECON-01: Golden Benchmark Mode 2 · Fixture Terisolasi 2 Menu Bersusu eksak', () => {
    // Menu A: Es Kopi Susu Aren (80 cup/day x 150 ml = 12 L, CM Rp6.000 => Rp480.000, Rp40.000/L)
    const menuA = computeMenuEconomics({
      basePriceRp: 20000,
      channel: 'DIRECT_WEB',
      recipes: [{ ingredientCode: 'ING-01', qtyPerServing: 150 }],
      ingredientUnitCosts: { 'ING-01': 20 },
      otherCostRp: 11000,
      packagingCostRp: 1200,
      packagingIncludedInHpp: true,
    });
    expect(menuA.hppRp).toBe(14000);
    expect(menuA.cmRp).toBe(6000);
    expect(Math.round((menuA.cmRp / 150) * 1000)).toBe(40000);

    // Menu B: Choco Milkshake (10 cup/day x 200 ml = 2 L, CM Rp7.000 => Rp70.000, Rp35.000/L)
    const menuB = computeMenuEconomics({
      basePriceRp: 25000,
      channel: 'DIRECT_WEB',
      recipes: [{ ingredientCode: 'ING-01', qtyPerServing: 200 }],
      ingredientUnitCosts: { 'ING-01': 20 },
      otherCostRp: 14000,
      packagingCostRp: 1200,
      packagingIncludedInHpp: true,
    });
    expect(menuB.hppRp).toBe(18000);
    expect(menuB.cmRp).toBe(7000);
    expect(Math.round((menuB.cmRp / 200) * 1000)).toBe(35000);

    // Stok 20 L - Pemakaian normal 14 L = Surplus 6 L (Rp120.000), DTE = 1
    const proj = simulateMode2Overstock({
      anchorQtyPerDay: 80,
      baselineCmTotalRp: 80 * menuA.cmRp + 10 * menuB.cmRp, // Rp550.000
      surplusMl: 6000,
      unitCostRpPerMl: 20,
      upsellMlPerServing: 150,
      upsellIncrementalNewCostRp: 1500,
      upsellPromoPriceRp: 5000,
      dteDays: 1,
      productionMode: 'SMALL_BATCH_ON_DEMAND',
    });

    expect(proj.maxQuota).toBe(40);
    expect(proj.fullHppRp).toBe(4500);
    expect(proj.wasteBeforeRp).toBe(120000);
    expect(proj.beforeNetProfitRp).toBe(430000);
    expect(proj.isConversionAssumption).toBe(true);

    const [s10, s20, s40] = proj.scenarios;
    expect(s10!.soldPortions).toBe(8);
    expect(s10!.totalNetProfitRp).toBe(458000);
    expect(s10!.deltaVsBeforeRp).toBe(28000);
    expect(s10!.deltaVsBeforePct).toBe(6.51);

    expect(s20!.soldPortions).toBe(16);
    expect(s20!.totalNetProfitRp).toBe(486000);
    expect(s20!.deltaVsBeforeRp).toBe(56000);
    expect(s20!.deltaVsBeforePct).toBe(13.02);

    expect(s40!.soldPortions).toBe(32);
    expect(s40!.totalNetProfitRp).toBe(542000);
    expect(s40!.deltaVsBeforeRp).toBe(112000);
    expect(s40!.deltaVsBeforePct).toBe(26.05);
    expect(s40!.wasteReductionPct).toBe(80);
  });

  it('TC-ECON-03: Voucher Mode 1 (CM Rp600 / 3,95%), Komisi Delivery GOFOOD 20% & Anti Double-Count Kemasan', () => {
    const mode1 = computeMenuEconomics({
      basePriceRp: 20000,
      activeVoucherRp: 4800,
      channel: 'DIRECT_WEB',
      recipes: [{ ingredientCode: 'ING-01', qtyPerServing: 150 }],
      ingredientUnitCosts: { 'ING-01': 24 },
      otherCostRp: 11000,
      packagingCostRp: 1200,
      packagingIncludedInHpp: true,
    });
    expect(mode1.netPriceRp).toBe(15200);
    expect(mode1.hppRp).toBe(14600);
    expect(mode1.cmRp).toBe(600);
    expect(mode1.cmPct).toBe(3.95);

    const gofood = computeMenuEconomics({
      basePriceRp: 20000,
      channel: 'GOFOOD',
      recipes: [{ ingredientCode: 'ING-01', qtyPerServing: 150 }],
      ingredientUnitCosts: { 'ING-01': 20 },
      otherCostRp: 11000,
      packagingCostRp: 1200,
      packagingIncludedInHpp: true,
    });
    expect(gofood.netPriceRp).toBe(16000);
    expect(gofood.hppRp).toBe(14000);
    expect(gofood.cmRp).toBe(2000);

    const notIncluded = computeMenuEconomics({
      basePriceRp: 20000,
      channel: 'DIRECT_WEB',
      recipes: [{ ingredientCode: 'ING-01', qtyPerServing: 150 }],
      ingredientUnitCosts: { 'ING-01': 20 },
      otherCostRp: 11000,
      packagingCostRp: 1200,
      packagingIncludedInHpp: false,
    });
    expect(notIncluded.hppRp).toBe(15200);
  });

  it('TC-ECON-04: Pricing Floor Normal vs Darurat & Food Safety DTE <= 0', () => {
    expect(
      evaluatePricingFloor({
        dteDays: 5,
        fullHppRp: 4500,
        incrementalNewCostRp: 1500,
        promoPriceRp: 4500,
      })
    ).toMatchObject({ allowed: false, reason: 'BELOW_NORMAL_FLOOR' });

    expect(
      evaluatePricingFloor({
        dteDays: 5,
        fullHppRp: 4500,
        incrementalNewCostRp: 1500,
        promoPriceRp: 5000,
      })
    ).toMatchObject({ allowed: true, mode: 'NORMAL_DTE_GT_2' });

    expect(
      evaluatePricingFloor({
        dteDays: 1,
        fullHppRp: 4500,
        incrementalNewCostRp: 1500,
        promoPriceRp: 4000,
      })
    ).toMatchObject({ allowed: true, mode: 'EMERGENCY_DTE_LE_2' });

    expect(
      evaluatePricingFloor({
        dteDays: 2,
        fullHppRp: 4500,
        incrementalNewCostRp: 1500,
        promoPriceRp: 1500,
      })
    ).toMatchObject({ allowed: false, reason: 'BELOW_EMERGENCY_FLOOR' });

    expect(
      evaluatePricingFloor({
        dteDays: 0,
        fullHppRp: 4500,
        incrementalNewCostRp: 1500,
        promoPriceRp: 5000,
      })
    ).toMatchObject({ allowed: false, mode: 'EXPIRED_BLOCKED' });

    expect(
      evaluatePricingFloor({
        dteDays: -1,
        fullHppRp: 4500,
        incrementalNewCostRp: 1500,
        promoPriceRp: 5000,
      })
    ).toMatchObject({ allowed: false, mode: 'EXPIRED_BLOCKED' });
  });

  it('TC-ECON-05: Kasavana-Smith 70% (5,83%), Guardrail Traffic Driver & PRE_BATCHED penalty', () => {
    const mock12 = Array.from({ length: 12 }, (_, idx) => ({
      code: `M${String(idx + 1).padStart(2, '0')}`,
      name: `Menu ${idx + 1}`,
      category: 'FOOD_SNACK' as const,
      qtySold: idx === 0 ? 100 : 10,
      ordersWithMenu: idx === 0 ? 100 : 10, // idx=1 has only 10% penetration (< 25%)
      newCustOrdersWithMenu: idx === 0 ? 64 : 1,
      coPurchaseOrdersWithMenu: idx === 1 ? 6 : 2, // idx=1 has 60% co-purchase rate
      totalOrders: 100,
      totalNewCustOrders: 100,
      netPriceRp: 20000,
      hppRp: idx === 0 ? 14000 : 10000,
      cmRp: idx === 0 ? 6000 : 10000,
      cmPct: idx === 0 ? 30 : 50,
      activeVoucherRp: 0,
    }));

    const res = classifyMenusKasavanaSmith(mock12);
    expect(res.popThresholdPct).toBe(5.83);
    expect(res.items[0]!.isTrafficDriver).toBe(true);
    // Low-volume item with 60% co-purchase but <25% penetration MUST NOT be Traffic Driver
    expect(res.items[1]!.coPurchaseRate).toBe(0.6);
    expect(res.items[1]!.isTrafficDriver).toBe(false);

    // PRE_BATCHED: 8 unused portions x Rp1.500 = Rp12.000 deducted from Rp542.000 => Rp530.000
    const preBatched = simulateMode2Overstock({
      anchorQtyPerDay: 80,
      baselineCmTotalRp: 550000,
      surplusMl: 6000,
      unitCostRpPerMl: 20,
      upsellMlPerServing: 150,
      upsellIncrementalNewCostRp: 1500,
      upsellPromoPriceRp: 5000,
      dteDays: 1,
      productionMode: 'PRE_BATCHED',
    });
    expect(preBatched.scenarios[2]!.unusedPreBatchPenaltyRp).toBe(12000);
    expect(preBatched.scenarios[2]!.totalNetProfitRp).toBe(530000);
  });

  it('FEFO deduction planner skips expired batches and drains earliest expiry first', () => {
    const now = new Date('2026-12-21T10:00:00Z');
    const plan = computeFefoDeductionPlan(
      [
        { id: 'exp', batchCode: 'A', remainingQty: 500, expiresAt: new Date('2026-12-20T10:00:00Z'), status: 'EXPIRED_BLOCKED' },
        { id: 'b1', batchCode: 'B', remainingQty: 200, expiresAt: new Date('2026-12-22T10:00:00Z'), status: 'AVAILABLE' },
        { id: 'b2', batchCode: 'C', remainingQty: 1000, expiresAt: new Date('2026-12-25T10:00:00Z'), status: 'AVAILABLE' },
      ],
      300,
      now
    );
    expect(plan.totalDeducted).toBe(300);
    expect(plan.shortfall).toBe(0);
    expect(plan.steps).toEqual([
      { batchId: 'b1', batchCode: 'B', deductedQty: 200, newRemainingQty: 0, newStatus: 'DEPLETED' },
      { batchId: 'b2', batchCode: 'C', deductedQty: 100, newRemainingQty: 900, newStatus: 'AVAILABLE' },
    ]);
  });

  it('computeSafeMode2MaxQuota membatasi kuota PRE_BATCHED ke demand harian dan mencegah penalti minus', () => {
    const quota = computeSafeMode2MaxQuota({
      surplusQty: 6000,
      qtyPerServing: 150,
      anchorQtyPerDay: 25,
      productionMode: 'PRE_BATCHED',
    });
    expect(quota.surplusQuota).toBe(40);
    expect(quota.demandCap).toBe(10);
    expect(quota.maxQuota).toBe(10);
    expect(quota.cappedByDemand).toBe(true);

    const sim = simulateMode2Overstock({
      anchorQtyPerDay: 25,
      baselineCmTotalRp: 200000,
      surplusMl: 6000,
      unitCostRpPerMl: 20,
      upsellMlPerServing: 150,
      upsellIncrementalNewCostRp: 5000,
      upsellPromoPriceRp: 7000,
      dteDays: 1,
      productionMode: 'PRE_BATCHED',
      maxQuotaOverride: quota.maxQuota,
    });
    expect(sim.scenarios[2]!.soldPortions).toBe(10);
    expect(sim.scenarios[2]!.unusedPreBatchPenaltyRp).toBe(0);
    expect(sim.scenarios[2]!.deltaVsBeforeRp).toBeGreaterThan(0);
  });

  it('computeSafeMode2MaxQuota edge cases: anchor 0, surplus 0, SMALL_BATCH_ON_DEMAND & override manual', () => {
    const zeroAnchor = computeSafeMode2MaxQuota({
      surplusQty: 6000,
      qtyPerServing: 150,
      anchorQtyPerDay: 0,
      productionMode: 'PRE_BATCHED',
    });
    expect(zeroAnchor.maxQuota).toBe(1);
    expect(Number.isNaN(zeroAnchor.maxQuota)).toBe(false);

    const zeroSurplus = computeSafeMode2MaxQuota({
      surplusQty: 0,
      qtyPerServing: 150,
      anchorQtyPerDay: 25,
      productionMode: 'PRE_BATCHED',
    });
    expect(zeroSurplus.maxQuota).toBe(0);
    expect(zeroSurplus.cappedByDemand).toBe(false);

    const smallBatch = computeSafeMode2MaxQuota({
      surplusQty: 6000,
      qtyPerServing: 150,
      anchorQtyPerDay: 25,
      productionMode: 'SMALL_BATCH_ON_DEMAND',
    });
    expect(smallBatch.maxQuota).toBe(40);
    expect(smallBatch.cappedByDemand).toBe(false);

    // Override manual pemilik di atas demandCap tetap dihitung penaltinya secara jujur
    const forced = simulateMode2Overstock({
      anchorQtyPerDay: 25,
      baselineCmTotalRp: 200000,
      surplusMl: 6000,
      unitCostRpPerMl: 20,
      upsellMlPerServing: 150,
      upsellIncrementalNewCostRp: 5000,
      upsellPromoPriceRp: 7000,
      dteDays: 1,
      productionMode: 'PRE_BATCHED',
      maxQuotaOverride: 40,
    });
    expect(forced.maxQuota).toBe(40);
    expect(forced.scenarios[2]!.unusedPreBatchPenaltyRp).toBe(150000);
  });

  it('runFindUpsellCandidates Mode 2 meranking berdasarkan laba bersih tertinggi dan membatasi PRE_BATCHED', async () => {
    const repo = new InMemoryStoreRepository();
    await repo.loadPreset('mode_2_overstock', { clearFeedbackMemory: true });

    // Buat kandidat berkode lebih akhir (M13) dengan laba bersih lebih tinggi daripada M03
    await repo.createMenu({
      code: 'M13',
      name: 'Milk Tiramisu Cup',
      category: 'DESSERT',
      basePriceRp: 24000,
      otherCostRp: 2000,
      packagingCostRp: 500,
      packagingIncludedInHpp: true,
      productionMode: 'SMALL_BATCH_ON_DEMAND',
      prepTimeMinutes: 4,
      isActive: true,
      recipes: [{ ingredientCode: 'ING-01', qtyPerServing: 150 }],
    });

    // Jadikan M03 PRE_BATCHED agar terlihat kuotanya otomatis terbatasi oleh demand harian (80 * 0.4 = 32)
    const menus = await repo.getMenus();
    const m03 = menus.find((m) => m.code === 'M03')!;
    await repo.updateMenu(m03.id, { productionMode: 'PRE_BATCHED' });

    const cache: AgentContextCache = {};
    const result = await runFindUpsellCandidates(
      repo,
      {
        mode: 'MODE_2_OVERSTOCK',
        anchor_menu_code: 'M01',
        overstock_ingredient_code: 'ING-01',
        surplus_qty: 6000,
        dte_days: 1,
      },
      cache
    );

    const approved = result.compactOutput.approved_candidates as {
      code: string;
      max_quota: number;
    }[];
    expect(approved.length).toBe(2);
    expect(approved[0]!.code).toBe('M13');
    // M06 (MADE_TO_ORDER) mengalahkan M03 (PRE_BATCHED) pada skenario moderat karena tanpa penalti sisa batch
    expect(approved[1]!.code).toBe('M06');

    // Saat M13 dan M06 dikecualikan, M03 (PRE_BATCHED) tetap dibatasi kuotanya sesuai penjualan harian (80 * 0.4 = 32)
    const m03Only = await runFindUpsellCandidates(
      repo,
      {
        mode: 'MODE_2_OVERSTOCK',
        anchor_menu_code: 'M01',
        overstock_ingredient_code: 'ING-01',
        surplus_qty: 6000,
        dte_days: 1,
        excluded_menu_codes: ['M13', 'M06'],
      },
      {}
    );
    const m03Approved = m03Only.compactOutput.approved_candidates as {
      code: string;
      max_quota: number;
    }[];
    expect(m03Approved).toHaveLength(1);
    expect(m03Approved[0]!.code).toBe('M03');
    expect(m03Approved[0]!.max_quota).toBe(32);
    expect(
      m03Only.traceFacts.some((f) => f.includes('dibatasi dari 40 menjadi 32 porsi'))
    ).toBe(true);
  });

  it('computeBatchOverstockFefo: kasus normal multi-batch hanya menghitung risiko pada batch yang tidak terserap', () => {
    const now = new Date('2026-12-31T00:00:00Z');
    const dayMs = 86_400_000;
    const res = computeBatchOverstockFefo({
      batches: [
        {
          id: 'b2',
          batchCode: 'MILK-B2',
          remainingQty: 20000,
          expiresAt: new Date(now.getTime() + 7 * dayMs),
          status: 'AVAILABLE',
        },
        {
          id: 'b1',
          batchCode: 'MILK-B1',
          remainingQty: 16000,
          expiresAt: new Date(now.getTime() + 1 * dayMs),
          status: 'AVAILABLE',
        },
      ],
      avgDailyUsage: 10000,
      now,
    });

    expect(res.usableStock).toBe(36000);
    expect(res.totalSurplusQty).toBe(6000);
    expect(res.isOverstock).toBe(true);
    expect(res.earliestDteDays).toBe(1);
    expect(res.urgentDteDays).toBe(1);
    expect(res.perBatch[0]!.batchCode).toBe('MILK-B1');
    expect(res.perBatch[0]!.atRiskQty).toBe(6000);
    expect(res.perBatch[0]!.isAtRisk).toBe(true);
    expect(res.perBatch[1]!.batchCode).toBe('MILK-B2');
    expect(res.perBatch[1]!.atRiskQty).toBe(0);
    expect(res.perBatch[1]!.isAtRisk).toBe(false);
  });

  it('computeBatchOverstockFefo: anti-false-alarm pada Batch 1 kecil + Batch 2 jauh di unit, watchdog & radar', async () => {
    const now = new Date();
    const dayMs = 86_400_000;
    const res = computeBatchOverstockFefo({
      batches: [
        {
          id: 'b1',
          batchCode: 'MILK-SMALL',
          remainingQty: 2000,
          expiresAt: new Date(now.getTime() + 1 * dayMs),
          status: 'AVAILABLE',
        },
        {
          id: 'b2',
          batchCode: 'MILK-FAR',
          remainingQty: 20000,
          expiresAt: new Date(now.getTime() + 7 * dayMs),
          status: 'AVAILABLE',
        },
      ],
      avgDailyUsage: 10000,
      now,
    });

    expect(res.usableStock).toBe(22000);
    expect(res.totalSurplusQty).toBe(0);
    expect(res.isOverstock).toBe(false);
    expect(res.urgentDteDays).toBe(1);

    // Integrasi: detectStoreAnomalies & runScanInventoryRadar tidak memicu alarm overstock palsu
    const rootRepo = new InMemoryStoreRepository();
    const { store } = await rootRepo.createUserWithStore({
      email: 'fefo@test.local',
      passwordHash: 'hash',
      fullName: 'FEFO Tester',
      storeName: 'FEFO Cafe',
      storeSlug: 'fefo-cafe',
      businessType: 'COFFEE_SHOP',
      includeStarterCatalog: false,
    });
    const storeRepo = rootRepo.forStore(store.id);
    const ing = await storeRepo.createIngredient({
      name: 'Susu Segar',
      unit: 'ml',
      currentUnitCostRp: 20,
      defaultShelfLifeDay: 7,
      isCritical: true,
      initialStockQty: 2000,
      initialDteDays: 1,
    });
    await storeRepo.createBatch({
      ingredientId: ing.id,
      batchCode: 'MILK-FAR',
      remainingQty: 20000,
      expiresAt: new Date(now.getTime() + 7 * dayMs),
    });
    const menu = await storeRepo.createMenu({
      code: 'K01',
      name: 'Kopi Susu',
      category: 'MAIN_DRINK',
      basePriceRp: 20000,
      otherCostRp: 5000,
      packagingCostRp: 1000,
      packagingIncludedInHpp: true,
      productionMode: 'MADE_TO_ORDER',
      prepTimeMinutes: 3,
      isActive: true,
      recipes: [{ ingredientCode: ing.code, qtyPerServing: 100 }],
    });
    // 60 hari x 100 cup/hari x 100 ml = 10.000 ml/hari
    await storeRepo.importOrders(
      Array.from({ length: 60 }, (_, idx) => ({
        receiptId: `R-FEFO-${idx}`,
        salesChannel: 'DIRECT_WEB' as const,
        isNewCustomer: idx % 2 === 0,
        orderedAt: new Date(now.getTime() - idx * dayMs),
        items: [{ menuCode: menu.code, qty: 100 }],
      }))
    );

    const anomalies = await detectStoreAnomalies(storeRepo);
    expect(anomalies.find((a) => a.code === 'OVERSTOCK_DOI_GT_DTE')).toBeUndefined();

    const cache: AgentContextCache = {};
    const radar = await runScanInventoryRadar(storeRepo, { ingredient_code: ing.code }, cache);
    expect(cache.lastRadar?.usableStockMl).toBe(22000);
    expect(cache.lastRadar?.isOverstock).toBe(false);
    expect(cache.lastRadar?.surplusMl).toBe(0);
    expect(radar.compactOutput.is_overstock).toBe(false);
  });

  it('computeBatchOverstockFefo: edge case avgDailyUsage 0 & EXPIRED_BLOCKED tidak masuk usableStock / NaN', () => {
    const now = new Date('2026-12-31T00:00:00Z');
    const dayMs = 86_400_000;
    const res = computeBatchOverstockFefo({
      batches: [
        {
          id: 'exp1',
          batchCode: 'EXP-BLOCKED',
          remainingQty: 5000,
          expiresAt: new Date(now.getTime() + 3 * dayMs),
          status: 'EXPIRED_BLOCKED',
        },
        {
          id: 'exp2',
          batchCode: 'EXP-PAST',
          remainingQty: 4000,
          expiresAt: new Date(now.getTime() - 1 * dayMs),
          status: 'AVAILABLE',
        },
        {
          id: 'ok1',
          batchCode: 'OK-1',
          remainingQty: 3000,
          expiresAt: new Date(now.getTime() + 2 * dayMs),
          status: 'AVAILABLE',
        },
      ],
      avgDailyUsage: 0,
      now,
    });

    expect(res.usableStock).toBe(3000);
    expect(res.doiDays).toBe(0);
    expect(res.totalSurplusQty).toBe(3000);
    expect(res.isOverstock).toBe(true);
    expect(Number.isNaN(res.doiDays)).toBe(false);
    expect(Number.isNaN(res.totalSurplusQty)).toBe(false);
    expect(res.perBatch).toHaveLength(1);
    expect(res.perBatch[0]!.batchCode).toBe('OK-1');
  });

  it('computeBatchOverstockFefo: urgentDteDays memakai DTE batch yang benar-benar berisiko (Batch 2)', () => {
    const now = new Date('2026-12-31T00:00:00Z');
    const dayMs = 86_400_000;
    const res = computeBatchOverstockFefo({
      batches: [
        {
          id: 'b1',
          batchCode: 'BATCH-AMAN',
          remainingQty: 5000,
          expiresAt: new Date(now.getTime() + 1 * dayMs),
          status: 'AVAILABLE',
        },
        {
          id: 'b2',
          batchCode: 'BATCH-BESAR',
          remainingQty: 40000,
          expiresAt: new Date(now.getTime() + 3 * dayMs),
          status: 'AVAILABLE',
        },
      ],
      avgDailyUsage: 10000,
      now,
    });

    expect(res.earliestDteDays).toBe(1);
    expect(res.urgentDteDays).toBe(3);
    expect(res.totalSurplusQty).toBe(15000);
    expect(res.isOverstock).toBe(true);
    expect(res.perBatch[0]!.atRiskQty).toBe(0);
    expect(res.perBatch[1]!.atRiskQty).toBe(15000);
  });
});
