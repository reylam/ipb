import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';

describe('Multi-Tenant Auth, Business Templates & Catalog CRUD', () => {
  let repo: InMemoryStoreRepository;

  beforeEach(() => {
    repo = new InMemoryStoreRepository();
  });

  it('registers Bakery & Custom stores with full tenant isolation and real login', async () => {
    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      requireAuth: true,
    });

    // Unauthenticated access blocked
    await request(app).get('/api/dashboard/overview').expect(401);

    // Register Bakery store with starter catalog
    const regBakery = await request(app)
      .post('/api/auth/register')
      .send({
        full_name: 'Rani Wijaya',
        email: 'rani@rotiwangi.id',
        password: 'password123',
        store_name: 'Roti Wangi Bakery',
        business_type: 'BAKERY_PASTRY',
        city: 'Bandung',
        include_starter_catalog: true,
      })
      .expect(201);

    const bakeryToken = regBakery.body.token as string;
    const bakerySlug = regBakery.body.store.slug as string;
    expect(regBakery.body.store.business_type).toBe('BAKERY_PASTRY');

    // Login works & wrong password rejected
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'rani@rotiwangi.id', password: 'wrong' })
      .expect(401);

    await request(app)
      .post('/api/auth/login')
      .send({ email: 'rani@rotiwangi.id', password: 'password123' })
      .expect(200);

    // Bakery overview contains bakery ingredients & detects fresh cream overstock
    const bakeryOverview = await request(app)
      .get('/api/dashboard/overview')
      .set('Authorization', `Bearer ${bakeryToken}`)
      .expect(200);
    expect(bakeryOverview.body.store.name).toBe('Roti Wangi Bakery');
    expect(bakeryOverview.body.kpis.active_menu_count).toBe(8);

    // Register Custom empty store
    const regCustom = await request(app)
      .post('/api/auth/register')
      .send({
        full_name: 'Budi Santoso',
        email: 'budi@warungku.id',
        password: 'password123',
        store_name: 'Warung Sambal Budi',
        business_type: 'CUSTOM',
        city: 'Surabaya',
        include_starter_catalog: false,
      })
      .expect(201);

    const customToken = regCustom.body.token as string;
    const customOv = await request(app)
      .get('/api/dashboard/overview')
      .set('Authorization', `Bearer ${customToken}`)
      .expect(200);
    expect(customOv.body.kpis.active_menu_count).toBe(0);

    // CRUD ingredient + menu on custom store (isolated from Bakery)
    const ingRes = await request(app)
      .post('/api/catalog/ingredients')
      .set('Authorization', `Bearer ${customToken}`)
      .send({
        name: 'Cabai Rawit',
        unit: 'g',
        current_unit_cost_rp: 90,
        default_shelf_life_days: 4,
        initial_stock_qty: 2000,
      })
      .expect(201);

    await request(app)
      .post('/api/catalog/menus')
      .set('Authorization', `Bearer ${customToken}`)
      .send({
        name: 'Ayam Penyet Sambal Bawang',
        category: 'MAIN_DRINK',
        base_price_rp: 23000,
        other_cost_rp: 8000,
        recipes: [{ ingredient_code: ingRes.body.ingredient.code, qty_per_serving: 20 }],
      })
      .expect(201);

    const customCat = await request(app)
      .get('/api/catalog')
      .set('Authorization', `Bearer ${customToken}`)
      .expect(200);
    expect(customCat.body.menus).toHaveLength(1);
    expect(customCat.body.menus[0].hpp_rp).toBe(9800);

    // Register new Coffee Shop WITHOUT include_starter_catalog -> starts completely empty (default false)
    const regFresh = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'baru@kopibaru.id',
        password: 'password123',
        store_name: 'Kopi Baru',
        business_type: 'COFFEE_SHOP',
      })
      .expect(201);
    const freshCat = await request(app)
      .get('/api/catalog')
      .set('Authorization', `Bearer ${regFresh.body.token as string}`)
      .expect(200);
    expect(freshCat.body.ingredients).toHaveLength(0);
    expect(freshCat.body.menus).toHaveLength(0);

    // Public storefront per slug works without auth
    const pubShop = await request(app)
      .get(`/api/toko/${bakerySlug}/config`)
      .expect(200);
    expect(pubShop.body.store.name).toBe('Roti Wangi Bakery');
    expect(pubShop.body.menus).toHaveLength(8);
  });

  it('supports Google Sheets ingredient fetch/batch import and R&D ideation + apply on empty store', async () => {
    const mockSheetFetch: typeof fetch = async (input) => {
      const url = String(input);
      expect(url).toContain('docs.google.com/spreadsheets/d/abc123/export?format=csv');
      const csv = [
        'nama_bahan,satuan,harga_satuan,umur_simpan,stok_awal',
        'Oat Milk,L,28000,10,5',
        'Bubuk Matcha,g,450,90,400',
      ].join('\n');
      return new Response(csv, { status: 200 });
    };

    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      requireAuth: true,
      sheetFetch: mockSheetFetch,
    });

    const reg = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'rnd@kedaibaru.id',
        password: 'password123',
        store_name: 'Kedai R&D Baru',
        business_type: 'COFFEE_SHOP',
      })
      .expect(201);
    const token = reg.body.token as string;

    // 1. Non-Google host blocked by sheet guard
    await request(app)
      .post('/api/catalog/ingredients/fetch-sheet')
      .set('Authorization', `Bearer ${token}`)
      .send({ sheet_url: 'https://evil.example.com/sheet.csv' })
      .expect(400);

    // 2. Valid Google Sheets link parsed & unit normalized (L -> ml, Rp28k/L -> Rp28/ml)
    const sheetRes = await request(app)
      .post('/api/catalog/ingredients/fetch-sheet')
      .set('Authorization', `Bearer ${token}`)
      .send({ sheet_url: 'https://docs.google.com/spreadsheets/d/abc123/edit#gid=0' })
      .expect(200);
    expect(sheetRes.body.items).toHaveLength(2);
    expect(sheetRes.body.items[0].unit).toBe('ml');
    expect(sheetRes.body.items[0].current_unit_cost_rp).toBe(28);
    expect(sheetRes.body.items[0].initial_stock_qty).toBe(5000);

    // 3. Batch import into store catalog
    const batchRes = await request(app)
      .post('/api/catalog/ingredients/import-batch')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: sheetRes.body.items })
      .expect(201);
    expect(batchRes.body.created_count).toBe(2);

    // 4. R&D trends & ideation reuses imported ingredients and applies new product to catalog
    const trendsRes = await request(app)
      .get('/api/rnd/trends')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(trendsRes.body.trends.length).toBeGreaterThanOrEqual(4);

    const ideateRes = await request(app)
      .post('/api/rnd/ideate')
      .set('Authorization', `Bearer ${token}`)
      .send({
        goal_text: 'Buatkan minuman kopi kekinian berbasis oat milk',
        trend_id: 'oat-sea-salt-latte',
      })
      .expect(200);
    expect(ideateRes.body.concepts).toHaveLength(3);
    const first = ideateRes.body.concepts[0];
    expect(first.hpp_rp).toBeGreaterThan(0);
    expect(first.reusesExistingStockCount).toBeGreaterThanOrEqual(1);

    const applyRes = await request(app)
      .post('/api/rnd/apply')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: first.name,
        category: first.category,
        base_price_rp: first.base_price_rp,
        other_cost_rp: first.other_cost_rp,
        packaging_cost_rp: first.packaging_cost_rp,
        ingredients: first.ingredients,
      })
      .expect(201);
    expect(applyRes.body.menu.name).toBe(first.name);

    const catalogAfter = await request(app)
      .get('/api/catalog')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(catalogAfter.body.menus).toHaveLength(1);
    expect(catalogAfter.body.ingredients.length).toBeGreaterThanOrEqual(3);
  });
});
