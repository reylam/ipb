import type {
  AgentMode,
  AgentRunStatus,
  AgentTraceStep,
  BusinessType,
  PresetMode,
  ProjectionResult,
  RejectedCandidate,
  RuleStatus,
  SalesChannel,
} from '../shared/index.js';
import type {
  AgentRunRecord,
  ApprovalRecord,
  AtomicCheckoutInput,
  AtomicCheckoutOutput,
  BatchRecord,
  CreateBatchInput,
  CreateIngredientInput,
  CreateMenuInput,
  CreateUserWithStoreInput,
  IngredientRecord,
  MenuRecord,
  OrderRecord,
  PromoRuleRecord,
  StagedProposedPayload,
  StoreRecord,
  StoreRepository,
  UpsellRuleRecord,
  UserRecord,
} from './types.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface SharedCacheState {
  entries: Map<string, CacheEntry<unknown>>;
  inflight: Map<string, Promise<unknown>>;
  ttlMs: number;
}

const DEFAULT_CACHE_TTL_MS = 60_000;

/**
 * Per-store TTL cache + in-flight request deduplication wrapper for StoreRepository.
 * Eliminates redundant multi-thousand-row Supabase fetches across rapid tab switches
 * and concurrent dashboard requests while strictly isolating cache keys by storeId.
 */
export class CachedStoreRepository implements StoreRepository {
  readonly kind: 'in_memory' | 'prisma';
  readonly storeId: string;
  private readonly inner: StoreRepository;
  private readonly state: SharedCacheState;

  constructor(
    inner: StoreRepository,
    options?: { ttlMs?: number; sharedState?: SharedCacheState }
  ) {
    this.inner = inner;
    this.kind = inner.kind;
    this.storeId = inner.storeId;
    this.state = options?.sharedState ?? {
      entries: new Map(),
      inflight: new Map(),
      ttlMs: options?.ttlMs ?? DEFAULT_CACHE_TTL_MS,
    };
  }

  forStore(storeId: string): StoreRepository {
    return new CachedStoreRepository(this.inner.forStore(storeId), {
      sharedState: this.state,
    });
  }

  clearCache(storeId?: string): void {
    if (!storeId) {
      this.state.entries.clear();
      this.state.inflight.clear();
      return;
    }
    const prefix = `${storeId}:`;
    for (const k of this.state.entries.keys()) {
      if (k.startsWith(prefix)) this.state.entries.delete(k);
    }
    for (const k of this.state.inflight.keys()) {
      if (k.startsWith(prefix)) this.state.inflight.delete(k);
    }
  }

  private key(resource: string, scopeStoreId = this.storeId): string {
    return `${scopeStoreId}:${resource}`;
  }

  private invalidate(resources: string[], scopeStoreId = this.storeId): void {
    for (const resource of resources) {
      const k = this.key(resource, scopeStoreId);
      this.state.entries.delete(k);
      this.state.inflight.delete(k);
    }
  }

  private async getCached<T>(
    resource: string,
    loader: () => Promise<T>,
    scopeStoreId = this.storeId
  ): Promise<T> {
    const k = this.key(resource, scopeStoreId);
    const now = Date.now();
    const hit = this.state.entries.get(k);
    if (hit && hit.expiresAt > now) {
      return hit.value as T;
    }

    const pending = this.state.inflight.get(k);
    if (pending) {
      return pending as Promise<T>;
    }

    const promise = loader()
      .then((value) => {
        this.state.entries.set(k, { value, expiresAt: Date.now() + this.state.ttlMs });
        return value;
      })
      .finally(() => {
        this.state.inflight.delete(k);
      });

    this.state.inflight.set(k, promise);
    return promise;
  }

  ping(): Promise<boolean> {
    return this.inner.ping();
  }

  async createUserWithStore(
    input: CreateUserWithStoreInput
  ): Promise<{ user: UserRecord; store: StoreRecord }> {
    const res = await this.inner.createUserWithStore(input);
    this.clearCache(res.store.id);
    return res;
  }

  findUserByEmail(email: string): Promise<(UserRecord & { store: StoreRecord | null }) | null> {
    return this.inner.findUserByEmail(email);
  }

  findUserById(userId: string): Promise<(UserRecord & { store: StoreRecord | null }) | null> {
    return this.inner.findUserById(userId);
  }

  getStoreById(storeId: string): Promise<StoreRecord | null> {
    return this.getCached('store', () => this.inner.getStoreById(storeId), storeId);
  }

  getStoreBySlug(slug: string): Promise<StoreRecord | null> {
    return this.inner.getStoreBySlug(slug);
  }

  async updateStore(
    storeId: string,
    patch: Partial<{ name: string; businessType: BusinessType; city: string | null }>
  ): Promise<StoreRecord> {
    const updated = await this.inner.updateStore(storeId, patch);
    this.invalidate(['store'], storeId);
    return updated;
  }

  async createIngredient(input: CreateIngredientInput): Promise<IngredientRecord> {
    const created = await this.inner.createIngredient(input);
    this.invalidate(['ingredients', 'batches']);
    return created;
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
    const updated = await this.inner.updateIngredient(id, patch);
    this.invalidate(['ingredients']);
    return updated;
  }

  async deleteIngredient(id: string): Promise<void> {
    await this.inner.deleteIngredient(id);
    this.invalidate(['ingredients', 'batches', 'menus']);
  }

  async createBatch(input: CreateBatchInput): Promise<BatchRecord> {
    const batch = await this.inner.createBatch(input);
    this.invalidate(['batches']);
    return batch;
  }

  async createMenu(input: CreateMenuInput): Promise<MenuRecord> {
    const menu = await this.inner.createMenu(input);
    this.invalidate(['menus']);
    return menu;
  }

  async updateMenu(id: string, patch: Partial<CreateMenuInput>): Promise<MenuRecord> {
    const menu = await this.inner.updateMenu(id, patch);
    this.invalidate(['menus']);
    return menu;
  }

  async deleteMenu(id: string): Promise<void> {
    await this.inner.deleteMenu(id);
    this.invalidate(['menus', 'promos', 'upsells']);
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
    const res = await this.inner.importOrders(orders);
    this.invalidate(['orders']);
    return res;
  }

  getActivePreset(): Promise<PresetMode> {
    return this.inner.getActivePreset();
  }

  async loadPreset(
    mode: PresetMode,
    options?: { clearFeedbackMemory?: boolean }
  ): Promise<{ preset: PresetMode; activeMilkCostRp: number; activeMilkStockMl: number }> {
    const res = await this.inner.loadPreset(mode, options);
    this.clearCache(this.storeId);
    return res;
  }

  getIngredients(): Promise<IngredientRecord[]> {
    return this.getCached('ingredients', () => this.inner.getIngredients());
  }

  async getBatches(ingredientCode?: string): Promise<BatchRecord[]> {
    const all = await this.getCached('batches', () => this.inner.getBatches());
    if (!ingredientCode) return all;
    return all.filter((b) => b.ingredientCode === ingredientCode);
  }

  getMenus(): Promise<MenuRecord[]> {
    return this.getCached('menus', () => this.inner.getMenus());
  }

  getOrders(): Promise<OrderRecord[]> {
    return this.getCached('orders', () => this.inner.getOrders());
  }

  async getPromoRules(statuses?: RuleStatus[]): Promise<PromoRuleRecord[]> {
    const all = await this.getCached('promos', () => this.inner.getPromoRules());
    if (!statuses) return all;
    const allowed = new Set(statuses);
    return all.filter((r) => allowed.has(r.status));
  }

  async getUpsellRules(statuses?: RuleStatus[]): Promise<UpsellRuleRecord[]> {
    const all = await this.getCached('upsells', () => this.inner.getUpsellRules());
    if (!statuses) return all;
    const allowed = new Set(statuses);
    return all.filter((r) => allowed.has(r.status));
  }

  async updateRuleStatus(
    kind: 'promo' | 'upsell',
    ruleId: string,
    status: 'ACTIVE' | 'PAUSED'
  ): Promise<PromoRuleRecord | UpsellRuleRecord> {
    const updated = await this.inner.updateRuleStatus(kind, ruleId, status);
    this.invalidate([kind === 'promo' ? 'promos' : 'upsells']);
    return updated;
  }

  async getRecentRejectionReasons(limit = 5): Promise<string[]> {
    const all = await this.getCached('rejections', () =>
      this.inner.getRecentRejectionReasons(Math.max(limit, 10))
    );
    return all.slice(0, limit);
  }

  createAgentRun(input: {
    parentRunId?: string | null;
    mode: AgentMode;
    triggerType: string;
    triggerText: string;
  }): Promise<AgentRunRecord> {
    return this.inner.createAgentRun(input);
  }

  appendToolLog(
    runId: string,
    step: Omit<AgentTraceStep, 'stepOrder'> & {
      rawInput: Record<string, unknown>;
    }
  ): Promise<AgentTraceStep> {
    return this.inner.appendToolLog(runId, step);
  }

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
  ): Promise<AgentRunRecord> {
    return this.inner.updateAgentRun(runId, patch);
  }

  getAgentRun(runId: string): Promise<AgentRunRecord | null> {
    return this.inner.getAgentRun(runId);
  }

  getLatestAgentRun(): Promise<AgentRunRecord | null> {
    return this.inner.getLatestAgentRun();
  }

  getRecentAgentRuns(limit?: number): Promise<AgentRunRecord[]> {
    return this.inner.getRecentAgentRuns(limit);
  }

  async createStagedApproval(input: {
    runId: string;
    proposedPayload: StagedProposedPayload;
    rejectedCandidates: RejectedCandidate[];
    projection: ProjectionResult;
    targetIngredientCode?: string | null;
    proposedMaxQuota?: number | null;
  }): Promise<ApprovalRecord> {
    const approval = await this.inner.createStagedApproval(input);
    this.invalidate(['promos', 'upsells']);
    return approval;
  }

  getApprovalByRunId(runId: string): Promise<ApprovalRecord | null> {
    return this.inner.getApprovalByRunId(runId);
  }

  getApprovalsByRunIds(runIds: string[]): Promise<Record<string, ApprovalRecord>> {
    return this.inner.getApprovalsByRunIds(runIds);
  }

  getApprovalById(approvalId: string): Promise<ApprovalRecord | null> {
    return this.inner.getApprovalById(approvalId);
  }

  getApprovedApprovals(limit?: number): Promise<ApprovalRecord[]> {
    return this.inner.getApprovedApprovals(limit);
  }

  saveEvaluationSnapshot(
    approvalId: string,
    snapshot: Record<string, unknown>
  ): Promise<void> {
    return this.inner.saveEvaluationSnapshot(approvalId, snapshot);
  }

  async applyHitlDecision(input: {
    runId: string;
    decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
    physicalStockConfirmed?: number;
    modifiedMaxQuota?: number;
    rejectionReason?: string;
  }): Promise<ApprovalRecord> {
    const approval = await this.inner.applyHitlDecision(input);
    this.invalidate(['promos', 'upsells', 'rejections', 'batches']);
    return approval;
  }

  async executeAtomicCheckout(
    input: AtomicCheckoutInput
  ): Promise<AtomicCheckoutOutput> {
    const result = await this.inner.executeAtomicCheckout(input);
    this.invalidate(['orders', 'batches', 'upsells']);
    return result;
  }
}
