import { PrismaClient } from '@prisma/client';
import { InMemoryStoreRepository } from './inMemoryRepository.js';
import { PrismaStoreRepository } from './prismaRepository.js';
import type { StoreRepository } from './types.js';

export * from './types.js';
export { InMemoryStoreRepository } from './inMemoryRepository.js';
export { PrismaStoreRepository } from './prismaRepository.js';

const globalForPrisma = globalThis as { __nalarisPrisma?: PrismaClient };

export function createStoreRepository(): StoreRepository {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && process.env.NODE_ENV !== 'test') {
    const prisma = globalForPrisma.__nalarisPrisma ?? new PrismaClient();
    globalForPrisma.__nalarisPrisma = prisma;
    return new PrismaStoreRepository(prisma);
  }
  return new InMemoryStoreRepository();
}
