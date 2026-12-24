import { describe, expect, it } from 'vitest';
import { generateGoldenDataset } from '../src/data/goldenDataset.js';

describe('Checklist Integritas Golden Dataset (docs/test-plan.md Bagian 6)', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  const ds = generateGoldenDataset(now);

  it('TC-DATA-01: Tepat 12 menu aktif (M01-M12)', () => {
    expect(ds.menus).toHaveLength(12);
    expect(ds.menus.every((m) => m.isActive)).toBe(true);
    const codes = new Set(ds.menus.map((m) => m.code));
    for (let i = 1; i <= 12; i++) {
      expect(codes.has(`M${String(i).padStart(2, '0')}`)).toBe(true);
    }
  });

  it('TC-DATA-02: 4.500-5.000 orders & 8.000-10.000 order_items dalam 60 hari', () => {
    expect(ds.orders.length).toBeGreaterThanOrEqual(4500);
    expect(ds.orders.length).toBeLessThanOrEqual(5000);
    const totalItems = ds.orders.reduce((acc, o) => acc + o.items.length, 0);
    expect(totalItems).toBeGreaterThanOrEqual(8000);
    expect(totalItems).toBeLessThanOrEqual(10000);
  });

  it('TC-DATA-03: M01 hadir di >= 64% keranjang pelanggan baru & ~80 cup/hari', () => {
    const newCustOrders = ds.orders.filter((o) => o.isNewCustomer);
    const newCustWithM01 = newCustOrders.filter((o) =>
      o.items.some((it) => it.menuCode === 'M01')
    );
    const sharePct = (newCustWithM01.length / newCustOrders.length) * 100;
    expect(sharePct).toBeGreaterThanOrEqual(64);

    const totalM01Cups = ds.orders.reduce(
      (acc, o) =>
        acc +
        o.items
          .filter((it) => it.menuCode === 'M01')
          .reduce((a, b) => a + b.qty, 0),
      0
    );
    const cupsPerDay = totalM01Cups / 60;
    expect(cupsPerDay).toBeGreaterThanOrEqual(78);
    expect(cupsPerDay).toBeLessThanOrEqual(82);
  });

  it('TC-DATA-04: Pemakaian susu harian seluruh 12 menu = ~16,0 L/hari', () => {
    const milkQtyByMenu = new Map<string, number>();
    for (const r of ds.recipes.filter((x) => x.ingredientCode === 'ING-01')) {
      milkQtyByMenu.set(r.menuCode, r.qtyPerServing);
    }

    const dailyMlByMenu = new Map<string, number>();
    for (const o of ds.orders) {
      for (const it of o.items) {
        const ml = milkQtyByMenu.get(it.menuCode);
        if (!ml) continue;
        dailyMlByMenu.set(
          it.menuCode,
          (dailyMlByMenu.get(it.menuCode) ?? 0) + it.qty * ml
        );
      }
    }

    const lDay = (code: string) => (dailyMlByMenu.get(code) ?? 0) / 60 / 1000;
    expect(lDay('M01')).toBeCloseTo(12.0, 1);
    expect(lDay('M02')).toBeCloseTo(2.0, 1);
    expect(lDay('M07')).toBeCloseTo(1.5, 1);
    expect(lDay('M06')).toBeCloseTo(0.5, 1);
    const total = lDay('M01') + lDay('M02') + lDay('M07') + lDay('M06');
    expect(total).toBeCloseTo(16.0, 1);
  });

  it('TC-DATA-05: Jam sepi 14.00-17.00 WIB menyumbang ~15% transaksi harian', () => {
    const offpeakOrders = ds.orders.filter((o) => {
      const hWib = (o.orderedAt.getUTCHours() + 7) % 24;
      return hWib >= 14 && hWib <= 16;
    });
    const sharePct = (offpeakOrders.length / ds.orders.length) * 100;
    expect(sharePct).toBeGreaterThanOrEqual(12);
    expect(sharePct).toBeLessThanOrEqual(18);
  });

  it('TC-DATA-06: Attach rate M03/M04/M05 <= 25% & kontrol M12 > 25%', () => {
    const m01Orders = ds.orders.filter((o) =>
      o.items.some((it) => it.menuCode === 'M01')
    );
    const attachRate = (code: string) =>
      (m01Orders.filter((o) => o.items.some((it) => it.menuCode === code))
        .length /
        m01Orders.length) *
      100;

    expect(attachRate('M03')).toBeLessThanOrEqual(25);
    expect(attachRate('M04')).toBeLessThanOrEqual(25);
    expect(attachRate('M05')).toBeLessThanOrEqual(25);
    expect(attachRate('M12')).toBeGreaterThan(25);
  });

  it('TC-DATA-07: Nol batch kadaluwarsa berstatus AVAILABLE & nol PII asli', () => {
    const leaked = ds.batches.filter(
      (b) => b.expiresAt.getTime() <= now.getTime() && b.status === 'AVAILABLE'
    );
    expect(leaked).toHaveLength(0);
    expect(ds.orders.every((o) => o.receiptId.startsWith('KRR-60D-'))).toBe(true);
  });
});
