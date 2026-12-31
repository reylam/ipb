import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { clearModelCooldowns } from '../src/agent/orchestrator.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';

describe('Phase 04 + Phase 06: Multi-Issue Audit & Outcome-Informed Calibration', () => {
  let repo: InMemoryStoreRepository;

  beforeEach(() => {
    repo = new InMemoryStoreRepository();
    clearModelCooldowns();
  });

  it('Phase 04: FULL_STORE_AUDIT pada toko sehat berhenti tanpa memaksa promo (COMPLETED_READONLY)', async () => {
    const now = new Date();
    const dayMs = 86_400_000;
    const { store } = await repo.createUserWithStore({
      email: 'sehat@test.local',
      passwordHash: 'hash',
      fullName: 'Owner Sehat',
      storeName: 'Kopi Sehat',
      storeSlug: 'kopi-sehat',
      businessType: 'COFFEE_SHOP',
      includeStarterCatalog: false,
    });
    const healthyRepo = repo.forStore(store.id);
    const ing = await healthyRepo.createIngredient({
      name: 'Susu Segar',
      unit: 'ml',
      currentUnitCostRp: 20,
      defaultShelfLifeDay: 7,
      isCritical: true,
      initialStockQty: 10000,
      initialDteDays: 2,
    });
    const menu = await healthyRepo.createMenu({
      code: 'K01',
      name: 'Kopi Susu',
      category: 'MAIN_DRINK',
      basePriceRp: 22000,
      otherCostRp: 4000,
      packagingCostRp: 1000,
      packagingIncludedInHpp: true,
      productionMode: 'MADE_TO_ORDER',
      prepTimeMinutes: 3,
      isActive: true,
      recipes: [{ ingredientCode: ing.code, qtyPerServing: 100 }],
    });
    // 100 porsi/hari x 100 ml = 10.000 ml/hari => DOI 1 hari <= DTE 2 hari (aman, 0 anomali kritis)
    await healthyRepo.importOrders(
      Array.from({ length: 60 }, (_, idx) => ({
        receiptId: `R-SEHAT-${idx}`,
        salesChannel: 'DIRECT_WEB' as const,
        isNewCustomer: idx % 2 === 0,
        orderedAt: new Date(now.getTime() - idx * dayMs),
        items: [{ menuCode: menu.code, qty: 100 }],
      }))
    );

    const app = createApp({ repo: healthyRepo, orchestratorOptions: { geminiClient: null } });
    const trig = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FULL_STORE_AUDIT',
        trigger_text: 'Audit menyeluruh toko sehat',
      })
      .expect(202);

    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);
    expect(run.body.status).toBe('COMPLETED_READONLY');
    expect(run.body.approval).toBeNull();
    expect(run.body.trace.map((t: { toolName: string }) => t.toolName)).toContain(
      'audit_store_findings'
    );
  });

  it('Phase 04: FULL_STORE_AUDIT memprioritaskan kebocoran margin di atas overstock dan mencatat temuan tertunda', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    // Aktifkan kedua masalah sekaligus: Mode 1 (biaya susu naik + voucher) & Mode 2 (surplus susu DTE 1 hari)
    await request(app)
      .post('/api/presets/mode_1_cost_spike/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const now = new Date();
    repo.replaceBatchesForIngredient('ING-01', [
      {
        id: 'bat_dual_overstock',
        ingredientId: 'ing_01',
        ingredientCode: 'ING-01',
        batchCode: 'MILK-DUAL-01',
        remainingQty: 22000,
        expiresAt: new Date(now.getTime() + 86_400_000),
        status: 'AVAILABLE',
      },
    ]);

    const trig = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FULL_STORE_AUDIT',
        trigger_text: 'Audit menyeluruh lintas masalah',
      })
      .expect(202);

    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);
    expect(run.body.mode).toBe('MODE_1_COST_SPIKE');
    const auditStep = run.body.trace.find(
      (t: { toolName: string }) => t.toolName === 'audit_store_findings'
    );
    expect(auditStep).toBeDefined();
    expect(auditStep.compactOutput.critical_count).toBeGreaterThanOrEqual(2);
    expect(auditStep.compactOutput.deferred_titles.length).toBeGreaterThanOrEqual(1);
    expect(
      auditStep.traceFacts.some((f: string) => f.includes('Ditunda ke siklus berikutnya'))
    ).toBe(true);
  });

  it('Phase 06: Kalibrasi konversi aktif saat sampel >= 5 pesanan (Run A -> 5 checkout nyata -> Run B)', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const runA = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    await request(app)
      .post(`/api/agent/runs/${runA.body.run_id}/decision`)
      .send({
        decision: 'APPROVE',
        physical_stock_confirmed: 22,
      })
      .expect(200);

    const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    const rule = shop.body.active_upsells[0] as { id: string; anchor_menu_code: string };

    // 5 pesanan menu utama: 4 menerima upsell, 1 tidak => aktual 80%, bobot 5/20 = 0.25
    // blended moderate = (1 - 0.25) * 20 + 0.25 * 80 = 35%
    for (let i = 0; i < 4; i++) {
      await request(app)
        .post('/api/storefront/checkout')
        .send({
          sim_hour: 15,
          items: [{ menu_code: rule.anchor_menu_code, qty: 1 }],
          accepted_upsell_rule_id: rule.id,
        })
        .expect(201);
    }
    await request(app)
      .post('/api/storefront/checkout')
      .send({
        sim_hour: 15,
        items: [{ menu_code: rule.anchor_menu_code, qty: 1 }],
      })
      .expect(201);

    const runB = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari (siklus lanjut)',
      })
      .expect(202);

    const detailB = await request(app).get(`/api/agent/runs/${runB.body.run_id}`).expect(200);
    const cal = detailB.body.approval.projection.calibration;
    expect(cal).toBeDefined();
    expect(cal.applied).toBe(true);
    expect(cal.sampleAnchorOrders).toBe(5);
    expect(cal.weightUsed).toBe(0.25);
    expect(cal.calibratedModeratePct).toBe(35);
    expect(detailB.body.approval.projection.scenarios[1].conversionRatePct).toBe(35);
  });

  it('Phase 06: Edge case sampel < 5 pesanan tetap memakai asumsi awal 10%/20%/40%', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const runA = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    await request(app)
      .post(`/api/agent/runs/${runA.body.run_id}/decision`)
      .send({
        decision: 'APPROVE',
        physical_stock_confirmed: 22,
      })
      .expect(200);

    const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    const rule = shop.body.active_upsells[0] as { id: string; anchor_menu_code: string };

    // Hanya 2 checkout (< 5) -> belum cukup sampel untuk menggeser proyeksi
    for (let i = 0; i < 2; i++) {
      await request(app)
        .post('/api/storefront/checkout')
        .send({
          sim_hour: 15,
          items: [{ menu_code: rule.anchor_menu_code, qty: 1 }],
          accepted_upsell_rule_id: rule.id,
        })
        .expect(201);
    }

    const runB = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari (sampel kecil)',
      })
      .expect(202);

    const detailB = await request(app).get(`/api/agent/runs/${runB.body.run_id}`).expect(200);
    const cal = detailB.body.approval.projection.calibration;
    expect(cal).toBeDefined();
    expect(cal.applied).toBe(false);
    expect(cal.sampleAnchorOrders).toBe(2);
    expect(detailB.body.approval.projection.scenarios[1].conversionRatePct).toBe(20);
  });
});
