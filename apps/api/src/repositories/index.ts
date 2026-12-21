import { PrismaClient } from '@prisma/client';
import { InMemoryStoreRepository } from './inMemoryRepository.js';
import { PrismaStoreRepository } from './prismaRepository.js';
import type { StoreRepository } from './types.js';

export * from './types.js';
export { InMemoryStoreRepository } from './inMemoryRepository.js';
export { PrismaStoreRepository } from './prismaRepository.js';

export function createStoreRepository(): StoreRepository {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && process.env.NODE_ENV !== 'test') {
    const prisma = new PrismaClient();
    return new PrismaStoreRepository(prisma);
  }
  return new InMemoryStoreRepository();
}
