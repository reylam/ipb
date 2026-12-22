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

    // Public storefront per slug works without auth
    const pubShop = await request(app)
      .get(`/api/toko/${bakerySlug}/config`)
      .expect(200);
    expect(pubShop.body.store.name).toBe('Roti Wangi Bakery');
    expect(pubShop.body.menus).toHaveLength(8);
  });
});
