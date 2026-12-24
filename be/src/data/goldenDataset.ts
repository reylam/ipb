import type {
  BatchStatus,
  MenuCategory,
  ProductionMode,
  SalesChannel,
} from '../shared/index.js';

export interface SeedIngredient {
  id: string;
  code: string;
  name: string;
  unit: string;
  currentUnitCostRp: number;
  defaultShelfLifeDay: number;
  isCritical: boolean;
}

export interface SeedBatch {
  id: string;
  ingredientId: string;
  ingredientCode: string;
  batchCode: string;
  remainingQty: number;
  expiresAt: Date;
  status: BatchStatus;
}

export interface SeedMenu {
  id: string;
  code: string;
  name: string;
  category: MenuCategory;
  basePriceRp: number;
  otherCostRp: number;
  packagingCostRp: number;
  packagingIncludedInHpp: boolean;
  productionMode: ProductionMode;
  prepTimeMinutes: number;
  isActive: boolean;
}

export interface SeedMenuRecipe {
  menuId: string;
  menuCode: string;
  ingredientId: string;
  ingredientCode: string;
  qtyPerServing: number;
}

export interface SeedOrderItem {
  id: string;
  orderId: string;
  menuId: string;
  menuCode: string;
  qty: number;
  unitPriceRp: number;
  unitDiscountRp: number;
  unitHppSnapshotRp: number;
}

export interface SeedOrder {
  id: string;
  receiptId: string;
  salesChannel: SalesChannel;
  channelCommissionRate: number;
  isNewCustomer: boolean;
  totalNetRp: number;
  totalDiscountRp: number;
  orderedAt: Date;
  items: SeedOrderItem[];
}

export interface GoldenDataset {
  ingredients: SeedIngredient[];
  batches: SeedBatch[];
  menus: SeedMenu[];
  recipes: SeedMenuRecipe[];
  orders: SeedOrder[];
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Generates the deterministic 60-day Kopi Ruang Rasa synthetic dataset:
 * - 10 critical ingredients (ING-01..ING-10)
 * - 12 active menus (M01..M12)
 * - 4,800 orders (80 orders/day x 60 days), ~9,360 order_items
 * - M01 Es Kopi Susu Aren: 64.0% of new-customer baskets, 80 cups/day (12.0 L/day)
 * - Total daily fresh milk (ING-01): 12.0 (M01) + 2.0 (M02) + 1.5 (M07) + 0.5 (M06) = 16.0 L/day
 * - Off-peak (14:00-16:59 WIB): 15.0% of daily orders (12 / 80)
 * - Baseline attach rate to M01: M03 ~3.7%, M04 ~11.1%, M05 ~14.8%, M12 ~29.6% (>25% test control)
 * - Zero real PII (receipt IDs KRR-60D-00001..)
 */
export function generateGoldenDataset(referenceNow: Date = new Date()): GoldenDataset {
  const ingredients: SeedIngredient[] = [
    { id: 'ing_01', code: 'ING-01', name: 'Susu Segar', unit: 'ml', currentUnitCostRp: 20, defaultShelfLifeDay: 4, isCritical: true },
    { id: 'ing_02', code: 'ING-02', name: 'Biji Kopi Espresso', unit: 'g', currentUnitCostRp: 250, defaultShelfLifeDay: 30, isCritical: true },
    { id: 'ing_03', code: 'ING-03', name: 'Sirup Gula Aren', unit: 'ml', currentUnitCostRp: 40, defaultShelfLifeDay: 14, isCritical: true },
    { id: 'ing_04', code: 'ING-04', name: 'Bubuk Matcha', unit: 'g', currentUnitCostRp: 600, defaultShelfLifeDay: 21, isCritical: true },
    { id: 'ing_05', code: 'ING-05', name: 'Bubuk Cokelat', unit: 'g', currentUnitCostRp: 150, defaultShelfLifeDay: 21, isCritical: true },
    { id: 'ing_06', code: 'ING-06', name: 'Es Krim Vanila', unit: 'g', currentUnitCostRp: 100, defaultShelfLifeDay: 7, isCritical: true },
    { id: 'ing_07', code: 'ING-07', name: 'Croissant Dough', unit: 'pcs', currentUnitCostRp: 7500, defaultShelfLifeDay: 3, isCritical: true },
    { id: 'ing_08', code: 'ING-08', name: 'Butter Impor', unit: 'g', currentUnitCostRp: 200, defaultShelfLifeDay: 14, isCritical: true },
    { id: 'ing_09', code: 'ING-09', name: 'Roti Tawar', unit: 'lbr', currentUnitCostRp: 1500, defaultShelfLifeDay: 3, isCritical: true },
    { id: 'ing_10', code: 'ING-10', name: 'Kentang Beku', unit: 'g', currentUnitCostRp: 35, defaultShelfLifeDay: 14, isCritical: true },
  ];

  const ingByCode = Object.fromEntries(ingredients.map((i) => [i.code, i]));

  const menus: SeedMenu[] = [
    { id: 'menu_01', code: 'M01', name: 'Es Kopi Susu Aren', category: 'MAIN_DRINK', basePriceRp: 20000, otherCostRp: 5500, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 3, isActive: true },
    { id: 'menu_02', code: 'M02', name: 'Choco Milkshake', category: 'MAIN_DRINK', basePriceRp: 25000, otherCostRp: 5500, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 4, isActive: true },
    { id: 'menu_03', code: 'M03', name: 'Mini Milk Pudding', category: 'DESSERT', basePriceRp: 10000, otherCostRp: 1500, packagingCostRp: 500, packagingIncludedInHpp: true, productionMode: 'SMALL_BATCH_ON_DEMAND', prepTimeMinutes: 5, isActive: true },
    { id: 'menu_04', code: 'M04', name: 'Butter Croissant', category: 'FOOD_SNACK', basePriceRp: 18000, otherCostRp: 0, packagingCostRp: 500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 3, isActive: true },
    { id: 'menu_05', code: 'M05', name: 'Extra Espresso Shot', category: 'ADD_ON', basePriceRp: 6000, otherCostRp: 250, packagingCostRp: 0, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 1, isActive: true },
    { id: 'menu_06', code: 'M06', name: 'Roti Bakar Susu', category: 'FOOD_SNACK', basePriceRp: 16000, otherCostRp: 4500, packagingCostRp: 800, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 5, isActive: true },
    { id: 'menu_07', code: 'M07', name: 'Matcha Latte', category: 'MAIN_DRINK', basePriceRp: 24000, otherCostRp: 2800, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 3, isActive: true },
    { id: 'menu_08', code: 'M08', name: 'Americano', category: 'MAIN_DRINK', basePriceRp: 15000, otherCostRp: 1500, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 2, isActive: true },
    { id: 'menu_09', code: 'M09', name: 'Lemon Tea', category: 'MAIN_DRINK', basePriceRp: 14000, otherCostRp: 4500, packagingCostRp: 1000, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 2, isActive: true },
    { id: 'menu_10', code: 'M10', name: 'Chocolate Brownie', category: 'DESSERT', basePriceRp: 17000, otherCostRp: 1250, packagingCostRp: 500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 2, isActive: true },
    { id: 'menu_11', code: 'M11', name: 'French Fries', category: 'FOOD_SNACK', basePriceRp: 15000, otherCostRp: 5800, packagingCostRp: 800, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 6, isActive: true },
    { id: 'menu_12', code: 'M12', name: 'Banana Bread', category: 'FOOD_SNACK', basePriceRp: 14000, otherCostRp: 9000, packagingCostRp: 500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 2, isActive: true },
  ];

  const menuByCode = Object.fromEntries(menus.map((m) => [m.code, m]));

  const recipeDefs: [string, string, number][] = [
    ['M01', 'ING-01', 150],
    ['M01', 'ING-02', 18],
    ['M01', 'ING-03', 25],
    ['M02', 'ING-01', 200],
    ['M02', 'ING-05', 30],
    ['M02', 'ING-06', 40],
    ['M03', 'ING-01', 150],
    ['M04', 'ING-07', 1],
    ['M04', 'ING-08', 15],
    ['M05', 'ING-02', 9],
    ['M06', 'ING-09', 2],
    ['M06', 'ING-01', 50],
    ['M07', 'ING-04', 12],
    ['M07', 'ING-01', 150],
    ['M08', 'ING-02', 18],
    ['M10', 'ING-05', 25],
    ['M10', 'ING-08', 20],
    ['M11', 'ING-10', 120],
  ];

  const recipes: SeedMenuRecipe[] = recipeDefs.map(([mCode, iCode, qty]) => {
    const m = menuByCode[mCode]!;
    const i = ingByCode[iCode]!;
    return {
      menuId: m.id,
      menuCode: mCode,
      ingredientId: i.id,
      ingredientCode: iCode,
      qtyPerServing: qty,
    };
  });

  // Compute baseline HPP snapshot per menu for historical order items
  const hppByCode: Record<string, number> = {};
  for (const m of menus) {
    const ingCost = recipes
      .filter((r) => r.menuCode === m.code)
      .reduce(
        (acc, r) => acc + r.qtyPerServing * ingByCode[r.ingredientCode]!.currentUnitCostRp,
        0
      );
    hppByCode[m.code] = Math.round(ingCost) + m.otherCostRp;
  }

  // Baseline inventory batches (healthy except one expired control batch on ING-01 not usable)
  const batches: SeedBatch[] = [
    { id: 'bat_ing01_exp', ingredientId: 'ing_01', ingredientCode: 'ING-01', batchCode: 'MILK-EXP-001', remainingQty: 1000, expiresAt: addDays(referenceNow, -1), status: 'EXPIRED_BLOCKED' },
    { id: 'bat_ing01_a', ingredientId: 'ing_01', ingredientCode: 'ING-01', batchCode: 'MILK-A-101', remainingQty: 16000, expiresAt: addDays(referenceNow, 2), status: 'AVAILABLE' },
    { id: 'bat_ing02_a', ingredientId: 'ing_02', ingredientCode: 'ING-02', batchCode: 'COF-A-101', remainingQty: 15000, expiresAt: addDays(referenceNow, 25), status: 'AVAILABLE' },
    { id: 'bat_ing03_a', ingredientId: 'ing_03', ingredientCode: 'ING-03', batchCode: 'ARN-A-101', remainingQty: 12000, expiresAt: addDays(referenceNow, 12), status: 'AVAILABLE' },
    { id: 'bat_ing04_a', ingredientId: 'ing_04', ingredientCode: 'ING-04', batchCode: 'MTC-A-101', remainingQty: 1800, expiresAt: addDays(referenceNow, 18), status: 'AVAILABLE' },
    { id: 'bat_ing05_a', ingredientId: 'ing_05', ingredientCode: 'ING-05', batchCode: 'CHK-A-101', remainingQty: 4500, expiresAt: addDays(referenceNow, 19), status: 'AVAILABLE' },
    { id: 'bat_ing06_a', ingredientId: 'ing_06', ingredientCode: 'ING-06', batchCode: 'ICE-A-101', remainingQty: 3200, expiresAt: addDays(referenceNow, 6), status: 'AVAILABLE' },
    { id: 'bat_ing07_a', ingredientId: 'ing_07', ingredientCode: 'ING-07', batchCode: 'CRS-A-101', remainingQty: 60, expiresAt: addDays(referenceNow, 3), status: 'AVAILABLE' },
    { id: 'bat_ing08_a', ingredientId: 'ing_08', ingredientCode: 'ING-08', batchCode: 'BTR-A-101', remainingQty: 2500, expiresAt: addDays(referenceNow, 12), status: 'AVAILABLE' },
    { id: 'bat_ing09_a', ingredientId: 'ing_09', ingredientCode: 'ING-09', batchCode: 'BRD-A-101', remainingQty: 80, expiresAt: addDays(referenceNow, 3), status: 'AVAILABLE' },
    { id: 'bat_ing10_a', ingredientId: 'ing_10', ingredientCode: 'ING-10', batchCode: 'FRY-A-101', remainingQty: 12000, expiresAt: addDays(referenceNow, 12), status: 'AVAILABLE' },
  ];

  // Hour template for 80 orders/day in WIB (UTC+7):
  // Morning 08-10: 28 (35%), Lunch 11-13: 20 (25%), Off-peak 14-16: 12 (15%), Evening 17-20: 20 (25%)
  const dailyHoursWib: number[] = [
    ...Array.from({ length: 10 }, () => 8),
    ...Array.from({ length: 10 }, () => 9),
    ...Array.from({ length: 8 }, () => 10),
    ...Array.from({ length: 8 }, () => 11),
    ...Array.from({ length: 7 }, () => 12),
    ...Array.from({ length: 5 }, () => 13),
    ...Array.from({ length: 4 }, () => 14),
    ...Array.from({ length: 4 }, () => 15),
    ...Array.from({ length: 4 }, () => 16),
    ...Array.from({ length: 6 }, () => 17),
    ...Array.from({ length: 6 }, () => 18),
    ...Array.from({ length: 5 }, () => 19),
    ...Array.from({ length: 3 }, () => 20),
  ];

  const orders: SeedOrder[] = [];
  let orderCounter = 0;
  let itemCounter = 0;

  // Build UTC midnight of referenceNow - 60 days so WIB hours map reliably
  const startDayUtc = new Date(
    Date.UTC(
      referenceNow.getUTCFullYear(),
      referenceNow.getUTCMonth(),
      referenceNow.getUTCDate() - 60,
      0,
      0,
      0
    )
  );

  for (let day = 0; day < 60; day++) {
    for (let slot = 0; slot < 80; slot++) {
      orderCounter++;
      const hourWib = dailyHoursWib[slot]!;
      const minute = (slot * 7 + day * 3) % 60;
      // Convert WIB (UTC+7) hour to UTC timestamp
      const orderedAt = new Date(
        startDayUtc.getTime() +
          day * 24 * 60 * 60 * 1000 +
          (hourWib - 7) * 60 * 60 * 1000 +
          minute * 60 * 1000
      );

      // 25 new-customer orders/day: slots 0..24
      // 16 of them contain M01 => 64.00% exact new-customer M01 share
      const isNewCustomer = slot < 25;
      const hasM01 =
        (isNewCustomer && slot < 16) || (!isNewCustomer && slot >= 25 && slot < 63);
      // Total M01 orders/day = 16 + 38 = 54 orders.
      // Give qty=2 on first 26 M01 orders so total M01 cups/day = 26*2 + 28*1 = 80 exact!
      const m01Qty = hasM01 ? (slot < 16 || (slot >= 25 && slot < 35) ? 2 : 1) : 0;

      const orderId = `ord_${String(orderCounter).padStart(5, '0')}`;
      const receiptId = `KRR-60D-${String(orderCounter).padStart(5, '0')}`;
      const items: SeedOrderItem[] = [];

      const pushItem = (menuCode: string, qty: number) => {
        itemCounter++;
        const m = menuByCode[menuCode]!;
        items.push({
          id: `oi_${String(itemCounter).padStart(6, '0')}`,
          orderId,
          menuId: m.id,
          menuCode,
          qty,
          unitPriceRp: m.basePriceRp,
          unitDiscountRp: 0,
          unitHppSnapshotRp: hppByCode[menuCode]!,
        });
      };

      if (hasM01) {
        pushItem('M01', m01Qty);
        // Attach rates to M01 (out of 54 M01 orders/day):
        // M03: 2/54 = 3.7% (<= 20%)
        if (slot === 0 || slot === 26) pushItem('M03', 1);
        // M04: 6/54 = 11.1% (<= 20%)
        if (slot >= 1 && slot <= 6) pushItem('M04', 1);
        // M05: 8/54 = 14.8% (<= 20%)
        if (slot >= 7 && slot <= 14) pushItem('M05', 1);
        // M12 Banana Bread: 16/54 = 29.6% (> 25%, high baseline attach rate control)
        if (slot >= 25 && slot < 41) pushItem('M12', 1);
      }

      // Non-M01 regular orders (slots 16..24 & 63..79 = 26 orders/day)
      // M02 Choco Milkshake: 10 cups/day (2.0 L/day)
      if (slot >= 16 && slot <= 24) pushItem('M02', 1);
      if (slot === 63) pushItem('M02', 1);

      // M06 Roti Bakar Susu: 10 portions/day (0.5 L/day)
      if (slot >= 64 && slot <= 73) pushItem('M06', 1);

      // M07 Matcha Latte: 10 cups/day (1.5 L/day)
      if (slot >= 63 && slot <= 72) pushItem('M07', 1);

      // M08 Americano (Star): 14 orders/day
      if (slot >= 66 && slot <= 79) pushItem('M08', 1);

      // M11 French Fries (Plowhorse, non-Traffic Driver: 18 orders/day = 22.5% penetration < 25%)
      if (slot >= 41 && slot <= 58) pushItem('M11', 1);

      // M09 Lemon Tea: 6 orders/day
      if (slot >= 74 && slot <= 79) pushItem('M09', 1);

      // M10 Chocolate Brownie (Puzzle): 4 orders/day
      if (slot >= 59 && slot <= 62) pushItem('M10', 1);

      // Guarantee every order has at least 1 item
      if (items.length === 0) {
        pushItem('M08', 1);
      }

      const totalNetRp = items.reduce(
        (acc, it) => acc + (it.unitPriceRp - it.unitDiscountRp) * it.qty,
        0
      );

      orders.push({
        id: orderId,
        receiptId,
        salesChannel: 'DIRECT_WEB',
        channelCommissionRate: 0,
        isNewCustomer,
        totalNetRp,
        totalDiscountRp: 0,
        orderedAt,
        items,
      });
    }
  }

  return { ingredients, batches, menus, recipes, orders };
}
