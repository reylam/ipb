/**
 * Uji integrasi jalur Prisma terhadap Postgres sungguhan (bukan repository in-memory).
 * Hanya berjalan bila PRISMA_IT_URL diatur dan menunjuk ke localhost, agar tidak pernah
 * menyentuh database produksi. Contoh:
 *   PRISMA_IT_URL=postgresql://postgres:postgres@localhost:54329/nalaris_it npx vitest run tests/prismaIntegration.test.ts
 * Database harus sudah berisi skema (prisma db push) dan prisma/constraints.sql.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { clearModelCooldowns } from '../src/agent/orchestrator.js';
import { CachedStoreRepository } from '../src/repositories/cachedRepository.js';
import { PrismaStoreRepository } from '../src/repositories/prismaRepository.js';
import { clearBatchWasteReasons } from '../src/services/wasteAnalyticsService.js';

const URL_RAW = process.env.PRISMA_IT_URL ?? '';
const isLocal = (() => {
  try {
    const host = new URL(URL_RAW).hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
})();

describe.skipIf(!isLocal)('Prisma integration (Postgres lokal)', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  const suffix = Date.now().toString(36);

  async function registerStore(label: string) {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: `it-${label}-${suffix}@contoh.id`,
        password: 'rahasia123',
        store_name: `Kedai Uji ${label} ${suffix}`,
        business_type: 'COFFEE_SHOP',
        include_starter_catalog: true,
      })
      .expect(201);
    return {
      token: res.body.token as string,
      storeId: res.body.store.id as string,
      slug: res.body.store.slug as string,
    };
  }

  /** Sisakan tepat `servings` porsi untuk menu (semua bahan resepnya dalam satu batch segar). */
  async function limitMenuStock(storeId: string, menuCode: string, servings: number) {
    const menu = await prisma.menu.findFirstOrThrow({
      where: { storeId, code: menuCode },
      include: { recipes: true },
    });
    for (const r of menu.recipes) {
      await prisma.ingredientBatch.deleteMany({ where: { ingredientId: r.ingredientId } });
      await prisma.ingredientBatch.create({
        data: {
          ingredientId: r.ingredientId,
          batchCode: `IT-${menuCode}-${r.ingredientId.slice(-4)}`,
          remainingQty: r.qtyPerServing * servings,
          expiresAt: new Date(Date.now() + 3 * 86_400_000),
          status: 'AVAILABLE',
        },
      });
    }
    return menu;
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? 'uji-integrasi-secret-yang-cukup-panjang-123';
    prisma = new PrismaClient({ datasources: { db: { url: URL_RAW } } });
    // Mulai dari kondisi "kolom waste belum dimigrasi" agar jalur cadangan ikut teruji.
    await prisma.$executeRawUnsafe(
      'ALTER TABLE ingredient_batches DROP COLUMN IF EXISTS waste_reason, DROP COLUMN IF EXISTS waste_note, DROP COLUMN IF EXISTS waste_logged_at'
    );
    app = createApp({
      repo: new CachedStoreRepository(new PrismaStoreRepository(prisma)),
      orchestratorOptions: { geminiClient: null },
      requireAuth: true,
      enableRateLimit: false,
    });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('checkout bersamaan tidak pernah menjual melebihi stok', async () => {
    const shop = await registerStore('stok');
    const menu = await prisma.menu.findFirstOrThrow({
      where: { storeId: shop.storeId, isActive: true, recipes: { some: {} } },
      orderBy: { code: 'asc' },
    });
    await limitMenuStock(shop.storeId, menu.code, 3);

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app)
          .post(`/api/toko/${shop.slug}/checkout`)
          .send({ items: [{ menu_code: menu.code, qty: 1 }] })
      )
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(3);
    expect(statuses.filter((s) => s === 409)).toHaveLength(5);
    for (const r of results.filter((x) => x.status === 409)) {
      expect(r.body.error.code).toBe('OUT_OF_STOCK');
    }

    const recipes = await prisma.menuRecipe.findMany({ where: { menuId: menu.id } });
    for (const r of recipes) {
      const batches = await prisma.ingredientBatch.findMany({ where: { ingredientId: r.ingredientId } });
      const left = batches.reduce((s, b) => s + b.remainingQty, 0);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThan(r.qtyPerServing); // 3 porsi terjual habis, tidak minus
    }
    const orders = await prisma.order.count({
      where: { storeId: shop.storeId, receiptId: { startsWith: 'ORD-LIVE-' } },
    });
    expect(orders).toBe(3);
  });

  it('pesanan dari halaman toko selalu tercatat DIRECT_WEB', async () => {
    const shop = await registerStore('kanal');
    const menu = await prisma.menu.findFirstOrThrow({
      where: { storeId: shop.storeId, isActive: true, recipes: { some: {} } },
      orderBy: { code: 'asc' },
    });
    await limitMenuStock(shop.storeId, menu.code, 5);
    await request(app)
      .post(`/api/toko/${shop.slug}/checkout`)
      .send({ sales_channel: 'GOFOOD', items: [{ menu_code: menu.code, qty: 1 }] })
      .expect(201);
    // Katalog awal membawa riwayat pesanan, jadi ambil pesanan live yang baru dibuat.
    const order = await prisma.order.findFirstOrThrow({
      where: { storeId: shop.storeId, receiptId: { startsWith: 'ORD-LIVE-' } },
    });
    expect(order.salesChannel).toBe('DIRECT_WEB');
  });

  it('keputusan HITL ganda yang bersamaan hanya diterima sekali', async () => {
    clearModelCooldowns();
    const shop = await registerStore('hitl');
    const auth = { Authorization: `Bearer ${shop.token}` };
    const run = await request(app)
      .post('/api/agent/runs')
      .set(auth)
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'Harga susu naik jadi Rp24.000/L' })
      .expect(202);
    const runId = run.body.run_id as string;
    const detail = await request(app).get(`/api/agent/runs/${runId}`).set(auth).expect(200);
    const approval = await prisma.approvalRequest.findFirst({ where: { runId } });
    expect(approval, `run berakhir ${detail.body.status ?? detail.body.run?.status}`).not.toBeNull();
    expect(approval!.status).toBe('PENDING_APPROVAL');

    const [a, b] = await Promise.all([
      request(app)
        .post(`/api/agent/runs/${runId}/decision`)
        .set(auth)
        .send({ decision: 'APPROVE' }),
      request(app)
        .post(`/api/agent/runs/${runId}/decision`)
        .set(auth)
        .send({ decision: 'REJECT', rejection_reason: 'Uji keputusan ganda' }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe('ALREADY_DECIDED');

    const after = await prisma.approvalRequest.findFirstOrThrow({ where: { runId } });
    expect(after.status).not.toBe('PENDING_APPROVAL');
    expect(after.decidedAt).not.toBeNull();
  });

  it('kuota upsell tidak terlampaui saat checkout bersamaan dan menolak tanpa menu jangkar', async () => {
    const shop = await registerStore('upsell');
    const menus = await prisma.menu.findMany({
      where: { storeId: shop.storeId, isActive: true },
      orderBy: { code: 'asc' },
    });
    const anchor = menus[0]!;
    const addon = menus.find((m) => m.category === 'ADD_ON') ?? menus[1]!;
    const other = menus.find((m) => m.id !== anchor.id && m.id !== addon.id)!;
    const rule = await prisma.upsellRule.create({
      data: {
        storeId: shop.storeId,
        anchorMenuId: anchor.id,
        upsellMenuId: addon.id,
        title: 'Uji upsell',
        promoPriceRp: 1000,
        maxQuota: 2,
        activeStartHour: 0,
        activeEndHour: 24,
        status: 'ACTIVE',
      },
    });

    const noAnchor = await request(app)
      .post(`/api/toko/${shop.slug}/checkout`)
      .send({ items: [{ menu_code: other.code, qty: 1 }], accepted_upsell_rule_id: rule.id });
    expect(noAnchor.status).toBe(409);
    expect(noAnchor.body.error.code).toBe('UPSELL_ANCHOR_MISSING');
    expect((await prisma.upsellRule.findUniqueOrThrow({ where: { id: rule.id } })).usedQuota).toBe(0);

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post(`/api/toko/${shop.slug}/checkout`)
          .send({ items: [{ menu_code: anchor.code, qty: 1 }], accepted_upsell_rule_id: rule.id })
      )
    );
    const ok = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(2);
    expect(rejected).toHaveLength(3);
    expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    const finalRule = await prisma.upsellRule.findUniqueOrThrow({ where: { id: rule.id } });
    expect(finalRule.usedQuota).toBe(2);
  });

  it('tautan Telegram berjalan sebelum migrasi dan tersimpan di tabel telegram_links sesudahnya', async () => {
    const repo = new PrismaStoreRepository(prisma);
    const a = await registerStore('tg-a');
    const b = await registerStore('tg-b');
    const hash = (s: string) => `hash-${s}-${suffix}`;
    const soon = new Date(Date.now() + 60_000);

    await prisma.$executeRawUnsafe('DROP TABLE IF EXISTS telegram_links');
    // Sebelum migrasi: jatuh ke memori proses tanpa error.
    await repo.saveTelegramLinkToken(a.storeId, hash('pre'), soon);
    expect(await repo.consumeTelegramLinkToken(hash('pre'), '9001', 'pemilik')).toBe(a.storeId);
    expect(await repo.findStoreIdByTelegramChat('9001')).toBe(a.storeId);

    const sql = readFileSync(path.join(__dirname, '../prisma/sql/20261229_telegram_links.sql'), 'utf8');
    for (const stmt of sql.split(';').map((s) => s.replace(/--.*$/gm, '').trim()).filter(Boolean)) {
      await prisma.$executeRawUnsafe(stmt);
    }

    await repo.saveTelegramLinkToken(a.storeId, hash('a'), soon);
    await repo.saveTelegramLinkToken(b.storeId, hash('b'), soon);
    await repo.saveTelegramLinkToken(a.storeId, hash('a2'), soon); // token baru menggantikan yang lama
    expect(await repo.consumeTelegramLinkToken(hash('a'), '7001', 'x')).toBeNull();
    expect(await repo.consumeTelegramLinkToken(hash('a2'), '7001', 'pemilik_a')).toBe(a.storeId);
    expect(await repo.consumeTelegramLinkToken(hash('a2'), '7002', 'lain')).toBeNull(); // sekali pakai
    expect(await repo.getTelegramLink(a.storeId)).toMatchObject({ chatId: '7001', username: 'pemilik_a' });

    // Chat yang sama pindah ke toko B: tautan lama di toko A dilepas (chat_id unik).
    expect(await repo.consumeTelegramLinkToken(hash('b'), '7001', 'pemilik_a')).toBe(b.storeId);
    expect(await repo.findStoreIdByTelegramChat('7001')).toBe(b.storeId);
    expect((await repo.getTelegramLink(a.storeId))?.chatId).toBeNull();

    // Token kedaluwarsa ditolak.
    await repo.saveTelegramLinkToken(a.storeId, hash('old'), new Date(Date.now() - 1000));
    expect(await repo.consumeTelegramLinkToken(hash('old'), '7003', null)).toBeNull();

    const rows = await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM telegram_links`;
    expect(Number(rows[0]!.n)).toBe(2);
    await repo.deleteTelegramLink(b.storeId);
    expect(await repo.findStoreIdByTelegramChat('7001')).toBeNull();
    expect((await repo.listStoreIds()).includes(a.storeId)).toBe(true);
  });

  it('alasan bahan terbuang tetap berfungsi sebelum migrasi dan tersimpan permanen sesudahnya', async () => {
    const shop = await registerStore('waste');
    const auth = { Authorization: `Bearer ${shop.token}` };
    const ing = await prisma.ingredient.findFirstOrThrow({ where: { storeId: shop.storeId } });
    const expired = await prisma.ingredientBatch.create({
      data: {
        ingredientId: ing.id,
        batchCode: 'IT-EXPIRED',
        remainingQty: 10,
        expiresAt: new Date(Date.now() - 86_400_000),
        status: 'EXPIRED_BLOCKED',
      },
    });

    // Sebelum migrasi: kolom belum ada, jatuh ke penyimpanan memori tanpa error.
    const before = await request(app)
      .patch(`/api/catalog/batches/${expired.id}/waste`)
      .set(auth)
      .send({ reason: 'STORAGE_ISSUE', note: 'Chiller mati' })
      .expect(200);
    expect(before.body.logged.reason).toBe('STORAGE_ISSUE');

    // Terapkan migrasi aditif yang sama dengan yang disiapkan untuk produksi.
    const sql = readFileSync(path.join(__dirname, '../prisma/sql/20261229_batch_waste_reason.sql'), 'utf8');
    for (const stmt of sql.split(';').map((s) => s.replace(/--.*$/gm, '').trim()).filter(Boolean)) {
      await prisma.$executeRawUnsafe(stmt);
    }
    clearBatchWasteReasons();

    await request(app)
      .patch(`/api/catalog/batches/${expired.id}/waste`)
      .set(auth)
      .send({ reason: 'SUPPLIER_DEFECT', note: 'Datang tinggal 1 hari' })
      .expect(200);

    const rows = await prisma.$queryRaw<{ waste_reason: string; waste_note: string }[]>`
      SELECT waste_reason, waste_note FROM ingredient_batches WHERE id = ${expired.id}
    `;
    expect(rows[0]).toEqual({ waste_reason: 'SUPPLIER_DEFECT', waste_note: 'Datang tinggal 1 hari' });

    // Memori dikosongkan (seperti restart serverless): data tetap terbaca dari database.
    clearBatchWasteReasons();
    const catalog = await request(app).get('/api/catalog').set(auth).expect(200);
    const item = catalog.body.waste_summary.items.find((x: { batch_id: string }) => x.batch_id === expired.id);
    expect(item.confirmed_by_owner).toBe(true);
    expect(item.reason).toBe('SUPPLIER_DEFECT');

    // Batch milik toko lain tidak bisa ditandai.
    const other = await registerStore('waste2');
    await request(app)
      .patch(`/api/catalog/batches/${expired.id}/waste`)
      .set({ Authorization: `Bearer ${other.token}` })
      .send({ reason: 'OVER_PREP' })
      .expect(404);
  });
});
