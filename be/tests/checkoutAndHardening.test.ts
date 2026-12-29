import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { clearModelCooldowns } from '../src/agent/orchestrator.js';
import { dispatchApprovalWebhook, isPrivateIpAddress, validateWebhookUrl } from '../src/lib/webhook.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';
import type { ApprovalRecord } from '../src/repositories/types.js';

async function approveOverstockUpsell(app: ReturnType<typeof createApp>) {
  await request(app)
    .post('/api/presets/mode_2_overstock/load')
    .send({ clear_feedback_memory: true })
    .expect(200);
  const trigger = await request(app)
    .post('/api/agent/runs')
    .send({ trigger_type: 'PRESET_MODE_2', trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari' })
    .expect(202);
  await request(app)
    .post(`/api/agent/runs/${trigger.body.run_id}/decision`)
    .send({ decision: 'MODIFY_APPROVE', physical_stock_confirmed: 22, modified_max_quota: 25 })
    .expect(200);
  const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
  const rule = shop.body.active_upsells[0] as { id: string; anchor_menu_code: string; upsell_menu_code: string };
  expect(rule).toBeDefined();
  return { rule, approvalRunId: trigger.body.run_id as string };
}

describe('Storefront checkout business rules', () => {
  let repo: InMemoryStoreRepository;

  beforeEach(() => {
    repo = new InMemoryStoreRepository();
    clearModelCooldowns();
  });

  it('menolak menu nonaktif dan menyembunyikannya dari halaman toko', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    const catalog = await request(app).get('/api/catalog').expect(200);
    const target = catalog.body.menus.find((m: { code: string }) => m.code === 'M02');
    await request(app).patch(`/api/catalog/menus/${target.id}`).send({ is_active: false }).expect(200);

    const shop = await request(app).get('/api/storefront/config?simHour=10').expect(200);
    expect(shop.body.menus.some((m: { code: string }) => m.code === 'M02')).toBe(false);

    const res = await request(app)
      .post('/api/storefront/checkout')
      .send({ sim_hour: 10, items: [{ menu_code: 'M02', qty: 1 }] })
      .expect(409);
    expect(res.body.error.code).toBe('MENU_UNAVAILABLE');
  });

  it('menolak pesanan melebihi stok tanpa memotong batch apa pun', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    const now = Date.now();
    repo.replaceBatchesForIngredient('ING-01', [
      { id: 'b_small', ingredientId: 'ing_01', ingredientCode: 'ING-01', batchCode: 'SMALL', remainingQty: 200, expiresAt: new Date(now + 86_400_000), status: 'AVAILABLE' },
    ]);

    const shop = await request(app).get('/api/storefront/config?simHour=10').expect(200);
    const m01 = shop.body.menus.find((m: { code: string }) => m.code === 'M01');
    expect(m01.available_servings).toBe(1); // 200 ml / 150 ml per porsi

    const res = await request(app)
      .post('/api/storefront/checkout')
      .send({ sim_hour: 10, items: [{ menu_code: 'M01', qty: 2 }] })
      .expect(409);
    expect(res.body.error.code).toBe('OUT_OF_STOCK');

    const after = await repo.getBatches('ING-01');
    expect(after.find((b) => b.batchCode === 'SMALL')?.remainingQty).toBe(200);
  });

  it('harga upsell hanya berlaku bila menu jangkar ikut dibeli, dan kuota tidak terpakai saat ditolak', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    const { rule } = await approveOverstockUpsell(app);

    const otherMenu = rule.anchor_menu_code === 'M02' ? 'M03' : 'M02';
    const rejected = await request(app)
      .post('/api/storefront/checkout')
      .send({ sim_hour: 15, items: [{ menu_code: otherMenu, qty: 1 }], accepted_upsell_rule_id: rule.id })
      .expect(409);
    expect(rejected.body.error.code).toBe('UPSELL_ANCHOR_MISSING');

    const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    expect(shop.body.active_upsells[0].used_quota).toBe(0);

    await request(app)
      .post('/api/storefront/checkout')
      .send({ sim_hour: 15, items: [{ menu_code: rule.anchor_menu_code, qty: 1 }], accepted_upsell_rule_id: rule.id })
      .expect(201);
  });
});

describe('API hardening', () => {
  const originalEnv = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('JSON rusak menghasilkan 400 dan endpoint tak dikenal 404 JSON', async () => {
    const app = createApp({ repo: new InMemoryStoreRepository(), orchestratorOptions: { geminiClient: null } });
    const bad = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
    expect(bad.body.error.code).toBe('INVALID_JSON');

    const missing = await request(app).get('/api/tidak-ada').expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('production mewajibkan login dan tidak membuka endpoint storefront tanpa slug', async () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? 'test-secret-yang-cukup-panjang-untuk-hmac-123';
    const app = createApp({ repo: new InMemoryStoreRepository(), orchestratorOptions: { geminiClient: null } });
    await request(app).get('/api/catalog').expect(401);
    await request(app).get('/api/storefront/config?simHour=15').expect(404);
    await request(app).post('/api/presets/baseline_reset/load').send({}).expect(404);
    await request(app)
      .post('/api/storefront/checkout')
      .send({ sim_hour: 15, items: [{ menu_code: 'M01', qty: 1 }] })
      .expect(404);
  });
});

describe('Webhook SSRF guard', () => {
  it('memblokir alamat internal dalam berbagai bentuk tanpa memblokir domain sah', () => {
    for (const url of [
      'https://[::ffff:127.0.0.1]/hook',
      'https://[::1]/hook',
      'https://[fd00::1]/hook',
      'https://2130706433/hook',
      'https://100.64.0.1/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://api.localhost/hook',
    ]) {
      expect(validateWebhookUrl(url).ok, url).toBe(false);
    }
    expect(validateWebhookUrl('https://fcm.googleapis.com/hook').ok).toBe(true);
    expect(validateWebhookUrl('https://discord.com/api/webhooks/1/abc').ok).toBe(true);
    expect(isPrivateIpAddress('8.8.8.8')).toBe(false);
  });

  it('menolak domain publik yang di-resolve ke IP privat dan tidak mengikuti redirect', async () => {
    const approval = {
      id: 'apr_1',
      status: 'APPROVED',
      proposedMaxQuota: 10,
      modifiedMaxQuota: null,
      proposedPayload: { headline: 'Uji', upsellActions: [] },
    } as unknown as ApprovalRecord;

    let fetchCalls = 0;
    const fetchImpl = (async () => {
      fetchCalls += 1;
      return new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/' } });
    }) as typeof fetch;

    const rebinding = await dispatchApprovalWebhook({
      webhookUrl: 'https://hooks.contoh.id/a',
      store: null,
      approval,
      fetchImpl,
      resolveHost: async () => ['10.0.0.7'],
    });
    expect(rebinding.attempted).toBe(false);
    expect(fetchCalls).toBe(0);

    const redirected = await dispatchApprovalWebhook({
      webhookUrl: 'https://hooks.contoh.id/a',
      store: null,
      approval,
      fetchImpl,
      resolveHost: async () => ['93.184.216.34'],
    });
    expect(redirected.sent).toBe(false);
    expect(redirected.error).toContain('redirect');
  });
});

describe('Display text', () => {
  it('mengganti kode menu/bahan dengan nama tanpa menyentuh kata biasa', async () => {
    const { humanizeCodes } = await import('../src/lib/displayText.js');
    const names = { M01: 'Es Kopi Susu Aren', M05: 'Extra Espresso Shot', 'ING-04': 'Bubuk Matcha' };
    expect(humanizeCodes('Add-on Booster M01 + M05', names)).toBe('Add-on Booster Es Kopi Susu Aren + Extra Espresso Shot');
    expect(humanizeCodes('Clearance Overstock Bubuk Matcha (ING-04) & Draf Restok', names)).toBe(
      'Clearance Overstock Bubuk Matcha & Draf Restok'
    );
    expect(humanizeCodes('Promo M010 dan XM01', names)).toBe('Promo M010 dan XM01');
  });
});
