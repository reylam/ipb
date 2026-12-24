import { describe, expect, it } from 'vitest';
import {
  classifyMenusKasavanaSmith,
  computeFefoDeductionPlan,
  computeMenuEconomics,
  evaluatePricingFloor,
  simulateMode2Overstock,
} from '../src/shared/index.js';

describe('Unit Test Ekonomi Deterministik (docs/test-plan.md Bagian 2)', () => {
  it('TC-ECON-01: Golden Benchmark Mode 2 — Fixture Terisolasi 2 Menu Bersusu eksak', () => {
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
});
