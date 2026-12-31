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
import { generateGoldenDataset } from '../data/goldenDataset.js';
import {
  STOCK_EPSILON,
  StoreConflictError,
  StoreNotFoundError,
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
  type OrderRecord,
  type PromoRuleRecord,
  type StagedProposedPayload,
  type StoreRecord,
  type StoreRepository,
  type UpsellRuleRecord,
  type UserRecord,
} from './types.js';

let seq = 1;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}_${String(seq).padStart(5, '0')}`;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

interface StoreBucket {
  activePreset: PresetMode;
  ingredients: IngredientRecord[];
  batches: BatchRecord[];
  menus: MenuRecord[];
  orders: OrderRecord[];
  promoRules: PromoRuleRecord[];
  upsellRules: UpsellRuleRecord[];
  agentRuns: Map<string, AgentRunRecord>;
  approvals: Map<string, ApprovalRecord>;
  approvalsByRun: Map<string, string>;
  receiptCounter: number;
}

interface SharedMemoryState {
  users: Map<string, UserRecord>;
  stores: Map<string, StoreRecord>;
  telegramLinks?: InMemoryTelegramLinkStore;
  buckets: Map<string, StoreBucket>;
  referenceNow: Date;
}

function createEmptyBucket(): StoreBucket {
  return {
    activePreset: 'baseline_reset',
    ingredients: [],
    batches: [],
    menus: [],
    orders: [],
    promoRules: [],
    upsellRules: [],
    agentRuns: new Map(),
    approvals: new Map(),
    approvalsByRun: new Map(),
    receiptCounter: 1,
  };
}

function loadDatasetIntoBucket(
  bucket: StoreBucket,
  ds: ReturnType<typeof generateGoldenDataset>
) {
  bucket.ingredients = ds.ingredients.map((i) => ({ ...i }));
  bucket.batches = ds.batches.map((b) => ({ ...b, verifiedAt: null }));
  bucket.menus = ds.menus.map((m) => ({
    ...m,
    recipes: ds.recipes
      .filter((r) => r.menuCode === m.code)
      .map((r) => ({
        ingredientId: r.ingredientId,
        ingredientCode: r.ingredientCode,
        qtyPerServing: r.qtyPerServing,
      })),
  }));
  bucket.orders = ds.orders.map((o) => ({
    ...o,
    items: o.items.map((it) => ({
      menuId: it.menuId,
      menuCode: it.menuCode,
      qty: it.qty,
      unitPriceRp: it.unitPriceRp,
      unitDiscountRp: it.unitDiscountRp,
      unitHppSnapshotRp: it.unitHppSnapshotRp,
    })),
  }));
  bucket.promoRules = [];
  bucket.upsellRules = [];
  bucket.activePreset = 'baseline_reset';
}

export const DEFAULT_IN_MEMORY_STORE_ID = 'store_default';

/**
 * Multi-tenant in-memory repository used by automated tests.
 * Defaults to 'store_default' pre-seeded with the Golden Dataset so all
 * existing tests keep working unchanged.
 */
export class InMemoryStoreRepository implements StoreRepository {
  readonly kind = 'in_memory' as const;
  readonly storeId: string;
  private readonly state: SharedMemoryState;

  constructor(
    referenceNow: Date = new Date(),
    existingState?: SharedMemoryState,
    storeId: string = DEFAULT_IN_MEMORY_STORE_ID
  ) {
    this.storeId = storeId;
    if (existingState) {
      this.state = existingState;
    } else {
      const defaultBucket = createEmptyBucket();
      loadDatasetIntoBucket(defaultBucket, generateGoldenDataset(referenceNow));
      const now = new Date();
      this.state = {
        users: new Map(),
        stores: new Map([
          [
            DEFAULT_IN_MEMORY_STORE_ID,
            {
              id: DEFAULT_IN_MEMORY_STORE_ID,
              ownerId: 'owner_default',
              name: 'Kopi Ruang Rasa',
              slug: 'kopi-ruang-rasa',
              businessType: 'COFFEE_SHOP',
              city: 'Bogor',
              createdAt: now,
              updatedAt: now,
            },
          ],
        ]),
        buckets: new Map([[DEFAULT_IN_MEMORY_STORE_ID, defaultBucket]]),
        referenceNow,
      };
    }
  }

  private get bucket(): StoreBucket {
    let b = this.state.buckets.get(this.storeId);
    if (!b) {
      b = createEmptyBucket();
      this.state.buckets.set(this.storeId, b);
    }
    return b;
  }

  forStore(storeId: string): StoreRepository {
    return new InMemoryStoreRepository(
      this.state.referenceNow,
      this.state,
      storeId
    );
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async createUserWithStore(
    input: CreateUserWithStoreInput
  ): Promise<{ user: UserRecord; store: StoreRecord }> {
    const emailNorm = input.email.toLowerCase();
    for (const u of this.state.users.values()) {
      if (u.email === emailNorm) {
        throw new StoreConflictError(
          'EMAIL_EXISTS',
          'Email sudah terdaftar. Silakan masuk dengan akun Anda.'
        );
      }
    }
    const now = new Date();
    const user: UserRecord = {
      id: nextId('usr'),
      email: emailNorm,
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      phone: input.phone ?? null,
      createdAt: now,
    };
    const store: StoreRecord = {
      id: nextId('store'),
      ownerId: user.id,
      name: input.storeName,
      slug: input.storeSlug,
      businessType: input.businessType,
      city: input.city ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.state.users.set(user.id, user);
    this.state.stores.set(store.id, store);

    const bucket = createEmptyBucket();
    if (input.includeStarterCatalog && input.businessType !== 'CUSTOM') {
      loadDatasetIntoBucket(
        bucket,
        generateStarterCatalog(input.businessType, this.state.referenceNow, store.id)
      );
    }
    this.state.buckets.set(store.id, bucket);
    return { user: { ...user }, store: { ...store } };
  }

  async findUserByEmail(
    email: string
  ): Promise<(UserRecord & { store: StoreRecord | null }) | null> {
    const norm = email.toLowerCase();
    const user = Array.from(this.state.users.values()).find((u) => u.email === norm);
    if (!user) return null;
    const store =
      Array.from(this.state.stores.values()).find((s) => s.ownerId === user.id) ??
      null;
    return { ...user, store: store ? { ...store } : null };
  }

  async findUserById(
    userId: string
  ): Promise<(UserRecord & { store: StoreRecord | null }) | null> {
    const user = this.state.users.get(userId);
    if (!user) return null;
    const store =
      Array.from(this.state.stores.values()).find((s) => s.ownerId === user.id) ??
      null;
    return { ...user, store: store ? { ...store } : null };
  }

  async getStoreById(storeId: string): Promise<StoreRecord | null> {
    const s = this.state.stores.get(storeId);
    return s ? { ...s } : null;
  }

  async getStoreBySlug(slug: string): Promise<StoreRecord | null> {
    const s = Array.from(this.state.stores.values()).find((x) => x.slug === slug);
    return s ? { ...s } : null;
  }

  async listStoreIds(): Promise<string[]> {
    return Array.from(this.state.stores.keys());
  }

  private get telegramLinks(): InMemoryTelegramLinkStore {
    this.state.telegramLinks ??= new InMemoryTelegramLinkStore();
    return this.state.telegramLinks;
  }

  async getTelegramLink(storeId: string): Promise<TelegramLinkRecord | null> {
    return this.telegramLinks.get(storeId);
  }

  async saveTelegramLinkToken(storeId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    this.telegramLinks.saveToken(storeId, tokenHash, expiresAt);
  }

  async consumeTelegramLinkToken(
    tokenHash: string,
    chatId: string,
    username: string | null
  ): Promise<string | null> {
    return this.telegramLinks.consume(tokenHash, chatId, username);
  }

  async findStoreIdByTelegramChat(chatId: string): Promise<string | null> {
    return this.telegramLinks.findByChat(chatId);
  }

  async deleteTelegramLink(storeId: string): Promise<void> {
    this.telegramLinks.delete(storeId);
  }

  async updateStore(
    storeId: string,
    patch: Partial<{ name: string; businessType: BusinessType; city: string | null }>
  ): Promise<StoreRecord> {
    const s = this.state.stores.get(storeId);
    if (!s) throw new StoreNotFoundError('STORE_NOT_FOUND', 'Toko tidak ditemukan.');
    if (patch.name !== undefined) s.name = patch.name;
    if (patch.businessType !== undefined) s.businessType = patch.businessType;
    if (patch.city !== undefined) s.city = patch.city;
    s.updatedAt = new Date();
    return { ...s };
  }

  async createIngredient(input: CreateIngredientInput): Promise<IngredientRecord> {
    const b = this.bucket;
    const code =
      input.code?.trim().toUpperCase() ||
      `ING-${String(b.ingredients.length + 1).padStart(2, '0')}`;
    if (b.ingredients.some((i) => i.code === code)) {
      throw new StoreConflictError('DUPLICATE_CODE', `Kode bahan ${code} sudah dipakai.`);
    }
    const ing: IngredientRecord = {
      id: nextId('ing'),
      code,
      name: input.name,
      unit: input.unit,
      currentUnitCostRp: input.currentUnitCostRp,
      defaultShelfLifeDay: input.defaultShelfLifeDay,
      isCritical: input.isCritical,
    };
    b.ingredients.push(ing);
    if (input.initialStockQty && input.initialStockQty > 0) {
      b.batches.push({
        id: nextId('bat'),
        ingredientId: ing.id,
        ingredientCode: ing.code,
        batchCode: `${ing.code}-INIT-${String(b.batches.length + 1).padStart(2, '0')}`,
        remainingQty: input.initialStockQty,
        expiresAt: addDays(
          new Date(),
          input.initialDteDays ?? input.defaultShelfLifeDay
        ),
        status: 'AVAILABLE',
        verifiedAt: null,
      });
    }
    return { ...ing };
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
    const ing = this.bucket.ingredients.find((i) => i.id === id);
    if (!ing) throw new StoreNotFoundError('INGREDIENT_NOT_FOUND', 'Bahan tidak ditemukan.');
    Object.assign(ing, patch);
    return { ...ing };
  }

  async deleteIngredient(id: string): Promise<void> {
    const b = this.bucket;
    const ing = b.ingredients.find((i) => i.id === id);
    if (!ing) throw new StoreNotFoundError('INGREDIENT_NOT_FOUND', 'Bahan tidak ditemukan.');
    b.ingredients = b.ingredients.filter((i) => i.id !== id);
    b.batches = b.batches.filter((x) => x.ingredientId !== id);
    for (const m of b.menus) {
      m.recipes = m.recipes.filter((r) => r.ingredientId !== id);
    }
  }

  async createBatch(input: CreateBatchInput): Promise<BatchRecord> {
    const b = this.bucket;
    const ing = b.ingredients.find((i) => i.id === input.ingredientId);
    if (!ing) throw new StoreNotFoundError('INGREDIENT_NOT_FOUND', 'Bahan tidak ditemukan.');
    const batch: BatchRecord = {
      id: nextId('bat'),
      ingredientId: ing.id,
      ingredientCode: ing.code,
      batchCode:
        input.batchCode?.trim() ||
        `${ing.code}-${String(b.batches.length + 1).padStart(3, '0')}`,
      remainingQty: input.remainingQty,
      expiresAt: input.expiresAt,
      status: input.expiresAt.getTime() > Date.now() ? 'AVAILABLE' : 'EXPIRED_BLOCKED',
      verifiedAt: null,
    };
    b.batches.push(batch);
    return { ...batch };
  }

  async createMenu(input: CreateMenuInput): Promise<MenuRecord> {
    const b = this.bucket;
    const code =
      input.code?.trim().toUpperCase() ||
      `M${String(b.menus.length + 1).padStart(2, '0')}`;
    if (b.menus.some((m) => m.code === code)) {
      throw new StoreConflictError('DUPLICATE_CODE', `Kode menu ${code} sudah dipakai.`);
    }
    const recipes = input.recipes
      .map((r) => {
        const ing = b.ingredients.find((i) => i.code === r.ingredientCode);
        return ing
          ? { ingredientId: ing.id, ingredientCode: ing.code, qtyPerServing: r.qtyPerServing }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const menu: MenuRecord = {
      id: nextId('menu'),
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
      recipes,
    };
    b.menus.push(menu);
    return { ...menu, recipes: menu.recipes.map((r) => ({ ...r })) };
  }

  async updateMenu(id: string, patch: Partial<CreateMenuInput>): Promise<MenuRecord> {
    const b = this.bucket;
    const menu = b.menus.find((m) => m.id === id);
    if (!menu) throw new StoreNotFoundError('MENU_NOT_FOUND', 'Menu tidak ditemukan.');
    if (patch.name !== undefined) menu.name = patch.name;
    if (patch.category !== undefined) menu.category = patch.category;
    if (patch.basePriceRp !== undefined) menu.basePriceRp = patch.basePriceRp;
    if (patch.otherCostRp !== undefined) menu.otherCostRp = patch.otherCostRp;
    if (patch.packagingCostRp !== undefined) menu.packagingCostRp = patch.packagingCostRp;
    if (patch.packagingIncludedInHpp !== undefined) {
      menu.packagingIncludedInHpp = patch.packagingIncludedInHpp;
    }
    if (patch.productionMode !== undefined) menu.productionMode = patch.productionMode;
    if (patch.prepTimeMinutes !== undefined) menu.prepTimeMinutes = patch.prepTimeMinutes;
    if (patch.isActive !== undefined) menu.isActive = patch.isActive;
    if (patch.recipes !== undefined) {
      menu.recipes = patch.recipes
        .map((r) => {
          const ing = b.ingredients.find((i) => i.code === r.ingredientCode);
          return ing
            ? { ingredientId: ing.id, ingredientCode: ing.code, qtyPerServing: r.qtyPerServing }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    }
    return { ...menu, recipes: menu.recipes.map((r) => ({ ...r })) };
  }

  async deleteMenu(id: string): Promise<void> {
    const b = this.bucket;
    if (!b.menus.some((m) => m.id === id)) {
      throw new StoreNotFoundError('MENU_NOT_FOUND', 'Menu tidak ditemukan.');
    }
    b.menus = b.menus.filter((m) => m.id !== id);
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
    const b = this.bucket;
    const menuByCode = new Map(b.menus.map((m) => [m.code, m]));
    const costByCode = Object.fromEntries(b.ingredients.map((i) => [i.code, i.currentUnitCostRp]));
    const existingReceipts = new Set(b.orders.map((o) => o.receiptId));
    let importedOrders = 0;
    let importedItems = 0;
    let skippedReceipts = 0;

    for (const o of orders) {
      if (existingReceipts.has(o.receiptId)) {
        skippedReceipts += 1;
        continue;
      }
      const orderItems = o.items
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
            menuCode: menu.code,
            qty: it.qty,
            unitPriceRp: menu.basePriceRp,
            unitDiscountRp: 0,
            unitHppSnapshotRp: hpp,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (orderItems.length === 0) {
        skippedReceipts += 1;
        continue;
      }
      const totalNetRp = orderItems.reduce((s, it) => s + it.unitPriceRp * it.qty, 0);
      b.orders.unshift({
        id: nextId('ord'),
        receiptId: o.receiptId,
        salesChannel: o.salesChannel,
        channelCommissionRate: o.salesChannel === 'DIRECT_WEB' ? 0 : 0.2,
        isNewCustomer: o.isNewCustomer,
        totalNetRp,
        totalDiscountRp: 0,
        orderedAt: o.orderedAt,
        items: orderItems,
      });
      existingReceipts.add(o.receiptId);
      importedOrders += 1;
      importedItems += orderItems.reduce((s, it) => s + it.qty, 0);
    }

    return { importedOrders, importedItems, skippedReceipts };
  }

  async getActivePreset(): Promise<PresetMode> {
    return this.bucket.activePreset;
  }

  async loadPreset(
    mode: PresetMode,
    options?: { clearFeedbackMemory?: boolean }
  ): Promise<{ preset: PresetMode; activeMilkCostRp: number; activeMilkStockMl: number }> {
    const b = this.bucket;
    const clearFeedback = options?.clearFeedbackMemory ?? false;
    loadDatasetIntoBucket(b, generateGoldenDataset(this.state.referenceNow));
    if (clearFeedback) {
      b.agentRuns.clear();
      b.approvals.clear();
      b.approvalsByRun.clear();
    }

    const milk = b.ingredients.find((i) => i.code === 'ING-01')!;
    const milkBatchA = b.batches.find((x) => x.batchCode === 'MILK-A-101')!;
    const m01 = b.menus.find((m) => m.code === 'M01')!;

    if (mode === 'mode_1_cost_spike') {
      milk.currentUnitCostRp = 24;
      milkBatchA.remainingQty = 16000;
      milkBatchA.expiresAt = addDays(this.state.referenceNow, 3);
      milkBatchA.status = 'AVAILABLE';
      b.promoRules.push({
        id: nextId('prm'),
        approvalId: null,
        ruleType: 'VOUCHER_FLAT',
        targetMenuId: m01.id,
        targetMenuCode: m01.code,
        title: 'Voucher All-Day Es Kopi Susu Aren',
        discountAmountRp: 4800,
        activeStartHour: 0,
        activeEndHour: 24,
        status: 'ACTIVE',
        createdAt: new Date(),
      });
      b.activePreset = 'mode_1_cost_spike';
    } else if (mode === 'mode_2_overstock') {
      let dailyMilkMl = 0;
      const milkMenus = new Map<string, number>();
      for (const m of b.menus) {
        const rec = m.recipes.find((r) => r.ingredientCode === 'ING-01');
        if (rec) milkMenus.set(m.code, rec.qtyPerServing);
      }
      for (const o of b.orders) {
        for (const it of o.items) {
          const ml = milkMenus.get(it.menuCode);
          if (ml) dailyMilkMl += it.qty * ml;
        }
      }
      const avgDailyMilkMl = Math.round(dailyMilkMl / 60);
      milk.currentUnitCostRp = 20;
      milkBatchA.remainingQty = avgDailyMilkMl + 6000;
      milkBatchA.expiresAt = addDays(this.state.referenceNow, 1);
      milkBatchA.status = 'AVAILABLE';
      b.activePreset = 'mode_2_overstock';
    } else {
      milk.currentUnitCostRp = 20;
      milkBatchA.remainingQty = 16000;
      milkBatchA.expiresAt = addDays(this.state.referenceNow, 2);
      milkBatchA.status = 'AVAILABLE';
      b.activePreset = 'baseline_reset';
    }

    return {
      preset: b.activePreset,
      activeMilkCostRp: milk.currentUnitCostRp * 1000,
      activeMilkStockMl: milkBatchA.remainingQty,
    };
  }

  async getIngredients(): Promise<IngredientRecord[]> {
    return this.bucket.ingredients.map((i) => ({ ...i }));
  }

  async getBatches(ingredientCode?: string): Promise<BatchRecord[]> {
    const filtered = ingredientCode
      ? this.bucket.batches.filter((b) => b.ingredientCode === ingredientCode)
      : this.bucket.batches;
    return filtered.map((b) => ({ ...b }));
  }

  async getMenus(): Promise<MenuRecord[]> {
    return this.bucket.menus.map((m) => ({
      ...m,
      recipes: m.recipes.map((r) => ({ ...r })),
    }));
  }

  async getOrders(): Promise<OrderRecord[]> {
    return this.bucket.orders;
  }

  async getOrderAnalyticsSummary(): Promise<{
    totalOrders: number;
    totalNewCustOrders: number;
    daySpan: number;
    byMenu: Record<
      string,
      {
        menuCode: string;
        qtySold: number;
        ordersWithMenu: number;
        newCustOrdersWithMenu: number;
        coPurchaseOrdersWithMenu: number;
      }
    >;
  }> {
    const orders = this.bucket.orders;
    const totalOrders = orders.length;
    let totalNewCustOrders = 0;
    let minMs = Infinity;
    let maxMs = -Infinity;
    const byMenu: Record<
      string,
      {
        menuCode: string;
        qtySold: number;
        ordersWithMenu: number;
        newCustOrdersWithMenu: number;
        coPurchaseOrdersWithMenu: number;
      }
    > = {};

    const ensure = (code: string) => {
      if (!byMenu[code]) {
        byMenu[code] = {
          menuCode: code,
          qtySold: 0,
          ordersWithMenu: 0,
          newCustOrdersWithMenu: 0,
          coPurchaseOrdersWithMenu: 0,
        };
      }
      return byMenu[code]!;
    };

    for (const o of orders) {
      if (o.isNewCustomer) totalNewCustOrders += 1;
      const ms = o.orderedAt.getTime();
      if (ms < minMs) minMs = ms;
      if (ms > maxMs) maxMs = ms;
      const distinct = new Set(o.items.map((it) => it.menuCode));
      for (const it of o.items) {
        ensure(it.menuCode).qtySold += it.qty;
      }
      for (const code of distinct) {
        const entry = ensure(code);
        entry.ordersWithMenu += 1;
        if (o.isNewCustomer) entry.newCustOrdersWithMenu += 1;
        if (distinct.size > 1) entry.coPurchaseOrdersWithMenu += 1;
      }
    }

    const daySpan =
      totalOrders > 0
        ? Math.max(
            1,
            Math.min(60, Math.round((maxMs - minMs) / (24 * 60 * 60 * 1000)) || 1)
          )
        : 60;

    return { totalOrders, totalNewCustOrders, daySpan, byMenu };
  }

  async getPromoRules(statuses?: RuleStatus[]): Promise<PromoRuleRecord[]> {
    const list = statuses
      ? this.bucket.promoRules.filter((r) => statuses.includes(r.status))
      : this.bucket.promoRules;
    return list.map((r) => ({ ...r }));
  }

  async getUpsellRules(statuses?: RuleStatus[]): Promise<UpsellRuleRecord[]> {
    const list = statuses
      ? this.bucket.upsellRules.filter((r) => statuses.includes(r.status))
      : this.bucket.upsellRules;
    return list.map((r) => ({ ...r }));
  }

  async updateRuleStatus(
    kind: 'promo' | 'upsell',
    ruleId: string,
    status: 'ACTIVE' | 'PAUSED'
  ): Promise<PromoRuleRecord | UpsellRuleRecord> {
    if (kind === 'promo') {
      const rule = this.bucket.promoRules.find((r) => r.id === ruleId);
      if (!rule) {
        throw new StoreNotFoundError('RULE_NOT_FOUND', 'Aturan promo tidak ditemukan.');
      }
      rule.status = status;
      return { ...rule };
    }
    const rule = this.bucket.upsellRules.find((r) => r.id === ruleId);
    if (!rule) {
      throw new StoreNotFoundError('RULE_NOT_FOUND', 'Aturan upsell tidak ditemukan.');
    }
    rule.status = status;
    return { ...rule };
  }

  async getBatchWasteLogs(): Promise<BatchWasteLogRecord[]> {
    return listBatchWasteReasons(this.storeId);
  }

  async saveBatchWasteLog(
    batchId: string,
    reason: WasteReasonCode,
    note?: string
  ): Promise<BatchWasteLogRecord> {
    if (!this.bucket.batches.some((b) => b.id === batchId)) {
      throw new StoreNotFoundError('BATCH_NOT_FOUND', 'Batch stok tidak ditemukan.');
    }
    return setBatchWasteReason(this.storeId, batchId, reason, note);
  }

  async getRecentRejectionReasons(limit = 5): Promise<string[]> {
    return Array.from(this.bucket.approvals.values())
      .filter((a) => a.status === 'REJECTED' && a.rejectionReason)
      .sort(
        (a, b) =>
          (b.decidedAt?.getTime() ?? 0) - (a.decidedAt?.getTime() ?? 0)
      )
      .slice(0, limit)
      .map((a) => a.rejectionReason as string);
  }

  async createAgentRun(input: {
    parentRunId?: string | null;
    mode: AgentMode;
    triggerType: string;
    triggerText: string;
  }): Promise<AgentRunRecord> {
    const run: AgentRunRecord = {
      id: nextId('run'),
      parentRunId: input.parentRunId ?? null,
      mode: input.mode,
      triggerType: input.triggerType,
      triggerText: input.triggerText,
      status: 'RUNNING',
      usedFallback: false,
      toolOutputTokens: 0,
      llmInputTokens: 0,
      llmOutputTokens: 0,
      summaryText: null,
      startedAt: new Date(),
      finishedAt: null,
      toolLogs: [],
    };
    this.bucket.agentRuns.set(run.id, run);
    return { ...run, toolLogs: [] };
  }

  async appendToolLog(
    runId: string,
    step: Omit<AgentTraceStep, 'stepOrder'> & { rawInput: Record<string, unknown> }
  ): Promise<AgentTraceStep> {
    const run = this.bucket.agentRuns.get(runId);
    if (!run) throw new StoreNotFoundError('RUN_NOT_FOUND', `Run ${runId} tidak ditemukan.`);
    const record: AgentTraceStep = {
      stepOrder: run.toolLogs.length + 1,
      toolName: step.toolName,
      traceTitle: step.traceTitle,
      traceFacts: step.traceFacts,
      traceRationale: step.traceRationale,
      outputTokens: step.outputTokens,
      durationMs: step.durationMs,
      compactOutput: step.compactOutput,
    };
    run.toolLogs.push(record);
    run.toolOutputTokens += step.outputTokens;
    return record;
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
    const run = this.bucket.agentRuns.get(runId);
    if (!run) throw new StoreNotFoundError('RUN_NOT_FOUND', `Run ${runId} tidak ditemukan.`);
    Object.assign(run, patch);
    return { ...run, toolLogs: [...run.toolLogs] };
  }

  async getAgentRun(runId: string): Promise<AgentRunRecord | null> {
    const run = this.bucket.agentRuns.get(runId);
    return run ? { ...run, toolLogs: [...run.toolLogs] } : null;
  }

  async getLatestAgentRun(): Promise<AgentRunRecord | null> {
    const all = Array.from(this.bucket.agentRuns.values()).sort(
      (a, b) => b.startedAt.getTime() - a.startedAt.getTime()
    );
    const first = all[0];
    return first ? { ...first, toolLogs: [...first.toolLogs] } : null;
  }

  async getRecentAgentRuns(limit = 10): Promise<AgentRunRecord[]> {
    return Array.from(this.bucket.agentRuns.values())
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      .slice(0, limit)
      .map((run) => ({ ...run, toolLogs: [...run.toolLogs] }));
  }

  async createStagedApproval(input: {
    runId: string;
    proposedPayload: StagedProposedPayload;
    rejectedCandidates: RejectedCandidate[];
    projection: ProjectionResult;
    targetIngredientCode?: string | null;
    proposedMaxQuota?: number | null;
  }): Promise<ApprovalRecord> {
    const b = this.bucket;
    const targetIng = input.targetIngredientCode
      ? b.ingredients.find((i) => i.code === input.targetIngredientCode) ?? null
      : null;

    const approval: ApprovalRecord = {
      id: nextId('apr'),
      runId: input.runId,
      status: 'PENDING_APPROVAL',
      proposedPayload: input.proposedPayload,
      rejectedCandidates: input.rejectedCandidates,
      projection: input.projection,
      targetIngredientId: targetIng?.id ?? null,
      targetIngredientCode: targetIng?.code ?? null,
      physicalStockConfirmed: null,
      proposedMaxQuota: input.proposedMaxQuota ?? null,
      modifiedMaxQuota: null,
      rejectionReason: null,
      evaluationSnapshot: null,
      decidedAt: null,
    };

    if (input.proposedPayload.promoAction) {
      const p = input.proposedPayload.promoAction;
      const targetMenu = b.menus.find((m) => m.code === p.targetMenuCode) ?? null;
      b.promoRules.push({
        id: nextId('prm'),
        approvalId: approval.id,
        ruleType: p.ruleType,
        targetMenuId: targetMenu?.id ?? null,
        targetMenuCode: targetMenu?.code ?? null,
        title: p.title,
        discountAmountRp: p.discountAmountRp,
        activeStartHour: p.activeStartHour,
        activeEndHour: p.activeEndHour,
        status: 'DRAFT_STAGED',
        createdAt: new Date(),
      });
    }

    for (const u of input.proposedPayload.upsellActions) {
      const anchor = b.menus.find((m) => m.code === u.anchorMenuCode);
      const upsell = b.menus.find((m) => m.code === u.upsellMenuCode);
      if (!anchor || !upsell) continue;
      b.upsellRules.push({
        id: nextId('ups'),
        approvalId: approval.id,
        anchorMenuId: anchor.id,
        anchorMenuCode: anchor.code,
        upsellMenuId: upsell.id,
        upsellMenuCode: upsell.code,
        upsellMenuName: upsell.name,
        title: u.title,
        promoPriceRp: u.promoPriceRp,
        maxQuota: u.maxQuota,
        usedQuota: 0,
        activeStartHour: u.activeStartHour,
        activeEndHour: u.activeEndHour,
        status: 'DRAFT_STAGED',
        createdAt: new Date(),
      });
    }

    b.approvals.set(approval.id, approval);
    b.approvalsByRun.set(input.runId, approval.id);
    return { ...approval };
  }

  async getApprovalByRunId(runId: string): Promise<ApprovalRecord | null> {
    const id = this.bucket.approvalsByRun.get(runId);
    if (!id) return null;
    const apr = this.bucket.approvals.get(id);
    return apr ? { ...apr } : null;
  }

  async getApprovalsByRunIds(runIds: string[]): Promise<Record<string, ApprovalRecord>> {
    const result: Record<string, ApprovalRecord> = {};
    for (const runId of runIds) {
      const id = this.bucket.approvalsByRun.get(runId);
      if (!id) continue;
      const apr = this.bucket.approvals.get(id);
      if (apr) result[runId] = { ...apr };
    }
    return result;
  }

  async getApprovalById(approvalId: string): Promise<ApprovalRecord | null> {
    const apr = this.bucket.approvals.get(approvalId);
    return apr ? { ...apr } : null;
  }

  async getApprovedApprovals(limit = 10): Promise<ApprovalRecord[]> {
    return Array.from(this.bucket.approvals.values())
      .filter((a) => a.status === 'APPROVED' || a.status === 'MODIFIED_APPROVED')
      .sort((a, b) => (b.decidedAt?.getTime() ?? 0) - (a.decidedAt?.getTime() ?? 0))
      .slice(0, limit)
      .map((a) => ({ ...a }));
  }

  async saveEvaluationSnapshot(
    approvalId: string,
    snapshot: Record<string, unknown>
  ): Promise<void> {
    const apr = this.bucket.approvals.get(approvalId);
    if (apr) apr.evaluationSnapshot = snapshot;
  }

  async applyHitlDecision(input: {
    runId: string;
    decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
    physicalStockConfirmed?: number;
    modifiedMaxQuota?: number;
    rejectionReason?: string;
  }): Promise<ApprovalRecord> {
    const b = this.bucket;
    const run = b.agentRuns.get(input.runId);
    if (!run) {
      throw new StoreNotFoundError('RUN_NOT_FOUND', `Run ${input.runId} tidak ditemukan.`);
    }
    const apr = await this.getApprovalByRunId(input.runId);
    if (!apr) {
      throw new StoreNotFoundError(
        'APPROVAL_NOT_FOUND',
        `Approval request untuk run ${input.runId} tidak ditemukan.`
      );
    }
    const stored = b.approvals.get(apr.id)!;
    if (stored.status !== 'PENDING_APPROVAL') {
      throw new StoreConflictError(
        'ALREADY_DECIDED',
        'Rekomendasi ini sudah diputuskan sebelumnya.'
      );
    }

    if (input.decision === 'REJECT') {
      stored.status = 'REJECTED';
      stored.rejectionReason = input.rejectionReason ?? 'Ditolak oleh pemilik.';
      stored.decidedAt = new Date();
      run.status = 'COMPLETED_REJECTED';

      for (const p of b.promoRules) {
        if (p.approvalId === stored.id && p.status === 'DRAFT_STAGED') p.status = 'REJECTED';
      }
      for (const u of b.upsellRules) {
        if (u.approvalId === stored.id && u.status === 'DRAFT_STAGED') u.status = 'REJECTED';
      }
      return { ...stored };
    }

    const targetCode = stored.targetIngredientCode ?? 'ING-01';
    const targetIng = b.ingredients.find((i) => i.code === targetCode);
    const divisor =
      targetIng && (targetIng.unit === 'ml' || targetIng.unit === 'g') ? 1000 : 1;
    let avgDailyUsageBase = 0;
    if (run.mode === 'MODE_2_OVERSTOCK') {
      let dailyQty = 0;
      const recipeMap = new Map<string, number>();
      for (const m of b.menus) {
        const rec = m.recipes.find((r) => r.ingredientCode === targetCode);
        if (rec) recipeMap.set(m.code, rec.qtyPerServing);
      }
      let minTs = Infinity;
      let maxTs = -Infinity;
      for (const o of b.orders) {
        const ts = o.orderedAt.getTime();
        if (ts < minTs) minTs = ts;
        if (ts > maxTs) maxTs = ts;
        for (const it of o.items) {
          const per = recipeMap.get(it.menuCode);
          if (per) dailyQty += it.qty * per;
        }
      }
      const daySpan =
        b.orders.length > 0 && Number.isFinite(minTs) && Number.isFinite(maxTs)
          ? Math.max(1, Math.round((maxTs - minTs) / 86_400_000) + 1)
          : 60;
      avgDailyUsageBase = dailyQty / daySpan;
      const targetDailyLarge = avgDailyUsageBase / divisor;
      if (
        input.physicalStockConfirmed !== undefined &&
        (input.physicalStockConfirmed <= 0 ||
          (targetDailyLarge > 0 && input.physicalStockConfirmed <= targetDailyLarge))
      ) {
        throw new StoreConflictError(
          'INSUFFICIENT_PHYSICAL_STOCK',
          'Stok fisik yang dikonfirmasi tidak mencukupi untuk promo overstock (DOI <= DTE). Batalkan atau jalankan ulang agen dengan stok aktual.'
        );
      }
    }

    const firstUpsellCode = stored.proposedPayload.upsellActions?.[0]?.upsellMenuCode;
    const upsellMenu = firstUpsellCode
      ? b.menus.find((m) => m.code === firstUpsellCode)
      : undefined;
    const upsellQtyPerServing = upsellMenu?.recipes.find(
      (r) => r.ingredientCode === targetCode
    )?.qtyPerServing;

    const validation = validateHitlApprovalExecution({
      mode: run.mode,
      decision: input.decision,
      hasPromoAction: Boolean(stored.proposedPayload.promoAction),
      hasUpsellActions: (stored.proposedPayload.upsellActions?.length ?? 0) > 0,
      modifiedMaxQuota: input.modifiedMaxQuota,
      targetBatches:
        run.mode === 'MODE_2_OVERSTOCK' && targetIng
          ? b.batches.filter((bat) => bat.ingredientCode === targetCode)
          : undefined,
      avgDailyUsage: avgDailyUsageBase,
      upsellQtyPerServing,
    });
    if (!validation.ok) {
      throw new StoreConflictError(validation.code, validation.message);
    }

    const stagedPromos = b.promoRules.filter(
      (p) => p.approvalId === stored.id && p.status === 'DRAFT_STAGED'
    );
    for (const sp of stagedPromos) {
      if (sp.ruleType === 'OFFPEAK_DISCOUNT' && sp.targetMenuCode) {
        for (const old of b.promoRules) {
          if (
            old.id !== sp.id &&
            old.status === 'ACTIVE' &&
            old.targetMenuCode === sp.targetMenuCode &&
            old.ruleType === 'VOUCHER_FLAT'
          ) {
            old.status = 'PAUSED';
          }
        }
      }
      sp.status = 'ACTIVE';
    }

    const stagedUpsells = b.upsellRules.filter(
      (u) => u.approvalId === stored.id && u.status === 'DRAFT_STAGED'
    );
    for (const su of stagedUpsells) {
      if (input.decision === 'MODIFY_APPROVE' && input.modifiedMaxQuota !== undefined) {
        su.maxQuota = input.modifiedMaxQuota;
      }
      su.status = 'ACTIVE';
    }

    if (
      input.decision === 'MODIFY_APPROVE' &&
      input.modifiedMaxQuota !== undefined &&
      stored.projection.mode === 'MODE_2_OVERSTOCK'
    ) {
      stored.projection = recalculateMode2ProjectionForQuota(
        stored.projection,
        input.modifiedMaxQuota,
        upsellQtyPerServing
      );
    }

    stored.status =
      input.decision === 'MODIFY_APPROVE' ? 'MODIFIED_APPROVED' : 'APPROVED';
    stored.physicalStockConfirmed = input.physicalStockConfirmed ?? null;
    stored.modifiedMaxQuota =
      input.decision === 'MODIFY_APPROVE' ? input.modifiedMaxQuota ?? null : null;
    stored.decidedAt = new Date();
    run.status = 'COMPLETED_APPROVED';
    return { ...stored };
  }

  async executeAtomicCheckout(
    input: AtomicCheckoutInput
  ): Promise<AtomicCheckoutOutput> {
    const b = this.bucket;
    const unitCosts = Object.fromEntries(
      b.ingredients.map((i) => [i.code, i.currentUnitCostRp])
    );
    const commissionRate = SALES_CHANNEL_COMMISSIONS[input.salesChannel];

    // Validasi seluruh pesanan dulu, baru mutasi state (meniru rollback transaksi Prisma).
    let upsellRule: UpsellRuleRecord | undefined;
    if (input.acceptedUpsellRuleId) {
      upsellRule = b.upsellRules.find((u) => u.id === input.acceptedUpsellRuleId);
      if (
        !upsellRule ||
        upsellRule.status !== 'ACTIVE' ||
        input.simHour < upsellRule.activeStartHour ||
        input.simHour >= upsellRule.activeEndHour ||
        upsellRule.usedQuota >= upsellRule.maxQuota
      ) {
        throw new StoreConflictError(
          'QUOTA_EXHAUSTED',
          'Kuota promo upsell baru saja habis atau di luar jam aktif.'
        );
      }
      if (!input.items.some((it) => it.menuCode === upsellRule!.anchorMenuCode)) {
        throw new StoreConflictError(
          'UPSELL_ANCHOR_MISSING',
          'Promo tambahan ini hanya berlaku bersama menu pasangannya.'
        );
      }
    }

    const activePromos = b.promoRules.filter(
      (p) =>
        p.status === 'ACTIVE' &&
        input.simHour >= p.activeStartHour &&
        input.simHour < p.activeEndHour
    );

    const orderItems: OrderRecord['items'] = [];
    const requiredByIngredient = new Map<string, number>();
    const menuNamesByIng = new Map<string, Set<string>>();

    const addRequirement = (menu: MenuRecord, qty: number) => {
      for (const rec of menu.recipes) {
        requiredByIngredient.set(
          rec.ingredientCode,
          (requiredByIngredient.get(rec.ingredientCode) ?? 0) +
            rec.qtyPerServing * qty
        );
        const names = menuNamesByIng.get(rec.ingredientCode) ?? new Set<string>();
        names.add(menu.name);
        menuNamesByIng.set(rec.ingredientCode, names);
      }
    };

    const pushItem = (menu: MenuRecord, qty: number, unitPriceRp: number, unitDiscountRp: number) => {
      const { hppRp } = computeMenuHppRp({
        recipes: menu.recipes.map((r) => ({
          ingredientCode: r.ingredientCode,
          qtyPerServing: r.qtyPerServing,
        })),
        ingredientUnitCosts: unitCosts,
        otherCostRp: menu.otherCostRp,
        packagingCostRp: menu.packagingCostRp,
        packagingIncludedInHpp: menu.packagingIncludedInHpp,
      });
      orderItems.push({
        menuId: menu.id,
        menuCode: menu.code,
        qty,
        unitPriceRp,
        unitDiscountRp,
        unitHppSnapshotRp: hppRp,
      });
      addRequirement(menu, qty);
    };

    for (const reqItem of input.items) {
      const menu = b.menus.find((m) => m.code === reqItem.menuCode);
      if (!menu) {
        throw new StoreNotFoundError(
          'MENU_NOT_FOUND',
          `Menu ${reqItem.menuCode} tidak ditemukan.`
        );
      }
      if (!menu.isActive) {
        throw new StoreConflictError('MENU_UNAVAILABLE', `${menu.name} sedang tidak tersedia.`);
      }
      const promo = activePromos.find((p) => p.targetMenuCode === menu.code);
      pushItem(menu, reqItem.qty, menu.basePriceRp, promo ? promo.discountAmountRp : 0);
    }

    if (upsellRule) {
      const upsellMenu = b.menus.find((m) => m.code === upsellRule!.upsellMenuCode);
      if (!upsellMenu || !upsellMenu.isActive) {
        throw new StoreConflictError(
          'MENU_UNAVAILABLE',
          'Menu promo tambahan sedang tidak tersedia.'
        );
      }
      pushItem(upsellMenu, 1, upsellRule.promoPriceRp, 0);
    }

    const now = new Date();
    const plans = Array.from(requiredByIngredient.entries()).map(([ingCode, qtyNeeded]) => {
      const ingBatches = b.batches.filter((x) => x.ingredientCode === ingCode);
      const plan = computeFefoDeductionPlan(ingBatches, qtyNeeded, now);
      if (plan.shortfall > STOCK_EPSILON) {
        throw outOfStockError(menuNamesByIng.get(ingCode));
      }
      return { ingCode, plan };
    });

    // Semua valid: terapkan kuota upsell dan potong stok FEFO.
    let upsellRemainingQuota: number | null = null;
    if (upsellRule) {
      upsellRule.usedQuota += 1;
      if (upsellRule.usedQuota >= upsellRule.maxQuota) {
        upsellRule.status = 'EXHAUSTED';
      }
      upsellRemainingQuota = Math.max(0, upsellRule.maxQuota - upsellRule.usedQuota);
    }

    const deductedIngredients: { ingredientCode: string; deductedQty: number }[] = [];
    for (const { ingCode, plan } of plans) {
      for (const step of plan.steps) {
        const target = b.batches.find((x) => x.id === step.batchId);
        if (target) {
          target.remainingQty = step.newRemainingQty;
          target.status = step.newStatus as BatchStatus;
        }
      }
      if (plan.totalDeducted > 0) {
        deductedIngredients.push({
          ingredientCode: ingCode,
          deductedQty: plan.totalDeducted,
        });
      }
    }

    const totalDiscountRp = orderItems.reduce(
      (acc, it) => acc + it.unitDiscountRp * it.qty,
      0
    );
    const totalNetRp = orderItems.reduce(
      (acc, it) => acc + Math.max(0, it.unitPriceRp - it.unitDiscountRp) * it.qty,
      0
    );

    const receiptId = `ORD-${String(b.receiptCounter++).padStart(4, '0')}`;
    b.orders.push({
      id: nextId('ord'),
      receiptId,
      salesChannel: input.salesChannel,
      channelCommissionRate: commissionRate,
      isNewCustomer: input.isNewCustomer,
      totalNetRp,
      totalDiscountRp,
      orderedAt: now,
      items: orderItems,
    });

    return {
      receiptId,
      totalNetRp,
      totalDiscountRp,
      upsellRemainingQuota,
      deductedIngredients,
    };
  }

  replaceBatchesForIngredient(
    ingredientCode: string,
    nextBatches: Omit<BatchRecord, 'verifiedAt'>[]
  ): void {
    const b = this.bucket;
    b.batches = b.batches
      .filter((x) => x.ingredientCode !== ingredientCode)
      .concat(nextBatches.map((x) => ({ ...x, verifiedAt: null })));
  }

  setUpsellUsedQuota(ruleId: string, usedQuota: number): void {
    const rule = this.bucket.upsellRules.find((u) => u.id === ruleId);
    if (rule) {
      rule.usedQuota = usedQuota;
      rule.status = usedQuota >= rule.maxQuota ? 'EXHAUSTED' : 'ACTIVE';
    }
  }
}
