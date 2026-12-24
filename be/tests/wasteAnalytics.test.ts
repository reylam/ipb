import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';
import { clearBatchWasteReasons } from '../src/services/wasteAnalyticsService.js';

describe('Tugas Kecil 1: Expired Stock & Food Waste Root-Cause Analysis', () => {
  beforeEach(() => {
    clearBatchWasteReasons();
  });

  it('automatically detects expired batches, excludes them from usable stock, and lets owners log root causes', async () => {
    const repo = new InMemoryStoreRepository();
    const now = new Date();
    const milk = (await repo.getIngredients()).find((i) => i.code === 'ING-01')!;

    repo.replaceBatchesForIngredient('ING-01', [
      {
        id: 'bat_exp_1',
        ingredientId: milk.id,
        ingredientCode: 'ING-01',
        batchCode: 'MILK-EXP-01',
        remainingQty: 1500,
        expiresAt: new Date(now.getTime() - 2 * 86_400_000),
        status: 'EXPIRED_BLOCKED',
      },
      {
        id: 'bat_exp_2',
        ingredientId: milk.id,
        ingredientCode: 'ING-01',
        batchCode: 'MILK-EXP-02',
        remainingQty: 500,
        expiresAt: new Date(now.getTime() - 3_600_000),
        status: 'AVAILABLE', // past expiry date even if status not flipped yet
      },
      {
        id: 'bat_ok_1',
        ingredientId: milk.id,
        ingredientCode: 'ING-01',
        batchCode: 'MILK-FRESH-01',
        remainingQty: 4000,
        expiresAt: new Date(now.getTime() + 3 * 86_400_000),
        status: 'AVAILABLE',
      },
    ]);

    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    // Normal 1: expired batches appear in waste_summary and NEVER in usable_qty
    const catalogRes = await request(app).get('/api/catalog').expect(200);
    const milkDto = catalogRes.body.ingredients.find(
      (i: { code: string }) => i.code === 'ING-01'
    );
    expect(milkDto.usable_qty).toBe(4000);

    const summary = catalogRes.body.waste_summary;
    expect(summary.expired_batch_count).toBe(2);
    expect(summary.total_waste_rp).toBe(2000 * milk.currentUnitCostRp);
    expect(summary.items[0].confirmed_by_owner).toBe(false);

    // Normal 2: owner logs SUPPLIER_DEFECT on the larger expired batch
    const patchRes = await request(app)
      .patch('/api/catalog/batches/bat_exp_1/waste')
      .send({ reason: 'SUPPLIER_DEFECT', note: 'Delivered with 1 day left' })
      .expect(200);

    expect(patchRes.body.waste_summary.top_reason).toBe('SUPPLIER_DEFECT');
    expect(patchRes.body.waste_summary.top_reason_label).toBe('Supplier Quality Defect');
    expect(patchRes.body.waste_summary.prevention_tip).toContain('supplier');

    const updatedItem = patchRes.body.waste_summary.items.find(
      (it: { batch_id: string }) => it.batch_id === 'bat_exp_1'
    );
    expect(updatedItem.confirmed_by_owner).toBe(true);
    expect(updatedItem.note).toBe('Delivered with 1 day left');
    expect(patchRes.body.waste_summary.by_reason[0].share_pct).toBe(75);
  });

  it('handles failure & guardrail edge cases (400 invalid reason, 404 unknown batch, 409 active non-expired batch, 0 expired empty summary)', async () => {
    const repo = new InMemoryStoreRepository();
    const now = new Date();
    const milk = (await repo.getIngredients()).find((i) => i.code === 'ING-01')!;

    repo.replaceBatchesForIngredient('ING-01', [
      {
        id: 'bat_fresh_only',
        ingredientId: milk.id,
        ingredientCode: 'ING-01',
        batchCode: 'MILK-GOOD-01',
        remainingQty: 5000,
        expiresAt: new Date(now.getTime() + 4 * 86_400_000),
        status: 'AVAILABLE',
      },
    ]);

    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    // Edge case 1: invalid reason code -> 400
    await request(app)
      .patch('/api/catalog/batches/bat_fresh_only/waste')
      .send({ reason: 'NOT_A_REAL_REASON' })
      .expect(400);

    // Edge case 2: unknown batch id -> 404
    await request(app)
      .patch('/api/catalog/batches/nonexistent_batch/waste')
      .send({ reason: 'STORAGE_ISSUE' })
      .expect(404);

    // Edge case 3: active non-expired batch cannot be logged as expired waste -> 409
    await request(app)
      .patch('/api/catalog/batches/bat_fresh_only/waste')
      .send({ reason: 'OVER_ORDERING' })
      .expect(409);

    // Edge case 4: empty store with zero expired batches returns clean zero summary
    const emptyTenant = await repo.createUserWithStore({
      email: 'nowaste@example.com',
      passwordHash: 'hash',
      fullName: 'Fresh Owner',
      storeName: 'Fresh Cafe',
      storeSlug: 'fresh-cafe',
      businessType: 'CUSTOM',
    });
    const emptyRepo = repo.forStore(emptyTenant.store.id);
    const emptyApp = createApp({ repo: emptyRepo, orchestratorOptions: { geminiClient: null } });
    const emptyCatalog = await request(emptyApp).get('/api/catalog').expect(200);
    expect(emptyCatalog.body.waste_summary).toMatchObject({
      total_waste_rp: 0,
      expired_batch_count: 0,
      top_reason: null,
      items: [],
      by_reason: [],
    });
  });
});
