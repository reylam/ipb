import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/auth.js';
import { PrismaStoreRepository } from '../src/repositories/prismaRepository.js';

const SEED_ACCOUNTS = [
  {
    email: 'kopi@nalaris.id',
    password: 'nalaris123',
    fullName: 'Raka Pratama',
    storeName: 'Kopi Ruang Rasa',
    storeSlug: 'kopi-ruang-rasa',
    businessType: 'COFFEE_SHOP' as const,
    city: 'Bogor',
  },
  {
    email: 'bakery@nalaris.id',
    password: 'nalaris123',
    fullName: 'Rani Wijaya',
    storeName: 'Roti Wangi Bakery',
    storeSlug: 'roti-wangi-bakery',
    businessType: 'BAKERY_PASTRY' as const,
    city: 'Bandung',
  },
];

async function main() {
  const prisma = new PrismaClient();
  const repo = new PrismaStoreRepository(prisma);

  try {
    for (const acc of SEED_ACCOUNTS) {
      const existing = await repo.findUserByEmail(acc.email);
      if (existing?.store) {
        console.log(`Skipped (already exists): ${acc.email} -> /toko/${existing.store.slug}`);
        continue;
      }
      const { store } = await repo.createUserWithStore({
        email: acc.email,
        passwordHash: hashPassword(acc.password),
        fullName: acc.fullName,
        storeName: acc.storeName,
        storeSlug: acc.storeSlug,
        businessType: acc.businessType,
        city: acc.city,
        includeStarterCatalog: true,
      });
      console.log(`Created: ${acc.email} / ${acc.password} -> ${store.name} (/toko/${store.slug})`);
    }
    console.log('Seed completed.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
