import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { runCriticAuditAndRevise } from '../src/agent/criticAgent.js';
import { createApp } from '../src/app.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';

describe('Tugas Kecil 2: Shared Ingredient Protection (Anti-Cannibalization Hard Cap)', () => {
  it('attaches stockProtection breakdown to Mode 2 projection and keeps quota inside safe surplus', async () => {
    const repo = new InMemoryStoreRepository();
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    await request(app).post('/api/presets/mode_2_overstock/load').expect(200);
    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    const run = await request(app).get(`/api/agent/runs/${trigger.body.run_id}`).expect(200);
    const projection = run.body.approval.projection;
    const protection = projection.stockProtection;

    expect(protection).toBeDefined();
    expect(protection.ingredientCode).toBe('ING-01');
    expect(protection.totalUsableQty).toBe(
      protection.reservedForPriorityMenusQty + protection.safeClearanceSurplusQty
    );
    expect(protection.reservedForPriorityMenusQty).toBeGreaterThan(0);
    expect(protection.safeClearanceSurplusQty).toBeGreaterThan(0);
    expect(protection.protectedMenuNames.length).toBeGreaterThan(0);

    // Every approved upsell stays strictly within safe surplus (150 ml/serving for M03)
    const upsell = run.body.approval.proposed_payload.upsellActions[0];
    expect(upsell).toBeDefined();
    expect(upsell.maxQuota * 150).toBeLessThanOrEqual(protection.safeClearanceSurplusQty);

    const check = run.body.approval.proposed_payload.criticAudit.checks.find(
      (c: { code: string }) => c.code === 'SHARED_INGREDIENT_PROTECTION'
    );
    expect(check).toBeDefined();
    expect(check.passed).toBe(true);
  });

  it('caps over-allocated quota and removes upsells when safe surplus is zero', async () => {
    const repo = new InMemoryStoreRepository();

    // Edge case 1: Strategist proposes quota=100 (15 L) when safe surplus is only 6 L -> capped to 40
    const capped = await runCriticAuditAndRevise(
      repo,
      {
        headline: 'Over-Quota Test',
        businessSummary: 'Testing hard cap for shared milk.',
        upsellActions: [
          {
            anchorMenuCode: 'M01',
            upsellMenuCode: 'M03',
            title: 'Milk Pudding',
            promoPriceRp: 5000,
            maxQuota: 100,
            activeStartHour: 8,
            activeEndHour: 21,
          },
        ],
      },
      {
        lastProjection: {
          mode: 'MODE_2_OVERSTOCK',
          horizonLabel: 'DTE 1 hari',
          isConversionAssumption: true,
          anchorQtyPerDay: 80,
          baselineCmTotalRp: 550000,
          surplusMl: 6000,
          wasteBeforeRp: 120000,
          beforeNetProfitRp: 430000,
          maxQuota: 40,
          promoPriceRp: 5000,
          fullHppRp: 4500,
          incrementalNewCostRp: 1500,
          productionMode: 'SMALL_BATCH_ON_DEMAND',
          scenarios: [],
          stockProtection: {
            ingredientCode: 'ING-01',
            ingredientName: 'Susu Segar',
            unit: 'ml',
            totalUsableQty: 22000,
            reservedForPriorityMenusQty: 16000,
            safeClearanceSurplusQty: 6000,
            protectedMenuNames: ['Es Kopi Susu Aren'],
          },
        },
      }
    );

    expect(capped.audit.verdict).toBe('REVISED_AND_PASS');
    expect(capped.revisedPayload.upsellActions).toHaveLength(1);
    expect(capped.revisedPayload.upsellActions[0]!.maxQuota).toBe(40);
    const capCheck = capped.audit.checks.find((c) => c.code === 'SHARED_INGREDIENT_PROTECTION');
    expect(capCheck?.passed).toBe(false);

    // Edge case 2: Safe surplus is 0 ml -> removes upsell completely to protect priority menus
    const zeroSurplus = await runCriticAuditAndRevise(
      repo,
      {
        headline: 'Zero Surplus Test',
        businessSummary: 'All milk needed by priority menus.',
        upsellActions: [
          {
            anchorMenuCode: 'M01',
            upsellMenuCode: 'M03',
            title: 'Milk Pudding',
            promoPriceRp: 5000,
            maxQuota: 10,
            activeStartHour: 8,
            activeEndHour: 21,
          },
        ],
      },
      {
        lastProjection: {
          mode: 'MODE_2_OVERSTOCK',
          horizonLabel: 'DTE 1 hari',
          isConversionAssumption: true,
          anchorQtyPerDay: 80,
          baselineCmTotalRp: 550000,
          surplusMl: 0,
          wasteBeforeRp: 0,
          beforeNetProfitRp: 550000,
          maxQuota: 0,
          promoPriceRp: 5000,
          fullHppRp: 4500,
          incrementalNewCostRp: 1500,
          productionMode: 'SMALL_BATCH_ON_DEMAND',
          scenarios: [],
          stockProtection: {
            ingredientCode: 'ING-01',
            ingredientName: 'Susu Segar',
            unit: 'ml',
            totalUsableQty: 14000,
            reservedForPriorityMenusQty: 14000,
            safeClearanceSurplusQty: 0,
            protectedMenuNames: ['Es Kopi Susu Aren'],
          },
        },
      }
    );

    expect(zeroSurplus.audit.verdict).toBe('REVISED_AND_PASS');
    expect(zeroSurplus.revisedPayload.upsellActions).toHaveLength(0);
  });
});
