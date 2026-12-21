import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { generateGoldenDataset } from '../src/data/goldenDataset.js';

const prisma = new PrismaClient();

async function main() {
  const dataset = generateGoldenDataset();

  console.log(
    `Seeding Kopi Ruang Rasa: ${dataset.ingredients.length} ingredients, ${dataset.menus.length} menus, ${dataset.orders.length} orders...`
  );

  for (const ing of dataset.ingredients) {
    await prisma.ingredient.upsert({
      where: { code: ing.code },
      update: {
        name: ing.name,
        unit: ing.unit,
        currentUnitCostRp: ing.currentUnitCostRp,
        defaultShelfLifeDay: ing.defaultShelfLifeDay,
        isCritical: ing.isCritical,
      },
      create: ing,
    });
  }

  for (const m of dataset.menus) {
    await prisma.menu.upsert({
      where: { code: m.code },
      update: {
        name: m.name,
        category: m.category,
        basePriceRp: m.basePriceRp,
        otherCostRp: m.otherCostRp,
        packagingCostRp: m.packagingCostRp,
        packagingIncludedInHpp: m.packagingIncludedInHpp,
        productionMode: m.productionMode,
        prepTimeMinutes: m.prepTimeMinutes,
        isActive: m.isActive,
      },
      create: m,
    });
  }

  for (const r of dataset.recipes) {
    await prisma.menuRecipe.upsert({
      where: {
        menuId_ingredientId: {
          menuId: r.menuId,
          ingredientId: r.ingredientId,
        },
      },
      update: { qtyPerServing: r.qtyPerServing },
      create: {
        menuId: r.menuId,
        ingredientId: r.ingredientId,
        qtyPerServing: r.qtyPerServing,
      },
    });
  }

  for (const b of dataset.batches) {
    await prisma.ingredientBatch.upsert({
      where: { batchCode: b.batchCode },
      update: {
        remainingQty: b.remainingQty,
        expiresAt: b.expiresAt,
        status: b.status,
      },
      create: {
        id: b.id,
        ingredientId: b.ingredientId,
        batchCode: b.batchCode,
        remainingQty: b.remainingQty,
        expiresAt: b.expiresAt,
        status: b.status,
      },
    });
  }

  // Batch insert orders & order items cleanly if empty
  const existingOrders = await prisma.order.count();
  if (existingOrders === 0) {
    const chunkSize = 200;
    for (let i = 0; i < dataset.orders.length; i += chunkSize) {
      const slice = dataset.orders.slice(i, i + chunkSize);
      await prisma.order.createMany({
        data: slice.map((o) => ({
          id: o.id,
          receiptId: o.receiptId,
          salesChannel: o.salesChannel,
          channelCommissionRate: o.channelCommissionRate,
          isNewCustomer: o.isNewCustomer,
          totalNetRp: o.totalNetRp,
          totalDiscountRp: o.totalDiscountRp,
          orderedAt: o.orderedAt,
        })),
        skipDuplicates: true,
      });
      await prisma.orderItem.createMany({
        data: slice.flatMap((o) =>
          o.items.map((it) => ({
            id: it.id,
            orderId: it.orderId,
            menuId: it.menuId,
            qty: it.qty,
            unitPriceRp: it.unitPriceRp,
            unitDiscountRp: it.unitDiscountRp,
            unitHppSnapshotRp: it.unitHppSnapshotRp,
          }))
        ),
        skipDuplicates: true,
      });
    }
  }

  console.log('Seed completed.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
