import { PrismaClient } from '@prisma/client';
import {
  computeFefoDeductionPlan,
  computeMenuHppRp,
  recalculateMode2ProjectionForQuota,
  SALES_CHANNEL_COMMISSIONS,
  validateHitlApprovalExecution,
  type AgentMode,
  type AgentRunStatus,
  type AgentTraceStep,
  type BatchStatus,
  type BusinessType,
  type PresetMode,
  type ProjectionResult,
  type RejectedCandidate,
  type RuleStatus,
  type SalesChannel,
  type WasteReasonCode,
} from '../shared/index.js';
import {
  listBatchWasteReasons,
  setBatchWasteReason,
} from '../services/wasteAnalyticsService.js';
import { generateStarterCatalog } from '../data/businessTemplates.js';
import {
  STOCK_EPSILON,
  StoreConflictError,
  StoreNotFoundError,
  buildLiveReceiptId,
  outOfStockError,
  type AgentRunRecord,
  type ApprovalRecord,
  type AtomicCheckoutInput,
  type AtomicCheckoutOutput,
  type BatchRecord,
  type BatchWasteLogRecord,
  InMemoryTelegramLinkStore,
  type TelegramLinkRecord,
  type CreateBatchInput,
  type CreateIngredientInput,
  type CreateMenuInput,
  type CreateUserWithStoreInput,
  type IngredientRecord,
  type MenuRecord,
  type OrderAnalyticsSummary,
  type OrderRecord,
  type PromoRuleRecord,
  type StagedProposedPayload,
  type StoreRecord,
  type StoreRepository,
  type UpsellRuleRecord,
  type UserRecord,
} from './types.js';

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

// Caching is centralized in CachedStoreRepository (be/src/repositories/cachedRepository.ts)
// to avoid redundant multi-layer TTL drift.
function cachedStoreRead<T>(_storeId: string, _key: string, loader: () => Promise<T>): Promise<T> {
  return loader();
}

function invalidateStoreReadCache(_storeId: string) {
  // Handled centrally by CachedStoreRepository.
}

const runStepOrder = new Map<string, number>();
const pendingToolTokens = new Map<string, number>();

/**
 * Multi-tenant PostgreSQL / Supabase repository powered by Prisma ORM (schema=labaloop).
 * Strictly scopes every domain query to `this.storeId`.
 */
const WASTE_REASON_CODES: readonly WasteReasonCode[] = [
  'OVER_ORDERING',
  'LOW_TRAFFIC',
  'STORAGE_ISSUE',
  'SUPPLIER_DEFECT',
  'OVER_PREP',
];

function isWasteReasonCode(value: string): value is WasteReasonCode {
  return (WASTE_REASON_CODES as readonly string[]).includes(value);
}

function isMissingWasteColumnError(err: unknown): boolean {
  const meta = (err as { meta?: { code?: string } } | null)?.meta;
  if (meta?.code === '42703') return true;
  const message = err instanceof Error ? err.message : String(err);
  return /42703|column "?(?:b.)?waste_(?:reason|note|logged_at)"? does not exist/i.test(message);
}

/** Cadangan per proses bila tabel telegram_links belum dibuat (prisma/sql/20261229_telegram_links.sql). */
const telegramFallback = new InMemoryTelegramLinkStore();

function isMissingTelegramTableError(err: unknown): boolean {
  const meta = (err as { meta?: { code?: string } } | null)?.meta;
  if (meta?.code === '42P01') return true;
  const message = err instanceof Error ? err.message : String(err);
  return /42P01|relation "?telegram_links"? does not exist/i.test(message);
}

let telegramTableWarned = false;
function warnTelegramTableMissing(): void {
  if (telegramTableWarned) return;
  telegramTableWarned = true;
  console.warn(
    '[Nalaris] Tabel telegram_links belum ada. Tautan Telegram disimpan sementara di memori. ' +
      'Jalankan prisma/sql/20261229_telegram_links.sql agar tersimpan permanen.'
  );
}

let wasteColumnsWarned = false;
function warnWasteColumnsMissing(): void {
  if (wasteColumnsWarned) return;
  wasteColumnsWarned = true;
  console.warn(
    '[Nalaris] Kolom waste_* belum ada di ingredient_batches. Alasan bahan terbuang disimpan sementara di memori. ' +
      'Jalankan prisma/sql/20261229_batch_waste_reason.sql agar tersimpan permanen.'
  );
}

export class PrismaStoreRepository implements StoreRepository {
  readonly kind = 'prisma' as const;
  readonly storeId: string;
  private activePreset: PresetMode = 'baseline_reset';

  constructor(private readonly prisma: PrismaClient, storeId = '') {
    this.storeId = storeId;
  }

  forStore(storeId: string): StoreRepository {
    return new PrismaStoreRepository(this.prisma, storeId);
  }

  async ping(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async createUserWithStore(
    input: CreateUserWithStoreInput
  ): Promise<{ user: UserRecord; store: StoreRecord }> {
    const emailNorm = input.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: emailNorm } });
    if (existing) {
      throw new StoreConflictError(
        'EMAIL_EXISTS',
        'Email sudah terdaftar. Silakan masuk dengan akun Anda.'
      );
    }

    const { user, store } = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: emailNorm,
          passwordHash: input.passwordHash,
          fullName: input.fullName,
          phone: input.phone ?? null,
        },
      });
      const createdStore = await tx.store.create({
        data: {
          ownerId: createdUser.id,
          name: input.storeName,
          slug: input.storeSlug,
          businessType: input.businessType,
          city: input.city ?? null,
        },
      });
      return { user: createdUser, store: createdStore };
    }, { maxWait: 10000, timeout: 20000 });

    if (input.includeStarterCatalog && input.businessType !== 'CUSTOM') {
      const ds = generateStarterCatalog(input.businessType, new Date(), store.id.slice(-6));
      if (ds.ingredients.length > 0) {
        await this.prisma.ingredient.createMany({
          data: ds.ingredients.map((i) => ({
            id: i.id,
            storeId: store.id,
            code: i.code,
            name: i.name,
            unit: i.unit,
            currentUnitCostRp: i.currentUnitCostRp,
            defaultShelfLifeDay: i.defaultShelfLifeDay,
            isCritical: i.isCritical,
          })),
        });
      }
      if (ds.menus.length > 0) {
        await this.prisma.menu.createMany({
          data: ds.menus.map((m) => ({
            id: m.id,
            storeId: store.id,
            code: m.code,
            name: m.name,
            category: m.category,
            basePriceRp: m.basePriceRp,
            otherCostRp: m.otherCostRp,
            packagingCostRp: m.packagingCostRp,
            packagingIncludedInHpp: m.packagingIncludedInHpp,
            productionMode: m.productionMode,
            prepTimeMinutes: m.prepTimeMinutes,
            isActive: m.isActive,
          })),
        });
      }
      if (ds.recipes.length > 0) {
        await this.prisma.menuRecipe.createMany({
          data: ds.recipes.map((r) => ({
            menuId: r.menuId,
            ingredientId: r.ingredientId,
            qtyPerServing: r.qtyPerServing,
          })),
        });
      }
      if (ds.batches.length > 0) {
        await this.prisma.ingredientBatch.createMany({
          data: ds.batches.map((b) => ({
            id: b.id,
            ingredientId: b.ingredientId,
            batchCode: b.batchCode,
            remainingQty: b.remainingQty,
            expiresAt: b.expiresAt,
            status: b.status,
          })),
        });
      }
      if (ds.orders.length > 0) {
        // Insert in chunks to stay comfortably within Supabase parameter limits
        const chunkSize = 400;
        for (let i = 0; i < ds.orders.length; i += chunkSize) {
          const slice = ds.orders.slice(i, i + chunkSize);
          await this.prisma.order.createMany({
            data: slice.map((o) => ({
              id: o.id,
              storeId: store.id,
              receiptId: o.receiptId,
              salesChannel: o.salesChannel,
              channelCommissionRate: o.channelCommissionRate,
              isNewCustomer: o.isNewCustomer,
              totalNetRp: o.totalNetRp,
              totalDiscountRp: o.totalDiscountRp,
              orderedAt: o.orderedAt,
            })),
          });
          await this.prisma.orderItem.createMany({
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
          });
        }
      }
    }

    return { user, store };
  }

  async findUserByEmail(
    email: string
  ): Promise<(UserRecord & { store: StoreRecord | null }) | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { stores: { orderBy: { createdAt: 'asc' }, take: 1 } },
    });
    if (!user) return null;
    const { stores, ...rest } = user;
    return { ...rest, store: stores[0] ?? null };
  }

  async findUserById(
    userId: string
  ): Promise<(UserRecord & { store: StoreRecord | null }) | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { stores: { orderBy: { createdAt: 'asc' }, take: 1 } },
    });
    if (!user) return null;
    const { stores, ...rest } = user;
    return { ...rest, store: stores[0] ?? null };
  }

  async getStoreById(storeId: string): Promise<StoreRecord | null> {
    return this.prisma.store.findUnique({ where: { id: storeId } });
  }

  async getStoreBySlug(slug: string): Promise<StoreRecord | null> {
    return this.prisma.store.findUnique({ where: { slug } });
  }

  async listStoreIds(): Promise<string[]> {
    const rows = await this.prisma.store.findMany({ select: { id: true }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => r.id);
  }

  private async withTelegramTable<T>(run: () => Promise<T>, fallback: () => T): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if (!isMissingTelegramTableError(err)) throw err;
      warnTelegramTableMissing();
      return fallback();
    }
  }

  async getTelegramLink(storeId: string): Promise<TelegramLinkRecord | null> {
    return this.withTelegramTable(
      async () => {
        const rows = await this.prisma.$queryRaw<
          { chat_id: string | null; username: string | null; linked_at: Date | null }[]
        >`SELECT chat_id, username, linked_at FROM telegram_links WHERE store_id = ${storeId}`;
        const row = rows[0];
        return row ? { storeId, chatId: row.chat_id, username: row.username, linkedAt: row.linked_at } : null;
      },
      () => telegramFallback.get(storeId)
    );
  }

  async saveTelegramLinkToken(storeId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.withTelegramTable(
      async () => {
        await this.prisma.$executeRaw`
          INSERT INTO telegram_links (store_id, link_token_hash, link_expires_at, updated_at)
          VALUES (${storeId}, ${tokenHash}, ${expiresAt}, NOW())
          ON CONFLICT (store_id) DO UPDATE
          SET link_token_hash = EXCLUDED.link_token_hash,
              link_expires_at = EXCLUDED.link_expires_at,
              updated_at = NOW()
        `;
      },
      () => telegramFallback.saveToken(storeId, tokenHash, expiresAt)
    );
  }

  async consumeTelegramLinkToken(
    tokenHash: string,
    chatId: string,
    username: string | null
  ): Promise<string | null> {
    return this.withTelegramTable(
      () =>
        this.prisma.$transaction(async (tx) => {
          const found = await tx.$queryRaw<{ store_id: string }[]>`
            SELECT store_id FROM telegram_links
            WHERE link_token_hash = ${tokenHash} AND link_expires_at > NOW()
            FOR UPDATE
          `;
          const storeId = found[0]?.store_id;
          if (!storeId) return null;
          // Satu chat hanya boleh tertaut ke satu toko.
          await tx.$executeRaw`
            UPDATE telegram_links SET chat_id = NULL, linked_at = NULL, updated_at = NOW()
            WHERE chat_id = ${chatId} AND store_id <> ${storeId}
          `;
          await tx.$executeRaw`
            UPDATE telegram_links
            SET chat_id = ${chatId}, username = ${username}, linked_at = NOW(),
                link_token_hash = NULL, link_expires_at = NULL, updated_at = NOW()
            WHERE store_id = ${storeId}
          `;
          return storeId;
        }),
      () => telegramFallback.consume(tokenHash, chatId, username)
    );
  }

  async findStoreIdByTelegramChat(chatId: string): Promise<string | null> {
    return this.withTelegramTable(
      async () => {
        const rows = await this.prisma.$queryRaw<{ store_id: string }[]>`
          SELECT store_id FROM telegram_links WHERE chat_id = ${chatId}
        `;
        return rows[0]?.store_id ?? null;
      },
      () => telegramFallback.findByChat(chatId)
    );
  }

  async deleteTelegramLink(storeId: string): Promise<void> {
    await this.withTelegramTable(
      async () => {
        await this.prisma.$executeRaw`DELETE FROM telegram_links WHERE store_id = ${storeId}`;
      },
      () => telegramFallback.delete(storeId)
    );
  }

  async updateStore(
    storeId: string,
    patch: Partial<{ name: string; businessType: BusinessType; city: string | null }>
  ): Promise<StoreRecord> {
    return this.prisma.store.update({
      where: { id: storeId },
      data: patch,
    });
  }

  async createIngredient(input: CreateIngredientInput): Promise<IngredientRecord> {
    const existingCount = await this.prisma.ingredient.count({
      where: { storeId: this.storeId },
    });
    const code =
      input.code?.trim().toUpperCase() ||
      `ING-${String(existingCount + 1).padStart(2, '0')}`;
    const dup = await this.prisma.ingredient.findUnique({
      where: { storeId_code: { storeId: this.storeId, code } },
    });
    if (dup) {
      throw new StoreConflictError('DUPLICATE_CODE', `Kode bahan ${code} sudah dipakai.`);
    }

    const ing = await this.prisma.ingredient.create({
      data: {
        storeId: this.storeId,
        code,
        name: input.name,
        unit: input.unit,
        currentUnitCostRp: input.currentUnitCostRp,
        defaultShelfLifeDay: input.defaultShelfLifeDay,
        isCritical: input.isCritical,
        priceHistory: {
          create: {
            unitCostRp: input.currentUnitCostRp,
            sourceLabel: 'INITIAL',
          },
        },
      },
    });

    if (input.initialStockQty && input.initialStockQty > 0) {
      await this.prisma.ingredientBatch.create({
        data: {
          ingredientId: ing.id,
          batchCode: `${ing.code}-INIT-${Date.now().toString().slice(-4)}`,
          remainingQty: input.initialStockQty,
          expiresAt: addDays(
            new Date(),
            input.initialDteDays ?? input.defaultShelfLifeDay
          ),
          status: 'AVAILABLE',
        },
      });
    }

    invalidateStoreReadCache(this.storeId);
    return ing;
  }

  async updateIngredient(
    id: string,
    patch: Partial<{
      name: string;
      unit: string;
      currentUnitCostRp: number;
      defaultShelfLifeDay: number;
      isCritical: boolean;
    }>
  ): Promise<IngredientRecord> {
    const existing = await this.prisma.ingredient.findFirst({
      where: { id, storeId: this.storeId },
    });
    if (!existing) {
      throw new StoreNotFoundError('INGREDIENT_NOT_FOUND', 'Bahan tidak ditemukan.');
    }
    const updated = await this.prisma.ingredient.update({
      where: { id },
      data: patch,
    });
    if (
      patch.currentUnitCostRp !== undefined &&
      patch.currentUnitCostRp !== existing.currentUnitCostRp
    ) {
      await this.prisma.ingredientPriceHistory.create({
        data: {
          ingredientId: id,
          unitCostRp: patch.currentUnitCostRp,
          sourceLabel: 'OWNER_UPDATE',
        },
      });
    }
    invalidateStoreReadCache(this.storeId);
    return updated;
  }

  async deleteIngredient(id: string): Promise<void> {
    const existing = await this.prisma.ingredient.findFirst({
      where: { id, storeId: this.storeId },
    });
    if (!existing) {
      throw new StoreNotFoundError('INGREDIENT_NOT_FOUND', 'Bahan tidak ditemukan.');
    }
    await this.prisma.ingredient.delete({ where: { id } });
    invalidateStoreReadCache(this.storeId);
  }

  async createBatch(input: CreateBatchInput): Promise<BatchRecord> {
    const ing = await this.prisma.ingredient.findFirst({
      where: { id: input.ingredientId, storeId: this.storeId },
    });
    if (!ing) {
      throw new StoreNotFoundError('INGREDIENT_NOT_FOUND', 'Bahan tidak ditemukan.');
    }
    const row = await this.prisma.ingredientBatch.create({
      data: {
        ingredientId: ing.id,
        batchCode:
          input.batchCode?.trim() ||
          `${ing.code}-${Date.now().toString().slice(-5)}`,
        remainingQty: input.remainingQty,
        expiresAt: input.expiresAt,
        status: input.expiresAt.getTime() > Date.now() ? 'AVAILABLE' : 'EXPIRED_BLOCKED',
      },
      include: { ingredient: { select: { code: true } } },
    });
    invalidateStoreReadCache(this.storeId);
    return {
      id: row.id,
      ingredientId: row.ingredientId,
      ingredientCode: row.ingredient.code,
      batchCode: row.batchCode,
      remainingQty: row.remainingQty,
      expiresAt: row.expiresAt,
      status: row.status,
      verifiedAt: row.verifiedAt,
    };
  }

  async createMenu(input: CreateMenuInput): Promise<MenuRecord> {
    const existingCount = await this.prisma.menu.count({
      where: { storeId: this.storeId },
    });
    const code =
      input.code?.trim().toUpperCase() ||
      `M${String(existingCount + 1).padStart(2, '0')}`;
    const dup = await this.prisma.menu.findUnique({
      where: { storeId_code: { storeId: this.storeId, code } },
    });
    if (dup) {
      throw new StoreConflictError('DUPLICATE_CODE', `Kode menu ${code} sudah dipakai.`);
    }

    const storeIngs = await this.prisma.ingredient.findMany({
      where: { storeId: this.storeId },
    });
    const ingByCode = new Map(storeIngs.map((i) => [i.code, i]));

    const menu = await this.prisma.menu.create({
      data: {
        storeId: this.storeId,
        code,
        name: input.name,
        category: input.category,
        basePriceRp: input.basePriceRp,
        otherCostRp: input.otherCostRp,
        packagingCostRp: input.packagingCostRp,
        packagingIncludedInHpp: input.packagingIncludedInHpp,
        productionMode: input.productionMode,
        prepTimeMinutes: input.prepTimeMinutes,
        isActive: input.isActive,
        recipes: {
          create: input.recipes
            .map((r) => {
              const ing = ingByCode.get(r.ingredientCode);
              return ing
                ? { ingredientId: ing.id, qtyPerServing: r.qtyPerServing }
                : null;
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x)),
        },
      },
      include: { recipes: { include: { ingredient: { select: { code: true } } } } },
    });

    invalidateStoreReadCache(this.storeId);
    return {
      id: menu.id,
      code: menu.code,
      name: menu.name,
      category: menu.category,
      basePriceRp: menu.basePriceRp,
      otherCostRp: menu.otherCostRp,
      packagingCostRp: menu.packagingCostRp,
      packagingIncludedInHpp: menu.packagingIncludedInHpp,
      productionMode: menu.productionMode,
      prepTimeMinutes: menu.prepTimeMinutes,
      isActive: menu.isActive,
      recipes: menu.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        ingredientCode: r.ingredient.code,
        qtyPerServing: r.qtyPerServing,
      })),
    };
  }

  async updateMenu(id: string, patch: Partial<CreateMenuInput>): Promise<MenuRecord> {
    const existing = await this.prisma.menu.findFirst({
      where: { id, storeId: this.storeId },
    });
    if (!existing) {
      throw new StoreNotFoundError('MENU_NOT_FOUND', 'Menu tidak ditemukan.');
    }

    const { recipes, code: _code, ...data } = patch;
    if (recipes !== undefined) {
      const storeIngs = await this.prisma.ingredient.findMany({
        where: { storeId: this.storeId },
      });
      const ingByCode = new Map(storeIngs.map((i) => [i.code, i]));
      await this.prisma.menuRecipe.deleteMany({ where: { menuId: id } });
      await this.prisma.menuRecipe.createMany({
        data: recipes
          .map((r) => {
            const ing = ingByCode.get(r.ingredientCode);
            return ing
              ? { menuId: id, ingredientId: ing.id, qtyPerServing: r.qtyPerServing }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x)),
      });
    }

    const menu = await this.prisma.menu.update({
      where: { id },
      data,
      include: { recipes: { include: { ingredient: { select: { code: true } } } } },
    });

    invalidateStoreReadCache(this.storeId);
    return {
      id: menu.id,
      code: menu.code,
      name: menu.name,
      category: menu.category,
      basePriceRp: menu.basePriceRp,
      otherCostRp: menu.otherCostRp,
      packagingCostRp: menu.packagingCostRp,
      packagingIncludedInHpp: menu.packagingIncludedInHpp,
      productionMode: menu.productionMode,
      prepTimeMinutes: menu.prepTimeMinutes,
      isActive: menu.isActive,
      recipes: menu.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        ingredientCode: r.ingredient.code,
        qtyPerServing: r.qtyPerServing,
      })),
    };
  }

  async deleteMenu(id: string): Promise<void> {
    const existing = await this.prisma.menu.findFirst({
      where: { id, storeId: this.storeId },
    });
    if (!existing) {
      throw new StoreNotFoundError('MENU_NOT_FOUND', 'Menu tidak ditemukan.');
    }
    await this.prisma.menu.delete({ where: { id } });
    invalidateStoreReadCache(this.storeId);
  }

  async importOrders(
    orders: {
      receiptId: string;
      salesChannel: SalesChannel;
      isNewCustomer: boolean;
      orderedAt: Date;
      items: { menuCode: string; qty: number }[];
    }[]
  ): Promise<{ importedOrders: number; importedItems: number; skippedReceipts: number }> {
    const [menus, ingredients, existingOrders] = await Promise.all([
      this.getMenus(),
      this.getIngredients(),
      this.prisma.order.findMany({
        where: { storeId: this.storeId, receiptId: { in: orders.map((o) => o.receiptId) } },
        select: { receiptId: true },
      }),
    ]);

    const menuByCode = new Map(menus.map((m) => [m.code, m]));
    const costByCode = Object.fromEntries(ingredients.map((i) => [i.code, i.currentUnitCostRp]));
    const existingSet = new Set(existingOrders.map((o) => o.receiptId));

    let importedOrders = 0;
    let importedItems = 0;
    let skippedReceipts = 0;

    for (const o of orders) {
      if (existingSet.has(o.receiptId)) {
        skippedReceipts += 1;
        continue;
      }

      const itemsData = o.items
        .map((it) => {
          const menu = menuByCode.get(it.menuCode);
          if (!menu) return null;
          const recipeCost = menu.recipes.reduce(
            (sum, r) => sum + r.qtyPerServing * (costByCode[r.ingredientCode] ?? 0),
            0
          );
          const hpp = Math.round(
            recipeCost + menu.otherCostRp + (menu.packagingIncludedInHpp ? menu.packagingCostRp : 0)
          );
          return {
            menuId: menu.id,
            qty: it.qty,
            unitPriceRp: menu.basePriceRp,
            unitDiscountRp: 0,
            unitHppSnapshotRp: hpp,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (itemsData.length === 0) {
        skippedReceipts += 1;
        continue;
      }

      const totalNetRp = itemsData.reduce((s, it) => s + it.unitPriceRp * it.qty, 0);
      await this.prisma.order.create({
        data: {
          storeId: this.storeId,
          receiptId: o.receiptId,
          salesChannel: o.salesChannel,
          channelCommissionRate: o.salesChannel === 'DIRECT_WEB' ? 0 : 0.2,
          isNewCustomer: o.isNewCustomer,
          totalNetRp,
          totalDiscountRp: 0,
          orderedAt: o.orderedAt,
          items: { create: itemsData },
        },
      });
      existingSet.add(o.receiptId);
      importedOrders += 1;
      importedItems += itemsData.reduce((s, it) => s + it.qty, 0);
    }

    invalidateStoreReadCache(this.storeId);
    return { importedOrders, importedItems, skippedReceipts };
  }

  async getActivePreset(): Promise<PresetMode> {
    return this.activePreset;
  }

  async loadPreset(
    mode: PresetMode,
    options?: { clearFeedbackMemory?: boolean }
  ): Promise<{ preset: PresetMode; activeMilkCostRp: number; activeMilkStockMl: number }> {
    const now = new Date();
    const milk = await this.prisma.ingredient.findFirst({
      where: { storeId: this.storeId, code: 'ING-01' },
    });
    const m01 = await this.prisma.menu.findFirst({
      where: { storeId: this.storeId, code: 'M01' },
    });
    if (!milk || !m01) {
      return { preset: mode, activeMilkCostRp: 0, activeMilkStockMl: 0 };
    }

    await this.prisma.$transaction(async (tx) => {
      if (options?.clearFeedbackMemory) {
        await tx.promoRule.deleteMany({ where: { storeId: this.storeId } });
        await tx.upsellRule.deleteMany({ where: { storeId: this.storeId } });
        await tx.approvalRequest.deleteMany({ where: { storeId: this.storeId } });
        await tx.agentRun.deleteMany({ where: { storeId: this.storeId } });
      } else {
        await tx.promoRule.updateMany({
          where: { storeId: this.storeId, status: 'ACTIVE' },
          data: { status: 'PAUSED' },
        });
        await tx.upsellRule.updateMany({
          where: { storeId: this.storeId, status: 'ACTIVE' },
          data: { status: 'PAUSED' },
        });
      }

      if (mode === 'mode_1_cost_spike') {
        await tx.ingredient.update({
          where: { id: milk.id },
          data: { currentUnitCostRp: 24 },
        });
        await tx.promoRule.create({
          data: {
            storeId: this.storeId,
            ruleType: 'VOUCHER_FLAT',
            targetMenuId: m01.id,
            title: `Voucher ${m01.name}`,
            discountAmountRp: 4800,
            activeStartHour: 0,
            activeEndHour: 24,
            status: 'ACTIVE',
          },
        });
      } else if (mode === 'mode_2_overstock') {
        await tx.ingredient.update({
          where: { id: milk.id },
          data: { currentUnitCostRp: 20 },
        });
        const usageRows = await tx.$queryRaw<{ avg_daily_ml: number }[]>`
          SELECT COALESCE(ROUND(SUM(oi.qty * mr.qty_per_serving) / 60.0), 16000)::int AS avg_daily_ml
          FROM order_items oi
          JOIN menu_recipes mr ON mr.menu_id = oi.menu_id
          WHERE mr.ingredient_id = ${milk.id}
        `;
        const targetMilkStockMl = (usageRows[0]?.avg_daily_ml ?? 16000) + 6000;
        await tx.ingredientBatch.updateMany({
          where: { ingredientId: milk.id, status: 'AVAILABLE' },
          data: { remainingQty: targetMilkStockMl, expiresAt: addDays(now, 1) },
        });
      } else {
        await tx.ingredient.update({
          where: { id: milk.id },
          data: { currentUnitCostRp: 20 },
        });
      }
    }, { maxWait: 10000, timeout: 20000 });

    this.activePreset = mode;
    invalidateStoreReadCache(this.storeId);
    return {
      preset: mode,
      activeMilkCostRp: mode === 'mode_1_cost_spike' ? 24000 : 20000,
      activeMilkStockMl: 0,
    };
  }

  async getIngredients(): Promise<IngredientRecord[]> {
    return cachedStoreRead(this.storeId, 'ingredients', () =>
      this.prisma.ingredient.findMany({
        where: { storeId: this.storeId },
        orderBy: { code: 'asc' },
      })
    );
  }

  async getBatches(ingredientCode?: string): Promise<BatchRecord[]> {
    const all = await cachedStoreRead(this.storeId, 'batches', async () => {
      const rows = await this.prisma.ingredientBatch.findMany({
        where: { ingredient: { storeId: this.storeId } },
        include: { ingredient: { select: { code: true } } },
        orderBy: { expiresAt: 'asc' },
      });
      return rows.map((r) => ({
        id: r.id,
        ingredientId: r.ingredientId,
        ingredientCode: r.ingredient.code,
        batchCode: r.batchCode,
        remainingQty: r.remainingQty,
        expiresAt: r.expiresAt,
        status: r.status,
        verifiedAt: r.verifiedAt,
      }));
    });
    return ingredientCode ? all.filter((b) => b.ingredientCode === ingredientCode) : all;
  }

  async getMenus(): Promise<MenuRecord[]> {
    return cachedStoreRead(this.storeId, 'menus', async () => {
      const rows = await this.prisma.menu.findMany({
        where: { storeId: this.storeId },
        include: {
          recipes: { include: { ingredient: { select: { code: true } } } },
        },
        orderBy: { code: 'asc' },
      });
      return rows.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        category: m.category,
        basePriceRp: m.basePriceRp,
        otherCostRp: m.otherCostRp,
        packagingCostRp: m.packagingCostRp,
        packagingIncludedInHpp: m.packagingIncludedInHpp,
        productionMode: m.productionMode,
        prepTimeMinutes: m.prepTimeMinutes,
        isActive: m.isActive,
        recipes: m.recipes.map((r) => ({
          ingredientId: r.ingredientId,
          ingredientCode: r.ingredient.code,
          qtyPerServing: r.qtyPerServing,
        })),
      }));
    });
  }

  async getOrders(): Promise<OrderRecord[]> {
    return cachedStoreRead(this.storeId, 'orders', async () => {
      const [menuRows, rows] = await Promise.all([
        this.prisma.menu.findMany({
          where: { storeId: this.storeId },
          select: { id: true, code: true },
        }),
        this.prisma.order.findMany({
          where: { storeId: this.storeId },
          select: {
            id: true,
            receiptId: true,
            salesChannel: true,
            channelCommissionRate: true,
            isNewCustomer: true,
            totalNetRp: true,
            totalDiscountRp: true,
            orderedAt: true,
            items: {
              select: {
                menuId: true,
                qty: true,
                unitPriceRp: true,
                unitDiscountRp: true,
                unitHppSnapshotRp: true,
              },
            },
          },
          orderBy: { orderedAt: 'desc' },
        }),
      ]);

      const menuCodeById = new Map(menuRows.map((m) => [m.id, m.code]));
      return rows.map((o) => ({
        id: o.id,
        receiptId: o.receiptId,
        salesChannel: o.salesChannel,
        channelCommissionRate: o.channelCommissionRate,
        isNewCustomer: o.isNewCustomer,
        totalNetRp: o.totalNetRp,
        totalDiscountRp: o.totalDiscountRp,
        orderedAt: o.orderedAt,
        items: o.items.map((it) => ({
          menuId: it.menuId,
          menuCode: menuCodeById.get(it.menuId) ?? it.menuId,
          qty: it.qty,
          unitPriceRp: it.unitPriceRp,
          unitDiscountRp: it.unitDiscountRp,
          unitHppSnapshotRp: it.unitHppSnapshotRp,
        })),
      }));
    });
  }

  async getOrderAnalyticsSummary(): Promise<OrderAnalyticsSummary> {
    const [totalsRows, menuRows] = await Promise.all([
      this.prisma.$queryRaw<
        {
          total_orders: bigint | number;
          total_new_cust: bigint | number;
          day_span: number | null;
        }[]
      >`
        SELECT
          COUNT(*)::bigint AS total_orders,
          COUNT(*) FILTER (WHERE is_new_customer = true)::bigint AS total_new_cust,
          CASE
            WHEN COUNT(*) > 0 THEN GREATEST(
              1,
              LEAST(60, ROUND(EXTRACT(EPOCH FROM (MAX(ordered_at) - MIN(ordered_at))) / 86400.0))
            )::int
            ELSE 60
          END AS day_span
        FROM orders
        WHERE store_id = ${this.storeId}
      `,
      this.prisma.$queryRaw<
        {
          menu_code: string;
          qty_sold: bigint | number;
          orders_with_menu: bigint | number;
          new_cust_orders: bigint | number;
          co_purchase_orders: bigint | number;
        }[]
      >`
        WITH order_menu_counts AS (
          SELECT
            oi.order_id,
            COUNT(DISTINCT oi.menu_id) AS distinct_menus
          FROM order_items oi
          INNER JOIN orders o ON o.id = oi.order_id
          WHERE o.store_id = ${this.storeId}
          GROUP BY oi.order_id
        )
        SELECT
          m.code AS menu_code,
          SUM(oi.qty)::bigint AS qty_sold,
          COUNT(DISTINCT o.id)::bigint AS orders_with_menu,
          COUNT(DISTINCT o.id) FILTER (WHERE o.is_new_customer = true)::bigint AS new_cust_orders,
          COUNT(DISTINCT o.id) FILTER (WHERE omc.distinct_menus > 1)::bigint AS co_purchase_orders
        FROM order_items oi
        INNER JOIN orders o ON o.id = oi.order_id
        INNER JOIN menus m ON m.id = oi.menu_id
        INNER JOIN order_menu_counts omc ON omc.order_id = oi.order_id
        WHERE o.store_id = ${this.storeId}
        GROUP BY m.code
      `,
    ]);

    const totals = totalsRows[0];
    const byMenu: OrderAnalyticsSummary['byMenu'] = {};
    for (const r of menuRows) {
      byMenu[r.menu_code] = {
        menuCode: r.menu_code,
        qtySold: Number(r.qty_sold),
        ordersWithMenu: Number(r.orders_with_menu),
        newCustOrdersWithMenu: Number(r.new_cust_orders),
        coPurchaseOrdersWithMenu: Number(r.co_purchase_orders),
      };
    }

    return {
      totalOrders: Number(totals?.total_orders ?? 0),
      totalNewCustOrders: Number(totals?.total_new_cust ?? 0),
      daySpan: Number(totals?.day_span ?? 60),
      byMenu,
    };
  }

  async getPromoRules(statuses?: RuleStatus[]): Promise<PromoRuleRecord[]> {
    const rows = await this.prisma.promoRule.findMany({
      where: {
        storeId: this.storeId,
        ...(statuses ? { status: { in: statuses } } : {}),
      },
      include: { targetMenu: { select: { code: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      approvalId: r.approvalId,
      ruleType: r.ruleType,
      targetMenuId: r.targetMenuId,
      targetMenuCode: r.targetMenu?.code ?? null,
      title: r.title,
      discountAmountRp: r.discountAmountRp,
      activeStartHour: r.activeStartHour,
      activeEndHour: r.activeEndHour,
      status: r.status,
      createdAt: r.createdAt,
    }));
  }

  async getUpsellRules(statuses?: RuleStatus[]): Promise<UpsellRuleRecord[]> {
    const rows = await this.prisma.upsellRule.findMany({
      where: {
        storeId: this.storeId,
        ...(statuses ? { status: { in: statuses } } : {}),
      },
      include: {
        anchorMenu: { select: { code: true } },
        upsellMenu: { select: { code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      approvalId: r.approvalId,
      anchorMenuId: r.anchorMenuId,
      anchorMenuCode: r.anchorMenu.code,
      upsellMenuId: r.upsellMenuId,
      upsellMenuCode: r.upsellMenu.code,
      upsellMenuName: r.upsellMenu.name,
      title: r.title,
      promoPriceRp: r.promoPriceRp,
      maxQuota: r.maxQuota,
      usedQuota: r.usedQuota,
      activeStartHour: r.activeStartHour,
      activeEndHour: r.activeEndHour,
      status: r.status,
      createdAt: r.createdAt,
    }));
  }

  async updateRuleStatus(
    kind: 'promo' | 'upsell',
    ruleId: string,
    status: 'ACTIVE' | 'PAUSED'
  ): Promise<PromoRuleRecord | UpsellRuleRecord> {
    if (kind === 'promo') {
      const existing = await this.prisma.promoRule.findFirst({
        where: { id: ruleId, storeId: this.storeId },
      });
      if (!existing) {
        throw new StoreNotFoundError('RULE_NOT_FOUND', 'Aturan promo tidak ditemukan.');
      }
      const updated = await this.prisma.promoRule.update({
        where: { id: ruleId },
        data: { status },
        include: { targetMenu: { select: { code: true } } },
      });
      return {
        id: updated.id,
        approvalId: updated.approvalId,
        ruleType: updated.ruleType,
        targetMenuId: updated.targetMenuId,
        targetMenuCode: updated.targetMenu?.code ?? null,
        title: updated.title,
        discountAmountRp: updated.discountAmountRp,
        activeStartHour: updated.activeStartHour,
        activeEndHour: updated.activeEndHour,
        status: updated.status,
        createdAt: updated.createdAt,
      };
    }

    const existing = await this.prisma.upsellRule.findFirst({
      where: { id: ruleId, storeId: this.storeId },
    });
    if (!existing) {
      throw new StoreNotFoundError('RULE_NOT_FOUND', 'Aturan upsell tidak ditemukan.');
    }
    const updated = await this.prisma.upsellRule.update({
      where: { id: ruleId },
      data: { status },
      include: {
        anchorMenu: { select: { code: true } },
        upsellMenu: { select: { code: true, name: true } },
      },
    });
    return {
      id: updated.id,
      approvalId: updated.approvalId,
      anchorMenuId: updated.anchorMenuId,
      anchorMenuCode: updated.anchorMenu.code,
      upsellMenuId: updated.upsellMenuId,
      upsellMenuCode: updated.upsellMenu.code,
      upsellMenuName: updated.upsellMenu.name,
      title: updated.title,
      promoPriceRp: updated.promoPriceRp,
      maxQuota: updated.maxQuota,
      usedQuota: updated.usedQuota,
      activeStartHour: updated.activeStartHour,
      activeEndHour: updated.activeEndHour,
      status: updated.status,
      createdAt: updated.createdAt,
    };
  }

  /**
   * Log akar masalah bahan terbuang disimpan di kolom waste_* tabel ingredient_batches
   * (prisma/sql/20261229_batch_waste_reason.sql). Diakses lewat SQL mentah agar Prisma client
   * lama tetap berjalan sebelum migrasi diterapkan; bila kolom belum ada, jatuh ke penyimpanan
   * per proses seperti perilaku sebelumnya.
   */
  async getBatchWasteLogs(): Promise<BatchWasteLogRecord[]> {
    try {
      const rows = await this.prisma.$queryRaw<
        { batch_id: string; waste_reason: string; waste_note: string | null; waste_logged_at: Date | null }[]
      >`
        SELECT b.id AS batch_id, b.waste_reason, b.waste_note, b.waste_logged_at
        FROM ingredient_batches b
        JOIN ingredients i ON i.id = b.ingredient_id
        WHERE i.store_id = ${this.storeId} AND b.waste_reason IS NOT NULL
      `;
      return rows
        .filter((r) => isWasteReasonCode(r.waste_reason))
        .map((r) => ({
          batchId: r.batch_id,
          reason: r.waste_reason as WasteReasonCode,
          note: r.waste_note,
          loggedAt: (r.waste_logged_at ?? new Date()).toISOString(),
        }));
    } catch (err) {
      if (!isMissingWasteColumnError(err)) throw err;
      warnWasteColumnsMissing();
      return listBatchWasteReasons(this.storeId);
    }
  }

  async saveBatchWasteLog(
    batchId: string,
    reason: WasteReasonCode,
    note?: string
  ): Promise<BatchWasteLogRecord> {
    const cleanNote = note?.trim() ? note.trim() : null;
    try {
      const rows = await this.prisma.$queryRaw<{ id: string; waste_logged_at: Date }[]>`
        UPDATE ingredient_batches b
        SET waste_reason = ${reason}, waste_note = ${cleanNote}, waste_logged_at = NOW()
        FROM ingredients i
        WHERE b.id = ${batchId} AND i.id = b.ingredient_id AND i.store_id = ${this.storeId}
        RETURNING b.id, b.waste_logged_at
      `;
      const row = rows[0];
      if (!row) {
        throw new StoreNotFoundError('BATCH_NOT_FOUND', 'Batch stok tidak ditemukan.');
      }
      return { batchId: row.id, reason, note: cleanNote, loggedAt: row.waste_logged_at.toISOString() };
    } catch (err) {
      if (!isMissingWasteColumnError(err)) throw err;
      warnWasteColumnsMissing();
      return setBatchWasteReason(this.storeId, batchId, reason, note);
    }
  }

  async getRecentRejectionReasons(limit = 5): Promise<string[]> {
    const rows = await this.prisma.approvalRequest.findMany({
      where: {
        storeId: this.storeId,
        status: 'REJECTED',
        rejectionReason: { not: null },
      },
      orderBy: { decidedAt: 'desc' },
      take: limit,
      select: { rejectionReason: true },
    });
    return rows.map((r) => r.rejectionReason).filter((r): r is string => Boolean(r));
  }

  async createAgentRun(input: {
    parentRunId?: string | null;
    mode: AgentMode;
    triggerType: string;
    triggerText: string;
  }): Promise<AgentRunRecord> {
    const row = await this.prisma.agentRun.create({
      data: {
        storeId: this.storeId,
        parentRunId: input.parentRunId ?? null,
        mode: input.mode,
        triggerType: input.triggerType,
        triggerText: input.triggerText,
        status: 'RUNNING',
      },
    });
    return { ...row, toolLogs: [] };
  }

  async appendToolLog(
    runId: string,
    step: Omit<AgentTraceStep, 'stepOrder'> & { rawInput: Record<string, unknown> }
  ): Promise<AgentTraceStep> {
    const nextOrder = (runStepOrder.get(runId) ?? 0) + 1;
    runStepOrder.set(runId, nextOrder);
    pendingToolTokens.set(
      runId,
      (pendingToolTokens.get(runId) ?? 0) + step.outputTokens
    );

    const row = await this.prisma.agentToolLog.create({
      data: {
        runId,
        stepOrder: nextOrder,
        toolName: step.toolName,
        traceTitle: step.traceTitle,
        traceFactsJson: step.traceFacts,
        traceRationale: step.traceRationale,
        rawInputJson: step.rawInput as object,
        compactOutputJson: step.compactOutput as object,
        outputTokens: step.outputTokens,
        durationMs: step.durationMs,
      },
    });

    return {
      stepOrder: row.stepOrder,
      toolName: row.toolName,
      traceTitle: row.traceTitle,
      traceFacts: row.traceFactsJson as string[],
      traceRationale: row.traceRationale,
      outputTokens: row.outputTokens,
      durationMs: row.durationMs,
      compactOutput: row.compactOutputJson as Record<string, unknown>,
    };
  }

  async updateAgentRun(
    runId: string,
    patch: Partial<{
      mode: AgentMode;
      status: AgentRunStatus;
      usedFallback: boolean;
      toolOutputTokens: number;
      llmInputTokens: number;
      llmOutputTokens: number;
      summaryText: string | null;
      finishedAt: Date;
    }>
  ): Promise<AgentRunRecord> {
    const accumulatedTokens = pendingToolTokens.get(runId) ?? 0;
    const data: Record<string, unknown> = { ...patch };
    if (patch.toolOutputTokens === undefined && accumulatedTokens > 0) {
      data.toolOutputTokens = { increment: accumulatedTokens };
    }
    const row = await this.prisma.agentRun.update({
      where: { id: runId },
      data,
      include: { toolLogs: { orderBy: { stepOrder: 'asc' } } },
    });
    if (patch.finishedAt) {
      runStepOrder.delete(runId);
      pendingToolTokens.delete(runId);
    } else if (accumulatedTokens > 0 && patch.toolOutputTokens === undefined) {
      pendingToolTokens.delete(runId);
    }
    return {
      id: row.id,
      parentRunId: row.parentRunId,
      mode: row.mode,
      triggerType: row.triggerType,
      triggerText: row.triggerText,
      status: row.status,
      usedFallback: row.usedFallback,
      toolOutputTokens: row.toolOutputTokens,
      llmInputTokens: row.llmInputTokens,
      llmOutputTokens: row.llmOutputTokens,
      summaryText: row.summaryText,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      toolLogs: row.toolLogs.map((t) => ({
        stepOrder: t.stepOrder,
        toolName: t.toolName,
        traceTitle: t.traceTitle,
        traceFacts: t.traceFactsJson as string[],
        traceRationale: t.traceRationale,
        outputTokens: t.outputTokens,
        durationMs: t.durationMs,
        compactOutput: t.compactOutputJson as Record<string, unknown>,
      })),
    };
  }

  async getAgentRun(runId: string): Promise<AgentRunRecord | null> {
    const row = await this.prisma.agentRun.findFirst({
      where: { id: runId, storeId: this.storeId },
      include: { toolLogs: { orderBy: { stepOrder: 'asc' } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      parentRunId: row.parentRunId,
      mode: row.mode,
      triggerType: row.triggerType,
      triggerText: row.triggerText,
      status: row.status,
      usedFallback: row.usedFallback,
      toolOutputTokens: row.toolOutputTokens,
      llmInputTokens: row.llmInputTokens,
      llmOutputTokens: row.llmOutputTokens,
      summaryText: row.summaryText,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      toolLogs: row.toolLogs.map((t) => ({
        stepOrder: t.stepOrder,
        toolName: t.toolName,
        traceTitle: t.traceTitle,
        traceFacts: t.traceFactsJson as string[],
        traceRationale: t.traceRationale,
        outputTokens: t.outputTokens,
        durationMs: t.durationMs,
        compactOutput: t.compactOutputJson as Record<string, unknown>,
      })),
    };
  }

  async getLatestAgentRun(): Promise<AgentRunRecord | null> {
    const row = await this.prisma.agentRun.findFirst({
      where: { storeId: this.storeId },
      orderBy: { startedAt: 'desc' },
    });
    return row ? this.getAgentRun(row.id) : null;
  }

  async getRecentAgentRuns(limit = 10): Promise<AgentRunRecord[]> {
    const rows = await this.prisma.agentRun.findMany({
      where: { storeId: this.storeId },
      orderBy: { startedAt: 'desc' },
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      parentRunId: row.parentRunId,
      mode: row.mode,
      triggerType: row.triggerType,
      triggerText: row.triggerText,
      status: row.status,
      usedFallback: row.usedFallback,
      toolOutputTokens: row.toolOutputTokens,
      llmInputTokens: row.llmInputTokens,
      llmOutputTokens: row.llmOutputTokens,
      summaryText: row.summaryText,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      toolLogs: [],
    }));
  }

  async createStagedApproval(input: {
    runId: string;
    proposedPayload: StagedProposedPayload;
    rejectedCandidates: RejectedCandidate[];
    projection: ProjectionResult;
    targetIngredientCode?: string | null;
    proposedMaxQuota?: number | null;
  }): Promise<ApprovalRecord> {
    const targetIng = input.targetIngredientCode
      ? await this.prisma.ingredient.findFirst({
          where: { storeId: this.storeId, code: input.targetIngredientCode },
        })
      : null;

    const approval = await this.prisma.approvalRequest.create({
      data: {
        storeId: this.storeId,
        runId: input.runId,
        status: 'PENDING_APPROVAL',
        proposedPayloadJson: input.proposedPayload as unknown as object,
        rejectedCandidatesJson: input.rejectedCandidates as unknown as object,
        projectionJson: input.projection as unknown as object,
        targetIngredientId: targetIng?.id ?? null,
        proposedMaxQuota: input.proposedMaxQuota ?? null,
      },
    });

    if (input.proposedPayload.promoAction) {
      const p = input.proposedPayload.promoAction;
      const targetMenu = await this.prisma.menu.findFirst({
        where: { storeId: this.storeId, code: p.targetMenuCode },
      });
      await this.prisma.promoRule.create({
        data: {
          storeId: this.storeId,
          approvalId: approval.id,
          ruleType: p.ruleType,
          targetMenuId: targetMenu?.id ?? null,
          title: p.title,
          discountAmountRp: p.discountAmountRp,
          activeStartHour: p.activeStartHour,
          activeEndHour: p.activeEndHour,
          status: 'DRAFT_STAGED',
        },
      });
    }

    for (const u of input.proposedPayload.upsellActions) {
      const anchor = await this.prisma.menu.findFirst({
        where: { storeId: this.storeId, code: u.anchorMenuCode },
      });
      const upsell = await this.prisma.menu.findFirst({
        where: { storeId: this.storeId, code: u.upsellMenuCode },
      });
      if (!anchor || !upsell) continue;
      await this.prisma.upsellRule.create({
        data: {
          storeId: this.storeId,
          approvalId: approval.id,
          anchorMenuId: anchor.id,
          upsellMenuId: upsell.id,
          title: u.title,
          promoPriceRp: u.promoPriceRp,
          maxQuota: u.maxQuota,
          usedQuota: 0,
          activeStartHour: u.activeStartHour,
          activeEndHour: u.activeEndHour,
          status: 'DRAFT_STAGED',
        },
      });
    }

    return {
      id: approval.id,
      runId: approval.runId,
      status: approval.status,
      proposedPayload: approval.proposedPayloadJson as unknown as StagedProposedPayload,
      rejectedCandidates: approval.rejectedCandidatesJson as unknown as RejectedCandidate[],
      projection: approval.projectionJson as unknown as ProjectionResult,
      targetIngredientId: approval.targetIngredientId,
      targetIngredientCode: targetIng?.code ?? null,
      physicalStockConfirmed: approval.physicalStockConfirmed,
      proposedMaxQuota: approval.proposedMaxQuota,
      modifiedMaxQuota: approval.modifiedMaxQuota,
      rejectionReason: approval.rejectionReason,
      evaluationSnapshot: approval.evaluationSnapshotJson as Record<string, unknown> | null,
      decidedAt: approval.decidedAt,
    };
  }

  private mapApproval(row: {
    id: string;
    runId: string;
    status: ApprovalRecord['status'];
    proposedPayloadJson: unknown;
    rejectedCandidatesJson: unknown;
    projectionJson: unknown;
    targetIngredientId: string | null;
    targetIngredient: { code: string } | null;
    physicalStockConfirmed: number | null;
    proposedMaxQuota: number | null;
    modifiedMaxQuota: number | null;
    rejectionReason: string | null;
    evaluationSnapshotJson: unknown;
    decidedAt: Date | null;
  }): ApprovalRecord {
    return {
      id: row.id,
      runId: row.runId,
      status: row.status,
      proposedPayload: row.proposedPayloadJson as StagedProposedPayload,
      rejectedCandidates: row.rejectedCandidatesJson as RejectedCandidate[],
      projection: row.projectionJson as ProjectionResult,
      targetIngredientId: row.targetIngredientId,
      targetIngredientCode: row.targetIngredient?.code ?? null,
      physicalStockConfirmed: row.physicalStockConfirmed,
      proposedMaxQuota: row.proposedMaxQuota,
      modifiedMaxQuota: row.modifiedMaxQuota,
      rejectionReason: row.rejectionReason,
      evaluationSnapshot: row.evaluationSnapshotJson as Record<string, unknown> | null,
      decidedAt: row.decidedAt,
    };
  }

  async getApprovalByRunId(runId: string): Promise<ApprovalRecord | null> {
    const row = await this.prisma.approvalRequest.findFirst({
      where: { runId, storeId: this.storeId },
      include: { targetIngredient: { select: { code: true } } },
    });
    return row ? this.mapApproval(row) : null;
  }

  async getApprovalsByRunIds(runIds: string[]): Promise<Record<string, ApprovalRecord>> {
    if (runIds.length === 0) return {};
    const rows = await this.prisma.approvalRequest.findMany({
      where: { storeId: this.storeId, runId: { in: runIds } },
      include: { targetIngredient: { select: { code: true } } },
    });
    const map: Record<string, ApprovalRecord> = {};
    for (const row of rows) {
      map[row.runId] = this.mapApproval(row);
    }
    return map;
  }

  async getApprovalById(approvalId: string): Promise<ApprovalRecord | null> {
    const row = await this.prisma.approvalRequest.findFirst({
      where: { id: approvalId, storeId: this.storeId },
      include: { targetIngredient: { select: { code: true } } },
    });
    return row ? this.mapApproval(row) : null;
  }

  async getApprovedApprovals(limit = 10): Promise<ApprovalRecord[]> {
    const rows = await this.prisma.approvalRequest.findMany({
      where: {
        storeId: this.storeId,
        status: { in: ['APPROVED', 'MODIFIED_APPROVED'] },
      },
      include: { targetIngredient: { select: { code: true } } },
      orderBy: { decidedAt: 'desc' },
      take: limit,
    });
    return rows.map((row) => this.mapApproval(row));
  }

  async saveEvaluationSnapshot(
    approvalId: string,
    snapshot: Record<string, unknown>
  ): Promise<void> {
    await this.prisma.approvalRequest.update({
      where: { id: approvalId },
      data: { evaluationSnapshotJson: snapshot as object },
    });
  }

  async applyHitlDecision(input: {
    runId: string;
    decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
    physicalStockConfirmed?: number;
    modifiedMaxQuota?: number;
    rejectionReason?: string;
  }): Promise<ApprovalRecord> {
    const run = await this.prisma.agentRun.findFirst({
      where: { id: input.runId, storeId: this.storeId },
    });
    if (!run) throw new StoreNotFoundError('RUN_NOT_FOUND', input.runId);
    const existing = await this.prisma.approvalRequest.findFirst({
      where: { runId: input.runId, storeId: this.storeId },
      include: { targetIngredient: { select: { code: true } } },
    });
    if (!existing) throw new StoreNotFoundError('APPROVAL_NOT_FOUND', input.runId);
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new StoreConflictError(
        'ALREADY_DECIDED',
        'Rekomendasi ini sudah diputuskan sebelumnya.'
      );
    }

    if (input.decision === 'REJECT') {
      const updated = await this.prisma.$transaction(async (tx) => {
        // Klaim atomik: keputusan ganda (klik dua kali / dua tab) hanya diproses sekali.
        const claimed = await tx.approvalRequest.updateMany({
          where: { id: existing.id, status: 'PENDING_APPROVAL' },
          data: { decidedAt: new Date() },
        });
        if (claimed.count === 0) {
          throw new StoreConflictError('ALREADY_DECIDED', 'Rekomendasi ini sudah diputuskan sebelumnya.');
        }
        await tx.promoRule.updateMany({
          where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
          data: { status: 'REJECTED' },
        });
        await tx.upsellRule.updateMany({
          where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
          data: { status: 'REJECTED' },
        });
        await tx.agentRun.update({
          where: { id: run.id },
          data: { status: 'COMPLETED_REJECTED' },
        });
        return tx.approvalRequest.update({
          where: { id: existing.id },
          data: {
            status: 'REJECTED',
            rejectionReason: input.rejectionReason ?? 'Ditolak oleh pemilik.',
            decidedAt: new Date(),
          },
          include: { targetIngredient: { select: { code: true } } },
        });
      }, { maxWait: 10000, timeout: 20000 });
      return this.mapApproval(updated);
    }

    const existingPayload = existing.proposedPayloadJson as unknown as StagedProposedPayload;
    const existingProjection = existing.projectionJson as unknown as ProjectionResult;
    let avgDailyUsageBase = 0;
    let targetBatches: {
      id: string;
      batchCode: string;
      remainingQty: number;
      expiresAt: Date;
      status: BatchStatus;
    }[] | undefined;
    let upsellQtyPerServing: number | undefined;

    if (run.mode === 'MODE_2_OVERSTOCK' && existing.targetIngredientId) {
      const [targetIng, dbBatches, usageRows] = await Promise.all([
        this.prisma.ingredient.findUnique({
          where: { id: existing.targetIngredientId },
          select: { unit: true },
        }),
        this.prisma.ingredientBatch.findMany({
          where: { ingredientId: existing.targetIngredientId },
          orderBy: { expiresAt: 'asc' },
        }),
        this.prisma.$queryRaw<{ avg_daily: number }[]>`
          WITH span AS (
            SELECT GREATEST(1, COALESCE(EXTRACT(DAY FROM (MAX(ordered_at) - MIN(ordered_at))) + 1, 60))::float AS days
            FROM orders
            WHERE store_id = ${this.storeId}
          )
          SELECT COALESCE(SUM(oi.qty * mr.qty_per_serving) / (SELECT days FROM span), 0)::float AS avg_daily
          FROM order_items oi
          JOIN orders o ON o.id = oi.order_id
          JOIN menu_recipes mr ON mr.menu_id = oi.menu_id
          WHERE o.store_id = ${this.storeId} AND mr.ingredient_id = ${existing.targetIngredientId}
        `,
      ]);
      const divisor =
        targetIng && (targetIng.unit === 'ml' || targetIng.unit === 'g') ? 1000 : 1;
      avgDailyUsageBase = usageRows[0]?.avg_daily ?? 0;
      targetBatches = dbBatches;
      const targetDailyLarge = avgDailyUsageBase / divisor;

      if (
        input.physicalStockConfirmed !== undefined &&
        (input.physicalStockConfirmed <= 0 ||
          (targetDailyLarge > 0 && input.physicalStockConfirmed <= targetDailyLarge))
      ) {
        throw new StoreConflictError(
          'INSUFFICIENT_PHYSICAL_STOCK',
          'Stok fisik tidak mencukupi untuk promo overstock (DOI <= DTE).'
        );
      }

      const firstUpsellCode = existingPayload.upsellActions?.[0]?.upsellMenuCode;
      if (firstUpsellCode) {
        const recipeRow = await this.prisma.menuRecipe.findFirst({
          where: {
            ingredientId: existing.targetIngredientId,
            menu: { storeId: this.storeId, code: firstUpsellCode },
          },
          select: { qtyPerServing: true },
        });
        upsellQtyPerServing = recipeRow?.qtyPerServing;
      }
    }

    const validation = validateHitlApprovalExecution({
      mode: run.mode,
      decision: input.decision,
      hasPromoAction: Boolean(existingPayload.promoAction),
      hasUpsellActions: (existingPayload.upsellActions?.length ?? 0) > 0,
      modifiedMaxQuota: input.modifiedMaxQuota,
      targetBatches,
      avgDailyUsage: avgDailyUsageBase,
      upsellQtyPerServing,
    });
    if (!validation.ok) {
      throw new StoreConflictError(validation.code, validation.message);
    }

    const updatedProjection =
      input.decision === 'MODIFY_APPROVE' &&
      input.modifiedMaxQuota !== undefined &&
      existingProjection.mode === 'MODE_2_OVERSTOCK'
        ? recalculateMode2ProjectionForQuota(
            existingProjection,
            input.modifiedMaxQuota,
            upsellQtyPerServing
          )
        : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      // Klaim atomik: keputusan ganda (klik dua kali / dua tab) hanya diproses sekali.
      const claimed = await tx.approvalRequest.updateMany({
        where: { id: existing.id, status: 'PENDING_APPROVAL' },
        data: { decidedAt: new Date() },
      });
      if (claimed.count === 0) {
        throw new StoreConflictError('ALREADY_DECIDED', 'Rekomendasi ini sudah diputuskan sebelumnya.');
      }
      const stagedPromos = await tx.promoRule.findMany({
        where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
      });
      for (const sp of stagedPromos) {
        if (sp.ruleType === 'OFFPEAK_DISCOUNT' && sp.targetMenuId) {
          await tx.promoRule.updateMany({
            where: {
              storeId: this.storeId,
              id: { not: sp.id },
              status: 'ACTIVE',
              targetMenuId: sp.targetMenuId,
              ruleType: 'VOUCHER_FLAT',
            },
            data: { status: 'PAUSED' },
          });
        }
        await tx.promoRule.update({
          where: { id: sp.id },
          data: { status: 'ACTIVE' },
        });
      }

      await tx.upsellRule.updateMany({
        where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
        data: {
          status: 'ACTIVE',
          ...(input.decision === 'MODIFY_APPROVE' && input.modifiedMaxQuota
            ? { maxQuota: input.modifiedMaxQuota }
            : {}),
        },
      });

      await tx.agentRun.update({
        where: { id: run.id },
        data: { status: 'COMPLETED_APPROVED' },
      });

      return tx.approvalRequest.update({
        where: { id: existing.id },
        data: {
          status:
            input.decision === 'MODIFY_APPROVE' ? 'MODIFIED_APPROVED' : 'APPROVED',
          physicalStockConfirmed: input.physicalStockConfirmed ?? null,
          modifiedMaxQuota:
            input.decision === 'MODIFY_APPROVE'
              ? input.modifiedMaxQuota ?? null
              : null,
          ...(updatedProjection
            ? { projectionJson: updatedProjection as unknown as object }
            : {}),
          decidedAt: new Date(),
        },
        include: { targetIngredient: { select: { code: true } } },
      });
    }, { maxWait: 10000, timeout: 20000 });

    invalidateStoreReadCache(this.storeId);
    return this.mapApproval(updated);
  }

  async executeAtomicCheckout(
    input: AtomicCheckoutInput
  ): Promise<AtomicCheckoutOutput> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      let upsellRemainingQuota: number | null = null;
      let acceptedRule: {
        id: string;
        anchorMenuId: string;
        upsellMenuId: string;
        promoPriceRp: number;
      } | null = null;

      if (input.acceptedUpsellRuleId) {
        const updatedRows = await tx.$queryRaw<
          { id: string; anchor_menu_id: string; upsell_menu_id: string; promo_price_rp: number; used_quota: number; max_quota: number }[]
        >`
          UPDATE upsell_rules
          SET used_quota = used_quota + 1
          WHERE id = ${input.acceptedUpsellRuleId}
            AND store_id = ${this.storeId}
            AND status = 'ACTIVE'
            AND active_start_hour <= ${input.simHour}
            AND active_end_hour > ${input.simHour}
            AND used_quota < max_quota
          RETURNING id, anchor_menu_id, upsell_menu_id, promo_price_rp, used_quota, max_quota
        `;
        const row = updatedRows[0];
        if (!row) {
          throw new StoreConflictError(
            'QUOTA_EXHAUSTED',
            'Kuota promo upsell baru saja habis atau di luar jam aktif.'
          );
        }
        if (row.used_quota >= row.max_quota) {
          await tx.upsellRule.update({
            where: { id: row.id },
            data: { status: 'EXHAUSTED' },
          });
        }
        upsellRemainingQuota = Math.max(0, row.max_quota - row.used_quota);
        acceptedRule = {
          id: row.id,
          anchorMenuId: row.anchor_menu_id,
          upsellMenuId: row.upsell_menu_id,
          promoPriceRp: row.promo_price_rp,
        };
      }

      const itemCodes = Array.from(new Set(input.items.map((it) => it.menuCode)));
      const [ingredients, activePromos, matchedMenus, upsellMenu] = await Promise.all([
        tx.ingredient.findMany({ where: { storeId: this.storeId } }),
        tx.promoRule.findMany({
          where: {
            storeId: this.storeId,
            status: 'ACTIVE',
            activeStartHour: { lte: input.simHour },
            activeEndHour: { gt: input.simHour },
          },
        }),
        tx.menu.findMany({
          where: { storeId: this.storeId, code: { in: itemCodes } },
          include: { recipes: { include: { ingredient: true } } },
        }),
        acceptedRule
          ? tx.menu.findFirst({
              where: { id: acceptedRule.upsellMenuId, storeId: this.storeId },
              include: { recipes: { include: { ingredient: true } } },
            })
          : Promise.resolve(null),
      ]);

      const unitCosts = Object.fromEntries(
        ingredients.map((i) => [i.code, i.currentUnitCostRp])
      );
      const menuByCode = new Map(matchedMenus.map((m) => [m.code, m]));

      // Harga upsell hanya berlaku bila menu jangkarnya ikut dibeli dalam pesanan yang sama.
      if (acceptedRule) {
        if (!matchedMenus.some((m) => m.id === acceptedRule!.anchorMenuId)) {
          throw new StoreConflictError(
            'UPSELL_ANCHOR_MISSING',
            'Promo tambahan ini hanya berlaku bersama menu pasangannya.'
          );
        }
        if (!upsellMenu || !upsellMenu.isActive) {
          throw new StoreConflictError(
            'MENU_UNAVAILABLE',
            'Menu promo tambahan sedang tidak tersedia.'
          );
        }
      }

      const orderItemsData: {
        menuId: string;
        qty: number;
        unitPriceRp: number;
        unitDiscountRp: number;
        unitHppSnapshotRp: number;
      }[] = [];
      const requiredByIng = new Map<string, number>();
      const menuNamesByIng = new Map<string, Set<string>>();
      const noteIngredientUse = (ingCode: string, menuName: string) => {
        const names = menuNamesByIng.get(ingCode) ?? new Set<string>();
        names.add(menuName);
        menuNamesByIng.set(ingCode, names);
      };

      for (const reqItem of input.items) {
        const menu = menuByCode.get(reqItem.menuCode);
        if (!menu) {
          throw new StoreNotFoundError('MENU_NOT_FOUND', `Menu ${reqItem.menuCode} tidak ditemukan.`);
        }
        if (!menu.isActive) {
          throw new StoreConflictError('MENU_UNAVAILABLE', `${menu.name} sedang tidak tersedia.`);
        }
        for (const r of menu.recipes) noteIngredientUse(r.ingredient.code, menu.name);
        const promo = activePromos.find((p) => p.targetMenuId === menu.id);
        const { hppRp } = computeMenuHppRp({
          recipes: menu.recipes.map((r) => ({
            ingredientCode: r.ingredient.code,
            qtyPerServing: r.qtyPerServing,
          })),
          ingredientUnitCosts: unitCosts,
          otherCostRp: menu.otherCostRp,
          packagingCostRp: menu.packagingCostRp,
          packagingIncludedInHpp: menu.packagingIncludedInHpp,
        });
        orderItemsData.push({
          menuId: menu.id,
          qty: reqItem.qty,
          unitPriceRp: menu.basePriceRp,
          unitDiscountRp: promo?.discountAmountRp ?? 0,
          unitHppSnapshotRp: hppRp,
        });
        for (const r of menu.recipes) {
          requiredByIng.set(
            r.ingredient.code,
            (requiredByIng.get(r.ingredient.code) ?? 0) +
              r.qtyPerServing * reqItem.qty
          );
        }
      }

      if (acceptedRule && upsellMenu) {
        const { hppRp } = computeMenuHppRp({
          recipes: upsellMenu.recipes.map((r) => ({
            ingredientCode: r.ingredient.code,
            qtyPerServing: r.qtyPerServing,
          })),
          ingredientUnitCosts: unitCosts,
          otherCostRp: upsellMenu.otherCostRp,
          packagingCostRp: upsellMenu.packagingCostRp,
          packagingIncludedInHpp: upsellMenu.packagingIncludedInHpp,
        });
        orderItemsData.push({
          menuId: upsellMenu.id,
          qty: 1,
          unitPriceRp: acceptedRule.promoPriceRp,
          unitDiscountRp: 0,
          unitHppSnapshotRp: hppRp,
        });
        for (const r of upsellMenu.recipes) {
          noteIngredientUse(r.ingredient.code, upsellMenu.name);
          requiredByIng.set(
            r.ingredient.code,
            (requiredByIng.get(r.ingredient.code) ?? 0) + r.qtyPerServing
          );
        }
      }

      const neededCodes = Array.from(requiredByIng.keys());
      if (neededCodes.length > 0) {
        // Kunci baris batch sebelum dibaca. Tanpa ini dua checkout bersamaan sama-sama melihat
        // stok cukup lalu sama-sama memotongnya (oversell). Urutan id mencegah deadlock.
        await tx.$queryRaw`
          SELECT b.id
          FROM ingredient_batches b
          JOIN ingredients i ON i.id = b.ingredient_id
          WHERE i.store_id = ${this.storeId} AND i.code = ANY(${neededCodes})
          ORDER BY b.id
          FOR UPDATE OF b
        `;
      }
      const allBatches =
        neededCodes.length > 0
          ? await tx.ingredientBatch.findMany({
              where: {
                ingredient: { storeId: this.storeId, code: { in: neededCodes } },
                status: 'AVAILABLE',
                expiresAt: { gt: now },
              },
              include: { ingredient: { select: { code: true } } },
              orderBy: { expiresAt: 'asc' },
            })
          : [];

      const deductedIngredients: { ingredientCode: string; deductedQty: number }[] = [];
      const batchUpdates: Promise<unknown>[] = [];
      for (const [ingCode, qtyNeeded] of requiredByIng.entries()) {
        const batches = allBatches.filter((b) => b.ingredient.code === ingCode);
        const plan = computeFefoDeductionPlan(batches, qtyNeeded, now);
        if (plan.shortfall > STOCK_EPSILON) {
          throw outOfStockError(menuNamesByIng.get(ingCode));
        }
        for (const step of plan.steps) {
          batchUpdates.push(
            tx.ingredientBatch.update({
              where: { id: step.batchId },
              data: {
                // decrement atomik: dua checkout bersamaan tidak saling menimpa sisa stok
                remainingQty: { decrement: step.deductedQty },
                status: step.newStatus as BatchStatus,
              },
            })
          );
        }
        if (plan.totalDeducted > 0) {
          deductedIngredients.push({
            ingredientCode: ingCode,
            deductedQty: plan.totalDeducted,
          });
        }
      }
      if (batchUpdates.length > 0) {
        await Promise.all(batchUpdates);
      }

      const totalDiscountRp = orderItemsData.reduce(
        (acc, it) => acc + it.unitDiscountRp * it.qty,
        0
      );
      const totalNetRp = orderItemsData.reduce(
        (acc, it) =>
          acc + Math.max(0, it.unitPriceRp - it.unitDiscountRp) * it.qty,
        0
      );
      const receiptId = buildLiveReceiptId();

      await tx.order.create({
        data: {
          storeId: this.storeId,
          receiptId,
          salesChannel: input.salesChannel,
          channelCommissionRate: SALES_CHANNEL_COMMISSIONS[input.salesChannel],
          isNewCustomer: input.isNewCustomer,
          totalNetRp,
          totalDiscountRp,
          orderedAt: now,
          items: { create: orderItemsData },
        },
      });

      invalidateStoreReadCache(this.storeId);
      return {
        receiptId,
        totalNetRp,
        totalDiscountRp,
        upsellRemainingQuota,
        deductedIngredients,
      };
    }, { maxWait: 10000, timeout: 20000 });
  }
}
