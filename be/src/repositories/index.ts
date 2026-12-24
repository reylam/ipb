import { PrismaClient } from '@prisma/client';
import { CachedStoreRepository } from './cachedRepository.js';
import { InMemoryStoreRepository } from './inMemoryRepository.js';
import { PrismaStoreRepository } from './prismaRepository.js';
import type { StoreRepository } from './types.js';

export * from './types.js';
export { CachedStoreRepository } from './cachedRepository.js';
export { InMemoryStoreRepository } from './inMemoryRepository.js';
export { PrismaStoreRepository } from './prismaRepository.js';

const globalForPrisma = globalThis as { __nalarisPrisma?: PrismaClient };

const DEFAULT_CONNECTION_LIMIT = '5';
const DEFAULT_POOL_TIMEOUT = '20';

/**
 * Ensures Prisma's connection pool stays well within Supabase Session Pooler's
 * 15-client cap (pool_size: 15) and enables pgbouncer mode on port 6543.
 */
export function buildSafeDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', DEFAULT_CONNECTION_LIMIT);
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', DEFAULT_POOL_TIMEOUT);
    }
    if (
      parsed.hostname.includes('pooler.supabase.com') &&
      parsed.port === '6543' &&
      !parsed.searchParams.has('pgbouncer')
    ) {
      parsed.searchParams.set('pgbouncer', 'true');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function createStoreRepository(): StoreRepository {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && process.env.NODE_ENV !== 'test') {
    const safeUrl = buildSafeDatabaseUrl(databaseUrl);
    const prisma =
      globalForPrisma.__nalarisPrisma ??
      new PrismaClient({ datasources: { db: { url: safeUrl } } });
    globalForPrisma.__nalarisPrisma = prisma;
    return new CachedStoreRepository(new PrismaStoreRepository(prisma));
  }
  return new InMemoryStoreRepository();
}

export async function disconnectPrisma(): Promise<void> {
  const prisma = globalForPrisma.__nalarisPrisma;
  if (prisma) {
    await prisma.$disconnect();
    delete globalForPrisma.__nalarisPrisma;
  }
}
