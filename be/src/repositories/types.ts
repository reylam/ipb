import type {
  AgentMode,
  AgentRunStatus,
  AgentTraceStep,
  ApprovalStatus,
  BatchStatus,
  BusinessType,
  MenuCategory,
  PresetMode,
  ProductionMode,
  PromoRuleType,
  ProjectionResult,
  RejectedCandidate,
  RuleStatus,
  SalesChannel,
  WasteReasonCode,
} from '../shared/index.js';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  createdAt: Date;
}

export interface StoreRecord {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  businessType: BusinessType;
  city: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IngredientRecord {
  id: string;
  code: string;
  name: string;
  unit: string;
  currentUnitCostRp: number;
  defaultShelfLifeDay: number;
  isCritical: boolean;
}

/** Chat Telegram yang tertaut ke toko (penerima saran agen dan pemberi keputusan HITL). */
export interface TelegramLinkRecord {
  storeId: string;
  chatId: string | null;
  username: string | null;
  linkedAt: Date | null;
}

/**
 * Penyimpanan tautan Telegram di memori. Dipakai repository in-memory dan sebagai cadangan
 * repository Prisma bila tabel telegram_links belum dibuat.
 */
export class InMemoryTelegramLinkStore {
  private readonly links = new Map<
    string,
    { chatId: string | null; username: string | null; linkedAt: Date | null; tokenHash: string | null; expiresAt: Date | null }
  >();

  get(storeId: string): TelegramLinkRecord | null {
    const l = this.links.get(storeId);
    return l ? { storeId, chatId: l.chatId, username: l.username, linkedAt: l.linkedAt } : null;
  }

  saveToken(storeId: string, tokenHash: string, expiresAt: Date): void {
    const existing = this.links.get(storeId);
    this.links.set(storeId, {
      chatId: existing?.chatId ?? null,
      username: existing?.username ?? null,
      linkedAt: existing?.linkedAt ?? null,
      tokenHash,
      expiresAt,
    });
  }

  consume(tokenHash: string, chatId: string, username: string | null): string | null {
    const now = Date.now();
    const entry = Array.from(this.links.entries()).find(
      ([, l]) => l.tokenHash === tokenHash && l.expiresAt !== null && l.expiresAt.getTime() > now
    );
    if (!entry) return null;
    const [storeId] = entry;
    for (const [otherId, l] of this.links.entries()) {
      if (otherId !== storeId && l.chatId === chatId) {
        l.chatId = null;
        l.linkedAt = null;
      }
    }
    this.links.set(storeId, { chatId, username, linkedAt: new Date(), tokenHash: null, expiresAt: null });
    return storeId;
  }

  findByChat(chatId: string): string | null {
    for (const [storeId, l] of this.links.entries()) {
      if (l.chatId === chatId) return storeId;
    }
    return null;
  }

  delete(storeId: string): void {
    this.links.delete(storeId);
  }
}

/** Akar masalah bahan terbuang yang dikonfirmasi pemilik untuk satu batch. */
export interface BatchWasteLogRecord {
  batchId: string;
  reason: WasteReasonCode;
  note: string | null;
  loggedAt: string;
}

export interface BatchRecord {
  id: string;
  ingredientId: string;
  ingredientCode: string;
  batchCode: string;
  remainingQty: number;
  expiresAt: Date;
  status: BatchStatus;
  verifiedAt: Date | null;
}

export interface MenuRecord {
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
  recipes: {
    ingredientId: string;
    ingredientCode: string;
    qtyPerServing: number;
  }[];
}

export interface OrderRecord {
  id: string;
  receiptId: string;
  salesChannel: SalesChannel;
  channelCommissionRate: number;
  isNewCustomer: boolean;
  totalNetRp: number;
  totalDiscountRp: number;
  orderedAt: Date;
  items: {
    menuId: string;
    menuCode: string;
    qty: number;
    unitPriceRp: number;
    unitDiscountRp: number;
    unitHppSnapshotRp: number;
  }[];
}

export interface PromoRuleRecord {
  id: string;
  approvalId: string | null;
  ruleType: PromoRuleType;
  targetMenuId: string | null;
  targetMenuCode: string | null;
  title: string;
  discountAmountRp: number;
  activeStartHour: number;
  activeEndHour: number;
  status: RuleStatus;
  createdAt: Date;
}

export interface UpsellRuleRecord {
  id: string;
  approvalId: string | null;
  anchorMenuId: string;
  anchorMenuCode: string;
  upsellMenuId: string;
  upsellMenuCode: string;
  upsellMenuName: string;
  title: string;
  promoPriceRp: number;
  maxQuota: number;
  usedQuota: number;
  activeStartHour: number;
  activeEndHour: number;
  status: RuleStatus;
  createdAt: Date;
}

export interface AgentRunRecord {
  id: string;
  parentRunId: string | null;
  mode: AgentMode;
  triggerType: string;
  triggerText: string;
  status: AgentRunStatus;
  usedFallback: boolean;
  toolOutputTokens: number;
  llmInputTokens: number;
  llmOutputTokens: number;
  summaryText: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  toolLogs: AgentTraceStep[];
}

export interface PurchaseOrderDraft {
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  currentUsableQty: number;
  avgDailyUsage: number;
  recommendedOrderQty: number;
  targetCoverageDays: number;
  estimatedCostRp: number;
  supplierNote: string;
}

export interface CriticCheckItem {
  code: string;
  label: string;
  passed: boolean;
  note: string;
}

export interface CriticAuditReport {
  agentName: string;
  score: number;
  verdict: 'PASS' | 'REVISED_AND_PASS' | 'NEEDS_REVIEW';
  checks: CriticCheckItem[];
  revisionsApplied: string[];
  localComputeMs: number;
  estimatedLlmTokensSaved: number;
}

export interface StagedProposedPayload {
  headline: string;
  businessSummary: string;
  promoAction?: {
    ruleType: PromoRuleType;
    targetMenuCode: string;
    title: string;
    discountAmountRp: number;
    activeStartHour: number;
    activeEndHour: number;
  };
  upsellActions: {
    anchorMenuCode: string;
    upsellMenuCode: string;
    title: string;
    promoPriceRp: number;
    maxQuota: number;
    activeStartHour: number;
    activeEndHour: number;
  }[];
  purchaseOrderDraft?: PurchaseOrderDraft;
  criticAudit?: CriticAuditReport;
}

export interface ApprovalRecord {
  id: string;
  runId: string;
  status: ApprovalStatus;
  proposedPayload: StagedProposedPayload;
  rejectedCandidates: RejectedCandidate[];
  projection: ProjectionResult;
  targetIngredientId: string | null;
  targetIngredientCode: string | null;
  physicalStockConfirmed: number | null;
  proposedMaxQuota: number | null;
  modifiedMaxQuota: number | null;
  rejectionReason: string | null;
  evaluationSnapshot: Record<string, unknown> | null;
  decidedAt: Date | null;
}

export interface AtomicCheckoutInput {
  simHour: number;
  salesChannel: SalesChannel;
  isNewCustomer: boolean;
  items: { menuCode: string; qty: number }[];
  acceptedUpsellRuleId?: string;
}

export interface AtomicCheckoutOutput {
  receiptId: string;
  totalNetRp: number;
  totalDiscountRp: number;
  upsellRemainingQuota: number | null;
  deductedIngredients: { ingredientCode: string; deductedQty: number }[];
}

export interface CreateUserWithStoreInput {
  email: string;
  passwordHash: string;
  fullName: string;
  phone?: string;
  storeName: string;
  storeSlug: string;
  businessType: BusinessType;
  city?: string;
  includeStarterCatalog: boolean;
}

export interface CreateIngredientInput {
  code?: string;
  name: string;
  unit: string;
  currentUnitCostRp: number;
  defaultShelfLifeDay: number;
  isCritical: boolean;
  initialStockQty?: number;
  initialDteDays?: number;
}

export interface CreateBatchInput {
  ingredientId: string;
  batchCode?: string;
  remainingQty: number;
  expiresAt: Date;
}

export interface CreateMenuInput {
  code?: string;
  name: string;
  category: MenuCategory;
  basePriceRp: number;
  otherCostRp: number;
  packagingCostRp: number;
  packagingIncludedInHpp: boolean;
  productionMode: ProductionMode;
  prepTimeMinutes: number;
  isActive: boolean;
  recipes: { ingredientCode: string; qtyPerServing: number }[];
}

export interface MenuOrderStatSummary {
  menuCode: string;
  qtySold: number;
  ordersWithMenu: number;
  newCustOrdersWithMenu: number;
  coPurchaseOrdersWithMenu: number;
}

export interface OrderAnalyticsSummary {
  totalOrders: number;
  totalNewCustOrders: number;
  daySpan: number;
  byMenu: Record<string, MenuOrderStatSummary>;
}

export interface StoreRepository {
  readonly kind: 'in_memory' | 'prisma';
  readonly storeId: string;
  ping(): Promise<boolean>;
  forStore(storeId: string): StoreRepository;

  // Auth & multi-tenant store management
  createUserWithStore(
    input: CreateUserWithStoreInput
  ): Promise<{ user: UserRecord; store: StoreRecord }>;
  findUserByEmail(email: string): Promise<(UserRecord & { store: StoreRecord | null }) | null>;
  findUserById(userId: string): Promise<(UserRecord & { store: StoreRecord | null }) | null>;
  getStoreById(storeId: string): Promise<StoreRecord | null>;
  getStoreBySlug(slug: string): Promise<StoreRecord | null>;
  /** Semua id toko, untuk pengecekan agen terjadwal. */
  listStoreIds(): Promise<string[]>;

  // Tautan Telegram (lintas toko, dicari lewat token atau chat id)
  getTelegramLink(storeId: string): Promise<TelegramLinkRecord | null>;
  saveTelegramLinkToken(storeId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  /** Menautkan chat bila token masih berlaku. Mengembalikan id toko, atau null bila token tidak valid. */
  consumeTelegramLinkToken(
    tokenHash: string,
    chatId: string,
    username: string | null
  ): Promise<string | null>;
  findStoreIdByTelegramChat(chatId: string): Promise<string | null>;
  deleteTelegramLink(storeId: string): Promise<void>;
  updateStore(
    storeId: string,
    patch: Partial<{ name: string; businessType: BusinessType; city: string | null }>
  ): Promise<StoreRecord>;

  // Catalog CRUD (scoped to this.storeId)
  createIngredient(input: CreateIngredientInput): Promise<IngredientRecord>;
  updateIngredient(
    id: string,
    patch: Partial<{
      name: string;
      unit: string;
      currentUnitCostRp: number;
      defaultShelfLifeDay: number;
      isCritical: boolean;
    }>
  ): Promise<IngredientRecord>;
  deleteIngredient(id: string): Promise<void>;
  createBatch(input: CreateBatchInput): Promise<BatchRecord>;
  createMenu(input: CreateMenuInput): Promise<MenuRecord>;
  updateMenu(
    id: string,
    patch: Partial<CreateMenuInput>
  ): Promise<MenuRecord>;
  deleteMenu(id: string): Promise<void>;
  importOrders(
    orders: {
      receiptId: string;
      salesChannel: SalesChannel;
      isNewCustomer: boolean;
      orderedAt: Date;
      items: { menuCode: string; qty: number }[];
    }[]
  ): Promise<{ importedOrders: number; importedItems: number; skippedReceipts: number }>;

  // Existing domain operations (scoped to this.storeId)
  getActivePreset(): Promise<PresetMode>;
  loadPreset(
    mode: PresetMode,
    options?: { clearFeedbackMemory?: boolean }
  ): Promise<{ preset: PresetMode; activeMilkCostRp: number; activeMilkStockMl: number }>;
  getIngredients(): Promise<IngredientRecord[]>;
  getBatches(ingredientCode?: string): Promise<BatchRecord[]>;
  getMenus(): Promise<MenuRecord[]>;
  getOrders(): Promise<OrderRecord[]>;
  getOrderAnalyticsSummary(): Promise<OrderAnalyticsSummary>;
  getPromoRules(statuses?: RuleStatus[]): Promise<PromoRuleRecord[]>;
  getUpsellRules(statuses?: RuleStatus[]): Promise<UpsellRuleRecord[]>;
  updateRuleStatus(
    kind: 'promo' | 'upsell',
    ruleId: string,
    status: 'ACTIVE' | 'PAUSED'
  ): Promise<PromoRuleRecord | UpsellRuleRecord>;
  getRecentRejectionReasons(limit?: number): Promise<string[]>;
  getBatchWasteLogs(): Promise<BatchWasteLogRecord[]>;
  saveBatchWasteLog(
    batchId: string,
    reason: WasteReasonCode,
    note?: string
  ): Promise<BatchWasteLogRecord>;
  createAgentRun(input: {
    parentRunId?: string | null;
    mode: AgentMode;
    triggerType: string;
    triggerText: string;
  }): Promise<AgentRunRecord>;
  appendToolLog(
    runId: string,
    step: Omit<AgentTraceStep, 'stepOrder'> & {
      rawInput: Record<string, unknown>;
    }
  ): Promise<AgentTraceStep>;
  updateAgentRun(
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
  ): Promise<AgentRunRecord>;
  getAgentRun(runId: string): Promise<AgentRunRecord | null>;
  getLatestAgentRun(): Promise<AgentRunRecord | null>;
  getRecentAgentRuns(limit?: number): Promise<AgentRunRecord[]>;
  createStagedApproval(input: {
    runId: string;
    proposedPayload: StagedProposedPayload;
    rejectedCandidates: RejectedCandidate[];
    projection: ProjectionResult;
    targetIngredientCode?: string | null;
    proposedMaxQuota?: number | null;
  }): Promise<ApprovalRecord>;
  getApprovalByRunId(runId: string): Promise<ApprovalRecord | null>;
  getApprovalsByRunIds(runIds: string[]): Promise<Record<string, ApprovalRecord>>;
  getApprovalById(approvalId: string): Promise<ApprovalRecord | null>;
  getApprovedApprovals(limit?: number): Promise<ApprovalRecord[]>;
  saveEvaluationSnapshot(
    approvalId: string,
    snapshot: Record<string, unknown>
  ): Promise<void>;
  applyHitlDecision(input: {
    runId: string;
    decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
    physicalStockConfirmed?: number;
    modifiedMaxQuota?: number;
    rejectionReason?: string;
  }): Promise<ApprovalRecord>;
  executeAtomicCheckout(
    input: AtomicCheckoutInput
  ): Promise<AtomicCheckoutOutput>;
}

export class StoreConflictError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'StoreConflictError';
  }
}

export class StoreNotFoundError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'StoreNotFoundError';
  }
}

/** Toleransi pembulatan desimal saat membandingkan kebutuhan vs stok bahan. */
export const STOCK_EPSILON = 0.0005;

/** Error 409 yang dipahami pembeli: sebut menu yang stok bahannya tidak cukup. */
export function outOfStockError(menuNames?: Iterable<string>): StoreConflictError {
  const names = menuNames ? Array.from(menuNames) : [];
  const subject = names.length > 0 ? names.join(', ') : 'menu pilihan Anda';
  return new StoreConflictError(
    'OUT_OF_STOCK',
    `Stok untuk ${subject} sedang tidak mencukupi. Kurangi jumlah atau pilih menu lain.`
  );
}

/** Nomor struk checkout halaman toko; sufiks acak mencegah tabrakan pada milidetik yang sama. */
export function buildLiveReceiptId(now: Date = new Date()): string {
  const suffix = Math.floor(Math.random() * 0xffff)
    .toString(16)
    .toUpperCase()
    .padStart(4, '0');
  return `ORD-LIVE-${now.getTime()}-${suffix}`;
}
