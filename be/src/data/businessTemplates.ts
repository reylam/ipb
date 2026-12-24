import crypto from 'node:crypto';
import type { BusinessType } from '../shared/index.js';
import {
  generateGoldenDataset,
  type GoldenDataset,
  type SeedBatch,
  type SeedIngredient,
  type SeedMenu,
  type SeedMenuRecipe,
  type SeedOrder,
  type SeedOrderItem,
} from './goldenDataset.js';

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

interface TemplateSpec {
  ingredients: Omit<SeedIngredient, 'id'>[];
  menus: Omit<SeedMenu, 'id'>[];
  recipes: [string, string, number][]; // [menuCode, ingCode, qtyPerServing]
  batches: { ingCode: string; batchCode: string; remainingQty: number; dteDays: number }[];
  dailyOrders: number;
  anchorCode: string;
}

const BAKERY_SPEC: TemplateSpec = {
  ingredients: [
    { code: 'ING-01', name: 'Tepung Terigu Protein Tinggi', unit: 'g', currentUnitCostRp: 18, defaultShelfLifeDay: 30, isCritical: true },
    { code: 'ING-02', name: 'Butter Unsalted', unit: 'g', currentUnitCostRp: 180, defaultShelfLifeDay: 14, isCritical: true },
    { code: 'ING-03', name: 'Krim Kental (Whipping Cream)', unit: 'ml', currentUnitCostRp: 45, defaultShelfLifeDay: 3, isCritical: true },
    { code: 'ING-04', name: 'Cokelat Couverture', unit: 'g', currentUnitCostRp: 150, defaultShelfLifeDay: 21, isCritical: true },
    { code: 'ING-05', name: 'Susu UHT', unit: 'ml', currentUnitCostRp: 20, defaultShelfLifeDay: 5, isCritical: true },
    { code: 'ING-06', name: 'Telur Ayam', unit: 'pcs', currentUnitCostRp: 2000, defaultShelfLifeDay: 7, isCritical: true },
  ],
  menus: [
    { code: 'M01', name: 'Butter Croissant', category: 'MAIN_DRINK', basePriceRp: 22000, otherCostRp: 3500, packagingCostRp: 1000, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 3, isActive: true },
    { code: 'M02', name: 'Roti Sobek Cokelat', category: 'FOOD_SNACK', basePriceRp: 28000, otherCostRp: 4000, packagingCostRp: 1500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 4, isActive: true },
    { code: 'M03', name: 'Burnt Cheesecake Slice', category: 'DESSERT', basePriceRp: 32000, otherCostRp: 5500, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'SMALL_BATCH_ON_DEMAND', prepTimeMinutes: 2, isActive: true },
    { code: 'M04', name: 'Choux Cream Vanilla', category: 'DESSERT', basePriceRp: 18000, otherCostRp: 2500, packagingCostRp: 800, packagingIncludedInHpp: true, productionMode: 'SMALL_BATCH_ON_DEMAND', prepTimeMinutes: 2, isActive: true },
    { code: 'M05', name: 'Cinnamon Roll', category: 'FOOD_SNACK', basePriceRp: 20000, otherCostRp: 3200, packagingCostRp: 1000, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 3, isActive: true },
    { code: 'M06', name: 'Banana Muffin', category: 'FOOD_SNACK', basePriceRp: 16000, otherCostRp: 2800, packagingCostRp: 800, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 2, isActive: true },
    { code: 'M07', name: 'Es Kopi Susu Botol', category: 'ADD_ON', basePriceRp: 18000, otherCostRp: 4500, packagingCostRp: 1500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 1, isActive: true },
    { code: 'M08', name: 'Extra Butter Glaze', category: 'ADD_ON', basePriceRp: 6000, otherCostRp: 500, packagingCostRp: 300, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 1, isActive: true },
  ],
  recipes: [
    ['M01', 'ING-01', 120], ['M01', 'ING-02', 45], ['M01', 'ING-06', 1],
    ['M02', 'ING-01', 180], ['M02', 'ING-04', 45], ['M02', 'ING-05', 80],
    ['M03', 'ING-03', 140], ['M03', 'ING-06', 1], ['M03', 'ING-05', 50],
    ['M04', 'ING-03', 100], ['M04', 'ING-01', 60], ['M04', 'ING-06', 1],
    ['M05', 'ING-01', 110], ['M05', 'ING-02', 25], ['M05', 'ING-05', 60],
    ['M06', 'ING-01', 100], ['M06', 'ING-06', 1],
    ['M07', 'ING-05', 150],
    ['M08', 'ING-02', 12],
  ],
  batches: [
    { ingCode: 'ING-01', batchCode: 'TPG-01', remainingQty: 18000, dteDays: 20 },
    { ingCode: 'ING-02', batchCode: 'BTR-01', remainingQty: 6000, dteDays: 10 },
    { ingCode: 'ING-03', batchCode: 'KRM-01', remainingQty: 4500, dteDays: 1 }, // Intentional overstock candidate for fresh cream
    { ingCode: 'ING-04', batchCode: 'CKL-01', remainingQty: 3500, dteDays: 15 },
    { ingCode: 'ING-05', batchCode: 'UHT-01', remainingQty: 12000, dteDays: 4 },
    { ingCode: 'ING-06', batchCode: 'TLR-01', remainingQty: 180, dteDays: 5 },
  ],
  dailyOrders: 36,
  anchorCode: 'M01',
};

const FAST_CASUAL_SPEC: TemplateSpec = {
  ingredients: [
    { code: 'ING-01', name: 'Dada Ayam Fillet', unit: 'g', currentUnitCostRp: 55, defaultShelfLifeDay: 3, isCritical: true },
    { code: 'ING-02', name: 'Beras Pandan Wangi', unit: 'g', currentUnitCostRp: 16, defaultShelfLifeDay: 30, isCritical: true },
    { code: 'ING-03', name: 'Cabai Rawit Merah', unit: 'g', currentUnitCostRp: 80, defaultShelfLifeDay: 4, isCritical: true },
    { code: 'ING-04', name: 'Minyak Goreng', unit: 'ml', currentUnitCostRp: 20, defaultShelfLifeDay: 30, isCritical: true },
    { code: 'ING-05', name: 'Telur Ayam', unit: 'pcs', currentUnitCostRp: 2000, defaultShelfLifeDay: 7, isCritical: true },
    { code: 'ING-06', name: 'Daun Teh Hitam', unit: 'g', currentUnitCostRp: 120, defaultShelfLifeDay: 25, isCritical: true },
  ],
  menus: [
    { code: 'M01', name: 'Ayam Geprek Sambal Matah', category: 'MAIN_DRINK', basePriceRp: 24000, otherCostRp: 4000, packagingCostRp: 1500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 6, isActive: true },
    { code: 'M02', name: 'Rice Bowl Ayam Teriyaki', category: 'MAIN_DRINK', basePriceRp: 26000, otherCostRp: 4500, packagingCostRp: 1500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 6, isActive: true },
    { code: 'M03', name: 'Nasi Goreng Kampung', category: 'MAIN_DRINK', basePriceRp: 22000, otherCostRp: 3500, packagingCostRp: 1500, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 7, isActive: true },
    { code: 'M04', name: 'Kulit Ayam Krispi', category: 'FOOD_SNACK', basePriceRp: 14000, otherCostRp: 2200, packagingCostRp: 800, packagingIncludedInHpp: true, productionMode: 'SMALL_BATCH_ON_DEMAND', prepTimeMinutes: 4, isActive: true },
    { code: 'M05', name: 'Tahu Crispy Lada Garam', category: 'FOOD_SNACK', basePriceRp: 12000, otherCostRp: 3500, packagingCostRp: 700, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 4, isActive: true },
    { code: 'M06', name: 'Es Teh Manis', category: 'DESSERT', basePriceRp: 8000, otherCostRp: 1500, packagingCostRp: 600, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 1, isActive: true },
    { code: 'M07', name: 'Telur Ceplok Setengah Matang', category: 'ADD_ON', basePriceRp: 6000, otherCostRp: 300, packagingCostRp: 200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 2, isActive: true },
    { code: 'M08', name: 'Extra Sambal Korek', category: 'ADD_ON', basePriceRp: 5000, otherCostRp: 400, packagingCostRp: 200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 1, isActive: true },
  ],
  recipes: [
    ['M01', 'ING-01', 120], ['M01', 'ING-02', 180], ['M01', 'ING-03', 25], ['M01', 'ING-04', 40],
    ['M02', 'ING-01', 110], ['M02', 'ING-02', 180], ['M02', 'ING-04', 25],
    ['M03', 'ING-02', 200], ['M03', 'ING-05', 1], ['M03', 'ING-04', 30], ['M03', 'ING-03', 10],
    ['M04', 'ING-01', 70], ['M04', 'ING-04', 40],
    ['M05', 'ING-04', 30],
    ['M06', 'ING-06', 6],
    ['M07', 'ING-05', 1], ['M07', 'ING-04', 10],
    ['M08', 'ING-03', 20],
  ],
  batches: [
    { ingCode: 'ING-01', batchCode: 'AYM-01', remainingQty: 10000, dteDays: 2 },
    { ingCode: 'ING-02', batchCode: 'BRS-01', remainingQty: 25000, dteDays: 20 },
    { ingCode: 'ING-03', batchCode: 'CBI-01', remainingQty: 2500, dteDays: 3 },
    { ingCode: 'ING-04', batchCode: 'MYK-01', remainingQty: 15000, dteDays: 25 },
    { ingCode: 'ING-05', batchCode: 'TLR-01', remainingQty: 160, dteDays: 6 },
    { ingCode: 'ING-06', batchCode: 'TEH-01', remainingQty: 1200, dteDays: 20 },
  ],
  dailyOrders: 40,
  anchorCode: 'M01',
};

const BEVERAGE_SPEC: TemplateSpec = {
  ingredients: [
    { code: 'ING-01', name: 'Susu Segar', unit: 'ml', currentUnitCostRp: 22, defaultShelfLifeDay: 4, isCritical: true },
    { code: 'ING-02', name: 'Tapioca Boba', unit: 'g', currentUnitCostRp: 45, defaultShelfLifeDay: 2, isCritical: true },
    { code: 'ING-03', name: 'Bubuk Matcha', unit: 'g', currentUnitCostRp: 550, defaultShelfLifeDay: 21, isCritical: true },
    { code: 'ING-04', name: 'Sirup Gula Aren', unit: 'ml', currentUnitCostRp: 40, defaultShelfLifeDay: 14, isCritical: true },
    { code: 'ING-05', name: 'Sirup Mangga', unit: 'ml', currentUnitCostRp: 55, defaultShelfLifeDay: 21, isCritical: true },
    { code: 'ING-06', name: 'Krimer Cheese Foam', unit: 'g', currentUnitCostRp: 110, defaultShelfLifeDay: 7, isCritical: true },
  ],
  menus: [
    { code: 'M01', name: 'Brown Sugar Boba Milk', category: 'MAIN_DRINK', basePriceRp: 22000, otherCostRp: 4200, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 3, isActive: true },
    { code: 'M02', name: 'Matcha Cream Latte', category: 'MAIN_DRINK', basePriceRp: 26000, otherCostRp: 3500, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 3, isActive: true },
    { code: 'M03', name: 'Mango Fresh Tea', category: 'MAIN_DRINK', basePriceRp: 19000, otherCostRp: 3000, packagingCostRp: 1200, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 2, isActive: true },
    { code: 'M04', name: 'Croffle Original', category: 'FOOD_SNACK', basePriceRp: 18000, otherCostRp: 7200, packagingCostRp: 800, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 4, isActive: true },
    { code: 'M05', name: 'Mini Milk Pudding', category: 'DESSERT', basePriceRp: 12000, otherCostRp: 1800, packagingCostRp: 600, packagingIncludedInHpp: true, productionMode: 'SMALL_BATCH_ON_DEMAND', prepTimeMinutes: 2, isActive: true },
    { code: 'M06', name: 'Extra Boba Pearl', category: 'ADD_ON', basePriceRp: 6000, otherCostRp: 300, packagingCostRp: 0, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 1, isActive: true },
    { code: 'M07', name: 'Extra Cheese Foam', category: 'ADD_ON', basePriceRp: 7000, otherCostRp: 400, packagingCostRp: 0, packagingIncludedInHpp: true, productionMode: 'MADE_TO_ORDER', prepTimeMinutes: 1, isActive: true },
  ],
  recipes: [
    ['M01', 'ING-01', 160], ['M01', 'ING-02', 50], ['M01', 'ING-04', 30],
    ['M02', 'ING-01', 150], ['M02', 'ING-03', 10],
    ['M03', 'ING-05', 35],
    ['M05', 'ING-01', 150],
    ['M06', 'ING-02', 45],
    ['M07', 'ING-06', 25],
  ],
  batches: [
    { ingCode: 'ING-01', batchCode: 'SSU-01', remainingQty: 14000, dteDays: 2 },
    { ingCode: 'ING-02', batchCode: 'BBA-01', remainingQty: 3000, dteDays: 1 },
    { ingCode: 'ING-03', batchCode: 'MTC-01', remainingQty: 1200, dteDays: 18 },
    { ingCode: 'ING-04', batchCode: 'ARN-01', remainingQty: 5000, dteDays: 12 },
    { ingCode: 'ING-05', batchCode: 'MNG-01', remainingQty: 4000, dteDays: 16 },
    { ingCode: 'ING-06', batchCode: 'CHS-01', remainingQty: 2000, dteDays: 6 },
  ],
  dailyOrders: 40,
  anchorCode: 'M01',
};

function instantiateTemplate(
  spec: TemplateSpec,
  referenceNow: Date,
  idPrefix: string
): GoldenDataset {
  const uid = (p: string, idx: string | number) => `${idPrefix}_${p}_${idx}`;
  const ingredients: SeedIngredient[] = spec.ingredients.map((ing) => ({
    ...ing,
    id: uid('ing', ing.code),
  }));
  const ingByCode = Object.fromEntries(ingredients.map((i) => [i.code, i]));

  const menus: SeedMenu[] = spec.menus.map((m) => ({
    ...m,
    id: uid('menu', m.code),
  }));
  const menuByCode = Object.fromEntries(menus.map((m) => [m.code, m]));

  const recipes: SeedMenuRecipe[] = spec.recipes.map(([mCode, iCode, qty]) => ({
    menuId: menuByCode[mCode]!.id,
    menuCode: mCode,
    ingredientId: ingByCode[iCode]!.id,
    ingredientCode: iCode,
    qtyPerServing: qty,
  }));

  const batches: SeedBatch[] = spec.batches.map((b, idx) => ({
    id: uid('bat', idx),
    ingredientId: ingByCode[b.ingCode]!.id,
    ingredientCode: b.ingCode,
    batchCode: b.batchCode,
    remainingQty: b.remainingQty,
    expiresAt: addDays(referenceNow, b.dteDays),
    status: 'AVAILABLE',
  }));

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

  const orders: SeedOrder[] = [];
  const startDayUtc = new Date(
    Date.UTC(
      referenceNow.getUTCFullYear(),
      referenceNow.getUTCMonth(),
      referenceNow.getUTCDate() - 30,
      0,
      0,
      0
    )
  );
  let itemSeq = 0;

  for (let day = 0; day < 30; day++) {
    for (let slot = 0; slot < spec.dailyOrders; slot++) {
      const orderNum = day * spec.dailyOrders + slot + 1;
      const orderId = uid('ord', orderNum);
      const receiptId = `ORD-${idPrefix.slice(0, 4).toUpperCase()}-${String(orderNum).padStart(4, '0')}`;
      // Spread across WIB operating hours (09..20), ~15% off-peak 14..16
      const hourWib = 9 + ((slot * 3) % 12);
      const orderedAt = new Date(
        startDayUtc.getTime() +
          day * 24 * 60 * 60 * 1000 +
          (hourWib - 7) * 60 * 60 * 1000 +
          ((slot * 11) % 60) * 60 * 1000
      );
      const isNewCustomer = slot < Math.round(spec.dailyOrders * 0.35);
      const items: SeedOrderItem[] = [];
      const add = (code: string, qty = 1) => {
        const m = menuByCode[code];
        if (!m) return;
        itemSeq++;
        items.push({
          id: uid('oi', itemSeq),
          orderId,
          menuId: m.id,
          menuCode: code,
          qty,
          unitPriceRp: m.basePriceRp,
          unitDiscountRp: 0,
          unitHppSnapshotRp: hppByCode[code] ?? 0,
        });
      };

      const hasAnchor = slot < Math.round(spec.dailyOrders * 0.65);
      if (hasAnchor) {
        add(spec.anchorCode, slot % 3 === 0 ? 2 : 1);
        if (slot === 2 && menus[3]) add(menus[3].code, 1);
        if (slot === 4 && menus[4]) add(menus[4].code, 1);
      } else {
        const pick = menus[(slot + day) % menus.length]!;
        add(pick.code, 1);
        if (slot % 4 === 0 && menus[menus.length - 1]) {
          add(menus[menus.length - 1]!.code, 1);
        }
      }

      const totalNetRp = items.reduce(
        (acc, it) => acc + it.unitPriceRp * it.qty,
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

export function generateStarterCatalog(
  businessType: BusinessType,
  referenceNow: Date = new Date(),
  uniquePrefix?: string
): GoldenDataset {
  const prefix = uniquePrefix ?? crypto.randomBytes(3).toString('hex');
  if (businessType === 'CUSTOM') {
    return { ingredients: [], batches: [], menus: [], recipes: [], orders: [] };
  }
  if (businessType === 'COFFEE_SHOP') {
    const base = generateGoldenDataset(referenceNow);
    return {
      ingredients: base.ingredients.map((i) => ({ ...i, id: `${prefix}_${i.id}` })),
      batches: base.batches.map((b) => ({
        ...b,
        id: `${prefix}_${b.id}`,
        ingredientId: `${prefix}_${b.ingredientId}`,
      })),
      menus: base.menus.map((m) => ({ ...m, id: `${prefix}_${m.id}` })),
      recipes: base.recipes.map((r) => ({
        ...r,
        menuId: `${prefix}_${r.menuId}`,
        ingredientId: `${prefix}_${r.ingredientId}`,
      })),
      orders: base.orders.map((o) => ({
        ...o,
        id: `${prefix}_${o.id}`,
        items: o.items.map((it) => ({
          ...it,
          id: `${prefix}_${it.id}`,
          orderId: `${prefix}_${o.id}`,
          menuId: `${prefix}_${it.menuId}`,
        })),
      })),
    };
  }
  if (businessType === 'BAKERY_PASTRY') {
    return instantiateTemplate(BAKERY_SPEC, referenceNow, prefix);
  }
  if (businessType === 'FAST_CASUAL') {
    return instantiateTemplate(FAST_CASUAL_SPEC, referenceNow, prefix);
  }
  return instantiateTemplate(BEVERAGE_SPEC, referenceNow, prefix);
}
