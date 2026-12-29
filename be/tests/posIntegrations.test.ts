import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseOrderDate, parsePosOrdersCsv } from '../src/lib/csvOrders.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';

describe('POS CSV Presets (Opsi A) & Inbound Sync / Webhook Preview (Opsi B)', () => {
  let repo: InMemoryStoreRepository;

  beforeEach(() => {
    repo = new InMemoryStoreRepository();
  });

  it('auto-detects and parses Moka, Majoo, Qasir, and Olsera CSV exports with variants and channels', async () => {
    const menus = await repo.getMenus();
    const first = menus[0]!;
    const second = menus[1]!;

    // Moka POS: separate Date (DD/MM/YYYY) + Time + Sales Type + variant suffix in parentheses
    const mokaCsv = [
      'Receipt Number,Items,Quantity,Date,Time,Sales Type',
      `MK-1001,"${first.name} (Ice)",2,05/12/2026,14:30,GoFood`,
      `MK-1001,"${second.name}",1,05/12/2026,14:30,GoFood`,
    ].join('\n');
    const mokaRes = parsePosOrdersCsv(mokaCsv, menus, 'AUTO');
    expect(mokaRes.detectedPreset).toBe('MOKA');
    expect(mokaRes.orders).toHaveLength(1);
    expect(mokaRes.orders[0]!.salesChannel).toBe('GOFOOD');
    expect(mokaRes.orders[0]!.items).toHaveLength(2);
    expect(mokaRes.mappedColumns.date).toBe('Date');
    expect(mokaRes.mappedColumns.time).toBe('Time');
    // 05/12/2026 must be 5 December 2026 (month index 11), not 12 May 2026.
    expect(mokaRes.orders[0]!.orderedAt.getUTCFullYear()).toBe(2026);
    expect(mokaRes.orders[0]!.orderedAt.getUTCMonth()).toBe(11);
    expect(mokaRes.orders[0]!.orderedAt.getUTCDate()).toBe(5);

    // Majoo (semicolon delimiter)
    const majooCsv = [
      'No. Struk;Nama Produk;Jumlah;Tanggal Transaksi;Tipe Order',
      `MJ-2001;${first.name};3;28/12/2026 16:15;GrabFood`,
    ].join('\n');
    const majooRes = parsePosOrdersCsv(majooCsv, menus, 'AUTO');
    expect(majooRes.detectedPreset).toBe('MAJOO');
    expect(majooRes.orders[0]!.salesChannel).toBe('GRABFOOD');
    expect(majooRes.orders[0]!.items[0]!.qty).toBe(3);

    // Qasir
    const qasirCsv = [
      'Kode Transaksi,Nama Barang,Kuantitas,Waktu Transaksi,Tipe Pesanan',
      `QS-3001,${second.name},2,28-12-2026 11:05:00,ShopeeFood`,
    ].join('\n');
    const qasirRes = parsePosOrdersCsv(qasirCsv, menus, 'AUTO');
    expect(qasirRes.detectedPreset).toBe('QASIR');
    expect(qasirRes.orders[0]!.salesChannel).toBe('SHOPEEFOOD');
    expect(qasirRes.orders[0]!.items[0]!.qty).toBe(2);

    // Olsera
    const olseraCsv = [
      'Order No,Product Name,Qty,Order Date,Sales Channel',
      `OL-4001,${first.name},1,2026-12-28 09:45,POS`,
    ].join('\n');
    const olseraRes = parsePosOrdersCsv(olseraCsv, menus, 'AUTO');
    expect(olseraRes.detectedPreset).toBe('OLSERA');
    expect(olseraRes.orders[0]!.salesChannel).toBe('DIRECT_WEB');
    expect(olseraRes.orders[0]!.items[0]!.menuCode).toBe(first.code);

    // Sanity check DD/MM/YYYY date parser directly
    const dmy = parseOrderDate('05/12/2026', '14:30');
    expect(dmy.getUTCMonth()).toBe(11);
    expect(dmy.getUTCDate()).toBe(5);
    expect(dmy.getUTCHours()).toBe(7); // 14:30 WIB -> 07:30 UTC
  });

  it('supports dry_run preview, idempotent import, and rejects invalid CSV inputs', async () => {
    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      requireAuth: false,
    });
    const menus = await repo.getMenus();
    const initialOrders = (await repo.getOrders()).length;

    const mokaCsv = [
      'Receipt Number,Items,Quantity,Date,Time,Sales Type',
      `MK-DRY-01,"${menus[0]!.name}",2,28/12/2026,15:00,Dine In`,
    ].join('\n');

    // Dry run returns preview without writing to repository
    const dryRes = await request(app)
      .post('/api/catalog/orders/import-csv')
      .send({ csv_text: mokaCsv, preset: 'AUTO', dry_run: true })
      .expect(200);
    expect(dryRes.body.dry_run).toBe(true);
    expect(dryRes.body.detected_preset).toBe('MOKA');
    expect(dryRes.body.orders_detected).toBe(1);
    expect((await repo.getOrders()).length).toBe(initialOrders);

    // Actual import persists the order and reports preset + mapped columns
    const importRes = await request(app)
      .post('/api/catalog/orders/import-csv')
      .send({ csv_text: mokaCsv, preset: 'AUTO', dry_run: false })
      .expect(201);
    expect(importRes.body.imported_orders).toBe(1);
    expect(importRes.body.detected_preset).toBe('MOKA');
    expect(importRes.body.mapped_columns.menu).toBe('Items');
    expect((await repo.getOrders()).length).toBe(initialOrders + 1);

    // Re-importing the same receipt_id skips duplicates idempotently
    const dupRes = await request(app)
      .post('/api/catalog/orders/import-csv')
      .send({ csv_text: mokaCsv, preset: 'MOKA' })
      .expect(201);
    expect(dupRes.body.imported_orders).toBe(0);
    expect(dupRes.body.skipped_receipts).toBe(1);

    // Missing menu column returns 400 CSV_PARSE_ERROR
    const noMenuRes = await request(app)
      .post('/api/catalog/orders/import-csv')
      .send({ csv_text: 'receipt_id,qty,total\nR-1,2,50000' })
      .expect(400);
    expect(noMenuRes.body.error.code).toBe('CSV_PARSE_ERROR');

    // All unknown menu names return 400 CSV_NO_MATCHED_ROWS
    const unknownRes = await request(app)
      .post('/api/catalog/orders/import-csv')
      .send({ csv_text: 'receipt_id,menu_code,qty\nR-9,MENU_GA_ADA_999,1' })
      .expect(400);
    expect(unknownRes.body.error.code).toBe('CSV_NO_MATCHED_ROWS');
  });

  it('serves webhook previews and handles POS inbound sync dry_run, persistence, idempotency, and error cases', async () => {
    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      requireAuth: false,
    });
    const menus = await repo.getMenus();
    const initialOrders = (await repo.getOrders()).length;

    // Preview endpoint exposes 5 CSV presets and both webhook payloads
    const previewRes = await request(app)
      .get('/api/integrations/pos/preview')
      .expect(200);
    expect(previewRes.body.supported_csv_presets).toHaveLength(5);
    expect(previewRes.body.inbound_pos_sync.endpoint).toBe('/api/integrations/pos/sync');
    expect(previewRes.body.inbound_pos_sync.sample_payload.orders[0].items[0].menu_code).toBe(
      menus[0]!.code
    );
    expect(previewRes.body.outbound_hitl_webhook.sample_payload.nalaris_event).toBe(
      'HITL_APPROVED'
    );

    const payload = {
      source_pos: 'MOKA',
      orders: [
        {
          receipt_id: 'SYNC-TEST-001',
          ordered_at: '2026-12-28T08:00:00.000Z',
          sales_channel: 'GOFOOD',
          is_new_customer: true,
          items: [
            { menu_code: menus[0]!.code, qty: 2 },
            { menu_code: menus[1]!.name, qty: 1 },
          ],
        },
      ],
    };

    // Dry run validates without saving
    const dryRes = await request(app)
      .post('/api/integrations/pos/sync')
      .send({ ...payload, dry_run: true })
      .expect(200);
    expect(dryRes.body.dry_run).toBe(true);
    expect(dryRes.body.valid_orders).toBe(1);
    expect(dryRes.body.valid_items).toBe(3);
    expect((await repo.getOrders()).length).toBe(initialOrders);

    // Live sync persists and idempotently skips duplicate receipt_id
    const syncRes = await request(app)
      .post('/api/integrations/pos/sync')
      .send(payload)
      .expect(201);
    expect(syncRes.body.imported_orders).toBe(1);
    expect(syncRes.body.imported_items).toBe(3);
    expect((await repo.getOrders()).length).toBe(initialOrders + 1);

    const dupSync = await request(app)
      .post('/api/integrations/pos/sync')
      .send(payload)
      .expect(201);
    expect(dupSync.body.imported_orders).toBe(0);
    expect(dupSync.body.skipped_receipts).toBe(1);

    // Edge case 1: empty orders array
    const emptyRes = await request(app)
      .post('/api/integrations/pos/sync')
      .send({ source_pos: 'MOKA', orders: [] })
      .expect(400);
    expect(emptyRes.body.error.code).toBe('VALIDATION_ERROR');

    // Edge case 2: unknown menu codes
    const unmatchedRes = await request(app)
      .post('/api/integrations/pos/sync')
      .send({
        source_pos: 'MAJOO',
        orders: [
          {
            receipt_id: 'SYNC-BAD-MENU',
            ordered_at: '2026-12-28T08:00:00.000Z',
            items: [{ menu_code: 'TIDAK_TERDAFTAR_XYZ', qty: 1 }],
          },
        ],
      })
      .expect(400);
    expect(unmatchedRes.body.error.code).toBe('POS_SYNC_NO_MATCHED_ITEMS');

    // Edge case 3: invalid ordered_at string
    const badDateRes = await request(app)
      .post('/api/integrations/pos/sync')
      .send({
        source_pos: 'QASIR',
        orders: [
          {
            receipt_id: 'SYNC-BAD-DATE',
            ordered_at: 'bukan-tanggal',
            items: [{ menu_code: menus[0]!.code, qty: 1 }],
          },
        ],
      })
      .expect(400);
    expect(badDateRes.body.error.code).toBe('VALIDATION_ERROR');
  });
});
