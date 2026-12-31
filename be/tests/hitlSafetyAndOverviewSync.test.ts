import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { clearModelCooldowns } from '../src/agent/orchestrator.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';

describe('Phase 02 + Phase 05: Overview FEFO Sync & HITL Execution Safety', () => {
  let repo: InMemoryStoreRepository;

  beforeEach(() => {
    repo = new InMemoryStoreRepository();
    clearModelCooldowns();
  });

  async function seedMultiBatchStore(batch1Ml: number, batch2Ml: number) {
    const now = new Date();
    const dayMs = 86_400_000;
    const { store } = await repo.createUserWithStore({
      email: `sync-${batch1Ml}@test.local`,
      passwordHash: 'hash',
      fullName: 'Sync Tester',
      storeName: `Sync Cafe ${batch1Ml}`,
      storeSlug: `sync-cafe-${batch1Ml}`,
      businessType: 'COFFEE_SHOP',
      includeStarterCatalog: false,
    });
    const storeRepo = repo.forStore(store.id);
    const ing = await storeRepo.createIngredient({
      name: 'Susu Segar',
      unit: 'ml',
      currentUnitCostRp: 20,
      defaultShelfLifeDay: 7,
      isCritical: true,
      initialStockQty: batch1Ml,
      initialDteDays: 1,
    });
    await storeRepo.createBatch({
      ingredientId: ing.id,
      batchCode: 'MILK-FAR',
      remainingQty: batch2Ml,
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
    // 60 hari x 100 porsi x 100 ml = 10.000 ml/hari
    await storeRepo.importOrders(
      Array.from({ length: 60 }, (_, idx) => ({
        receiptId: `R-SYNC-${batch1Ml}-${idx}`,
        salesChannel: 'DIRECT_WEB' as const,
        isNewCustomer: idx % 2 === 0,
        orderedAt: new Date(now.getTime() - idx * dayMs),
        items: [{ menuCode: menu.code, qty: 100 }],
      }))
    );
    return { storeRepo, ing };
  }

  it('Overview FEFO sync: tidak memicu false alarm pada Batch 1 kecil + Batch 2 jauh', async () => {
    const { storeRepo } = await seedMultiBatchStore(2000, 20000);
    const app = createApp({ repo: storeRepo, orchestratorOptions: { geminiClient: null } });

    const ov = await request(app).get('/api/dashboard/overview').expect(200);
    expect(ov.body.kpis.critical_inventory_count).toBe(0);
    expect(ov.body.kpis.waste_risk_value_rp).toBe(0);
    expect(
      ov.body.anomalies.find((a: { code: string }) => a.code === 'OVERSTOCK_DOI_GT_DTE')
    ).toBeUndefined();
    expect(ov.body.inventory_radar[0].status).toBe('AMAN');
    expect(ov.body.inventory_radar[0].atRiskQty).toBe(0);
  });

  it('Overview FEFO sync: Batch 1 = 16 L (DTE 1) + Batch 2 = 20 L (DTE 7) sinkron di 6 L (bukan 26 L)', async () => {
    const { storeRepo } = await seedMultiBatchStore(16000, 20000);
    const app = createApp({ repo: storeRepo, orchestratorOptions: { geminiClient: null } });

    // 60 pesanan dengan rentang 59 hari (idx 0..59) => dailyUsage = 600.000 / 59 ≈ 10.169 ml/hari
    // Maka sisa berisiko di Batch 1 = 16.000 - 10.169 = 5.831 ml (bukan 26.000 ml!), dan 100% sinkron dengan watchdog
    const ov = await request(app).get('/api/dashboard/overview').expect(200);
    expect(ov.body.kpis.critical_inventory_count).toBe(1);
    expect(ov.body.inventory_radar[0].status).toBe('KRITIS');
    expect(ov.body.inventory_radar[0].atRiskQty).toBe(5831);
    expect(ov.body.inventory_radar[0].atRiskQty).toBeLessThan(7000);
    expect(ov.body.kpis.waste_risk_value_rp).toBe(5831 * 20);

    const anomaly = ov.body.anomalies.find(
      (a: { code: string }) => a.code === 'OVERSTOCK_DOI_GT_DTE'
    );
    expect(anomaly).toBeDefined();
    expect(anomaly.metrics.surplusL).toBe(5.83);
    expect(anomaly.metrics.surplusRp).toBe(ov.body.kpis.waste_risk_value_rp);
  });

  it('HITL MODIFY_APPROVE menghitung ulang proyeksi Mode 2 agar sinkron dengan kuota baru', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const runRes = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    const modRes = await request(app)
      .post(`/api/agent/runs/${runRes.body.run_id}/decision`)
      .send({
        decision: 'MODIFY_APPROVE',
        physical_stock_confirmed: 22,
        modified_max_quota: 25,
      })
      .expect(200);
    expect(modRes.body.status).toBe('MODIFIED_APPROVED');

    const detail = await request(app)
      .get(`/api/agent/runs/${runRes.body.run_id}`)
      .expect(200);
    expect(detail.body.approval.projection.maxQuota).toBe(25);
    expect(detail.body.approval.projection.scenarios[2].soldPortions).toBe(25);

    const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    expect(shop.body.active_upsells[0].remaining_quota).toBe(25);
  });

  it('HITL guard: menolak plan tanpa aksi (NO_ACTIONABLE_PLAN) tanpa mutasi storefront', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    const runRes = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FREE_TEXT',
        trigger_text: 'Harga kentang beku naik 40% berdampak ke French Fries',
      })
      .expect(202);

    const deny = await request(app)
      .post(`/api/agent/runs/${runRes.body.run_id}/decision`)
      .send({ decision: 'APPROVE' })
      .expect(409);
    expect(deny.body.error.code).toBe('NO_ACTIONABLE_PLAN');

    const detail = await request(app)
      .get(`/api/agent/runs/${runRes.body.run_id}`)
      .expect(200);
    expect(detail.body.approval.status).toBe('PENDING_APPROVAL');
  });

  it('HITL guard: menolak plan Mode 2 basi ketika seluruh batch stok kedaluwarsa (STALE_PLAN_STOCK_EXPIRED)', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const runRes = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    // Simulasikan seluruh stok sudah kedaluwarsa setelah draf disusun
    repo.replaceBatchesForIngredient('ING-01', [
      {
        id: 'exp_only',
        ingredientId: 'ing_01',
        ingredientCode: 'ING-01',
        batchCode: 'MILK-OLD',
        remainingQty: 22000,
        expiresAt: new Date(Date.now() - 3_600_000),
        status: 'EXPIRED_BLOCKED',
      },
    ]);

    const deny = await request(app)
      .post(`/api/agent/runs/${runRes.body.run_id}/decision`)
      .send({ decision: 'APPROVE' })
      .expect(409);
    expect(deny.body.error.code).toBe('STALE_PLAN_STOCK_EXPIRED');

    const detail = await request(app)
      .get(`/api/agent/runs/${runRes.body.run_id}`)
      .expect(200);
    expect(detail.body.approval.status).toBe('PENDING_APPROVAL');

    const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    expect(shop.body.active_upsells).toHaveLength(0);
  });

  it('HITL guard: menolak MODIFY_APPROVE di atas surplus aman (QUOTA_EXCEEDS_SAFE_SURPLUS)', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const runRes = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    const deny = await request(app)
      .post(`/api/agent/runs/${runRes.body.run_id}/decision`)
      .send({
        decision: 'MODIFY_APPROVE',
        physical_stock_confirmed: 22,
        modified_max_quota: 100,
      })
      .expect(409);
    expect(deny.body.error.code).toBe('QUOTA_EXCEEDS_SAFE_SURPLUS');

    const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    expect(shop.body.active_upsells).toHaveLength(0);
  });

  it('HITL guard: idempotency double-approve & isolasi lintas tenant', async () => {
    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      requireAuth: true,
    });

    const regA = await request(app)
      .post('/api/auth/register')
      .send({
        full_name: 'Owner A',
        email: 'owner-a@test.local',
        password: 'password123',
        store_name: 'Toko Alpha',
        business_type: 'COFFEE_SHOP',
        include_starter_catalog: true,
      })
      .expect(201);
    const regB = await request(app)
      .post('/api/auth/register')
      .send({
        full_name: 'Owner B',
        email: 'owner-b@test.local',
        password: 'password123',
        store_name: 'Toko Beta',
        business_type: 'BAKERY_PASTRY',
        include_starter_catalog: true,
      })
      .expect(201);

    const tokenA = regA.body.token as string;
    const tokenB = regB.body.token as string;

    const runA = await request(app)
      .post('/api/agent/runs')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        trigger_type: 'FREE_TEXT',
        trigger_text: 'Harga susu naik 20%',
      })
      .expect(202);

    // Toko B dilarang menyetujui run milik Toko A
    await request(app)
      .post(`/api/agent/runs/${runA.body.run_id}/decision`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ decision: 'APPROVE' })
      .expect(404);

    // Approve pertama Toko A berhasil
    await request(app)
      .post(`/api/agent/runs/${runA.body.run_id}/decision`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ decision: 'APPROVE' })
      .expect(200);

    // Approve kedua (idempotency guard) ditolak 409 ALREADY_DECIDED
    const dup = await request(app)
      .post(`/api/agent/runs/${runA.body.run_id}/decision`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ decision: 'APPROVE' })
      .expect(409);
    expect(dup.body.error.code).toBe('ALREADY_DECIDED');
  });
});
